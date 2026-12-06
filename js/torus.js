// High-DPI 3D Volumetric Fibrous Neural Shell Torus + Synaptic Bezier Bridge

export class NeuralTorusRenderer {
  constructor(canvas, svgOverlay, stageEl, tradesListEl, rowMidEl) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.svg = svgOverlay;
    this.stageEl = stageEl;
    this.tradesListEl = tradesListEl;
    this.rowMidEl = rowMidEl;

    this.width = 500;
    this.height = 500;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Rotation state (matches video tilted thick doughnut angle)
    this.rotY = 0.58;
    this.rotX = 0.24;
    this.rotZ = -0.14;
    this.spinDeg = 239.5;

    // Interactive orbit drag
    this.dragging = false;
    this.dragLastX = 0;
    this.dragLastY = 0;
    this.userVelX = 0;
    this.userVelY = 0;

    // Signal pulse state (triggered on new trade)
    this.pulseEnergy = 0.4;
    this.pulseColor = '#42f59b';

    // Precompute fibrous torus strands & radiating synaptic pins
    this.strands = [];
    this.pins = [];
    this.emittedAnchors = [
      { u: 0.12, v: 0.25, color: '#42f59b' },
      { u: -0.18, v: 0.42, color: '#a28bff' },
      { u: 0.34, v: -0.35, color: '#5ceeff' },
    ];

    this._buildGeometry();
    this._bindInteraction();
    this.resize();
  }

  _buildGeometry() {
    // 1. Thick organic torus parameters (fat torus with bright small central aperture!)
    // R = major radius, r = minor radius -> ratio r/R ~ 0.62 matches the apple/doughnut silhouette in the video
    const R = 1.02;
    const rBase = 0.66;

    // 260 silky helical/geodesic filament strands wrapping around the torus
    const strandCount = 260;
    for (let s = 0; s < strandCount; s++) {
      const pts = [];
      const u0 = (s / strandCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const v0 = Math.random() * Math.PI * 2;
      const pWind = (Math.random() < 0.6 ? 1 : -1) * (1.2 + Math.random() * 2.4);
      const qWind = 0.55 + Math.random() * 1.1;
      const steps = 28;
      const rJitter = rBase * (0.84 + Math.random() * 0.28);
      const noisePhase = Math.random() * Math.PI * 2;

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const u = u0 + t * Math.PI * 1.15 * qWind;
        const v = v0 + t * Math.PI * 2.0 * pWind;
        const organic = 1.0 + 0.08 * Math.sin(u * 3 + noisePhase) * Math.cos(v * 2);
        const r = rJitter * organic;
        const radial = R + r * Math.cos(v);
        const x = radial * Math.cos(u);
        const y = r * Math.sin(v) * 1.18; // slightly taller silhouette like video
        const z = radial * Math.sin(u);
        pts.push({ x, y, z, v });
      }

      // Color tint: silver-white, icy lavender, soft periwinkle
      const hueType = Math.random();
      let rgb;
      if (hueType < 0.48) rgb = '226, 232, 255';
      else if (hueType < 0.80) rgb = '166, 174, 245';
      else rgb = '132, 148, 232';

      this.strands.push({
        pts,
        rgb,
        alpha: 0.08 + Math.random() * 0.20,
        width: 0.45 + Math.random() * 0.72,
      });
    }

    // 2. Inner bright vortex core strands (tight filaments hugging the central hole)
    for (let s = 0; s < 58; s++) {
      const pts = [];
      const u0 = (s / 58) * Math.PI * 2;
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const v = Math.PI - 0.85 + t * 1.7; // concentrated around inner hole (cos(v) ~ -1)
        const u = u0 + (t - 0.5) * 1.2;
        const r = rBase * 0.94;
        const radial = R + r * Math.cos(v);
        pts.push({
          x: radial * Math.cos(u),
          y: r * Math.sin(v) * 1.18,
          z: radial * Math.sin(u),
          v,
        });
      }
      this.strands.push({
        pts,
        rgb: '245, 250, 255',
        alpha: 0.22 + Math.random() * 0.22,
        width: 0.7 + Math.random() * 0.65,
      });
    }

    // 3. Radiating synaptic pins sticking out from outer hull (like neural cilia/sensors)
    const pinCount = 155;
    for (let i = 0; i < pinCount; i++) {
      const u = Math.random() * Math.PI * 2;
      const v = (Math.random() - 0.5) * Math.PI * 1.65;
      const r0 = rBase * (0.96 + Math.random() * 0.08);
      const len = 0.14 + Math.random() * 0.22;
      const r1 = r0 + len;

      const rad0 = R + r0 * Math.cos(v);
      const rad1 = R + r1 * Math.cos(v);

      this.pins.push({
        x0: rad0 * Math.cos(u),
        y0: r0 * Math.sin(v) * 1.18,
        z0: rad0 * Math.sin(u),
        x1: rad1 * Math.cos(u),
        y1: r1 * Math.sin(v) * 1.18,
        z1: rad1 * Math.sin(u),
        phase: Math.random() * Math.PI * 2,
        bright: Math.random() < 0.28,
      });
    }
  }

  _bindInteraction() {
    this.stageEl.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.dragLastX = e.clientX;
      this.dragLastY = e.clientY;
      this.stageEl.setPointerCapture(e.pointerId);
    });
    this.stageEl.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.dragLastX;
      const dy = e.clientY - this.dragLastY;
      this.dragLastX = e.clientX;
      this.dragLastY = e.clientY;
      this.rotY += dx * 0.008;
      this.rotX = Math.max(-0.9, Math.min(0.9, this.rotX + dy * 0.008));
      this.userVelY = dx * 0.0015;
      this.userVelX = dy * 0.0015;
    });
    const endDrag = () => { this.dragging = false; };
    this.stageEl.addEventListener('pointerup', endDrag);
    this.stageEl.addEventListener('pointercancel', endDrag);
  }

  triggerPulse(tradeType) {
    this.pulseEnergy = 1.0;
    if (tradeType === 'buy-up') this.pulseColor = '#42f59b';
    else if (tradeType === 'buy-down') this.pulseColor = '#ff2f6e';
    else this.pulseColor = '#f5b942';
  }

  resize() {
    const rect = this.stageEl.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  _project(x, y, z, cosY, sinY, cosX, sinX, scale, cx, cy) {
    // Rotate around Y then X
    const x1 = x * cosY - z * sinY;
    const z1 = x * sinY + z * cosY;
    const y2 = y * cosX - z1 * sinX;
    const z2 = y * sinX + z1 * cosX;

    const fov = 4.6;
    const persp = fov / (fov - z2);
    return {
      sx: cx + x1 * scale * persp,
      sy: cy + y2 * scale * persp,
      z: z2,
      persp,
    };
  }

  render(dt, paused, speed) {
    if (!paused) {
      const s = dt * speed;
      if (!this.dragging) {
        this.rotY += 0.24 * s + this.userVelY;
        this.rotX += Math.sin(this.spinDeg * 0.02) * 0.012 * s + this.userVelX;
        this.userVelX *= 0.92;
        this.userVelY *= 0.92;
      }
      this.spinDeg = (this.spinDeg + 14.2 * s) % 360;
      this.pulseEnergy = Math.max(0.25, this.pulseEnergy - 0.85 * s);
    }

    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.47;
    const cy = h * 0.51;
    const scale = Math.min(w, h) * 0.245;

    // Subtle atmospheric volumetric halo behind torus
    const halo = ctx.createRadialGradient(cx, cy, scale * 0.15, cx, cy, scale * 2.05);
    halo.addColorStop(0, 'rgba(180, 198, 255, 0.16)');
    halo.addColorStop(0.42, 'rgba(108, 102, 232, 0.11)');
    halo.addColorStop(0.75, 'rgba(54, 48, 130, 0.04)');
    halo.addColorStop(1, 'rgba(5, 6, 12, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    // Subtle HUD crosshair & telemetry ticks on background
    ctx.strokeStyle = 'rgba(120, 140, 210, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(14, cy); ctx.lineTo(w - 14, cy);
    ctx.moveTo(cx, 16); ctx.lineTo(cx, h - 16);
    ctx.stroke();

    const cosY = Math.cos(this.rotY), sinY = Math.sin(this.rotY);
    const cosX = Math.cos(this.rotX), sinX = Math.sin(this.rotX);

    // Additive-like luminous blending for gossamer neural fibers
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Draw all strands
    for (let s = 0; s < this.strands.length; s++) {
      const strand = this.strands[s];
      const pts = strand.pts;
      let zAvg = 0;

      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = this._project(pts[i].x, pts[i].y, pts[i].z, cosY, sinY, cosX, sinX, scale, cx, cy);
        zAvg += p.z;
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      zAvg /= pts.length;

      // Depth-based fade (front fibers brighter, back fibers softer)
      const depthFactor = Math.max(0.22, Math.min(1.25, (zAvg + 1.8) / 2.8));
      const a = strand.alpha * depthFactor;
      ctx.strokeStyle = `rgba(${strand.rgb}, ${a.toFixed(3)})`;
      ctx.lineWidth = strand.width;
      ctx.stroke();
    }

    // Bright glowing inner aperture highlight (gives the unmistakable glowing white core hole!)
    const coreP = this._project(0.26, 0.02, 0.12, cosY, sinY, cosX, sinX, scale, cx, cy);
    const coreGlow = ctx.createRadialGradient(coreP.sx, coreP.sy, 2, coreP.sx, coreP.sy, scale * 0.56);
    coreGlow.addColorStop(0, `rgba(255, 255, 255, ${(0.42 + this.pulseEnergy * 0.18).toFixed(3)})`);
    coreGlow.addColorStop(0.28, 'rgba(205, 218, 255, 0.18)');
    coreGlow.addColorStop(1, 'rgba(110, 120, 230, 0)');
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(coreP.sx, coreP.sy, scale * 0.56, 0, Math.PI * 2);
    ctx.fill();

    // Draw outer radiating synaptic pins & glowing square/dot tips
    const nowT = this.spinDeg * 0.08;
    for (let i = 0; i < this.pins.length; i++) {
      const pin = this.pins[i];
      const p0 = this._project(pin.x0, pin.y0, pin.z0, cosY, sinY, cosX, sinX, scale, cx, cy);
      const p1 = this._project(pin.x1, pin.y1, pin.z1, cosY, sinY, cosX, sinX, scale, cx, cy);

      // Show mostly silhouette/outer-edge pins cleanly
      const distNorm = Math.hypot(p1.sx - cx, p1.sy - cy) / scale;
      if (distNorm < 0.85 && p1.z < 0.3) continue;

      const twinkle = 0.55 + 0.45 * Math.sin(nowT * 2.2 + pin.phase);
      const alpha = (pin.bright ? 0.62 : 0.28) * twinkle * Math.max(0.25, (p1.z + 1.6) / 2.6);

      ctx.strokeStyle = `rgba(205, 216, 255, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = pin.bright ? 0.9 : 0.6;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();

      ctx.fillStyle = pin.bright
        ? `rgba(245, 252, 255, ${Math.min(0.95, alpha * 1.4).toFixed(3)})`
        : `rgba(170, 188, 255, ${alpha.toFixed(3)})`;
      const sz = pin.bright ? 2.4 : 1.6;
      ctx.fillRect(p1.sx - sz * 0.5, p1.sy - sz * 0.5, sz, sz);
    }

    ctx.restore();

    // Update SVG Bezier synaptic connectors bridging Torus right edge -> Live Trades cards!
    this._renderSynapticBridge(cx, cy, scale);
    return this.spinDeg;
  }

  _renderSynapticBridge(cx, cy, scale) {
    if (!this.svg || !this.rowMidEl || !this.tradesListEl) return;
    const midRect = this.rowMidEl.getBoundingClientRect();
    const stageRect = this.stageEl.getBoundingClientRect();
    if (midRect.width < 600) {
      this.svg.innerHTML = '';
      return;
    }

    const cards = this.tradesListEl.querySelectorAll('.trade-card');
    if (!cards.length) return;

    const originXBase = stageRect.left - midRect.left + cx + scale * 1.48;
    const originYBase = stageRect.top - midRect.top + cy;
    const targetCount = Math.min(3, cards.length);
    const paths = [];

    for (let i = 0; i < targetCount; i++) {
      const card = cards[i];
      const cr = card.getBoundingClientRect();
      const tx = cr.left - midRect.left - 8;
      const ty = cr.top - midRect.top + cr.height * 0.5;

      const wobble = Math.sin(this.spinDeg * 0.06 + i * 2.1) * 14;
      const sx = originXBase - Math.abs(i - 1) * 16;
      const sy = originYBase - 58 + i * 54 + wobble;

      const c1x = sx + (tx - sx) * 0.45;
      const c1y = sy - 18 + i * 10;
      const c2x = tx - (tx - sx) * 0.36;
      const c2y = ty + (i === 0 ? -12 : 12);

      let stroke = 'rgba(155, 174, 245, 0.38)';
      let dotFill = '#a28bff';
      if (card.classList.contains('buy-up')) {
        stroke = i === 0 ? 'rgba(66, 245, 155, 0.78)' : 'rgba(66, 245, 155, 0.36)';
        dotFill = '#42f59b';
      } else if (card.classList.contains('settled')) {
        stroke = 'rgba(245, 185, 66, 0.52)';
        dotFill = '#f5b942';
      } else if (card.classList.contains('buy-down')) {
        stroke = 'rgba(255, 47, 110, 0.45)';
        dotFill = '#ff2f6e';
      }

      const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`;
      paths.push(
        `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${i === 0 ? 1.6 : 1.05}" stroke-linecap="round" />` +
        `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${i === 0 ? 2.6 : 1.8}" fill="${dotFill}" opacity="0.9" />`
      );
    }

    this.svg.innerHTML = paths.join('');
  }
}
