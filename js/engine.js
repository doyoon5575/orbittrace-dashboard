// Hybrid Real-Time Market Data + Polymarket Quantitative Strategy Simulation Engine
import { LiveMarketFeed } from './live-feed.js';

const MARKETS = [
  { sym: 'ETH 15M', asset: 'ETH', basePrice: 3142, tf: '15M' },
  { sym: 'BTC 15M', asset: 'BTC', basePrice: 98000, tf: '15M' },
  { sym: 'ETH 5M', asset: 'ETH', basePrice: 3142, tf: '5M' },
  { sym: 'SOL 5M', asset: 'SOL', basePrice: 184.2, tf: '5M' },
  { sym: 'BTC 5M', asset: 'BTC', basePrice: 98000, tf: '5M' },
  { sym: 'SUI 15M', asset: 'SUI', basePrice: 3.45, tf: '15M' },
];

const EDGE_NOTES_UP = [
  'UP < fair · ask 0.43 · first leg',
  'edge holds +2.5¢ · add to UP · series of fills',
  'fair p crosses ask · cheap UP sweep',
  'vol spike · dynamic hedge leg UP',
];

const EDGE_NOTES_DOWN = [
  'edge holds +2.8¢ · add to DOWN · series of fills',
  'signal flipped · buy opposite DOWN',
  'ask below fair · skew harvest DOWN',
  'residual hedge · cheap DOWN fill',
];

const KST_TIME_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const KST_DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function gaussRand() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function chooseBinWidth(candles) {
  if (!candles || candles.length === 0) return 25;
  let minP = Infinity;
  let maxP = -Infinity;
  for (const c of candles) {
    if (c.l < minP) minP = c.l;
    if (c.h > maxP) maxP = c.h;
  }
  const span = Math.max(20, maxP - minP);
  const raw = span / 8;
  if (raw <= 8) return 5;
  if (raw <= 18) return 10;
  if (raw <= 38) return 25;
  if (raw <= 75) return 50;
  if (raw <= 160) return 100;
  return 250;
}

function computeVolSeriesFromKlines(klines) {
  if (!klines || klines.length < 6) return null;
  const returns = [];
  const parkinson = [];
  for (let i = 1; i < klines.length; i++) {
    const prevC = klines[i - 1].c;
    const cur = klines[i];
    const retPct = prevC > 0 ? Math.log(cur.c / prevC) * 100 : 0; // % per 5m
    returns.push(retPct);
    const hl = cur.l > 0 ? Math.log(cur.h / cur.l) * 100 : 0;
    // Parkinson 5m std proxy in %
    parkinson.push(hl / (2 * Math.sqrt(Math.log(2))));
  }

  const rv = [];
  const iv = [];
  let ewma = Math.abs(returns[0]) || 0.15;
  for (let i = 0; i < returns.length; i++) {
    const winStart = Math.max(0, i - 11);
    const slice = returns.slice(winStart, i + 1);
    const mean = slice.reduce((s, x) => s + x, 0) / slice.length;
    const variance = slice.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, slice.length);
    const std = Math.sqrt(variance);
    ewma = ewma * 0.72 + Math.max(std, parkinson[i] * 0.85) * 0.28;
    rv.push(clamp(std, 0.02, 2.5));
    iv.push(clamp(ewma * 1.08, 0.03, 2.8));
  }

  const lastIv = iv[iv.length - 1] || 0.2;
  const lastRv = rv[rv.length - 1] || 0.18;
  const z = clamp((lastIv - lastRv) / Math.max(0.03, lastRv * 0.5), -2.5, 2.5);
  return { iv, rv, z };
}

export class QuantEngine {
  constructor() {
    this.paused = false;
    this.speed = 1;
    this.elapsedSec = 0;
    this.tradeIdSeq = 46248;

    // Live feed state
    this.feedStatus = 'CONNECTING';
    this.crossVenue = 'OKX';
    this.liveMsgCount = 0;
    this.lastLiveAt = 0;
    this.volRegime = 'CHOP';

    // Real-time spot tickers (populated by Binance API; null until first tick)
    this.livePrices = {
      BTC: { price: null, change24h: 0 },
      ETH: { price: null, change24h: 0 },
      SOL: { price: null, change24h: 0 },
      SUI: { price: null, change24h: 0 },
    };

    // Core KPI state (dykspe_bot baseline)
    this.allTimePnl = 318450.00;
    this.sessionPeak = 127.74;
    this.sessionTrough = 0.0;
    this.sessionPnl = 112.40;
    this.avgFill = 68.89;
    this.medFill = 23.53;
    this.tradesPerHr = 84.2;
    this.winRate = 61.4;
    this.avgHoldSec = 213; // 3m 33s
    this.sideRatio = 36.33;
    this.directional = 63.67;
    this.fairUpCents = 72;
    this.cheapSet = 0.8793;
    this.marketsCount = 648;

    // BTC price & profile (updated by live feed)
    this.btcMark = 0;
    this.btcSpot = 0;
    this.binWidth = 25;
    this.priceBins = [];
    this.tickHistory = [];
    this._lastTickPerf = performance.now();

    // PnL Excursion series
    this.excursionCurve = [];
    this.excursionBars = [];
    let ex = 4;
    for (let i = 0; i < 48; i++) {
      ex = Math.max(0, ex + rand(-3.5, 6.2));
      this.excursionCurve.push(ex);
      this.excursionBars.push(rand(1, 16));
    }

    // Model-Book Opportunities waveform (-1.3 to +1.3)
    this.modelWave = [];
    this.modelMarkers = [];
    let mw = -0.15;
    for (let i = 0; i < 140; i++) {
      mw = clamp(mw * 0.86 + Math.sin(i * 0.14) * 0.28 + gaussRand() * 0.22, -1.25, 1.25);
      this.modelWave.push(mw);
      if (mw > 0.72 && i % 9 === 0) this.modelMarkers.push({ idx: i, side: 'DOWN' });
      else if (mw < -0.68 && i % 8 === 0) this.modelMarkers.push({ idx: i, side: 'UP' });
    }

    // Ask Curve state
    this.askMarket = 'SOL 5M UP';
    this.askSharePrice = 54.7;
    this.askLandingNorm = 0.72;

    // Inventory Phase Portrait state
    this.phaseNetSide = 'UP';
    this.phaseNetValue = 205.74;
    this.phaseMaxResMkt = 'ETH 15M';
    this.phaseMaxResVal = 233.30;
    this.phasePoint = { size: 0.42, skew: 0.28 };
    this.phaseTrail = [];
    for (let i = 0; i < 36; i++) {
      const t = i / 35;
      this.phaseTrail.push({
        size: 0.08 + t * 0.36 + Math.sin(t * 7) * 0.03,
        skew: Math.sin(t * 5.2) * 0.25 + t * 0.22,
      });
    }

    // Active Torus Scan HUD
    this.torusScan = {
      mkt: 'ETH 15M',
      side: 'UP',
      fair: 0.48,
      ask: 0.43,
      edge: 5.5,
      signalId: 46244,
      cheapEdge: 2.9,
      countdown: 829,
      invUp: 120,
      invDn: 0,
      matched: 0,
    };

    const initTimeStr = this.formatClock();
    this.trades = [
      {
        uid: 1, type: 'buy-up', label: 'BUY UP', mkt: 'ETH 15M', id: '#46244',
        price: 0.43, shares: 79, notional: 33.97,
        note: 'UP < fair · ask 0.43 · first leg',
        meta: 'UP 79 / DN 0', time: initTimeStr, isNew: false,
      },
      {
        uid: 2, type: 'settled', label: 'SETTLED · DOWN WON', mkt: 'ETH 5M', id: '#46242',
        matchedText: 'MATCHED 411 SH = $411 · RESID 64 SH',
        pnl: 97.05,
        note: 'VWAP pairs $0.881 · matched gain +$49 · residual gain +$48',
        meta: 'SETTLED', time: initTimeStr, isNew: false,
      },
      {
        uid: 3, type: 'buy-down', label: 'BUY DOWN', mkt: 'BTC 15M', id: '#46240',
        price: 0.21, shares: 16, notional: 3.36,
        note: 'edge holds +2.8¢ · add to DOWN · series of fills',
        meta: 'UP 309 / DN 5456 · VWAP 0.977', time: initTimeStr, isNew: false,
      },
      {
        uid: 4, type: 'buy-up', label: 'BUY UP', mkt: 'ETH 5M', id: '#46242',
        price: 0.28, shares: 36, notional: 10.08,
        note: 'edge holds +2.3¢ · add to UP · series of fills',
        meta: 'UP 311 / DN 495 · VWAP 0.881', time: initTimeStr, isNew: false,
      },
      {
        uid: 5, type: 'buy-up', label: 'BUY UP', mkt: 'SOL 5M', id: '#46241',
        price: 0.32, shares: 14, notional: 4.48,
        note: 'edge holds +2.6¢ · add to UP · series of fills',
        meta: 'UP 275 / DN 495 · VWAP 0.882', time: initTimeStr, isNew: false,
      },
      {
        uid: 6, type: 'buy-down', label: 'BUY DOWN', mkt: 'SUI 15M', id: '#46239',
        price: 0.18, shares: 826, notional: 148.68,
        note: 'edge holds +2.5¢ · add to DOWN · series of fills',
        meta: 'UP 309 / DN 5440 · VWAP 0.977', time: initTimeStr, isNew: false,
      },
    ];
    this.tradeUidCounter = 10;

    // Initial placeholder candles until Binance klines resolve (typically <300ms)
    this.candles = [];
    this.orderbookLevels = [];

    // IV vs RV 4 assets (BTC, ETH, SOL, SUI) - replaced on bootstrap
    this.volAssets = ['BTC', 'ETH', 'SOL', 'SUI'].map((sym, idx) => {
      const iv = [];
      const rv = [];
      let a = 0.22 + idx * 0.04;
      let b = 0.18 + idx * 0.03;
      for (let i = 0; i < 40; i++) {
        a = clamp(a + Math.sin(i * 0.18 + idx) * 0.02, 0.05, 0.65);
        b = clamp(b + Math.cos(i * 0.14 + idx * 1.3) * 0.015, 0.04, 0.60);
        iv.push(a);
        rv.push(b);
      }
      return { sym, iv, rv, z: 0 };
    });

    // Edge Significance Data (simulated strategy backtest/telemetry)
    this.hedgeCurve = [];
    this.dirCurve = [];
    this.ddCurve = [];
    let hc = 0.2, dc = 0.15;
    for (let i = 0; i < 46; i++) {
      hc += rand(-0.04, 0.12);
      dc += rand(-0.14, 0.18);
      this.hedgeCurve.push(hc);
      this.dirCurve.push(dc);
      this.ddCurve.push(clamp(0.32 + i * 0.01 + Math.sin(i * 0.2) * 0.06, 0.2, 0.88));
    }

    this.cusumSeries = [];
    let cs = 0.4;
    for (let i = 0; i < 64; i++) {
      cs = Math.max(0.05, cs + rand(-0.65, 0.72));
      if (cs > 4.2) cs *= 0.45;
      this.cusumSeries.push(cs);
    }

    this.bootBins = [];
    for (let i = 0; i < 36; i++) {
      const x = -0.22 + (i / 35) * 0.94;
      const density = Math.exp(-Math.pow((x - 0.31) / 0.19, 2)) * (0.78 + rand(0, 0.32));
      this.bootBins.push({ x, h: density });
    }

    this.heatmapRows = ['BTC UP', 'BTC DN', 'ETH UP', 'ETH DN', 'SOL/SUI', 'RESID'];
    this.heatmap = this.heatmapRows.map(() =>
      Array.from({ length: 22 }, () => (Math.random() < 0.28 ? rand(0.55, 1.0) : rand(0.05, 0.48)))
    );

    this._accFast = 0;
    this._accTrade = 0;
    this._accHeatmap = 0;
    this._accSec = 0;

    this.onTradeAdded = null;
    this.onDiscreteTick = null;
    this.onMarketData = null;

    this._initLiveFeed();
  }

  _initLiveFeed() {
    this.feed = new LiveMarketFeed({
      onStatusChange: (status) => {
        this.feedStatus = status;
        if (this.onMarketData) this.onMarketData();
      },
      onBootstrap: ({ tickers, klinesByAsset, depth }) => {
        if (tickers) {
          for (const [asset, info] of Object.entries(tickers)) {
            if (this.livePrices[asset]) {
              this.livePrices[asset] = {
                price: info.price,
                change24h: info.change24h,
              };
            }
          }
          if (tickers.BTC?.price) {
            this.btcMark = tickers.BTC.price;
            if (!this.btcSpot) this.btcSpot = tickers.BTC.price;
          }
        }

        if (klinesByAsset?.BTC?.length) {
          this.candles = klinesByAsset.BTC;
          const last = this.candles[this.candles.length - 1];
          if (!this.btcMark) this.btcMark = last.c;
          if (!this.btcSpot) this.btcSpot = last.c;
          this._rebuildPriceBins(this.btcMark);
        }

        if (klinesByAsset) {
          this.volAssets = ['BTC', 'ETH', 'SOL', 'SUI'].map((sym, idx) => {
            const parsed = computeVolSeriesFromKlines(klinesByAsset[sym]);
            return parsed ? { sym, ...parsed } : this.volAssets[idx];
          });
          this._updateVolRegime();
        }

        if (depth) {
          this._applyDepth(depth);
        }

        this.lastLiveAt = this.feed.lastLiveAt;
        if (this.onMarketData) this.onMarketData();
      },
      onTrade: ({ asset, price, prevPrice, change24h }) => {
        if (this.livePrices[asset]) {
          this.livePrices[asset].price = price;
          if (Number.isFinite(change24h)) {
            this.livePrices[asset].change24h = change24h;
          }
        }
        this.liveMsgCount = this.feed.msgCount;
        this.lastLiveAt = this.feed.lastLiveAt;

        if (asset === 'BTC') {
          this.btcMark = price;
          if (!this.btcSpot) this.btcSpot = price;

          // Update BTC price bin occupancy on real trades
          this._recordBtcPriceOccupancy(price);

          // Record real price-change ticks in tickHistory
          const delta = price - prevPrice;
          if (Math.abs(delta) >= 0.01) {
            const nowPerf = performance.now();
            const dtSec = Math.max(0.01, (nowPerf - this._lastTickPerf) / 1000);
            this._lastTickPerf = nowPerf;
            this.tickHistory.unshift({
              elapsed: `${dtSec.toFixed(2)}s`,
              tick: delta > 0 ? 1 : -1,
              mark: price,
            });
            if (this.tickHistory.length > 7) this.tickHistory.pop();
          }
        }
      },
      onKline: (kline) => {
        if (!this.candles.length) {
          this.candles = [kline];
        } else {
          const last = this.candles[this.candles.length - 1];
          if (kline.t === last.t) {
            this.candles[this.candles.length - 1] = {
              t: kline.t,
              o: kline.o,
              h: kline.h,
              l: kline.l,
              c: kline.c,
              v: kline.v,
            };
          } else if (kline.t > last.t) {
            this.candles.push({
              t: kline.t,
              o: kline.o,
              h: kline.h,
              l: kline.l,
              c: kline.c,
              v: kline.v,
            });
            if (this.candles.length > 42) this.candles.shift();
            // Recompute BTC volatility on new 5M bar
            const btcVol = computeVolSeriesFromKlines(this.candles);
            if (btcVol && this.volAssets[0]) {
              this.volAssets[0] = { sym: 'BTC', ...btcVol };
              this._updateVolRegime();
            }
          }
        }
      },
      onDepth: (depth) => {
        this._applyDepth(depth);
      },
      onCrossSpot: ({ price, venue }) => {
        this.btcSpot = price;
        this.crossVenue = venue;
      },
    });

    this.feed.start();
  }

  _updateVolRegime() {
    const btcVol = this.volAssets[0];
    if (!btcVol || !btcVol.rv.length) return;
    const latestRv = btcVol.rv[btcVol.rv.length - 1];
    const latestIv = btcVol.iv[btcVol.iv.length - 1];
    if (latestRv >= 0.35 || latestIv >= 0.42) {
      this.volRegime = 'HIGH VOL';
    } else if (Math.abs(btcVol.z) >= 0.85) {
      this.volRegime = 'TREND';
    } else {
      this.volRegime = 'CHOP';
    }
  }

  _rebuildPriceBins(centerPrice) {
    if (!centerPrice) return;
    const bw = chooseBinWidth(this.candles);
    this.binWidth = bw;
    const centerSnap = Math.round(centerPrice / bw) * bw;
    const bins = [];
    for (let i = 3; i >= -4; i--) {
      const p = centerSnap + i * bw;
      // Seed initial weights gently around center so bars aren't empty before live ticks accrue
      const dist = Math.abs(i);
      bins.push({ price: p, occ: Math.max(4, 22 - dist * 4) });
    }
    const sum = bins.reduce((s, b) => s + b.occ, 0);
    bins.forEach((b) => { b.occ = (b.occ / sum) * 100; });
    this.priceBins = bins;
  }

  _recordBtcPriceOccupancy(price) {
    if (!this.priceBins.length) {
      this._rebuildPriceBins(price);
      return;
    }
    const topP = this.priceBins[0].price;
    const botP = this.priceBins[this.priceBins.length - 1].price;
    if (price > topP + this.binWidth || price < botP - this.binWidth) {
      this._rebuildPriceBins(price);
    }
    const activeBin = this.priceBins.reduce((best, b) =>
      Math.abs(b.price - price) < Math.abs(best.price - price) ? b : best
    );
    activeBin.occ = clamp(activeBin.occ + 1.4, 2, 48);
    const sumOcc = this.priceBins.reduce((s, b) => s + b.occ, 0);
    this.priceBins.forEach((b) => { b.occ = (b.occ / sumOcc) * 100; });
  }

  _applyDepth(depth) {
    const bids = (depth.bids || []).slice(0, 8).map(([p, q]) => [Number(p), Number(q)]);
    const asks = (depth.asks || []).slice(0, 8).map(([p, q]) => [Number(p), Number(q)]);
    if (!bids.length && !asks.length) return;

    // Pair top 4 asks (descending) + top 4 bids (descending) into 8 price-sorted depth rows
    const topAsks = asks.slice(0, 4).reverse(); // highest ask down to best ask
    const topBids = bids.slice(0, 4);           // best bid down to lower bid
    const rawRows = [
      ...topAsks.map(([price, askQty]) => ({ price, bidQty: 0, askQty })),
      ...topBids.map(([price, bidQty]) => ({ price, bidQty, askQty: 0 })),
    ];

    const maxQty = Math.max(
      0.01,
      ...rawRows.map((r) => Math.max(r.bidQty, r.askQty))
    );

    this.orderbookLevels = rawRows.map((r) => {
      const bid = clamp(r.bidQty / maxQty, 0.02, 0.98);
      const ask = clamp(r.askQty / maxQty, 0.02, 0.98);
      // Net imbalance in BTC (positive for bid depth, negative for ask depth)
      const netBtc = r.bidQty - r.askQty;
      return {
        price: r.price,
        bid,
        ask,
        delta: Number(netBtc.toFixed(2)),
      };
    });
  }

  step(dtRaw) {
    if (this.paused) return;
    const dt = Math.min(dtRaw, 0.1) * this.speed;
    this.elapsedSec += dt;
    this._accFast += dt;
    this._accTrade += dt;
    this._accHeatmap += dt;
    this._accSec += dt;

    // 1-second real KST countdown tick
    if (this._accSec >= 1.0) {
      this._accSec -= 1.0;
      this.torusScan.countdown = this.torusScan.countdown > 12 ? this.torusScan.countdown - 1 : 899;
    }

    // Fast UI/strategy tick (~6 Hz)
    if (this._accFast >= 0.16) {
      this._accFast = 0;
      this._tickStrategyState();
      if (this.onDiscreteTick) this.onDiscreteTick();
    }

    // Simulated strategy signal/fill stream (~1.1 - 1.6s)
    if (this._accTrade >= 1.15) {
      this._accTrade = rand(-0.25, 0.25);
      this._emitTrade();
    }

    // Heatmap shift (~1.45s)
    if (this._accHeatmap >= 1.45) {
      this._accHeatmap = 0;
      for (let r = 0; r < this.heatmap.length; r++) {
        this.heatmap[r].shift();
        const burst = Math.random() < 0.34 ? rand(0.62, 1.0) : rand(0.06, 0.42);
        this.heatmap[r].push(burst);
      }
    }
  }

  _tickStrategyState() {
    // Only use synthetic price fallback if external APIs are unreachable
    if (this.feedStatus === 'SIM FALLBACK' && this.btcMark > 0) {
      const move = Math.random() < 0.5 ? -1 : 1;
      this.btcMark = Math.max(1000, this.btcMark + move * 2);
      this.btcSpot = this.btcMark;
    }

    // Model-Book Opportunities wave modulated by real BTC 24h momentum if available
    const btcChange = this.livePrices.BTC?.change24h || 0;
    const bias = clamp(btcChange * 0.04, -0.3, 0.3);
    const prevW = this.modelWave[this.modelWave.length - 1];
    const nextW = clamp(
      prevW * 0.84 + Math.sin(this.elapsedSec * 1.4) * 0.24 + bias + gaussRand() * 0.19,
      -1.25,
      1.25
    );
    this.modelWave.shift();
    this.modelWave.push(nextW);
    this.modelMarkers.forEach((m) => { m.idx -= 1; });
    this.modelMarkers = this.modelMarkers.filter((m) => m.idx >= 2);
    if (nextW > 0.78 && Math.random() < 0.35) {
      this.modelMarkers.push({ idx: this.modelWave.length - 1, side: 'DOWN' });
    } else if (nextW < -0.74 && Math.random() < 0.35) {
      this.modelMarkers.push({ idx: this.modelWave.length - 1, side: 'UP' });
    }

    // Fair up & ask curve drift
    this.fairUpCents = Math.round(clamp(50 + btcChange * 3.2 + gaussRand() * 1.4, 24, 82));
    this.askSharePrice = Number(clamp(this.askSharePrice + gaussRand() * 0.35, 42.1, 67.8).toFixed(1));
    this.askLandingNorm = clamp(0.32 + (this.askSharePrice - 40) / 36, 0.28, 0.86);

    // Phase portrait animated evolution
    const phaseAngle = this.elapsedSec * 0.42;
    const targetSkew = Math.sin(phaseAngle) * 0.72 + Math.cos(phaseAngle * 1.7) * 0.18;
    const targetSize = clamp(0.35 + Math.abs(Math.sin(phaseAngle * 0.85)) * 0.56, 0.14, 0.94);
    this.phasePoint.skew += (targetSkew - this.phasePoint.skew) * 0.18;
    this.phasePoint.size += (targetSize - this.phasePoint.size) * 0.18;
    this.phaseTrail.push({ size: this.phasePoint.size, skew: this.phasePoint.skew });
    if (this.phaseTrail.length > 42) this.phaseTrail.shift();

    this.phaseNetSide = this.phasePoint.skew >= 0 ? 'UP' : 'DOWN';
    this.phaseNetValue = Number((Math.abs(this.phasePoint.skew) * this.phasePoint.size * 1680 + 42).toFixed(2));

    // Subtle CUSUM heartbeat
    if (Math.random() < 0.25) {
      const lastS = this.cusumSeries[this.cusumSeries.length - 1];
      let nextS = Math.max(0.08, lastS + rand(-0.42, 0.45));
      if (nextS > 4.35) nextS = rand(0.35, 1.1);
      this.cusumSeries.shift();
      this.cusumSeries.push(nextS);
    }
  }

  _emitTrade() {
    const mktObj = MARKETS[Math.floor(Math.random() * MARKETS.length)];
    const roll = Math.random();
    const tStr = this.formatClock();
    const liveSpot = this.livePrices[mktObj.asset]?.price;
    const spotRef = liveSpot
      ? `spot $${liveSpot >= 100 ? liveSpot.toLocaleString('en-US', { maximumFractionDigits: 1 }) : liveSpot.toFixed(3)}`
      : null;

    let trade;
    if (roll < 0.24) {
      const wonSide = Math.random() < 0.61 ? 'UP' : 'DOWN';
      const pnlDelta = Number(rand(8.4, 34.8).toFixed(2));
      this.allTimePnl = Number((this.allTimePnl + pnlDelta).toFixed(2));
      this.sessionPnl += pnlDelta;
      if (this.sessionPnl > this.sessionPeak) this.sessionPeak = this.sessionPnl;
      this.marketsCount += 1;

      this.excursionCurve.shift();
      this.excursionCurve.push(this.sessionPnl);
      this.excursionBars.shift();
      this.excursionBars.push(Math.min(20, pnlDelta * 0.55));

      const lh = this.hedgeCurve[this.hedgeCurve.length - 1];
      const ld = this.dirCurve[this.dirCurve.length - 1];
      this.hedgeCurve.shift();
      this.dirCurve.shift();
      this.hedgeCurve.push(lh + rand(0.01, 0.11));
      this.dirCurve.push(ld + rand(-0.08, 0.15));

      const matchedSh = Math.round(rand(180, 520));
      const residSh = Math.round(rand(22, 96));
      trade = {
        uid: ++this.tradeUidCounter,
        type: 'settled',
        label: `SETTLED · ${wonSide} WON`,
        mkt: mktObj.sym,
        id: `#${this.tradeIdSeq - Math.floor(rand(1, 4))}`,
        matchedText: `MATCHED ${matchedSh} SH = $${matchedSh} · RESID ${residSh} SH`,
        pnl: pnlDelta,
        note: `VWAP pairs $0.${Math.floor(rand(865, 912))} · matched +$${Math.round(pnlDelta * 0.55)} · resid +$${Math.round(pnlDelta * 0.45)}`,
        meta: 'SIM SETTLED',
        time: tStr,
        isNew: true,
      };
    } else {
      const isUp = roll < 0.63;
      const price = Number(rand(0.18, 0.62).toFixed(2));
      const shares = Math.round(rand(14, 320));
      const notional = Number((price * shares).toFixed(2));
      const edgeCents = Number(rand(1.8, 5.8).toFixed(1));
      const idNum = ++this.tradeIdSeq;

      const mtm = Number(rand(1.15, 7.85).toFixed(2));
      this.allTimePnl = Number((this.allTimePnl + mtm).toFixed(2));

      this.sideRatio = Number(clamp(this.sideRatio + rand(-0.18, 0.18), 34.1, 39.2).toFixed(2));
      this.directional = Number((100 - this.sideRatio).toFixed(2));
      this.tradesPerHr = Number(clamp(this.tradesPerHr + rand(-0.3, 0.3), 80.5, 88.5).toFixed(1));

      this.torusScan = {
        mkt: mktObj.sym,
        side: isUp ? 'UP' : 'DOWN',
        fair: Number(clamp(price + edgeCents / 100, 0.22, 0.89).toFixed(2)),
        ask: price,
        edge: edgeCents,
        signalId: idNum,
        cheapEdge: Number(rand(1.6, 4.9).toFixed(1)),
        countdown: this.torusScan.countdown,
        invUp: isUp ? shares + Math.round(rand(40, 180)) : Math.round(rand(30, 120)),
        invDn: isUp ? Math.round(rand(0, 90)) : shares + Math.round(rand(40, 180)),
        matched: Math.round(rand(0, 88)),
      };

      if (Math.random() < 0.45) {
        this.askMarket = `${mktObj.sym} ${isUp ? 'UP' : 'DOWN'}`;
      }

      const upSh = Math.round(rand(80, 420));
      const dnSh = Math.round(rand(40, 980));
      const baseNote = isUp
        ? EDGE_NOTES_UP[Math.floor(Math.random() * EDGE_NOTES_UP.length)]
        : EDGE_NOTES_DOWN[Math.floor(Math.random() * EDGE_NOTES_DOWN.length)];

      trade = {
        uid: ++this.tradeUidCounter,
        type: isUp ? 'buy-up' : 'buy-down',
        label: isUp ? 'BUY UP' : 'BUY DOWN',
        mkt: mktObj.sym,
        id: `#${idNum}`,
        price,
        shares,
        notional,
        note: spotRef ? `${baseNote} (${spotRef})` : baseNote,
        meta: `UP ${upSh} / DN ${dnSh} · SIM`,
        time: tStr,
        isNew: true,
      };
    }

    this.trades.forEach((t) => { t.isNew = false; });
    this.trades.unshift(trade);
    if (this.trades.length > 6) this.trades.pop();

    if (this.onTradeAdded) this.onTradeAdded(trade);
  }

  formatClock(date = new Date()) {
    return `${KST_TIME_FMT.format(date)} KST`;
  }

  formatSessionDate(date = new Date()) {
    return KST_DATE_FMT.format(date).toUpperCase();
  }
}
