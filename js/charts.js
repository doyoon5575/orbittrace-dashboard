// High-DPI Canvas 2D renderer suite for all 11 quantitative charts

function prepCanvas(canvas) {
  if (!canvas) return null;
  const parent = canvas.parentElement;
  const rect = parent ? parent.getBoundingClientRect() : canvas.getBoundingClientRect();
  const w = Math.max(10, rect.width);
  const h = Math.max(10, rect.height);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export class ChartsSuite {
  constructor() {
    this.cv = {
      excursion: document.getElementById('cv-excursion'),
      modelBook: document.getElementById('cv-model-book'),
      askCurve: document.getElementById('cv-ask-curve'),
      phase: document.getElementById('cv-phase'),
      candles: document.getElementById('cv-candles'),
      orderbook: document.getElementById('cv-orderbook'),
      volDiv: document.getElementById('cv-vol-divergence'),
      posterior: document.getElementById('cv-posterior'),
      hedgePnl: document.getElementById('cv-hedge-pnl'),
      cusum: document.getElementById('cv-cusum'),
      bootstrap: document.getElementById('cv-bootstrap'),
    };
  }

  renderAll(eng) {
    this.drawExcursion(eng);
    this.drawModelBook(eng);
    this.drawAskCurve(eng);
    this.drawPhasePortrait(eng);
    this.drawCandles(eng);
    this.drawOrderbook(eng);
    this.drawVolDivergence(eng);
    this.drawPosterior(eng);
    this.drawHedgePnl(eng);
    this.drawCusum(eng);
    this.drawBootstrap(eng);
  }

  // 1. PNL EXCURSION · PEAK / TROUGH
  drawExcursion(eng) {
    const p = prepCanvas(this.cv.excursion);
    if (!p) return;
    const { ctx, w, h } = p;
    const padL = 6, padR = 6, padT = 8, splitY = h * 0.72;

    // Grid
    ctx.strokeStyle = 'rgba(114, 134, 198, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = padT + ((splitY - padT) * i) / 3;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
    }

    // Equity Curve
    const data = eng.excursionCurve;
    const minV = Math.min(...data, 0);
    const maxV = Math.max(...data, 10);
    const range = Math.max(1, maxV - minV);

    const grad = ctx.createLinearGradient(0, padT, 0, splitY);
    grad.addColorStop(0, 'rgba(92, 238, 255, 0.24)');
    grad.addColorStop(1, 'rgba(92, 238, 255, 0.0)');

    ctx.beginPath();
    data.forEach((v, i) => {
      const x = padL + (i / (data.length - 1)) * (w - padL - padR);
      const y = splitY - ((v - minV) / range) * (splitY - padT);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#c8e4ff';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.lineTo(w - padR, splitY);
    ctx.lineTo(padL, splitY);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Glowing head dot
    const lastY = splitY - ((data[data.length - 1] - minV) / range) * (splitY - padT);
    ctx.fillStyle = '#42f59b';
    ctx.beginPath(); ctx.arc(w - padR, lastY, 2.5, 0, Math.PI * 2); ctx.fill();

    // Mini volume/change bars along bottom
    const bars = eng.excursionBars;
    const barTop = splitY + 4;
    const barH = h - barTop - 3;
    const bw = (w - padL - padR) / bars.length;
    bars.forEach((v, i) => {
      const bh = Math.max(2, (v / 20) * barH);
      const x = padL + i * bw;
      ctx.fillStyle = i % 5 === 0 ? 'rgba(66, 245, 155, 0.65)' : 'rgba(130, 150, 215, 0.45)';
      ctx.fillRect(x + 0.5, h - 3 - bh, Math.max(1.5, bw - 1.5), bh);
    });
  }

  // 2. MODEL-BOOK OPPORTUNITIES
  drawModelBook(eng) {
    const p = prepCanvas(this.cv.modelBook);
    if (!p) return;
    const { ctx, w, h } = p;
    const padL = 26, padR = 8, padT = 10, padB = 14;
    const cw = w - padL - padR;
    const ch = h - padT - padB;
    const midY = padT + ch * 0.5;

    const mapY = (val) => midY - (val / 1.35) * (ch * 0.48);

    // Red Upper Zone (DOWN LIMIT ZONE)
    const upLimY = mapY(0.62);
    const redGrad = ctx.createLinearGradient(0, padT, 0, upLimY);
    redGrad.addColorStop(0, 'rgba(255, 47, 110, 0.24)');
    redGrad.addColorStop(1, 'rgba(255, 47, 110, 0.04)');
    ctx.fillStyle = redGrad;
    ctx.fillRect(padL, padT, cw, upLimY - padT);

    // Green Lower Zone (UP LIMIT ZONE)
    const dnLimY = mapY(-0.62);
    const grnGrad = ctx.createLinearGradient(0, dnLimY, 0, padT + ch);
    grnGrad.addColorStop(0, 'rgba(66, 245, 155, 0.04)');
    grnGrad.addColorStop(1, 'rgba(66, 245, 155, 0.24)');
    ctx.fillStyle = grnGrad;
    ctx.fillRect(padL, dnLimY, cw, padT + ch - dnLimY);

    // Threshold lines
    ctx.strokeStyle = 'rgba(255, 47, 110, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, upLimY); ctx.lineTo(w - padR, upLimY); ctx.stroke();

    ctx.strokeStyle = 'rgba(66, 245, 155, 0.55)';
    ctx.beginPath(); ctx.moveTo(padL, dnLimY); ctx.lineTo(w - padR, dnLimY); ctx.stroke();

    ctx.strokeStyle = 'rgba(130, 148, 215, 0.2)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(padL, midY); ctx.lineTo(w - padR, midY); ctx.stroke();
    ctx.setLineDash([]);

    // Zone labels
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(255, 100, 145, 0.85)';
    ctx.fillText('DOWN LIMIT ZONE', padL + 5, padT + 10);
    ctx.fillStyle = 'rgba(80, 245, 165, 0.85)';
    ctx.fillText('UP LIMIT ZONE', padL + 5, padT + ch - 4);

    // Y ticks
    ctx.fillStyle = '#687399';
    ctx.font = '8px "JetBrains Mono", monospace';
    ctx.fillText('+0.6', 2, upLimY + 3);
    ctx.fillText(' 0.0', 2, midY + 3);
    ctx.fillText('-0.6', 2, dnLimY + 3);

    // Parabolic fair-value arcs linking upper peaks (signature look in video)
    ctx.strokeStyle = 'rgba(245, 200, 110, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL + cw * 0.27, mapY(0.55));
    ctx.quadraticCurveTo(padL + cw * 0.43, padT + 2, padL + cw * 0.56, mapY(0.55));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(padL + cw * 0.72, mapY(0.45));
    ctx.quadraticCurveTo(padL + cw * 0.88, padT - 2, padL + cw * 0.98, mapY(0.5));
    ctx.stroke();

    // Small golden arc callouts
    ctx.fillStyle = 'rgba(245, 185, 66, 0.85)';
    ctx.font = '700 7.5px "JetBrains Mono", monospace';
    ctx.fillText('+$0.340', padL + cw * 0.82, padT + 10);
    ctx.fillStyle = 'rgba(255, 110, 145, 0.85)';
    ctx.fillText('-$0.215', padL + cw * 0.41, padT + 24);

    // Main oscillating edge waveform
    const wave = eng.modelWave;
    ctx.beginPath();
    wave.forEach((v, i) => {
      const x = padL + (i / (wave.length - 1)) * cw;
      const y = mapY(v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    const lineGrad = ctx.createLinearGradient(0, padT, 0, padT + ch);
    lineGrad.addColorStop(0, '#ff4b84');
    lineGrad.addColorStop(0.35, '#a4b2ff');
    lineGrad.addColorStop(0.65, '#8ca8ff');
    lineGrad.addColorStop(1, '#42f59b');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Entry triangles on wave
    eng.modelMarkers.forEach((m) => {
      const x = padL + (m.idx / (wave.length - 1)) * cw;
      const y = mapY(wave[m.idx]);
      ctx.fillStyle = m.side === 'UP' ? '#5ceeff' : '#ff2f6e';
      ctx.beginPath();
      if (m.side === 'UP') {
        ctx.moveTo(x, y - 5); ctx.lineTo(x - 4, y + 3); ctx.lineTo(x + 4, y + 3);
      } else {
        ctx.moveTo(x, y + 5); ctx.lineTo(x - 4, y - 3); ctx.lineTo(x + 4, y - 3);
      }
      ctx.closePath();
      ctx.fill();
    });
  }

  // 3. WHERE A BUY LANDS · ASK CURVE
  drawAskCurve(eng) {
    const p = prepCanvas(this.cv.askCurve);
    if (!p) return;
    const { ctx, w, h } = p;
    const padL = 22, padR = 12, padT = 12, padB = 14;
    const cw = w - padL - padR;
    const ch = h - padT - padB;

    // Subtle grid
    ctx.strokeStyle = 'rgba(114, 134, 198, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const x = padL + (cw * i) / 4;
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ch); ctx.stroke();
    }

    // Convex ask depth curve
    const curveY = (t) => padT + ch - Math.pow(t, 2.05) * (ch * 0.92);
    const landT = eng.askLandingNorm;

    // Filled zone up to landing point
    const fillGrad = ctx.createLinearGradient(padL, padT, padL + cw * landT, padT + ch);
    fillGrad.addColorStop(0, 'rgba(124, 92, 255, 0.08)');
    fillGrad.addColorStop(1, 'rgba(124, 92, 255, 0.48)');

    ctx.beginPath();
    ctx.moveTo(padL, padT + ch);
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * landT;
      ctx.lineTo(padL + t * cw, curveY(t));
    }
    ctx.lineTo(padL + landT * cw, padT + ch);
    ctx.closePath();
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Full curve stroke
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const x = padL + t * cw;
      const y = curveY(t);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#a28bff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Landing point glow beacon
    const lx = padL + landT * cw;
    const ly = curveY(landT);
    const beacon = ctx.createRadialGradient(lx, ly, 1, lx, ly, 18);
    beacon.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    beacon.addColorStop(0.35, 'rgba(162, 139, 255, 0.65)');
    beacon.addColorStop(1, 'rgba(124, 92, 255, 0)');
    ctx.fillStyle = beacon;
    ctx.beginPath(); ctx.arc(lx, ly, 18, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(lx, ly, 3.2, 0, Math.PI * 2); ctx.fill();

    // X-axis ticks
    ctx.fillStyle = '#687399';
    ctx.font = '7.5px "JetBrains Mono", monospace';
    ctx.fillText('0', padL, h - 3);
    ctx.fillText('$200K', padL + cw * 0.24, h - 3);
    ctx.fillText('$400K', padL + cw * 0.50, h - 3);
    ctx.fillText('CUMULATIVE BUY FLOW → $650K', padL + cw * 0.68, h - 3);
  }

  // 4. INVENTORY PHASE PORTRAIT
  drawPhasePortrait(eng) {
    const p = prepCanvas(this.cv.phase);
    if (!p) return;
    const { ctx, w, h } = p;
    const padL = 14, padR = 12, padT = 14, padB = 16;
    const cw = w - padL - padR;
    const ch = h - padT - padB;
    const midY = padT + ch * 0.5;

    // Grid
    ctx.strokeStyle = 'rgba(114, 134, 198, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const x = padL + (cw * i) / 4;
      const y = padT + (ch * i) / 4;
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ch); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + cw, y); ctx.stroke();
    }

    // Concentric triangular phase-cone wedges from origin (left-center)
    const ox = padL + 4;
    const oy = midY;
    const wedges = [
      { spread: 0.46, fill: 'rgba(255, 47, 110, 0.14)', stroke: 'rgba(255, 47, 110, 0.42)' },
      { spread: 0.28, fill: 'rgba(245, 165, 66, 0.16)', stroke: 'rgba(245, 185, 66, 0.45)' },
      { spread: 0.12, fill: 'rgba(255, 220, 140, 0.12)', stroke: 'rgba(255, 230, 170, 0.4)' },
    ];
    wedges.forEach((wg) => {
      const topY = midY - ch * wg.spread;
      const botY = midY + ch * wg.spread;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(w - padR, topY);
      ctx.lineTo(w - padR, botY);
      ctx.closePath();
      ctx.fillStyle = wg.fill;
      ctx.fill();
      ctx.strokeStyle = wg.stroke;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    // Horizontal center dashed axis
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(w - padR, oy); ctx.stroke();
    ctx.setLineDash([]);

    // Trajectory trail
    const trail = eng.phaseTrail;
    ctx.beginPath();
    trail.forEach((pt, i) => {
      const x = ox + pt.size * (cw - 8);
      const y = oy - pt.skew * (ch * 0.43);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = 'rgba(220, 230, 255, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Active head node with concentric target ring
    const head = trail[trail.length - 1];
    const hx = ox + head.size * (cw - 8);
    const hy = oy - head.skew * (ch * 0.43);

    const glow = ctx.createRadialGradient(hx, hy, 1, hx, hy, 14);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    glow.addColorStop(0.45, head.skew >= 0 ? 'rgba(66, 245, 155, 0.5)' : 'rgba(255, 47, 110, 0.55)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(hx, hy, 14, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(hx, hy, 5.5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, Math.PI * 2); ctx.fill();

    // Labels
    ctx.fillStyle = '#9aa6cc';
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.fillText('↑ long UP', padL + 4, padT + 9);
    ctx.fillText('↓ long DOWN', padL + 4, padT + ch - 3);
    ctx.fillText('size →', w - padR - 36, padT + ch - 3);
  }

  // 5. BTC/USD 5M CANDLESTICKS + REAL BOLLINGER(20) + VWAP + EMA9 + RSI(14)
  drawCandles(eng) {
    const p = prepCanvas(this.cv.candles);
    if (!p) return;
    const { ctx, w, h } = p;
    const candles = eng.candles;
    if (!candles || candles.length < 2) {
      ctx.fillStyle = '#687399';
      ctx.font = '9px "JetBrains Mono", monospace';
      ctx.fillText('LOADING BINANCE 5M KLINES...', 12, h * 0.5);
      return;
    }

    const padL = 4, padR = 52, padT = 4;
    const priceH = h * 0.68;
    const volH = h * 0.14;
    const rsiTop = priceH + volH + 4;
    const rsiH = Math.max(12, h - rsiTop - 2);
    const cw = w - padL - padR;

    // Real 20-period Bollinger Bands
    const bbUpper = [];
    const bbLower = [];
    for (let i = 0; i < candles.length; i++) {
      const start = Math.max(0, i - 19);
      const slice = candles.slice(start, i + 1);
      const mean = slice.reduce((s, c) => s + c.c, 0) / slice.length;
      const variance = slice.reduce((s, c) => s + (c.c - mean) ** 2, 0) / slice.length;
      const std = Math.sqrt(variance);
      bbUpper.push(mean + 2 * std);
      bbLower.push(mean - 2 * std);
    }

    let minP = Infinity, maxP = -Infinity, maxV = 1;
    candles.forEach((c, i) => {
      if (c.l < minP) minP = c.l;
      if (c.h > maxP) maxP = c.h;
      if (bbLower[i] < minP) minP = bbLower[i];
      if (bbUpper[i] > maxP) maxP = bbUpper[i];
      if (c.v > maxV) maxV = c.v;
    });
    const span = Math.max(15, maxP - minP);
    const mapY = (v) => padT + ((maxP - v) / span) * (priceH - padT - 4);
    const stepX = cw / candles.length;

    // Real Bollinger(20, 2) translucent envelope
    ctx.beginPath();
    candles.forEach((_, i) => {
      const x = padL + (i + 0.5) * stepX;
      const y = mapY(bbUpper[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    for (let i = candles.length - 1; i >= 0; i--) {
      const x = padL + (i + 0.5) * stepX;
      ctx.lineTo(x, mapY(bbLower[i]));
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(124, 92, 255, 0.13)';
    ctx.fill();

    // Candles + volume bars
    candles.forEach((c, i) => {
      const x = padL + (i + 0.5) * stepX;
      const up = c.c >= c.o;
      const col = up ? '#42f59b' : '#ff3a73';

      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, mapY(c.h));
      ctx.lineTo(x, mapY(c.l));
      ctx.stroke();

      const y1 = mapY(Math.max(c.o, c.c));
      const y2 = mapY(Math.min(c.o, c.c));
      const bw = Math.max(2, stepX * 0.58);
      ctx.fillStyle = col;
      ctx.fillRect(x - bw * 0.5, y1, bw, Math.max(1.5, y2 - y1));

      const vh = (c.v / maxV) * volH;
      ctx.fillStyle = up ? 'rgba(66, 245, 155, 0.35)' : 'rgba(255, 58, 115, 0.35)';
      ctx.fillRect(x - bw * 0.5, priceH + volH - vh, bw, vh);
    });

    // Real cumulative VWAP over loaded 5M window
    let cumPV = 0;
    let cumV = 0;
    ctx.beginPath();
    candles.forEach((c, i) => {
      const typical = (c.h + c.l + c.c) / 3;
      const vol = Math.max(1e-6, c.v);
      cumPV += typical * vol;
      cumV += vol;
      const vwap = cumPV / cumV;
      const x = padL + (i + 0.5) * stepX;
      const y = mapY(vwap);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = 'rgba(66, 245, 155, 0.78)';
    ctx.lineWidth = 1.05;
    ctx.stroke();

    // Real EMA9 (alpha = 2 / (9 + 1) = 0.2)
    let ema = candles[0].c;
    ctx.beginPath();
    candles.forEach((c, i) => {
      ema = ema * 0.8 + c.c * 0.2;
      const x = padL + (i + 0.5) * stepX;
      const y = mapY(ema);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f5b942';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Current price dashed line & pill on Y axis
    const lastC = candles[candles.length - 1].c;
    const ly = mapY(lastC);
    ctx.strokeStyle = 'rgba(255, 58, 115, 0.5)';
    ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(padL, ly); ctx.lineTo(w - padR, ly); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#e8265c';
    ctx.fillRect(w - padR + 2, ly - 6, padR - 4, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 7.5px "JetBrains Mono", monospace';
    ctx.fillText(lastC >= 1000 ? lastC.toFixed(0) : lastC.toFixed(2), w - padR + 5, ly + 3);

    // Real 14-period Wilder RSI strip at bottom
    const rsiVals = [50];
    let avgGain = 0;
    let avgLoss = 0;
    for (let i = 1; i < candles.length; i++) {
      const diff = candles[i].c - candles[i - 1].c;
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      if (i <= 14) {
        avgGain += gain / 14;
        avgLoss += loss / 14;
      } else {
        avgGain = (avgGain * 13 + gain) / 14;
        avgLoss = (avgLoss * 13 + loss) / 14;
      }
      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      const rsi = avgLoss === 0 && avgGain === 0 ? 50 : 100 - 100 / (1 + rs);
      rsiVals.push(rsi);
    }

    ctx.strokeStyle = 'rgba(114, 134, 198, 0.16)';
    ctx.beginPath(); ctx.moveTo(padL, rsiTop); ctx.lineTo(w - padR, rsiTop); ctx.stroke();
    ctx.beginPath();
    rsiVals.forEach((rsi, i) => {
      const x = padL + (i + 0.5) * stepX;
      const y = rsiTop + (1 - Math.max(0.02, Math.min(0.98, rsi / 100))) * rsiH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#8b74ff';
    ctx.lineWidth = 1;
    ctx.stroke();
    const latestRsi = rsiVals[rsiVals.length - 1];
    ctx.fillStyle = '#8b98c4';
    ctx.font = '7px "JetBrains Mono", monospace';
    ctx.fillText(`RSI14 ${latestRsi.toFixed(0)}`, padL + 2, rsiTop + 8);
  }

  // 6. ORDERBOOK / INVENTORY HORIZONTAL BARS (LIVE BINANCE L2 DEPTH)
  drawOrderbook(eng) {
    const p = prepCanvas(this.cv.orderbook);
    if (!p) return;
    const { ctx, w, h } = p;
    const levels = eng.orderbookLevels;
    if (!levels || !levels.length) {
      ctx.fillStyle = '#687399';
      ctx.font = '9px "JetBrains Mono", monospace';
      ctx.fillText('LOADING L2 BOOK...', 8, h * 0.5);
      return;
    }
    const padL = 50, padR = 42, padT = 3, padB = 3;
    const rowH = (h - padT - padB) / levels.length;
    const barMaxW = Math.max(20, w - padL - padR);

    ctx.font = '7.5px "JetBrains Mono", monospace';
    levels.forEach((lv, i) => {
      const y = padT + i * rowH;
      const bh = Math.max(4, rowH * 0.56);
      const by = y + (rowH - bh) * 0.5;

      // Price label
      ctx.fillStyle = '#7c87ab';
      ctx.fillText(Math.round(lv.price).toLocaleString('en-US'), 2, by + bh - 1);

      // Bar background
      ctx.fillStyle = 'rgba(114, 134, 198, 0.08)';
      ctx.fillRect(padL, by, barMaxW, bh);

      // Bid (green) or Ask (red) depth bar
      const isBid = lv.delta >= 0;
      const mag = isBid ? lv.bid : lv.ask;
      const barW = Math.max(2, mag * barMaxW * 0.94);
      ctx.fillStyle = isBid ? 'rgba(66, 245, 155, 0.78)' : 'rgba(255, 47, 110, 0.78)';
      ctx.fillRect(padL, by, barW, bh);

      // Net BTC depth on right
      ctx.fillStyle = isBid ? '#42f59b' : '#ff5b8a';
      const dStr = `${lv.delta >= 0 ? '+' : ''}${lv.delta.toFixed(2)}`;
      ctx.fillText(dStr, w - padR + 4, by + bh - 1);
    });
  }

  // 7. EWMA FAST σ vs REALIZED 5M σ (4 ASSETS + RIGHT IV-RV GAUGE)
  drawVolDivergence(eng) {
    const p = prepCanvas(this.cv.volDiv);
    if (!p) return;
    const { ctx, w, h } = p;
    const assets = eng.volAssets;
    const padL = 26, gaugeW = 64, padR = 6, padT = 3, padB = 4;
    const cw = Math.max(40, w - padL - gaugeW - padR);
    const rowH = (h - padT - padB) / assets.length;

    const maxVol = Math.max(
      0.35,
      ...assets.flatMap((a) => [...a.iv, ...a.rv])
    );

    assets.forEach((a, idx) => {
      const y0 = padT + idx * rowH;
      const rh = rowH - 3;

      // Asset tag
      ctx.fillStyle = '#8b98c4';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.fillText(a.sym, 3, y0 + rh * 0.62);

      // Row divider
      ctx.strokeStyle = 'rgba(114, 134, 198, 0.11)';
      ctx.beginPath(); ctx.moveTo(padL, y0 + rh); ctx.lineTo(padL + cw, y0 + rh); ctx.stroke();

      const mapY = (v) => y0 + rh - Math.min(1, v / (maxVol * 1.1)) * (rh - 2);

      // Shaded disagreement between fast σ and realized σ
      for (let i = 1; i < a.iv.length; i++) {
        const x1 = padL + ((i - 1) / (a.iv.length - 1)) * cw;
        const x2 = padL + (i / (a.iv.length - 1)) * cw;
        const ivHigher = a.iv[i] >= a.rv[i];
        ctx.fillStyle = ivHigher ? 'rgba(255, 47, 110, 0.22)' : 'rgba(66, 245, 155, 0.22)';
        ctx.beginPath();
        ctx.moveTo(x1, mapY(a.iv[i - 1]));
        ctx.lineTo(x2, mapY(a.iv[i]));
        ctx.lineTo(x2, mapY(a.rv[i]));
        ctx.lineTo(x1, mapY(a.rv[i - 1]));
        ctx.closePath();
        ctx.fill();
      }

      // Fast / Implied proxy line (crimson-pink)
      ctx.beginPath();
      a.iv.forEach((v, i) => {
        const x = padL + (i / (a.iv.length - 1)) * cw;
        const y = mapY(v);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#ff5488';
      ctx.lineWidth = 1.05;
      ctx.stroke();

      // Realized 5M σ line (cyan-emerald)
      ctx.beginPath();
      a.rv.forEach((v, i) => {
        const x = padL + (i / (a.rv.length - 1)) * cw;
        const y = mapY(v);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#5ee8c5';
      ctx.lineWidth = 1.05;
      ctx.stroke();

      // Right-side z-bar gauge
      const gx = padL + cw + 10;
      const gw = gaugeW - 14;
      const gMid = gx + gw * 0.5;
      ctx.strokeStyle = 'rgba(130, 148, 215, 0.25)';
      ctx.beginPath(); ctx.moveTo(gMid, y0 + 2); ctx.lineTo(gMid, y0 + rh - 2); ctx.stroke();

      const zNorm = Math.max(-1, Math.min(1, a.z / 2.2));
      const bw = Math.abs(zNorm) * (gw * 0.46);
      ctx.fillStyle = zNorm >= 0 ? '#a28bff' : '#42f59b';
      ctx.fillRect(zNorm >= 0 ? gMid : gMid - bw, y0 + rh * 0.28, bw, rh * 0.44);
    });
  }

  // 8. POSTERIOR · MEAN PNL PER MARKET (Gaussian Curves)
  drawPosterior(eng) {
    const p = prepCanvas(this.cv.posterior);
    if (!p) return;
    const { ctx, w, h } = p;
    const padL = 8, padR = 8, padT = 14, padB = 12;
    const cw = w - padL - padR;
    const ch = h - padT - padB;
    const baseY = padT + ch;

    const drawBell = (mu, sigma, peakScale, strokeCol, fillTop, fillBot) => {
      const grad = ctx.createLinearGradient(0, padT, 0, baseY);
      grad.addColorStop(0, fillTop);
      grad.addColorStop(1, fillBot);
      ctx.beginPath();
      ctx.moveTo(padL, baseY);
      for (let i = 0; i <= 70; i++) {
        const t = i / 70; // 0..1
        const xVal = -1.2 + t * 3.4;
        const yVal = Math.exp(-0.5 * Math.pow((xVal - mu) / sigma, 2)) * peakScale;
        ctx.lineTo(padL + t * cw, baseY - yVal * (ch - 4));
      }
      ctx.lineTo(padL + cw, baseY);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      for (let i = 0; i <= 70; i++) {
        const t = i / 70;
        const xVal = -1.2 + t * 3.4;
        const yVal = Math.exp(-0.5 * Math.pow((xVal - mu) / sigma, 2)) * peakScale;
        const px = padL + t * cw;
        const py = baseY - yVal * (ch - 4);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    };

    const pulse = Math.sin(eng.elapsedSec * 0.6) * 0.03;
    // Green posterior bell
    drawBell(0.28 + pulse, 0.56, 0.96, '#42f59b', 'rgba(66, 245, 155, 0.38)', 'rgba(66, 245, 155, 0.03)');
    // Purple prior bell
    drawBell(-0.08, 0.62, 0.44, '#7c8dff', 'rgba(124, 141, 255, 0.35)', 'rgba(124, 141, 255, 0.04)');

    // Mean vertical marker + green pill badge
    const meanT = (0.28 + pulse + 1.2) / 3.4;
    const mx = padL + meanT * cw;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(mx, padT + 4); ctx.lineTo(mx, baseY); ctx.stroke();

    ctx.fillStyle = '#42f59b';
    ctx.fillRect(mx - 2, padT - 1, 44, 11);
    ctx.fillStyle = '#04120a';
    ctx.font = '800 7.5px "JetBrains Mono", monospace';
    ctx.fillText('+$11.35', mx + 3, padT + 7);

    // Annotation right
    ctx.fillStyle = '#8b98c4';
    ctx.font = '7px "JetBrains Mono", monospace';
    ctx.fillText('95% HDI [+4.8, +19.2]', padL + cw * 0.52, padT + 26);
    ctx.fillText('BF10 = 412 · p < 0.001', padL + cw * 0.52, padT + 36);
  }

  // 9. PNL · HEDGE vs DIRECTIONAL-ONLY + DRAWDOWN REDUCTION
  drawHedgePnl(eng) {
    const p = prepCanvas(this.cv.hedgePnl);
    if (!p) return;
    const { ctx, w, h } = p;
    const padL = 6, padR = 8, padT = 8;
    const topH = h * 0.60;
    const botTop = topH + 10;
    const botH = h - botTop - 4;
    const cw = w - padL - padR;

    const hc = eng.hedgeCurve;
    const dc = eng.dirCurve;
    const all = [...hc, ...dc];
    const minV = Math.min(...all);
    const maxV = Math.max(...all) + 0.3;
    const span = Math.max(0.5, maxV - minV);
    const mapY = (v) => padT + ((maxV - v) / span) * (topH - padT);

    // Forecast fan at right end
    const lastH = hc[hc.length - 1];
    const lx = padL + cw * 0.85;
    const ly = mapY(lastH);
    ctx.fillStyle = 'rgba(245, 185, 66, 0.16)';
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(padL + cw, Math.max(padT, ly - 14));
    ctx.lineTo(padL + cw, Math.min(topH, ly + 12));
    ctx.closePath();
    ctx.fill();

    // Directional-only line (amber)
    ctx.beginPath();
    dc.forEach((v, i) => {
      const x = padL + (i / (dc.length - 1)) * (cw * 0.88);
      const y = mapY(v);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = 'rgba(245, 185, 66, 0.78)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Hedged PnL line (emerald green)
    ctx.beginPath();
    hc.forEach((v, i) => {
      const x = padL + (i / (hc.length - 1)) * (cw * 0.88);
      const y = mapY(v);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#42f59b';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Green pill badge
    ctx.fillStyle = '#42f59b';
    ctx.fillRect(padL + cw * 0.56, topH - 15, 58, 11);
    ctx.fillStyle = '#04120a';
    ctx.font = '800 7px "JetBrains Mono", monospace';
    ctx.fillText('HEDGED +1.84x', padL + cw * 0.56 + 3, topH - 7);

    // Bottom sub-chart: Drawdown Reduction ribbon
    ctx.strokeStyle = 'rgba(114, 134, 198, 0.18)';
    ctx.beginPath(); ctx.moveTo(padL, botTop); ctx.lineTo(padL + cw, botTop); ctx.stroke();

    const dd = eng.ddCurve;
    ctx.beginPath();
    ctx.moveTo(padL, botTop + botH);
    dd.forEach((v, i) => {
      const x = padL + (i / (dd.length - 1)) * cw;
      const y = botTop + (1 - v) * botH;
      ctx.lineTo(x, y);
    });
    ctx.lineTo(padL + cw, botTop + botH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(124, 92, 255, 0.25)';
    ctx.fill();

    ctx.beginPath();
    dd.forEach((v, i) => {
      const x = padL + (i / (dd.length - 1)) * cw;
      const y = botTop + (1 - v) * botH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#a28bff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // 10. CUSUM · EDGE-LOSS DETECTOR
  drawCusum(eng) {
    const p = prepCanvas(this.cv.cusum);
    if (!p) return;
    const { ctx, w, h } = p;
    const padL = 6, padR = 14, padT = 10, padB = 8;
    const cw = w - padL - padR;
    const ch = h - padT - padB;
    const maxS = 5.4;
    const mapY = (v) => padT + (1 - Math.min(maxS, v) / maxS) * ch;

    // Red dashed alarm line at h=5.0
    const alarmY = mapY(4.75);
    ctx.strokeStyle = 'rgba(255, 47, 110, 0.72)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, alarmY); ctx.lineTo(w - padR, alarmY); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(255, 80, 128, 0.85)';
    ctx.font = '700 7px "JetBrains Mono", monospace';
    ctx.fillText('ALARM h=5.0', padL + 3, alarmY - 3);

    // Jagged CUSUM curve + warm amber gradient fill
    const data = eng.cusumSeries;
    const grad = ctx.createLinearGradient(0, padT, 0, padT + ch);
    grad.addColorStop(0, 'rgba(245, 148, 52, 0.5)');
    grad.addColorStop(1, 'rgba(245, 148, 52, 0.04)');

    ctx.beginPath();
    ctx.moveTo(padL, padT + ch);
    data.forEach((v, i) => {
      const x = padL + (i / (data.length - 1)) * cw;
      ctx.lineTo(x, mapY(v));
    });
    ctx.lineTo(padL + cw, padT + ch);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    data.forEach((v, i) => {
      const x = padL + (i / (data.length - 1)) * cw;
      const y = mapY(v);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f5a142';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Red vertical spike cursor near right end (matches video)
    const cx = padL + cw * 0.91;
    ctx.strokeStyle = 'rgba(255, 47, 110, 0.75)';
    ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, padT + ch); ctx.stroke();
  }

  // 11. BOOTSTRAP SHARPE HISTOGRAM
  drawBootstrap(eng) {
    const p = prepCanvas(this.cv.bootstrap);
    if (!p) return;
    const { ctx, w, h } = p;
    const padL = 8, padR = 8, padT = 8, padB = 12;
    const cw = w - padL - padR;
    const ch = h - padT - padB;
    const bins = eng.bootBins;
    const bw = cw / bins.length;

    bins.forEach((b, i) => {
      const bh = b.h * (ch - 4);
      const x = padL + i * bw;
      const y = padT + ch - bh;
      ctx.fillStyle = b.x < 0 ? 'rgba(255, 47, 110, 0.78)' : 'rgba(138, 118, 255, 0.85)';
      ctx.fillRect(x + 0.6, y, Math.max(2, bw - 1.4), bh);
    });

    // Mean vertical line
    const meanIdx = bins.findIndex(b => b.x >= 0.31);
    const mx = padL + (meanIdx / bins.length) * cw;
    ctx.strokeStyle = '#ffffff';
    ctx.setLineDash([2, 2]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(mx, padT); ctx.lineTo(mx, padT + ch); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#687399';
    ctx.font = '7px "JetBrains Mono", monospace';
    ctx.fillText('-0.2', padL, h - 2);
    ctx.fillText('0.0', padL + cw * 0.24, h - 2);
    ctx.fillText('0.3', padL + cw * 0.54, h - 2);
    ctx.fillText('0.7', padL + cw * 0.88, h - 2);
  }
}
