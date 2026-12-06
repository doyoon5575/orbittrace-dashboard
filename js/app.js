import { QuantEngine } from './engine.js';
import { NeuralTorusRenderer } from './torus.js';
import { ChartsSuite } from './charts.js';

const eng = new QuantEngine();
const charts = new ChartsSuite();
const torus = new NeuralTorusRenderer(
  document.getElementById('cv-torus'),
  document.getElementById('synaptic-svg'),
  document.getElementById('torus-stage'),
  document.getElementById('trades-list'),
  document.getElementById('row-mid')
);

// DOM Element Refs
const el = {
  hdrSession: document.getElementById('hdr-session'),
  hdrFeedStatus: document.getElementById('hdr-feed-status'),
  hdrBtcMark: document.getElementById('hdr-btc-mark'),
  hdrSideRatio: document.getElementById('hdr-side-ratio'),
  hdrFairUp: document.getElementById('hdr-fair-up'),
  hdrDirectional: document.getElementById('hdr-directional'),
  hdrClock: document.getElementById('hdr-clock'),
  hdrWrBadge: document.getElementById('hdr-winrate-badge'),
  btnPause: document.getElementById('btn-pause'),
  btnSpeed: document.getElementById('btn-speed'),

  topTicker: document.getElementById('top-ticker-track'),
  botStatus: document.getElementById('bottom-status-track'),

  walletPnl: document.getElementById('wallet-pnl'),
  walletAvg: document.getElementById('wallet-avg'),
  walletMed: document.getElementById('wallet-med'),
  walletTph: document.getElementById('wallet-tph'),
  walletWr: document.getElementById('wallet-wr'),
  walletSideRatio: document.getElementById('wallet-side-ratio'),
  excPeak: document.getElementById('exc-peak'),
  excTrough: document.getElementById('exc-trough'),
  excDelta: document.getElementById('exc-delta'),

  mbSide: document.getElementById('mb-side'),
  mbDir: document.getElementById('mb-dir'),
  mbWr: document.getElementById('mb-wr'),
  mbRate: document.getElementById('mb-rate'),

  askSym: document.getElementById('ask-sym'),
  askPrice: document.getElementById('ask-price'),
  askHeaderTag: document.getElementById('ask-header-tag'),
  askFooter: document.getElementById('ask-footer'),

  phaseNetVal: document.getElementById('phase-net-val'),
  phaseMaxRes: document.getElementById('phase-max-res'),
  phaseDirRem: document.getElementById('phase-dir-rem'),
  phaseSide: document.getElementById('phase-side'),
  phaseCheap: document.getElementById('phase-cheap'),

  torusSpin: document.getElementById('torus-spin-readout'),
  torusCallout: document.getElementById('torus-callout'),
  tbhLine1: document.getElementById('tbh-line1'),
  tbhLine2: document.getElementById('tbh-line2'),

  tradesList: document.getElementById('trades-list'),
  candleOhlc: document.getElementById('candle-ohlc'),
  quantRegime: document.getElementById('quant-regime'),

  statMarkets: document.getElementById('stat-markets'),
  statWr: document.getElementById('stat-wr'),
  statCusumS: document.getElementById('stat-cusum-s'),

  profBtcMark: document.getElementById('prof-btc-mark'),
  profSpotLabel: document.getElementById('prof-spot-label'),
  profSpotIdx: document.getElementById('prof-spot-idx'),
  profBinWidth: document.getElementById('prof-bin-width'),
  profBasis: document.getElementById('prof-basis'),
  occupancyBars: document.getElementById('occupancy-bars'),
  tickTableBody: document.getElementById('tick-table-body'),

  fillHeatmap: document.getElementById('fill-heatmap'),
  fillPerMin: document.getElementById('fill-per-min'),
  fillPerHr: document.getElementById('fill-per-hr'),
  fDirRem: document.getElementById('f-dir-rem'),
  fWinRate: document.getElementById('f-win-rate'),
};

function fmtMoney(v) {
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtSpot(asset, price) {
  if (!price) return '--';
  if (asset === 'BTC') return '$' + Math.round(price).toLocaleString('en-US');
  if (asset === 'ETH') return '$' + price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (asset === 'SOL') return '$' + price.toFixed(2);
  return '$' + price.toFixed(4);
}

function initTickers() {
  const topBlock = `
    <span data-tk-asset="BTC">BTC $-- (--)</span> <span class="tk-sep">·</span>
    <span data-tk-asset="ETH">ETH $-- (--)</span> <span class="tk-sep">·</span>
    <span data-tk-asset="SOL">SOL $-- (--)</span> <span class="tk-sep">·</span>
    <span data-tk-asset="SUI">SUI $-- (--)</span> <span class="tk-sep">·</span>
    <span class="tk-amber">BINANCE SPOT + OKX CROSS-VENUE FEED</span> <span class="tk-sep">·</span>
    <span class="tk-red">SIGNAL FLIPPED (SIM BOT)</span> <span class="tk-sep">·</span>
    <span>KST (UTC+9) REALTIME CLOCK</span> <span class="tk-sep">·</span>
    <span class="tk-hot">FAIR P CROSSES ASK +3.4¢ (SIM)</span>
  `;
  el.topTicker.innerHTML = `${topBlock} <span class="tk-sep">·</span> ${topBlock}`;

  const botItems = [
    `<strong>dykspe_bot</strong> · SIM PnL <span class="st-green">+${fmtMoney(eng.allTimePnl)}</span>`,
    `WIN RATE <span class="st-green">${eng.winRate.toFixed(1)}%</span>`,
    'BTC / ETH / SOL / SUI · LIVE BINANCE + OKX SPOT FEED',
    'KST (ASIA/SEOUL UTC+9) REALTIME SESSION',
    'STRATEGY SIGNALS: SIMULATED PAPER MODEL · REAL MARKET CHARTS',
  ];
  const botHtml = botItems.join(' <span>·</span> ');
  el.botStatus.innerHTML = `${botHtml} <span>·</span> ${botHtml}`;
}

function updateLiveTickerNodes() {
  for (const asset of ['BTC', 'ETH', 'SOL', 'SUI']) {
    const info = eng.livePrices[asset];
    if (!info || !info.price) continue;
    const ch = info.change24h || 0;
    const sign = ch >= 0 ? '+' : '';
    const txt = `${asset} ${fmtSpot(asset, info.price)} (${sign}${ch.toFixed(2)}%)`;
    const cls = ch >= 0 ? 'tk-hot' : 'tk-red';
    el.topTicker.querySelectorAll(`[data-tk-asset="${asset}"]`).forEach((node) => {
      node.textContent = txt;
      node.className = cls;
    });
  }
}

function renderTrades() {
  const html = eng.trades.map((t) => {
    const flash = t.isNew ? ' flash-in' : '';
    if (t.type === 'settled') {
      return `
        <div class="trade-card settled${flash}">
          <div class="tc-row-top">
            <div class="tc-left-group">
              <span class="trade-pill settled">${t.label}</span>
              <span class="tc-mkt">${t.mkt}</span>
              <span class="tc-id">${t.id}</span>
              <span class="tc-numbers dim">${t.matchedText}</span>
            </div>
            <span class="tc-pnl-badge">+$${t.pnl.toFixed(2)}</span>
          </div>
          <div class="tc-row-bot">
            <span>${t.note}</span>
            <span>${t.time}</span>
          </div>
        </div>
      `;
    }
    const pillClass = t.type === 'buy-up' ? 'up' : 'down';
    return `
      <div class="trade-card ${t.type}${flash}">
        <div class="tc-row-top">
          <div class="tc-left-group">
            <span class="trade-pill ${pillClass}">${t.label}</span>
            <span class="tc-mkt">${t.mkt}</span>
            <span class="tc-id">${t.id}</span>
          </div>
          <div class="tc-left-group">
            <span class="tc-numbers">@ ${t.price.toFixed(2)} · ${t.shares} SH · $${t.notional.toFixed(2)}</span>
            <span class="tc-side-tag">${t.type === 'buy-up' ? 'UP' : 'DN'}</span>
          </div>
        </div>
        <div class="tc-row-bot">
          <span>${t.note}</span>
          <span>${t.meta} &nbsp; ${t.time}</span>
        </div>
      </div>
    `;
  }).join('');
  el.tradesList.innerHTML = html;
}

function renderBtcProfile() {
  el.profBtcMark.textContent = eng.btcMark
    ? `$${Math.round(eng.btcMark).toLocaleString('en-US')}`
    : '$--';
  el.profSpotLabel.textContent = `SPOT INDEX (${eng.crossVenue})`;
  el.profSpotIdx.textContent = eng.btcSpot
    ? `$${Math.round(eng.btcSpot).toLocaleString('en-US')}`
    : '$--';
  el.profBinWidth.textContent = `BIN WIDTH $${eng.binWidth}`;

  if (eng.btcMark && eng.btcSpot) {
    const basis = eng.btcMark - eng.btcSpot;
    el.profBasis.textContent = `MARK - SPOT ${basis >= 0 ? '+' : '-'}$${Math.abs(basis).toFixed(2)}`;
  }

  const maxOcc = Math.max(...eng.priceBins.map((b) => b.occ), 1);
  el.occupancyBars.innerHTML = eng.priceBins.map((b) => {
    const pctW = Math.round((b.occ / maxOcc) * 100);
    return `
      <div class="occ-row">
        <span class="occ-price">${b.price.toLocaleString('en-US')}</span>
        <div class="occ-track"><div class="occ-fill" style="width:${pctW}%"></div></div>
        <span class="occ-pct">${b.occ.toFixed(1)}%</span>
      </div>
    `;
  }).join('');

  el.tickTableBody.innerHTML = eng.tickHistory.length
    ? eng.tickHistory.map((t) => `
        <div class="tick-row">
          <span>${t.elapsed}</span>
          <span class="${t.tick > 0 ? 'green' : 'red'}">${t.tick > 0 ? '+1' : '-1'}</span>
          <span>$${t.mark.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
        </div>
      `).join('')
    : '<div class="tick-row"><span>--</span><span>--</span><span>WAITING LIVE TICKS</span></div>';
}

function heatColor(v) {
  if (v > 0.85) return '#fff1c9';
  if (v > 0.68) return '#f5b856';
  if (v > 0.50) return '#b98249';
  if (v > 0.34) return '#675866';
  if (v > 0.18) return '#393d54';
  return '#1b1f33';
}

function renderHeatmap() {
  el.fillHeatmap.innerHTML = eng.heatmapRows.map((label, r) => {
    const cells = eng.heatmap[r].map((v) =>
      `<div class="hm-cell" style="background:${heatColor(v)}"></div>`
    ).join('');
    return `
      <div class="hm-row">
        <span class="hm-row-label">${label}</span>
        <div class="hm-cells">${cells}</div>
      </div>
    `;
  }).join('');
}

function syncClockAndFeedStatus() {
  const now = new Date();
  el.hdrSession.textContent = eng.formatSessionDate(now);
  el.hdrClock.textContent = eng.formatClock(now);

  el.hdrFeedStatus.textContent = eng.feedStatus;
  if (eng.feedStatus === 'LIVE WS' || eng.feedStatus === 'LIVE REST') {
    el.hdrFeedStatus.className = 'pill-feed is-live';
  } else if (eng.feedStatus === 'SIM FALLBACK') {
    el.hdrFeedStatus.className = 'pill-feed is-fallback';
  } else {
    el.hdrFeedStatus.className = 'pill-feed';
  }
}

function syncHudMetrics() {
  syncClockAndFeedStatus();
  updateLiveTickerNodes();

  // Header
  el.hdrBtcMark.textContent = eng.btcMark
    ? `$${Math.round(eng.btcMark).toLocaleString('en-US')}`
    : '$--';
  el.hdrSideRatio.textContent = `${eng.sideRatio.toFixed(2)}%`;
  el.hdrFairUp.textContent = `${eng.fairUpCents}¢`;
  el.hdrDirectional.textContent = `${eng.directional.toFixed(2)}%`;
  el.hdrWrBadge.textContent = `${eng.winRate.toFixed(1)}%`;

  // Wallet (Simulated Bot)
  el.walletPnl.textContent = `+${fmtMoney(eng.allTimePnl)}`;
  el.walletTph.textContent = eng.tradesPerHr.toFixed(1);
  el.walletWr.textContent = `${eng.winRate.toFixed(1)}%`;
  el.walletSideRatio.textContent = `${eng.sideRatio.toFixed(2)}%`;
  el.excPeak.textContent = `+${fmtMoney(eng.sessionPeak)}`;
  el.excDelta.textContent = `+$${(eng.sessionPnl * 0.17).toFixed(2)}`;

  // Model-Book Sidebar
  el.mbSide.textContent = `${eng.sideRatio.toFixed(2)}%`;
  el.mbDir.textContent = `${eng.directional.toFixed(2)}%`;
  el.mbWr.textContent = `${eng.winRate.toFixed(1)}%`;
  el.mbRate.textContent = `${eng.tradesPerHr.toFixed(1)} / HR`;

  // Ask Curve
  el.askSym.textContent = eng.askMarket;
  el.askPrice.textContent = `${eng.askSharePrice.toFixed(1)}¢`;
  el.askFooter.textContent =
    `IF BOUGHT NOW: 688 AT $633.3K IN · 115 SHARES · AVG ${(eng.askSharePrice - 0.3).toFixed(1)}¢ · PRICE +0.4% · MEDIAN $${eng.medFill.toFixed(2)}`;

  // Phase Portrait
  el.phaseNetVal.textContent = `${eng.phaseNetSide} ${fmtMoney(eng.phaseNetValue)}`;
  el.phaseNetVal.className = `phase-net-value ${eng.phaseNetSide === 'UP' ? 'green' : 'red'}`;
  el.phaseDirRem.textContent = `${eng.directional.toFixed(2)}%`;
  el.phaseSide.textContent = `${eng.sideRatio.toFixed(2)}%`;

  // Torus HUD overlays
  const sc = eng.torusScan;
  el.torusCallout.innerHTML = `
    <div class="tc-head">[FAIR-P SCAN · ${sc.mkt}]</div>
    <div class="tc-val">${sc.side} FAIR ${sc.fair.toFixed(2)} &gt; ASK ${sc.ask.toFixed(2)} <span class="green">(+${sc.edge.toFixed(1)}¢)</span></div>
  `;
  el.tbhLine1.textContent =
    `SIGNAL #${sc.signalId} | ${sc.mkt} | ${sc.side} CHEAP +${sc.cheapEdge.toFixed(1)}¢ | T-${sc.countdown}S`;
  el.tbhLine2.textContent =
    `INVENTORY UP ${sc.invUp} · DN ${sc.invDn} SH | MATCHED ${sc.matched} | HOLD : RE-CHECK`;

  // Candles OHLC readout (Live Binance BTC/USDT 5M)
  if (eng.candles.length > 0) {
    const lc = eng.candles[eng.candles.length - 1];
    el.candleOhlc.textContent =
      `O ${lc.o.toFixed(0)} H ${lc.h.toFixed(0)} L ${lc.l.toFixed(0)} C ${lc.c.toFixed(0)}`;
  }
  el.quantRegime.textContent = `REGIME: ${eng.volRegime}`;

  // Edge Sig stats
  el.statMarkets.textContent = String(eng.marketsCount);
  el.statWr.textContent = `${eng.winRate.toFixed(1)}%`;
  const lastCusum = eng.cusumSeries[eng.cusumSeries.length - 1];
  el.statCusumS.textContent = `S ${lastCusum.toFixed(2)}`;

  // Fill stats
  el.fillPerMin.textContent = `${(eng.tradesPerHr / 60).toFixed(2)}/MIN`;
  el.fillPerHr.textContent = `${eng.tradesPerHr.toFixed(1)}/HR`;
  el.fDirRem.textContent = `${eng.directional.toFixed(2)}%`;
  el.fWinRate.textContent = `${eng.winRate.toFixed(1)}%`;

  renderBtcProfile();
  renderHeatmap();
}

// Engine event bindings
eng.onTradeAdded = (trade) => {
  renderTrades();
  torus.triggerPulse(trade.type);
  syncHudMetrics();
};

eng.onDiscreteTick = () => {
  syncHudMetrics();
  charts.renderAll(eng);
};

eng.onMarketData = () => {
  syncHudMetrics();
  charts.renderAll(eng);
};

// HUD Interactive Controls
el.btnPause.addEventListener('click', () => {
  eng.paused = !eng.paused;
  el.btnPause.textContent = eng.paused ? '▶' : '❚❚';
});

el.btnSpeed.addEventListener('click', () => {
  eng.speed = eng.speed === 1 ? 2 : eng.speed === 2 ? 4 : 1;
  el.btnSpeed.textContent = `${eng.speed}×`;
});

// Resize handling
const ro = new ResizeObserver(() => {
  torus.resize();
  charts.renderAll(eng);
});
ro.observe(document.getElementById('app'));

// Boot
initTickers();
renderTrades();
syncHudMetrics();
charts.renderAll(eng);

let lastTs = performance.now();
function loop(ts) {
  const dt = Math.min(0.06, (ts - lastTs) / 1000);
  lastTs = ts;
  eng.step(dt);
  syncClockAndFeedStatus();
  const spinDeg = torus.render(dt, eng.paused, eng.speed);
  el.torusSpin.textContent = `SPIN ${spinDeg.toFixed(1)}° · AXIS LOCK`;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
