// Synchronized HFT Polymarket quantitative simulation engine

const MARKETS = [
  { sym: 'ETH 15M', asset: 'ETH', basePrice: 3142, tf: '15M' },
  { sym: 'BTC 15M', asset: 'BTC', basePrice: 60668, tf: '15M' },
  { sym: 'ETH 5M', asset: 'ETH', basePrice: 3142, tf: '5M' },
  { sym: 'SOL 5M', asset: 'SOL', basePrice: 184.2, tf: '5M' },
  { sym: 'BTC 5M', asset: 'BTC', basePrice: 60668, tf: '5M' },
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

export class QuantEngine {
  constructor() {
    this.paused = false;
    this.speed = 1;
    this.elapsedSec = 0;
    this.clockSec = 13 * 3600 + 8 * 60 + 14; // 13:08:14 EET
    this.tradeIdSeq = 46248;

    // Core KPI state (matching video baseline)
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

    // BTC price & profile
    this.btcMark = 60668;
    this.btcSpot = 60695;
    this.priceBins = [
      { price: 60728, occ: 10.6 },
      { price: 60718, occ: 23.2 },
      { price: 60707, occ: 7.1 },
      { price: 60698, occ: 8.8 },
      { price: 60692, occ: 9.2 },
      { price: 60688, occ: 7.8 },
      { price: 60678, occ: 13.8 },
      { price: 60667, occ: 19.5 },
    ];
    this.tickHistory = [
      { elapsed: '00:05.13', tick: -1, mark: 60668 },
      { elapsed: '00:04.88', tick: -1, mark: 60670 },
      { elapsed: '00:03.93', tick: -1, mark: 60671 },
      { elapsed: '00:02.99', tick: -1, mark: 60672 },
      { elapsed: '00:02.18', tick: -1, mark: 60673 },
      { elapsed: '00:01.21', tick: -1, mark: 60674 },
      { elapsed: '00:00.28', tick: +1, mark: 60675 },
    ];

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
    this.modelMarkers = []; // { idx, side: 'UP'|'DOWN' }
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
    this.phasePoint = { size: 0.42, skew: 0.28 }; // size 0..1, skew -1..+1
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

    // Live Trades initial rows (matching video look)
    this.trades = [
      {
        uid: 1, type: 'buy-up', label: 'BUY UP', mkt: 'ETH 15M', id: '#46244',
        price: 0.43, shares: 79, notional: 33.97,
        note: 'UP < fair · ask 0.43 · first leg',
        meta: 'UP 79 / DN 0', time: '13:08:14 UTC', isNew: false,
      },
      {
        uid: 2, type: 'settled', label: 'SETTLED · DOWN WON', mkt: 'ETH 5M', id: '#46242',
        matchedText: 'MATCHED 411 SH = $411 · RESID 64 SH',
        pnl: 97.05,
        note: 'VWAP pairs $0.881 · matched gain +$49 · residual gain +$48',
        meta: 'SETTLED', time: '13:08:09 UTC', isNew: false,
      },
      {
        uid: 3, type: 'buy-down', label: 'BUY DOWN', mkt: 'BTC 15M', id: '#46240',
        price: 0.21, shares: 16, notional: 3.36,
        note: 'edge holds +2.8¢ · add to DOWN · series of fills',
        meta: 'UP 309 / DN 5456 · VWAP 0.977', time: '13:08:05 UTC', isNew: false,
      },
      {
        uid: 4, type: 'buy-up', label: 'BUY UP', mkt: 'ETH 5M', id: '#46242',
        price: 0.28, shares: 36, notional: 10.08,
        note: 'edge holds +2.3¢ · add to UP · series of fills',
        meta: 'UP 311 / DN 495 · VWAP 0.881', time: '13:08:01 UTC', isNew: false,
      },
      {
        uid: 5, type: 'buy-up', label: 'BUY UP', mkt: 'ETH 5M', id: '#46242',
        price: 0.32, shares: 14, notional: 4.48,
        note: 'edge holds +2.6¢ · add to UP · series of fills',
        meta: 'UP 275 / DN 495 · VWAP 0.882', time: '13:07:56 UTC', isNew: false,
      },
      {
        uid: 6, type: 'buy-down', label: 'BUY DOWN', mkt: 'BTC 15M', id: '#46240',
        price: 0.18, shares: 826, notional: 148.68,
        note: 'edge holds +2.5¢ · add to DOWN · series of fills',
        meta: 'UP 309 / DN 5440 · VWAP 0.977', time: '13:07:50 UTC', isNew: false,
      },
    ];
    this.tradeUidCounter = 10;

    // BTC/USD 5M Candlesticks
    this.candles = [];
    let p = 60635;
    for (let i = 0; i < 42; i++) {
      const o = p;
      const delta = gaussRand() * 14 + (i > 16 && i < 24 ? 7 : -0.8);
      const c = clamp(o + delta, 60580, 60760);
      const h = Math.max(o, c) + rand(3, 18);
      const l = Math.min(o, c) - rand(3, 16);
      const v = rand(18, 95) * (Math.abs(c - o) > 15 ? 1.8 : 1.0);
      this.candles.push({ o, h, l, c, v });
      p = c;
    }
    this.candles[this.candles.length - 1].c = this.btcMark;

    // Orderbook horizontal bars (10 levels)
    this.orderbookLevels = [
      { price: 60725, bid: 0.22, ask: 0.12, delta: +48 },
      { price: 60715, bid: 0.72, ask: 0.18, delta: +194 },
      { price: 60705, bid: 0.92, ask: 0.26, delta: +281 },
      { price: 60695, bid: 0.34, ask: 0.54, delta: -62 },
      { price: 60685, bid: 0.41, ask: 0.22, delta: +89 },
      { price: 60675, bid: 0.19, ask: 0.38, delta: -55 },
      { price: 60665, bid: 0.28, ask: 0.16, delta: +41 },
      { price: 60655, bid: 0.12, ask: 0.08, delta: +17 },
    ];

    // IV vs RV 4 assets (BTC, ETH, SOL, SUI)
    this.volAssets = ['BTC', 'ETH', 'SOL', 'SUI'].map((sym, idx) => {
      const iv = [];
      const rv = [];
      let a = 0.22 + idx * 0.04;
      let b = 0.18 + idx * 0.03;
      for (let i = 0; i < 90; i++) {
        a = clamp(a + Math.sin(i * 0.12 + idx) * 0.025 + gaussRand() * 0.015, 0.05, 0.55);
        b = clamp(b + Math.cos(i * 0.09 + idx * 1.3) * 0.02 + gaussRand() * 0.012, 0.05, 0.52);
        iv.push(a);
        rv.push(b);
      }
      return { sym, iv, rv, z: rand(-1.2, 1.4) };
    });

    // Edge Significance Data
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

    // Bootstrap histogram bins (36 bins from -0.25 to +0.75)
    this.bootBins = [];
    for (let i = 0; i < 36; i++) {
      const x = -0.22 + (i / 35) * 0.94;
      const density = Math.exp(-Math.pow((x - 0.31) / 0.19, 2)) * (0.78 + rand(0, 0.32));
      this.bootBins.push({ x, h: density });
    }

    // Fill Arrival Heatmap (6 rows x 22 cols)
    this.heatmapRows = ['BTC UP', 'BTC DN', 'ETH UP', 'ETH DN', 'MATCH', 'RESID'];
    this.heatmap = this.heatmapRows.map(() =>
      Array.from({ length: 22 }, () => Math.random() < 0.28 ? rand(0.55, 1.0) : rand(0.05, 0.48))
    );

    // Sub-timers for discrete events
    this._accFast = 0;
    this._accTrade = 0;
    this._accHeatmap = 0;
    this._accSec = 0;

    // Event hooks
    this.onTradeAdded = null;
    this.onDiscreteTick = null;
  }

  step(dtRaw) {
    if (this.paused) return;
    const dt = Math.min(dtRaw, 0.1) * this.speed;
    this.elapsedSec += dt;
    this._accFast += dt;
    this._accTrade += dt;
    this._accHeatmap += dt;
    this._accSec += dt;

    // 1-second clock & countdown tick
    if (this._accSec >= 1.0) {
      this._accSec -= 1.0;
      this.clockSec = (this.clockSec + 1) % 86400;
      this.torusScan.countdown = this.torusScan.countdown > 12 ? this.torusScan.countdown - 1 : 899;
    }

    // Fast market microstructure tick (~6 Hz)
    if (this._accFast >= 0.16) {
      this._accFast = 0;
      this._tickMicrostructure();
      if (this.onDiscreteTick) this.onDiscreteTick();
    }

    // Trade arrival tick (~1.1 - 1.6s)
    if (this._accTrade >= 1.15) {
      this._accTrade = rand(-0.25, 0.25);
      this._emitTrade();
    }

    // Heatmap shift (~1.4s)
    if (this._accHeatmap >= 1.45) {
      this._accHeatmap = 0;
      for (let r = 0; r < this.heatmap.length; r++) {
        this.heatmap[r].shift();
        const burst = Math.random() < 0.34 ? rand(0.62, 1.0) : rand(0.06, 0.42);
        this.heatmap[r].push(burst);
      }
    }
  }

  _tickMicrostructure() {
    // BTC mark jitter
    const move = Math.random() < 0.5 ? -1 : 1;
    const stepSize = Math.random() < 0.72 ? 1 : 2;
    this.btcMark = clamp(this.btcMark + move * stepSize, 60610, 60740);
    this.btcSpot = this.btcMark + Math.round(24 + Math.sin(this.elapsedSec * 0.4) * 5);

    // Update last candle
    const lastC = this.candles[this.candles.length - 1];
    lastC.c = this.btcMark;
    lastC.h = Math.max(lastC.h, this.btcMark + rand(0, 3));
    lastC.l = Math.min(lastC.l, this.btcMark - rand(0, 3));
    lastC.v = Math.min(160, lastC.v + rand(0.5, 2.2));
    if (Math.random() < 0.045) {
      this.candles.shift();
      this.candles.push({ o: this.btcMark, h: this.btcMark + 3, l: this.btcMark - 3, c: this.btcMark, v: 12 });
    }

    // Update tick table
    const mm = String(Math.floor((this.elapsedSec % 3600) / 60)).padStart(2, '0');
    const ss = (this.elapsedSec % 60).toFixed(2).padStart(5, '0');
    this.tickHistory.unshift({
      elapsed: `${mm}:${ss}`,
      tick: move,
      mark: this.btcMark,
    });
    if (this.tickHistory.length > 7) this.tickHistory.pop();

    // Update price bin occupancy slightly
    const activeBin = this.priceBins.reduce((best, b) =>
      Math.abs(b.price - this.btcMark) < Math.abs(best.price - this.btcMark) ? b : best
    );
    activeBin.occ = clamp(activeBin.occ + 0.3, 4, 34);
    const sumOcc = this.priceBins.reduce((s, b) => s + b.occ, 0);
    this.priceBins.forEach(b => { b.occ = (b.occ / sumOcc) * 100; });

    // Model-Book Opportunities wave shift
    const prevW = this.modelWave[this.modelWave.length - 1];
    const nextW = clamp(
      prevW * 0.84 + Math.sin(this.elapsedSec * 1.4) * 0.25 + gaussRand() * 0.21,
      -1.25,
      1.25
    );
    this.modelWave.shift();
    this.modelWave.push(nextW);
    this.modelMarkers.forEach(m => { m.idx -= 1; });
    this.modelMarkers = this.modelMarkers.filter(m => m.idx >= 2);
    if (nextW > 0.78 && Math.random() < 0.35) {
      this.modelMarkers.push({ idx: this.modelWave.length - 1, side: 'DOWN' });
    } else if (nextW < -0.74 && Math.random() < 0.35) {
      this.modelMarkers.push({ idx: this.modelWave.length - 1, side: 'UP' });
    }

    // Fair up & side ratio gentle drift
    this.fairUpCents = Math.round(clamp(this.fairUpCents + gaussRand() * 0.9, 28, 79));
    this.askSharePrice = Number(clamp(this.askSharePrice + gaussRand() * 0.35, 42.1, 67.8).toFixed(1));
    this.askLandingNorm = clamp(0.32 + (this.askSharePrice - 40) / 36, 0.28, 0.86);

    // Phase portrait animated evolution (switches smoothly between UP and DOWN like in video!)
    const phaseAngle = this.elapsedSec * 0.42;
    const targetSkew = Math.sin(phaseAngle) * 0.72 + Math.cos(phaseAngle * 1.7) * 0.18;
    const targetSize = clamp(0.35 + Math.abs(Math.sin(phaseAngle * 0.85)) * 0.56, 0.14, 0.94);
    this.phasePoint.skew += (targetSkew - this.phasePoint.skew) * 0.18;
    this.phasePoint.size += (targetSize - this.phasePoint.size) * 0.18;
    this.phaseTrail.push({ size: this.phasePoint.size, skew: this.phasePoint.skew });
    if (this.phaseTrail.length > 42) this.phaseTrail.shift();

    this.phaseNetSide = this.phasePoint.skew >= 0 ? 'UP' : 'DOWN';
    this.phaseNetValue = Number((Math.abs(this.phasePoint.skew) * this.phasePoint.size * 1680 + 42).toFixed(2));

    // Orderbook jitter
    for (const lv of this.orderbookLevels) {
      lv.bid = clamp(lv.bid + gaussRand() * 0.04, 0.05, 0.98);
      lv.ask = clamp(lv.ask + gaussRand() * 0.035, 0.04, 0.88);
      lv.delta = Math.round((lv.bid - lv.ask) * 340);
    }

    // IV vs RV drift
    for (const va of this.volAssets) {
      const li = va.iv[va.iv.length - 1];
      const lr = va.rv[va.rv.length - 1];
      va.iv.shift();
      va.rv.shift();
      va.iv.push(clamp(li + gaussRand() * 0.014, 0.06, 0.56));
      va.rv.push(clamp(lr + gaussRand() * 0.011, 0.05, 0.52));
      va.z = clamp((va.iv[va.iv.length - 1] - va.rv[va.rv.length - 1]) * 8.5, -2.5, 2.5);
    }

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
    const tStr = this.formatClock().replace(' EET', ' UTC');
    let trade;

    if (roll < 0.24) {
      // SETTLED trade — boosts ALL-TIME PNL!
      const wonSide = Math.random() < 0.54 ? 'UP' : 'DOWN';
      const pnlDelta = Number(rand(8.4, 34.8).toFixed(2));
      this.allTimePnl = Number((this.allTimePnl + pnlDelta).toFixed(2));
      this.sessionPnl += pnlDelta;
      if (this.sessionPnl > this.sessionPeak) this.sessionPeak = this.sessionPnl;
      this.marketsCount += 1;

      this.excursionCurve.shift();
      this.excursionCurve.push(this.sessionPnl);
      this.excursionBars.shift();
      this.excursionBars.push(Math.min(20, pnlDelta * 0.55));

      // Update Hedge vs Directional curve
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
        note: `VWAP pairs $0.${Math.floor(rand(865, 912))} · matched gain +$${Math.round(pnlDelta * 0.55)} · residual gain +$${Math.round(pnlDelta * 0.45)}`,
        meta: 'SETTLED',
        time: tStr,
        isNew: true,
      };
    } else {
      // BUY UP or BUY DOWN
      const isUp = roll < 0.63;
      const price = Number(rand(0.18, 0.62).toFixed(2));
      const shares = Math.round(rand(14, 320));
      const notional = Number((price * shares).toFixed(2));
      const edgeCents = Number(rand(1.8, 5.8).toFixed(1));
      const idNum = ++this.tradeIdSeq;

      // Small live mark-to-market bump on PnL for fluid counter movement like video
      const mtm = Number(rand(1.15, 7.85).toFixed(2));
      this.allTimePnl = Number((this.allTimePnl + mtm).toFixed(2));

      this.sideRatio = Number(clamp(this.sideRatio + rand(-0.18, 0.18), 34.1, 39.2).toFixed(2));
      this.directional = Number((100 - this.sideRatio).toFixed(2));
      this.tradesPerHr = Number(clamp(this.tradesPerHr + rand(-0.3, 0.3), 80.5, 88.5).toFixed(1));

      // Update Torus HUD with latest active signal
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

      // Update Ask Curve market occasionally
      if (Math.random() < 0.45) {
        this.askMarket = `${mktObj.sym} ${isUp ? 'UP' : 'DOWN'}`;
      }

      const upSh = Math.round(rand(80, 420));
      const dnSh = Math.round(rand(40, 980));
      trade = {
        uid: ++this.tradeUidCounter,
        type: isUp ? 'buy-up' : 'buy-down',
        label: isUp ? 'BUY UP' : 'BUY DOWN',
        mkt: mktObj.sym,
        id: `#${idNum}`,
        price,
        shares,
        notional,
        note: isUp
          ? EDGE_NOTES_UP[Math.floor(Math.random() * EDGE_NOTES_UP.length)]
          : EDGE_NOTES_DOWN[Math.floor(Math.random() * EDGE_NOTES_DOWN.length)],
        meta: `UP ${upSh} / DN ${dnSh} · VWAP 0.${Math.floor(rand(871, 978))}`,
        time: tStr,
        isNew: true,
      };
    }

    this.trades.forEach(t => { t.isNew = false; });
    this.trades.unshift(trade);
    if (this.trades.length > 6) this.trades.pop();

    if (this.onTradeAdded) this.onTradeAdded(trade);
  }

  formatClock() {
    const h = String(Math.floor(this.clockSec / 3600) % 24).padStart(2, '0');
    const m = String(Math.floor((this.clockSec % 3600) / 60)).padStart(2, '0');
    const s = String(this.clockSec % 60).padStart(2, '0');
    return `${h}:${m}:${s} EET`;
  }
}
