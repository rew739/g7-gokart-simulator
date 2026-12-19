/* ==========================================================================
 * G7 Go-Kart Engine, Centrifugal Clutch, Gearbox & Road Simulator
 * High-DPI 60 FPS Canvas 2D Mechanical Visualizers (window.G7Sim.Visuals)
 * Classic <script> module — works directly over file:// and http://
 * ========================================================================== */
(function (global) {
  'use strict';

  var G7Sim = global.G7Sim || (global.G7Sim = {});

  /* ==================== DESIGN TOKENS (Workshop Precision) ==================== */
  var FONT_UI = '"IBM Plex Sans Thai", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  var FONT_MONO = '"JetBrains Mono", "SF Mono", ui-monospace, "IBM Plex Sans Thai", monospace';

  var C = {
    bg: '#ffffff',
    pearl: '#fafafc',
    tint: '#f5f5f7',
    ink: '#1d1d1f',
    ink80: '#333333',
    muted: '#6e6e73',
    hairline: '#e0e0e0',
    grid: '#ececef',

    blue: '#0066cc',
    blueSoft: '#edf5ff',
    blueBd: '#bfd9f8',

    green: '#1f8a4c',
    greenSoft: '#eefaf1',
    greenBd: '#bfe6cb',

    amber: '#e67700',
    amberSoft: '#fff6ea',
    amberBd: '#f5d5a8',

    red: '#d92d20',
    redSoft: '#fef1f2',
    redBd: '#f7c6ca',

    purple: '#5856d6',
    purpleSoft: '#f1f1fe',
    purpleBd: '#d1d0f7',

    steelLight: '#e5e7eb',
    steelMid: '#9ca3af',
    steelDark: '#4b5563',
    steelDeep: '#374151',
    tire: '#27272a',
    hondaRed: '#c81e1e'
  };

  var TWO_PI = Math.PI * 2;
  var WHEEL_RADIUS_M = 0.16; // G7 rear tire radius (32 cm OD)

  /* ==================== SAFE MATH & DRAWING HELPERS ==================== */
  function num(v, fallback) {
    return (typeof v === 'number' && isFinite(v)) ? v : fallback;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function fmt(v, digits) {
    var n = num(v, 0);
    var d = digits || 0;
    var eps = 0.5 * Math.pow(10, -d);
    if (Math.abs(n) < eps) n = 0;
    return n.toFixed(d);
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function drawPill(ctx, x, y, text, opts) {
    opts = opts || {};
    var font = opts.font || ('600 11px ' + FONT_UI);
    var padX = opts.padX !== undefined ? opts.padX : 8;
    var h = opts.height || 20;
    var bg = opts.bg || C.pearl;
    var border = opts.border || C.hairline;
    var color = opts.color || C.ink;
    var dotColor = opts.dotColor || null;
    var align = opts.align || 'left'; // 'left' | 'center' | 'right'

    ctx.save();
    ctx.font = font;
    var tw = ctx.measureText(text).width;
    var dotW = dotColor ? 10 : 0;
    var pw = Math.ceil(tw + padX * 2 + dotW);

    var bx = x;
    if (align === 'center') bx = x - pw * 0.5;
    else if (align === 'right') bx = x - pw;
    var by = y;

    roundRectPath(ctx, bx, by, pw, h, h * 0.5);
    ctx.fillStyle = bg;
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    var tx = bx + padX;
    if (dotColor) {
      ctx.beginPath();
      ctx.arc(tx + 3, by + h * 0.5, 3, 0, TWO_PI);
      ctx.fillStyle = dotColor;
      ctx.fill();
      tx += 10;
    }

    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, tx, by + h * 0.5 + 0.5);
    ctx.restore();

    return { x: bx, y: by, w: pw, h: h };
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, lineWidth, headLen) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = Math.hypot(dx, dy);
    if (len < 2) return;
    var ux = dx / len;
    var uy = dy / len;
    var hl = Math.min(headLen || 9, len * 0.45);
    var hw = hl * 0.58;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth || 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - ux * (hl * 0.72), y2 - uy * (hl * 0.72));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - ux * hl - uy * hw, y2 - uy * hl + ux * hw);
    ctx.lineTo(x2 - ux * hl + uy * hw, y2 - uy * hl - ux * hw);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawArcArrow(ctx, cx, cy, radius, a0, a1, ccw, color, lineWidth, headLen) {
    if (radius < 4) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth || 2.2;
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.arc(cx, cy, radius, a0, a1, !!ccw);
    ctx.stroke();

    // Arrowhead tangent at a1
    var ex = cx + Math.cos(a1) * radius;
    var ey = cy + Math.sin(a1) * radius;
    var tang = ccw ? (a1 - Math.PI * 0.5) : (a1 + Math.PI * 0.5);
    var hl = headLen || 8;
    var spread = 0.52;

    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - Math.cos(tang - spread) * hl, ey - Math.sin(tang - spread) * hl);
    ctx.lineTo(ex - Math.cos(tang + spread) * hl, ey - Math.sin(tang + spread) * hl);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCoilSpring(ctx, x1, y1, x2, y2, coils, amp, color, lineWidth) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = Math.hypot(dx, dy);
    if (len < 6) return;

    var ux = dx / len;
    var uy = dy / len;
    var nx = -uy;
    var ny = ux;

    var lead = Math.min(len * 0.14, 6);
    var bodyLen = len - lead * 2;
    var segs = coils * 2;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth || 1.9;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + ux * lead, y1 + uy * lead);

    for (var i = 0; i <= segs; i++) {
      var frac = i / segs;
      var dist = lead + frac * bodyLen;
      var side = (i === 0 || i === segs) ? 0 : (i % 2 === 1 ? 1 : -1);
      var px = x1 + ux * dist + nx * (side * amp);
      var py = y1 + uy * dist + ny * (side * amp);
      ctx.lineTo(px, py);
    }

    ctx.lineTo(x2, y2);
    ctx.stroke();

    // End hook eyelets
    ctx.fillStyle = C.bg;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x1, y1, 2.3, 0, TWO_PI);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x2, y2, 2.3, 0, TWO_PI);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /* ==================== BASE HIGH-DPI CANVAS VIEW ==================== */
  function BaseCanvasView(canvas) {
    this.canvas = canvas || null;
    this.ctx = (canvas && canvas.getContext) ? canvas.getContext('2d') : null;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this._ro = null;

    this.resize();

    if (this.canvas && typeof ResizeObserver !== 'undefined') {
      var self = this;
      try {
        this._ro = new ResizeObserver(function () {
          self.resize();
        });
        this._ro.observe(this.canvas);
      } catch (e) {
        this._ro = null;
      }
    }
  }

  BaseCanvasView.prototype.resize = function () {
    if (!this.canvas) return;
    var cw = this.canvas.clientWidth;
    var ch = this.canvas.clientHeight;
    if ((!cw || !ch) && this.canvas.parentElement) {
      cw = cw || this.canvas.parentElement.clientWidth;
      ch = ch || this.canvas.parentElement.clientHeight;
    }
    if (!cw || !ch) {
      this.w = 0;
      this.h = 0;
      return;
    }
    var dpr = Math.min(Math.max((global.devicePixelRatio || 1), 1), 3);
    var pw = Math.max(1, Math.round(cw * dpr));
    var ph = Math.max(1, Math.round(ch * dpr));

    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.w = cw;
    this.h = ch;
    this.dpr = dpr;
  };

  BaseCanvasView.prototype.beginFrame = function (bgColor) {
    if (!this.ctx) return false;
    if (this.w < 10 || this.h < 10) {
      this.resize();
      if (this.w < 10 || this.h < 10) return false;
    }
    // Sync if CSS size shifted without ResizeObserver firing yet
    var cw = this.canvas.clientWidth;
    var ch = this.canvas.clientHeight;
    if (cw > 0 && ch > 0 && (Math.abs(cw - this.w) > 1 || Math.abs(ch - this.h) > 1)) {
      this.resize();
    }
    var ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    if (bgColor) {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    return true;
  };

  BaseCanvasView.prototype.destroy = function () {
    if (this._ro) {
      try { this._ro.disconnect(); } catch (e) {}
      this._ro = null;
    }
  };

  /* ==========================================================================
   * 1. ClutchCutawayView — ภาพตัดขวางคลัตช์แรงเหวี่ยง (Live Mechanical Cross-Section)
   * ========================================================================== */
  function ClutchCutawayView(canvas) {
    BaseCanvasView.call(this, canvas);
    this.sparks = [];
    this.pulsePhase = 0;
    this.lastT = 0;
  }
  ClutchCutawayView.prototype = Object.create(BaseCanvasView.prototype);
  ClutchCutawayView.prototype.constructor = ClutchCutawayView;

  ClutchCutawayView.prototype.render = function (state, dt) {
    if (!this.beginFrame(C.bg)) return;
    state = state || {};
    var safeDt = (typeof dt === 'number' && isFinite(dt) && dt >= 0) ? Math.min(dt, 0.1) : 1 / 60;

    var simT = num(state.t, 0);
    if (simT < this.lastT - 0.1) {
      this.sparks.length = 0;
    }
    this.lastT = simT;
    this.pulsePhase += safeDt * 7.5;

    var ctx = this.ctx;
    var w = this.w;
    var h = this.h;

    var thetaE = num(state.theta_e, 0);
    var thetaD = num(state.theta_d, 0);
    var Ne = num(state.N_e, 0);
    var Nd = num(state.N_d, 0);
    var Ncl = num(state.N_cl, 1800);
    var slipRpm = num(state.slipRpm, Ne - Nd);
    var Tc = num(state.T_clutch, 0);
    var Pslip = num(state.P_slip, 0);
    var temp = clamp(num(state.clutchTemp, 0), 0, 1);
    var clutchState = state.clutchState || 'disengaged';
    var shoeExtend = clamp(num(state.shoeExtend, 0), 0, 1);
    if (clutchState === 'slipping' || clutchState === 'locked') {
      shoeExtend = 1;
    }

    // Responsive layout: side-by-side HUD when w >= 300, stacked when super narrow
    var sideLayout = (w >= 295);
    var compact = (w < 400 || h < 275);
    var hudW = sideLayout ? clamp(w * (w < 380 ? 0.37 : 0.35), 116, 174) : w - 16;
    var hudX = sideLayout ? (w - hudW - 10) : 8;
    var leftW = sideLayout ? (hudX - 8) : w;
    var availH = sideLayout ? h : (h - 68);

    var R = Math.min(leftW * 0.435, availH * 0.435);
    R = clamp(R, 42, 138);
    var cx = sideLayout ? (6 + leftW * 0.5) : (w * 0.5);
    var cy = sideLayout ? (h * 0.50) : (availH * 0.50);

    var rDrumOut = R;
    var rDrumIn = R * 0.835;
    var gapMax = R * 0.115;
    var liningT = R * 0.068;
    var rShoeIn = R * 0.485;
    var rShift = (1 - shoeExtend) * gapMax;
    var rShoeOuter = rDrumIn - rShift;
    var rShoeMetal = rShoeOuter - liningT;

    // 1. Subtle technical crosshairs & outer reference circle
    ctx.save();
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(cx - rDrumOut - 10, cy);
    ctx.lineTo(cx + rDrumOut + 10, cy);
    ctx.moveTo(cx, cy - rDrumOut - 10);
    ctx.lineTo(cx, cy + rDrumOut + 10);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 2. Outer Clutch Drum (rotates strictly at theta_d)
    ctx.save();
    ctx.translate(cx, cy);

    // Subtle motion-blur trails on outer drum lugs at high N_d
    if (Math.abs(Nd) > 280) {
      var drumBlurArc = clamp(Math.abs(Nd) / 3600, 0, 1) * 0.40;
      var dDir = Nd >= 0 ? 1 : -1;
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 102, 204, 0.12)';
      ctx.lineWidth = Math.max(4, R * 0.055);
      ctx.lineCap = 'round';
      for (var bi = 0; bi < 6; bi++) {
        var ba = thetaD + bi * (TWO_PI / 6);
        ctx.beginPath();
        ctx.arc(0, 0, rDrumOut + R * 0.03, ba - dDir * drumBlurArc, ba, dDir < 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.rotate(thetaD);

    // 6 bolted tabs / radial cooling lugs on outer drum
    for (var ti = 0; ti < 6; ti++) {
      var tabA = ti * (TWO_PI / 6);
      ctx.save();
      ctx.rotate(tabA);
      var tabW = R * 0.15;
      var tabH = R * 0.105;
      roundRectPath(ctx, rDrumOut - 3, -tabW * 0.5, tabH + 3, tabW, 3);
      // Tab 0 is Action Blue index lug so drum rotation N_d is unmistakably visible
      ctx.fillStyle = (ti === 0) ? C.blue : '#9ca3af';
      ctx.fill();
      ctx.strokeStyle = (ti === 0) ? '#004999' : C.steelDeep;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Bolt head on each lug
      ctx.beginPath();
      ctx.arc(rDrumOut + tabH * 0.42, 0, Math.max(2, R * 0.028), 0, TWO_PI);
      ctx.fillStyle = (ti === 0) ? '#ffffff' : '#e5e7eb';
      ctx.fill();
      ctx.strokeStyle = (ti === 0) ? '#003d80' : C.steelDark;
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();
    }

    // Metallic drum shell body
    var drumGrad = ctx.createRadialGradient(0, 0, rDrumIn, 0, 0, rDrumOut);
    drumGrad.addColorStop(0, '#d1d5db');
    drumGrad.addColorStop(0.45, '#9ca3af');
    drumGrad.addColorStop(0.85, '#6b7280');
    drumGrad.addColorStop(1, '#4b5563');

    ctx.beginPath();
    ctx.arc(0, 0, rDrumOut, 0, TWO_PI);
    ctx.arc(0, 0, rDrumIn, 0, TWO_PI, true);
    ctx.fillStyle = drumGrad;
    ctx.fill('evenodd');

    // Inner clutch chamber pearl background
    ctx.beginPath();
    ctx.arc(0, 0, rDrumIn, 0, TWO_PI);
    ctx.fillStyle = C.pearl;
    ctx.fill();

    // Heat glow on drum inner steel wall proportional to clutchTemp
    if (temp > 0.05) {
      var heatGrad = ctx.createRadialGradient(0, 0, rDrumIn * 0.80, 0, 0, rDrumIn);
      var heatAlpha = clamp(temp * 0.55, 0.05, 0.55);
      heatGrad.addColorStop(0, 'rgba(230, 119, 0, 0)');
      heatGrad.addColorStop(1, temp > 0.65
        ? ('rgba(217, 45, 32, ' + heatAlpha.toFixed(2) + ')')
        : ('rgba(230, 119, 0, ' + heatAlpha.toFixed(2) + ')'));
      ctx.beginPath();
      ctx.arc(0, 0, rDrumIn, 0, TWO_PI);
      ctx.fillStyle = heatGrad;
      ctx.fill();
    }

    // 12 machined steel ticks around drum face & inner wall to emphasize N_d rotation
    for (var mi = 0; mi < 12; mi++) {
      var ma = mi * (TWO_PI / 12);
      var isMajor = (mi % 2 === 0);
      ctx.beginPath();
      ctx.moveTo(Math.cos(ma) * (rDrumIn + 1.5), Math.sin(ma) * (rDrumIn + 1.5));
      ctx.lineTo(Math.cos(ma) * (rDrumOut - (isMajor ? 2 : 5)), Math.sin(ma) * (rDrumOut - (isMajor ? 2 : 5)));
      ctx.strokeStyle = (mi === 0) ? C.blue : (isMajor ? 'rgba(255,255,255,0.62)' : 'rgba(55,65,81,0.35)');
      ctx.lineWidth = (mi === 0) ? 2.6 : (isMajor ? 1.5 : 1);
      ctx.stroke();
    }

    // Crisp outer and inner drum outlines
    ctx.beginPath();
    ctx.arc(0, 0, rDrumOut, 0, TWO_PI);
    ctx.strokeStyle = C.steelDeep;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, rDrumIn, 0, TWO_PI);
    ctx.strokeStyle = (clutchState === 'locked')
      ? (Tc < -0.15 ? C.purple : C.blue)
      : (clutchState === 'slipping' ? C.amber : C.steelDark);
    ctx.lineWidth = (clutchState === 'disengaged') ? 1.5 : 2.3;
    ctx.stroke();

    ctx.restore();

    // 3. Air-Gap visual ring when disengaged
    if (clutchState === 'disengaged' && rShift > 2) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rDrumIn - rShift * 0.5, 0, TWO_PI);
      ctx.strokeStyle = 'rgba(110, 110, 115, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 4. Inner Spider, 3 Curved Friction Shoes, & 3 Coiled Return Springs (rotates strictly at theta_e)
    ctx.save();
    ctx.translate(cx, cy);

    // Subtle motion-blur arcs for engine shoes at high N_e
    if (Math.abs(Ne) > 350) {
      var engBlurArc = clamp(Math.abs(Ne) / 3600, 0, 1) * 0.38;
      var eDir = Ne >= 0 ? 1 : -1;
      ctx.save();
      ctx.strokeStyle = 'rgba(29, 29, 31, 0.08)';
      ctx.lineWidth = Math.max(4, (rShoeOuter - rShoeIn) * 0.5);
      ctx.lineCap = 'round';
      for (var eb = 0; eb < 3; eb++) {
        var ea = thetaE + eb * (TWO_PI / 3) + 0.78;
        ctx.beginPath();
        ctx.arc(0, 0, (rShoeOuter + rShoeIn) * 0.5, ea - eDir * engBlurArc, ea, eDir < 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.rotate(thetaE);

    var shoeArc = 1.54; // ~88.2 deg per shoe
    var rPin = R * 0.43;
    var rSpring = rShoeIn - rShift * 0.92 + R * 0.06;
    var springLeadOff = 0.24;
    var springTrailOff = shoeArc - 0.24;

    // 4a. Central 3-arm spider drive plate
    ctx.save();
    ctx.beginPath();
    for (var si = 0; si < 3; si++) {
      var pAng = si * (TWO_PI / 3) + 0.16;
      var nAng = pAng + TWO_PI / 3;
      var midAng = pAng + TWO_PI / 6;
      var px = Math.cos(pAng) * (rPin + R * 0.065);
      var py = Math.sin(pAng) * (rPin + R * 0.065);
      var mx = Math.cos(midAng) * (R * 0.24);
      var my = Math.sin(midAng) * (R * 0.24);
      if (si === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      ctx.quadraticCurveTo(mx, my, Math.cos(nAng) * (rPin + R * 0.065), Math.sin(nAng) * (rPin + R * 0.065));
    }
    ctx.closePath();
    ctx.fillStyle = '#cbd5e1';
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // 4b. Draw 3 Curved Friction Shoes
    for (var sh = 0; sh < 3; sh++) {
      var aStart = sh * (TWO_PI / 3) + 0.08;
      var aEnd = aStart + shoeArc;
      var aMid = (aStart + aEnd) * 0.5;
      var rInCurr = Math.max(R * 0.34, rShoeIn - rShift);

      // Shoe metallic casting body
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, rShoeMetal, aStart, aEnd, false);
      ctx.arc(0, 0, rInCurr, aEnd, aStart, true);
      ctx.closePath();

      var shoeGrad = ctx.createRadialGradient(0, 0, rInCurr, 0, 0, rShoeMetal);
      shoeGrad.addColorStop(0, '#e2e8f0');
      shoeGrad.addColorStop(0.55, '#cbd5e1');
      shoeGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = shoeGrad;
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Friction lining pad on outer circumference of shoe
      ctx.beginPath();
      ctx.arc(0, 0, rShoeOuter, aStart + 0.04, aEnd - 0.04, false);
      ctx.arc(0, 0, rShoeMetal, aEnd - 0.04, aStart + 0.04, true);
      ctx.closePath();
      ctx.fillStyle = (clutchState === 'slipping') ? '#7c2d12' : '#4a3728';
      ctx.fill();
      ctx.strokeStyle = (clutchState === 'slipping') ? '#ea580c' : '#291d14';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Glowing animated friction contact arc when slipping
      if (clutchState === 'slipping') {
        var glowAmt = clamp(Pslip / 900, 0.28, 1.0);
        var pulse = 0.78 + 0.22 * Math.sin(this.pulsePhase + sh * 2.1);
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, rDrumIn - 1.5, aStart + 0.05, aEnd - 0.05);
        ctx.strokeStyle = 'rgba(255, 115, 0, ' + (glowAmt * pulse).toFixed(2) + ')';
        ctx.lineWidth = clamp(R * 0.06, 3.5, 6.5);
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, rDrumIn - 1.5, aStart + 0.14, aEnd - 0.14);
        ctx.strokeStyle = 'rgba(255, 220, 90, ' + (glowAmt * 0.85 * pulse).toFixed(2) + ')';
        ctx.lineWidth = clamp(R * 0.024, 1.5, 2.8);
        ctx.stroke();
        ctx.restore();
      }

      // Radial guide slot on shoe leading end so pivot pin stays mechanically seated during expansion
      var slotA = aStart + 0.08;
      ctx.beginPath();
      ctx.moveTo(Math.cos(slotA) * (rPin - R * 0.03), Math.sin(slotA) * (rPin - R * 0.03));
      ctx.lineTo(Math.cos(slotA) * (rPin + R * 0.14), Math.sin(slotA) * (rPin + R * 0.14));
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
      ctx.lineWidth = Math.max(4, R * 0.055);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Pivot pin anchored to spider
      var pinX = Math.cos(slotA) * rPin;
      var pinY = Math.sin(slotA) * rPin;
      ctx.beginPath();
      ctx.arc(pinX, pinY, Math.max(3, R * 0.044), 0, TWO_PI);
      ctx.fillStyle = (sh === 0) ? C.ink : '#475569';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Weight-relief balancing hole on shoe body
      var holeR = (rInCurr + rShoeMetal) * 0.52;
      ctx.beginPath();
      ctx.arc(Math.cos(aMid) * holeR, Math.sin(aMid) * holeR, Math.max(2.4, R * 0.042), 0, TWO_PI);
      ctx.fillStyle = C.pearl;
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Outward centrifugal-force mini-arrow when shoes are expanding before contact
      if (clutchState === 'disengaged' && shoeExtend > 0.12) {
        var fa0 = rInCurr + R * 0.04;
        var fa1 = rShoeMetal - R * 0.03;
        drawArrow(
          ctx,
          Math.cos(aMid + 0.34) * fa0, Math.sin(aMid + 0.34) * fa0,
          Math.cos(aMid + 0.34) * fa1, Math.sin(aMid + 0.34) * fa1,
          C.amber, 1.8, 5.5
        );
      }

      ctx.restore();
    }

    // 4c. 3 Coiled Helical Return Springs connecting adjacent shoes (visibly stretch as shoeExtend 0 -> 1!)
    var springColor = (shoeExtend > 0.65)
      ? (clutchState === 'slipping' ? C.amber : C.blue)
      : '#475569';
    var springAmp = clamp(R * 0.044, 3.0, 5.2) * (1 - shoeExtend * 0.15); // subtly narrows as stretched
    for (var sp = 0; sp < 3; sp++) {
      var aFrom = sp * (TWO_PI / 3) + 0.08 + springTrailOff;
      var aTo = ((sp + 1) % 3) * (TWO_PI / 3) + 0.08 + springLeadOff;
      var sx1 = Math.cos(aFrom) * rSpring;
      var sy1 = Math.sin(aFrom) * rSpring;
      var sx2 = Math.cos(aTo) * rSpring;
      var sy2 = Math.sin(aTo) * rSpring;
      drawCoilSpring(ctx, sx1, sy1, sx2, sy2, 7, springAmp, springColor, clamp(R * 0.018, 1.4, 2.2));
    }

    // 4d. Central Crankshaft with Keyway Slot (clearly rotates at theta_e)
    var rShaft = R * 0.175;
    ctx.beginPath();
    ctx.arc(0, 0, rShaft, 0, TWO_PI);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, rShaft * 0.58, 0, TWO_PI);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();

    // Keyway notch + high-contrast dark crank index marker
    ctx.fillStyle = C.ink;
    ctx.fillRect(rShaft * 0.35, -rShaft * 0.18, rShaft * 0.62, rShaft * 0.36);

    ctx.restore();

    // 5. Tangential Sparks Particle System when Slipping
    if (clutchState === 'slipping' && safeDt > 0 && Math.abs(slipRpm) > 15) {
      var spawnRate = clamp(Pslip / 35, 6, 42); // sparks per sec
      var toSpawn = spawnRate * safeDt;
      var whole = Math.floor(toSpawn) + (Math.random() < (toSpawn - Math.floor(toSpawn)) ? 1 : 0);
      var sDir = slipRpm >= 0 ? 1 : -1;
      for (var k = 0; k < whole && this.sparks.length < 48; k++) {
        var shoeIdx = Math.floor(Math.random() * 3);
        var sparkAng = thetaE + shoeIdx * (TWO_PI / 3) + 0.2 + Math.random() * 1.25;
        var tangAng = sparkAng + sDir * (Math.PI * 0.5) + (Math.random() - 0.5) * 0.35;
        var spd = (65 + Math.random() * 95) * clamp(Math.abs(slipRpm) / 900, 0.45, 1.35);
        this.sparks.push({
          x: cx + Math.cos(sparkAng) * (rDrumIn - 1.5),
          y: cy + Math.sin(sparkAng) * (rDrumIn - 1.5),
          vx: Math.cos(tangAng) * spd,
          vy: Math.sin(tangAng) * spd,
          life: 0.16 + Math.random() * 0.24,
          maxLife: 0.40
        });
      }
    }

    // Update & render sparks
    if (this.sparks.length > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      for (var pi = this.sparks.length - 1; pi >= 0; pi--) {
        var p = this.sparks[pi];
        p.life -= safeDt;
        if (p.life <= 0) {
          this.sparks.splice(pi, 1);
          continue;
        }
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.vx *= (1 - safeDt * 2.8);
        p.vy *= (1 - safeDt * 2.8);
        var a = clamp(p.life / p.maxLife, 0, 1);
        ctx.strokeStyle = a > 0.55
          ? ('rgba(255, 215, 70, ' + a.toFixed(2) + ')')
          : ('rgba(255, 105, 0, ' + a.toFixed(2) + ')');
        ctx.lineWidth = 1.6 + a * 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 6. State-Specific Torque / Slip Arc Arrows around Drum Rim
    var rArrow = rDrumOut + Math.min(11, R * 0.11);
    if (clutchState === 'slipping' && Math.abs(slipRpm) > 10) {
      var cwSlip = slipRpm >= 0;
      drawArcArrow(ctx, cx, cy, rArrow, -0.55, 0.42, !cwSlip, C.amber, 2.5, 8);
      drawArcArrow(ctx, cx, cy, rArrow, Math.PI - 0.55, Math.PI + 0.42, !cwSlip, C.amber, 2.5, 8);
    } else if (clutchState === 'locked') {
      var isEngBrake = Tc < -0.15;
      var isDriving = Tc > 0.15;
      if (isDriving || isEngBrake) {
        var tCol = isEngBrake ? C.purple : (Tc > 6 ? C.green : C.blue);
        var rev = isEngBrake;
        for (var ai = 0; ai < 3; ai++) {
          var baseA = -Math.PI * 0.5 + ai * (TWO_PI / 3);
          var aA = rev ? (baseA + 0.36) : (baseA - 0.36);
          var aB = rev ? (baseA - 0.36) : (baseA + 0.36);
          drawArcArrow(ctx, cx, cy, rArrow, aA, aB, rev, tCol, 2.5, 8);
        }
      }
    }

    // 7. Compact Telemetry HUD Panel (Zero overlap with drum)
    this._renderHud(ctx, {
      sideLayout: sideLayout,
      compact: compact,
      hudX: hudX,
      hudW: hudW,
      w: w,
      h: h,
      clutchState: clutchState,
      shoeExtend: shoeExtend,
      Ne: Ne,
      Nd: Nd,
      Ncl: Ncl,
      slipRpm: slipRpm,
      Tc: Tc,
      Pslip: Pslip,
      temp: temp
    });
  };

  ClutchCutawayView.prototype._renderHud = function (ctx, d) {
    var isEngBrake = (d.clutchState === 'locked' && d.Tc < -0.15);
    var pillText, pillBg, pillBd, pillInk, pillDot;

    var narrowHud = d.hudW < 152;
    if (d.clutchState === 'disengaged') {
      pillText = d.shoeExtend > 0.18 ? (narrowHud ? 'ปลด (กาง)' : 'ปลด (กำลังกาง)') : 'ปลด (ว่าง)';
      pillBg = C.tint; pillBd = C.hairline; pillInk = C.muted; pillDot = '#8e8e93';
    } else if (d.clutchState === 'slipping') {
      pillText = narrowHud ? 'ลื่น (จับตัว)' : 'ลื่น (กำลังจับ)';
      pillBg = C.amberSoft; pillBd = C.amberBd; pillInk = C.amber; pillDot = C.amber;
    } else if (isEngBrake) {
      pillText = narrowHud ? 'เบรกเครื่อง' : 'จับแน่น · เบรกเครื่อง';
      pillBg = C.purpleSoft; pillBd = C.purpleBd; pillInk = C.purple; pillDot = C.purple;
    } else {
      pillText = narrowHud ? 'จับแน่น' : 'จับแน่น (ล็อก)';
      pillBg = C.blueSoft; pillBd = C.blueBd; pillInk = C.blue; pillDot = C.blue;
    }

    if (!d.sideLayout) {
      // Ultra-narrow fallback: bottom strip
      drawPill(ctx, 8, 8, pillText, {
        bg: pillBg, border: pillBd, color: pillInk, dotColor: pillDot,
        font: '600 10.5px ' + FONT_UI, height: 21
      });
      var sy = d.h - 56;
      roundRectPath(ctx, 8, sy, d.w - 16, 48, 8);
      ctx.fillStyle = C.pearl;
      ctx.fill();
      ctx.strokeStyle = C.hairline;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = '600 11px ' + FONT_MONO;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = C.ink;
      ctx.fillText('Ne ' + Math.round(d.Ne), 16, sy + 16);
      ctx.fillStyle = C.blue;
      ctx.fillText('Nd ' + Math.round(d.Nd), 96, sy + 16);
      ctx.fillStyle = Math.abs(d.slipRpm) > 20 ? C.amber : C.muted;
      ctx.fillText('Δ' + Math.round(d.slipRpm), 174, sy + 16);

      // Slim thermal bar
      this._drawThermalBar(ctx, 16, sy + 32, d.w - 32, 7, d.temp, true);
      return;
    }

    // Standard right-side precision HUD card
    var x = d.hudX;
    var y = 10;
    var hw = d.hudW;
    var hh = d.h - 20;
    var pad = d.compact ? 8 : 11;

    roundRectPath(ctx, x, y, hw, hh, 10);
    ctx.fillStyle = C.pearl;
    ctx.fill();
    ctx.strokeStyle = C.hairline;
    ctx.lineWidth = 1;
    ctx.stroke();

    var curY = y + pad;
    var innerW = hw - pad * 2;

    // State Pill (full width inside HUD)
    var pillH = d.compact ? 22 : 24;
    roundRectPath(ctx, x + pad, curY, innerW, pillH, pillH * 0.5);
    ctx.fillStyle = pillBg;
    ctx.fill();
    ctx.strokeStyle = pillBd;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x + pad + 10, curY + pillH * 0.5, 3.2, 0, TWO_PI);
    ctx.fillStyle = pillDot;
    ctx.fill();

    ctx.fillStyle = pillInk;
    ctx.font = '700 ' + (d.compact ? '10.5px ' : '11.5px ') + FONT_UI;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, x + pad + 18, curY + pillH * 0.5 + 0.5);
    curY += pillH + (d.compact ? 8 : 11);

    var slipDisp = Math.abs(d.slipRpm) < 0.5 ? 0 : Math.round(d.slipRpm);
    var tcDisp = Math.abs(d.Tc) < 0.05 ? 0 : d.Tc;
    // Metric Rows (strictly collision-free across both 1440px and 1100px viewports)
    var rows = [
      { lbl: narrowHud ? 'N_e' : 'เครื่อง N_e', val: Math.round(d.Ne) + ' rpm', col: C.ink, dot: C.ink },
      { lbl: narrowHud ? 'N_d' : 'ดรัม N_d', val: Math.round(d.Nd) + ' rpm', col: C.blue, dot: C.blue },
      {
        lbl: narrowHud ? 'ΔN' : 'ลื่น ΔN',
        val: (slipDisp > 0 ? '+' : '') + slipDisp + ' rpm',
        col: (d.clutchState === 'slipping' ? C.amber : C.muted),
        dot: null
      },
      {
        lbl: narrowHud ? 'T_c' : 'แรงบิด T_c',
        val: (tcDisp > 0.05 ? '+' : '') + fmt(tcDisp, 1) + ' N·m',
        col: (isEngBrake ? C.purple : (tcDisp > 0.2 ? C.green : C.muted)),
        dot: null
      }
    ];

    if (!d.compact || d.h >= 255) {
      rows.push({
        lbl: narrowHud ? 'P_slip' : 'กำลังลื่น',
        val: Math.round(d.Pslip) + ' W',
        col: d.Pslip > 80 ? C.amber : C.muted,
        dot: null
      });
    }

    var bottomReserve = d.compact ? 42 : 52;
    var rowArea = Math.max(80, (y + hh - bottomReserve) - curY);
    var rowStep = Math.min(d.compact ? 25 : 30, rowArea / rows.length);

    for (var ri = 0; ri < rows.length; ri++) {
      var r = rows[ri];
      var ry = curY + ri * rowStep;

      if (ri > 0) {
        ctx.beginPath();
        ctx.moveTo(x + pad, ry - 3);
        ctx.lineTo(x + hw - pad, ry - 3);
        ctx.strokeStyle = C.grid;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      var lx = x + pad;
      if (r.dot) {
        ctx.beginPath();
        ctx.arc(lx + 3, ry + rowStep * 0.36, 2.7, 0, TWO_PI);
        ctx.fillStyle = r.dot;
        ctx.fill();
        lx += 9;
      }

      ctx.font = '500 ' + (d.compact ? '10px ' : '11px ') + FONT_UI;
      ctx.fillStyle = C.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.lbl, lx, ry + rowStep * 0.38);

      ctx.font = '700 ' + (d.compact ? '11px ' : '12.5px ') + FONT_MONO;
      ctx.fillStyle = r.col;
      ctx.textAlign = 'right';
      ctx.fillText(r.val, x + hw - pad, ry + rowStep * 0.38);
    }

    // Slim Thermal Bar at bottom of HUD
    var barY = y + hh - (d.compact ? 30 : 38);
    var tempLabel = d.temp > 0.72 ? 'ร้อนจัด!' : (d.temp > 0.35 ? 'อุ่น' : 'ปกติ');
    var tempCol = d.temp > 0.72 ? C.red : (d.temp > 0.35 ? C.amber : C.green);

    ctx.font = '600 ' + (d.compact ? '10px ' : '10.5px ') + FONT_UI;
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('อุณหภูมิคลัตช์', x + pad, barY - 3);

    ctx.fillStyle = tempCol;
    ctx.textAlign = 'right';
    ctx.fillText(tempLabel + ' ' + Math.round(d.temp * 100) + '%', x + hw - pad, barY - 3);

    this._drawThermalBar(ctx, x + pad, barY, innerW, d.compact ? 7 : 8, d.temp, false);

    // Subtle shoe-extension micro-caption
    if (!d.compact) {
      ctx.font = '500 9.5px ' + FONT_UI;
      ctx.fillStyle = C.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('คลัตช์จับที่ ' + Math.round(d.Ncl) + ' rpm', x + pad, barY + 12);
    }
  };

  ClutchCutawayView.prototype._drawThermalBar = function (ctx, x, y, w, h, temp, compact) {
    roundRectPath(ctx, x, y, w, h, h * 0.5);
    ctx.fillStyle = '#e5e7eb';
    ctx.fill();

    var fillW = Math.max(temp > 0.01 ? h : 0, w * clamp(temp, 0, 1));
    if (fillW > 0) {
      var grad = ctx.createLinearGradient(x, y, x + w, y);
      grad.addColorStop(0, C.green);
      grad.addColorStop(0.5, C.amber);
      grad.addColorStop(1, C.red);
      ctx.save();
      roundRectPath(ctx, x, y, fillW, h, h * 0.5);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }
    if (!compact) {
      roundRectPath(ctx, x, y, w, h, h * 0.5);
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  };

  /* ==========================================================================
   * 2. KartRoadView — รถโกคาร์ต G7, ล้อบนถนน, โซ่/เกียร์ & เวกเตอร์แรง
   * ========================================================================== */
  function KartRoadView(canvas) {
    BaseCanvasView.call(this, canvas);
    this.displaySlopeDeg = 0;
    this.smoke = [];
    this.skidMarks = [];
    this.exhaust = [];
    this.lastX = 0;
    this.lastT = 0;
    this.animT = 0;
  }
  KartRoadView.prototype = Object.create(BaseCanvasView.prototype);
  KartRoadView.prototype.constructor = KartRoadView;

  KartRoadView.prototype.render = function (state, dt) {
    if (!this.beginFrame(C.bg)) return;
    state = state || {};
    var safeDt = (typeof dt === 'number' && isFinite(dt) && dt >= 0) ? Math.min(dt, 0.1) : 1 / 60;
    this.animT += safeDt;

    var ctx = this.ctx;
    var w = this.w;
    var h = this.h;

    var simT = num(state.t, 0);
    var xPos = num(state.x, 0);
    var slopeDeg = num(state.slopeDeg, 0);
    var trackMode = state.trackMode || 'free';
    var hasMinimap = (trackMode === 'g7_11' || trackMode === 'g7_13');
    var engineRunning = state.engineRunning !== false;
    var throttleAct = clamp(num(state.throttleActual, 0), 0, 1);
    var thetaE = num(state.theta_e, 0);
    var thetaW = num(state.theta_w, 0);
    var v = num(state.v, 0);
    var a = num(state.a, 0);
    var gear = state.gear || 'N';
    var grindTimer = num(state.grindTimer, 0);
    var lastShift = state.lastShift || null;
    var wheelSpinning = !!state.wheelSpinning;
    var wheelLocked = !!state.wheelLocked;
    var Nrear = num(state.N_rear, 750);
    var Fdrive = num(state.F_drive, 0);
    var Fresist = num(state.F_resist, 0);
    var Fbrake = num(state.F_brake, 0);
    var slipRatio = num(state.slipRatio, 0);

    // Clear trail particles on simulation reset or large jump
    if (simT < this.lastT - 0.1 || Math.abs(xPos - this.lastX) > 4) {
      this.smoke.length = 0;
      this.skidMarks.length = 0;
      this.exhaust.length = 0;
      this.displaySlopeDeg = slopeDeg;
    } else {
      var smoothAlpha = 1 - Math.exp(-safeDt * 11);
      this.displaySlopeDeg = lerp(this.displaySlopeDeg, slopeDeg, smoothAlpha);
    }
    this.lastT = simT;
    this.lastX = xPos;

    // 1. Subtle Workshop Sky/Wall Gradient
    var bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#fafafc');
    bgGrad.addColorStop(1, '#ffffff');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. Top-edge 28 m Track Progress Minimap (for g7_11 / g7_13)
    var topContentY = 10;
    if (hasMinimap) {
      var mapH = h < 270 ? 34 : 40;
      this._drawTrackMinimap(ctx, 10, 8, w - 20, mapH, xPos, trackMode);
      topContentY = 8 + mapH + 6;
    }

    // 3. Responsive Kart & Road Coordinate Geometry
    var availH = h - topContentY;
    var R = clamp(Math.min(w * 0.068, availH * 0.145), 20, 38);
    var pxPerM = R / WHEEL_RADIUS_M; // Exact physical scale: 16 cm tire radius = R px
    var Rf = R * 0.78;
    var WB = R * 6.15;

    var slopeRad = this.displaySlopeDeg * Math.PI / 180;
    var cosA = Math.cos(slopeRad);
    var sinA = Math.sin(slopeRad);

    // Position rear tire contact patch so tilted kart + force vectors stay cleanly inside viewport
    var pivotX = w * 0.36;
    var slopeYComp = clamp(this.displaySlopeDeg, -5, 15) * (availH * 0.0038);
    var pivotY = topContentY + availH * 0.72 + slopeYComp;
    pivotY = clamp(pivotY, topContentY + R * 4.2, h - Math.max(46, availH * 0.22));

    // Update skid marks & smoke particles
    this._updateParticles(safeDt, xPos, v, wheelSpinning, wheelLocked, engineRunning, throttleAct);

    // 4. Draw Tilted Road, Distance Markers, Skid Marks, & G7 Kart
    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(-slopeRad);

    // 4a. Road Slab & Pavement Texture (scrolling strictly at state.x)
    var roadSpan = Math.max(w, h) * 1.4;
    var roadDepth = Math.max(140, h * 0.6);

    var roadGrad = ctx.createLinearGradient(0, 0, 0, roadDepth);
    roadGrad.addColorStop(0, '#ebedf0');
    roadGrad.addColorStop(0.28, '#e3e6eb');
    roadGrad.addColorStop(1, '#dcdfe5');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(-roadSpan, 0, roadSpan * 2, roadDepth);

    // Track zone color stripe along pavement edge in G7 modes
    if (hasMinimap) {
      this._drawZoneStripe(ctx, xPos, pxPerM, roadSpan);
    }

    // Scrolling asphalt aggregate dots (anchored to world meters)
    var firstDotM = Math.floor(xPos - roadSpan / pxPerM);
    var lastDotM = Math.ceil(xPos + roadSpan / pxPerM);
    ctx.fillStyle = 'rgba(75, 85, 99, 0.16)';
    for (var dm = firstDotM; dm <= lastDotM; dm++) {
      var baseRx = (dm - xPos) * pxPerM;
      for (var sub = 0; sub < 5; sub++) {
        // Deterministic pseudo-random pebble pattern per meter
        var hash = Math.sin(dm * 12.9898 + sub * 78.233) * 43758.5453;
        var frac = hash - Math.floor(hash);
        var px = baseRx + (sub + frac * 0.7) * (pxPerM / 5);
        var py = 6 + ((sub * 17 + Math.abs(dm) * 7) % 24);
        ctx.fillRect(px, py, 2.2, 1.4);
      }
    }

    // Top road surface crisp line
    ctx.beginPath();
    ctx.moveTo(-roadSpan, 0);
    ctx.lineTo(roadSpan, 0);
    ctx.strokeStyle = C.steelDeep;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Scrolling 1 m Distance Markers strictly locked to state.x
    ctx.save();
    ctx.font = '600 9.5px ' + FONT_MONO;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (var m = firstDotM; m <= lastDotM; m++) {
      var mx = (m - xPos) * pxPerM;
      if (mx < -roadSpan * 0.9 || mx > roadSpan * 0.9) continue;

      var isKeyZone = hasMinimap && (m === 0 || m === 3 || m === 8 || m === 28);
      ctx.beginPath();
      ctx.moveTo(mx, 0);
      ctx.lineTo(mx, isKeyZone ? 11 : 7);
      ctx.strokeStyle = isKeyZone ? C.blue : '#64748b';
      ctx.lineWidth = isKeyZone ? 2 : 1.2;
      ctx.stroke();

      ctx.fillStyle = isKeyZone ? C.blue : C.muted;
      ctx.fillText(m + 'm', mx, isKeyZone ? 12 : 9);

      // Finish flag post at 28 m in G7 track modes
      if (hasMinimap && m === 28) {
        this._drawFinishFlag(ctx, mx, R * 2.6);
      }
    }
    ctx.restore();

    // Animated rubber skid streaks on pavement
    if (this.skidMarks.length > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      for (var sk = 0; sk < this.skidMarks.length; sk++) {
        var mark = this.skidMarks[sk];
        var sx1 = (mark.x1 - xPos) * pxPerM;
        var sx2 = (mark.x2 - xPos) * pxPerM;
        if (Math.max(sx1, sx2) < -roadSpan || Math.min(sx1, sx2) > roadSpan) continue;
        ctx.strokeStyle = mark.type === 'lock'
          ? ('rgba(180, 83, 9, ' + (mark.alpha * 0.65).toFixed(2) + ')')
          : ('rgba(24, 24, 27, ' + (mark.alpha * 0.72).toFixed(2) + ')');
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(sx1, 1.5);
        ctx.lineTo(sx2, 1.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4b. Rising Smoke Puffs (behind rear tire) & Exhaust Puffs
    this._drawParticles(ctx, xPos, pxPerM);

    // 4c. G7 Go-Kart Engineering Side-View Illustration
    this._drawKart(ctx, {
      R: R,
      Rf: Rf,
      WB: WB,
      thetaE: thetaE,
      thetaW: thetaW,
      thetaFront: xPos / (WHEEL_RADIUS_M * 0.78),
      gear: gear,
      grindTimer: grindTimer,
      wheelSpinning: wheelSpinning,
      wheelLocked: wheelLocked,
      engineRunning: engineRunning,
      throttleAct: throttleAct
    });

    // 4d. Tread-slip visual indicator right at tire-road contact patch
    if (wheelSpinning) {
      ctx.save();
      var slipWave = (this.animT * 18) % 1;
      for (var sw = 0; sw < 3; sw++) {
        var offX = -R * 0.25 - ((sw / 3 + slipWave) % 1) * R * 1.15;
        ctx.strokeStyle = 'rgba(217, 45, 32, 0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(offX, -2);
        ctx.lineTo(offX - 7, -2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4e. Live Force Vectors at Rear Tire Contact Patch (drawn in tilted road frame!)
    var forceScale = clamp(w * 0.14, 52, 92) / 800; // px per N
    var maxVecLen = clamp(w * 0.21, 74, 128);
    var fRet = Math.max(0, Fresist + Fbrake);
    var lenDrive = Fdrive > 12 ? clamp(Fdrive * forceScale, 20, maxVecLen) : 0;
    var lenEngineBrake = Fdrive < -15 ? clamp(Math.abs(Fdrive) * forceScale, 18, maxVecLen * 0.75) : 0;
    var lenResist = fRet > 12 ? clamp(fRet * forceScale, 20, maxVecLen) : 0;
    var maxNLen = clamp((h - pivotY) * 0.62, 26, 54);
    var lenNormal = clamp((Nrear / 1000) * maxNLen, 22, maxNLen);

    // Green forward traction vector F_ขับ
    if (lenDrive > 0) {
      drawArrow(ctx, 5, 4, 5 + lenDrive, 4, C.green, 3.0, 9);
    } else if (lenEngineBrake > 0) {
      drawArrow(ctx, -5, -4, -5 - lenEngineBrake, -4, C.purple, 2.6, 8);
    }

    // Red backward resistance/brake vector F_ต้าน
    if (lenResist > 0) {
      drawArrow(ctx, -5, 4, -5 - lenResist, 4, C.red, 3.0, 9);
    }

    // Blue upward normal reaction vector N_หลัง (pointing upward into contact patch)
    if (Nrear > 50) {
      drawArrow(ctx, 0, 12 + lenNormal, 0, 2, C.blue, 2.8, 8.5);
    }

    // Contact patch crisp origin dot
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, TWO_PI);
    ctx.fillStyle = C.ink;
    ctx.fill();

    ctx.restore(); // Exit tilted road space -> back to crisp horizontal screen space

    // 5. Screen-Space Horizontal Force Vector Labels (never rotated, never clipped!)
    var proj = function (rx, ry) {
      return {
        x: pivotX + rx * cosA + ry * sinA,
        y: pivotY - rx * sinA + ry * cosA
      };
    };

    if (lenDrive > 0) {
      var pDrv = proj(10 + lenDrive, 17);
      var lblDrv = 'Fขับ ' + Math.round(Fdrive) + ' N';
      drawPill(ctx, clamp(pDrv.x, 46, w - 48), clamp(pDrv.y, topContentY + 6, h - 24), lblDrv, {
        bg: 'rgba(238, 250, 241, 0.94)', border: C.greenBd, color: C.green,
        font: '700 10.5px ' + FONT_MONO, height: 19, padX: 6, align: 'center'
      });
    } else if (lenEngineBrake > 0) {
      var pEb = proj(-10 - lenEngineBrake, -18);
      drawPill(ctx, clamp(pEb.x, 54, w - 54), clamp(pEb.y, topContentY + 6, h - 24), 'เบรกเครื่อง ' + Math.round(Math.abs(Fdrive)) + ' N', {
        bg: 'rgba(241, 241, 254, 0.94)', border: C.purpleBd, color: C.purple,
        font: '700 10px ' + FONT_UI, height: 19, padX: 6, align: 'center'
      });
    }

    if (lenResist > 0) {
      var pRes = proj(-10 - lenResist, 17);
      var lblRes = 'Fต้าน ' + Math.round(fRet) + ' N';
      drawPill(ctx, clamp(pRes.x, 48, w - 48), clamp(pRes.y, topContentY + 6, h - 24), lblRes, {
        bg: 'rgba(254, 241, 242, 0.94)', border: C.redBd, color: C.red,
        font: '700 10.5px ' + FONT_MONO, height: 19, padX: 6, align: 'center'
      });
    }

    if (Nrear > 50) {
      var pNorm = proj(0, 15 + lenNormal);
      var lblN = 'Nหลัง ' + Math.round(Nrear) + ' N';
      drawPill(ctx, clamp(pNorm.x, 52, w - 52), clamp(pNorm.y, topContentY + 6, h - 22), lblN, {
        bg: 'rgba(237, 245, 255, 0.94)', border: C.blueBd, color: C.blue,
        font: '700 10.5px ' + FONT_MONO, height: 19, padX: 6, align: 'center'
      });
    }

    // 6. Dynamic Event Callouts (Wheelspin / Wheel Lockup / Gear Grind)
    if (wheelSpinning) {
      var pSpin = proj(-R * 1.15, -R * 1.95);
      var spinPct = Math.round(clamp(Math.abs(slipRatio) * 100, 0, 999));
      drawPill(ctx, clamp(pSpin.x, 42, w - 52), clamp(pSpin.y, topContentY + 24, h - 40),
        'ล้อฟรี!' + (spinPct > 10 ? ' ' + spinPct + '%' : ''), {
          bg: C.red, border: '#b42318', color: '#ffffff',
          font: '700 11px ' + FONT_UI, height: 22, padX: 9, align: 'center'
        });
    } else if (wheelLocked) {
      var pLock = proj(-R * 1.15, -R * 1.95);
      drawPill(ctx, clamp(pLock.x, 42, w - 52), clamp(pLock.y, topContentY + 24, h - 40), 'ล้อล็อก!', {
        bg: C.amber, border: '#b55b00', color: '#ffffff',
        font: '700 11px ' + FONT_UI, height: 22, padX: 9, align: 'center'
      });
    }

    if (grindTimer > 0) {
      var pGrind = proj(-R * 0.62, -R * 3.15);
      var isOver = lastShift && lastShift.type === 'overrev';
      drawPill(ctx, clamp(pGrind.x, 56, w - 56), clamp(pGrind.y, topContentY + 24, h - 48),
        isOver ? 'รอบพุ่งเกินขีด!' : 'เฟืองบด!', {
          bg: C.red, border: '#912018', color: '#ffffff',
          font: '700 11px ' + FONT_UI, height: 22, padX: 9, align: 'center'
        });
    }

    // 7. Clean Corner Readout Strip (x, slope θ, acceleration a)
    var chipY = topContentY + 2;
    var c1 = drawPill(ctx, 10, chipY, 'ระยะ ' + fmt(xPos, 1) + ' m', {
      bg: 'rgba(255,255,255,0.92)', border: C.hairline, color: C.ink,
      font: '600 10.5px ' + FONT_MONO, height: 21, padX: 7
    });
    var slopeDisp = Math.abs(slopeDeg) < 0.05 ? 0 : slopeDeg;
    var slopeCol = Math.abs(slopeDisp) > 0.4 ? (slopeDisp > 0 ? C.amber : C.blue) : C.muted;
    var c2 = drawPill(ctx, c1.x + c1.w + 5, chipY, 'θ ' + (slopeDisp > 0.05 ? '+' : '') + fmt(slopeDisp, 1) + '°', {
      bg: 'rgba(255,255,255,0.92)', border: C.hairline, color: slopeCol,
      font: '600 10.5px ' + FONT_MONO, height: 21, padX: 7
    });
    var aDisp = Math.abs(a) < 0.005 ? 0 : a;
    var accCol = aDisp > 0.15 ? C.green : (aDisp < -0.25 ? C.red : C.muted);
    drawPill(ctx, c2.x + c2.w + 5, chipY, 'a ' + (aDisp >= 0 ? '+' : '') + fmt(aDisp, 2) + ' m/s²', {
      bg: 'rgba(255,255,255,0.92)', border: C.hairline, color: accCol,
      font: '600 10.5px ' + FONT_MONO, height: 21, padX: 7
    });

    if (!engineRunning) {
      drawPill(ctx, w - 10, chipY, 'เครื่องดับ', {
        bg: C.redSoft, border: C.redBd, color: C.red, dotColor: C.red,
        font: '700 10.5px ' + FONT_UI, height: 21, padX: 8, align: 'right'
      });
    }
  };

  KartRoadView.prototype._drawTrackMinimap = function (ctx, x, y, w, h, xPos, trackMode) {
    var hillDeg = trackMode === 'g7_13' ? 13 : 11;

    ctx.save();
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fillStyle = 'rgba(250, 250, 252, 0.96)';
    ctx.fill();
    ctx.strokeStyle = C.hairline;
    ctx.lineWidth = 1;
    ctx.stroke();

    var padL = 12;
    var padR = 12;
    var innerW = Math.max(80, w - padL - padR);
    var totalM = 30; // 0..28m course + 2m finish pad
    var xOf = function (m) { return x + padL + (clamp(m, 0, totalM) / totalM) * innerW; };
    var yBase = y + h - 8;
    var yTop = y + 11;
    var yOf = function (m) {
      if (m <= 8) return yBase;
      if (m >= 28) return yTop;
      return lerp(yBase, yTop, (m - 8) / 20);
    };

    // Shaded zone fills
    // 0-3m launch
    ctx.fillStyle = 'rgba(0, 102, 204, 0.10)';
    ctx.fillRect(xOf(0), y + 2, xOf(3) - xOf(0), h - 4);
    // 3-8m shift zone
    ctx.fillStyle = 'rgba(230, 119, 0, 0.10)';
    ctx.fillRect(xOf(3), y + 2, xOf(8) - xOf(3), h - 4);
    // 8-28m slope polygon
    ctx.beginPath();
    ctx.moveTo(xOf(8), yBase);
    ctx.lineTo(xOf(28), yTop);
    ctx.lineTo(xOf(28), yBase);
    ctx.closePath();
    ctx.fillStyle = 'rgba(31, 138, 76, 0.12)';
    ctx.fill();

    // Elevation profile path
    ctx.beginPath();
    ctx.moveTo(xOf(0), yBase);
    ctx.lineTo(xOf(8), yBase);
    ctx.lineTo(xOf(28), yTop);
    ctx.lineTo(xOf(30), yTop);
    ctx.strokeStyle = C.steelDark;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Active progress stroke up to kart xPos
    ctx.beginPath();
    ctx.moveTo(xOf(0), yBase);
    var cx = clamp(xPos, 0, totalM);
    if (cx <= 8) {
      ctx.lineTo(xOf(cx), yBase);
    } else if (cx <= 28) {
      ctx.lineTo(xOf(8), yBase);
      ctx.lineTo(xOf(cx), yOf(cx));
    } else {
      ctx.lineTo(xOf(8), yBase);
      ctx.lineTo(xOf(28), yTop);
      ctx.lineTo(xOf(cx), yTop);
    }
    ctx.strokeStyle = C.blue;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Zone boundary ticks & concise labels
    ctx.font = '600 ' + (w < 420 ? '8.5px ' : '9.5px ') + FONT_UI;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    ctx.fillStyle = C.blue;
    ctx.fillText(w < 390 ? '0-3m' : '0-3m ออกตัว', (xOf(0) + xOf(3)) * 0.5, y + 3);
    ctx.fillStyle = C.amber;
    ctx.fillText(w < 410 ? '3-8m เปลี่ยนเกียร์' : '3-8m ชะลอเปลี่ยนเกียร์', (xOf(3) + xOf(8)) * 0.5, y + 3);
    ctx.fillStyle = C.green;
    ctx.fillText('8-28m เนิน ' + hillDeg + '°', (xOf(8) + xOf(28)) * 0.5, y + 3);

    // Finish line marker at 28m
    ctx.beginPath();
    ctx.moveTo(xOf(28), y + 3);
    ctx.lineTo(xOf(28), yBase);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2, 2]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Live Kart Dot on elevation silhouette
    var kx = xOf(cx);
    var ky = yOf(cx);
    ctx.beginPath();
    ctx.arc(kx, ky, 5.5, 0, TWO_PI);
    ctx.fillStyle = 'rgba(0, 102, 204, 0.22)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(kx, ky, 3.6, 0, TWO_PI);
    ctx.fillStyle = xPos >= 28 ? C.green : C.blue;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();
  };

  KartRoadView.prototype._drawZoneStripe = function (ctx, xPos, pxPerM, roadSpan) {
    var segs = [
      { a: 0, b: 3, col: 'rgba(0, 102, 204, 0.35)' },
      { a: 3, b: 8, col: 'rgba(230, 119, 0, 0.38)' },
      { a: 8, b: 28, col: 'rgba(31, 138, 76, 0.35)' }
    ];
    for (var i = 0; i < segs.length; i++) {
      var x1 = (segs[i].a - xPos) * pxPerM;
      var x2 = (segs[i].b - xPos) * pxPerM;
      if (x2 < -roadSpan || x1 > roadSpan) continue;
      ctx.fillStyle = segs[i].col;
      ctx.fillRect(x1, 1, x2 - x1, 4.5);
    }
  };

  KartRoadView.prototype._drawFinishFlag = function (ctx, fx, postH) {
    ctx.save();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fx, 0);
    ctx.lineTo(fx, -postH);
    ctx.stroke();

    var fw = 18;
    var fh = 12;
    var cols = 4;
    var rows = 2;
    var cw = fw / cols;
    var ch = fh / rows;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        ctx.fillStyle = ((r + c) % 2 === 0) ? C.ink : '#ffffff';
        ctx.fillRect(fx + c * cw, -postH + r * ch, cw, ch);
      }
    }
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(fx, -postH, fw, fh);
    ctx.restore();
  };

  KartRoadView.prototype._updateParticles = function (dt, xPos, v, wheelSpinning, wheelLocked, engineRunning, throttleAct) {
    if (dt <= 0) return;

    // Skid marks
    if (wheelSpinning || (wheelLocked && Math.abs(v) > 0.2)) {
      var mType = wheelSpinning ? 'spin' : 'lock';
      var prev = this.skidMarks.length > 0 ? this.skidMarks[this.skidMarks.length - 1] : null;
      if (prev && prev.type === mType && Math.abs(prev.x2 - xPos) < 0.25) {
        prev.x2 = xPos;
        prev.alpha = 1;
      } else {
        this.skidMarks.push({ x1: xPos - 0.04, x2: xPos + 0.02, type: mType, alpha: 1 });
        if (this.skidMarks.length > 48) this.skidMarks.shift();
      }
    }
    for (var si = this.skidMarks.length - 1; si >= 0; si--) {
      this.skidMarks[si].alpha -= dt * 0.16;
      if (this.skidMarks[si].alpha <= 0.03 || Math.abs(xPos - this.skidMarks[si].x2) > 5.5) {
        this.skidMarks.splice(si, 1);
      }
    }

    // Tire smoke puffs
    if (wheelSpinning && Math.random() < clamp(dt * 32, 0.2, 0.95) && this.smoke.length < 36) {
      this.smoke.push({
        worldX: xPos - 0.05 - Math.random() * 0.05,
        y: -0.02,
        vx: -0.55 - Math.random() * 0.9,
        vy: -0.22 - Math.random() * 0.35,
        r: 4 + Math.random() * 4,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.80,
        col: '105,112,122'
      });
    } else if (wheelLocked && Math.abs(v) > 0.45 && Math.random() < clamp(dt * 20, 0.15, 0.8) && this.smoke.length < 36) {
      this.smoke.push({
        worldX: xPos - 0.03,
        y: -0.015,
        vx: -0.25 - Math.random() * 0.4,
        vy: -0.18 - Math.random() * 0.22,
        r: 3.5 + Math.random() * 3,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.60,
        col: '150,110,65'
      });
    }

    for (var pi = this.smoke.length - 1; pi >= 0; pi--) {
      var p = this.smoke[pi];
      p.life -= dt;
      if (p.life <= 0) {
        this.smoke.splice(pi, 1);
        continue;
      }
      p.worldX += p.vx * dt;
      p.y += p.vy * dt;
      p.r += dt * 15;
    }

    // Subtle exhaust puffs when engine running & throttle open
    if (engineRunning && throttleAct > 0.12 && Math.random() < dt * (8 + throttleAct * 14) && this.exhaust.length < 18) {
      this.exhaust.push({
        worldX: xPos - 0.06,
        y: -0.49,
        vx: -0.7 - throttleAct * 0.8,
        vy: -0.15 - Math.random() * 0.18,
        r: 2.2,
        life: 0.28 + Math.random() * 0.18,
        maxLife: 0.46
      });
    }
    for (var ei = this.exhaust.length - 1; ei >= 0; ei--) {
      var ep = this.exhaust[ei];
      ep.life -= dt;
      if (ep.life <= 0) {
        this.exhaust.splice(ei, 1);
        continue;
      }
      ep.worldX += ep.vx * dt;
      ep.y += ep.vy * dt;
      ep.r += dt * 9;
    }
  };

  KartRoadView.prototype._drawParticles = function (ctx, xPos, pxPerM) {
    ctx.save();
    for (var i = 0; i < this.smoke.length; i++) {
      var p = this.smoke[i];
      var alpha = clamp(p.life / p.maxLife, 0, 1) * 0.42;
      ctx.beginPath();
      ctx.arc((p.worldX - xPos) * pxPerM, p.y * pxPerM, p.r, 0, TWO_PI);
      ctx.fillStyle = 'rgba(' + p.col + ', ' + alpha.toFixed(2) + ')';
      ctx.fill();
    }
    for (var j = 0; j < this.exhaust.length; j++) {
      var ep = this.exhaust[j];
      var ea = clamp(ep.life / ep.maxLife, 0, 1) * 0.22;
      ctx.beginPath();
      ctx.arc((ep.worldX - xPos) * pxPerM, ep.y * pxPerM, ep.r, 0, TWO_PI);
      ctx.fillStyle = 'rgba(120, 125, 135, ' + ea.toFixed(2) + ')';
      ctx.fill();
    }
    ctx.restore();
  };

  KartRoadView.prototype._drawKart = function (ctx, k) {
    var R = k.R;
    var Rf = k.Rf;
    var WB = k.WB;

    // 1. Subtle ground contact shadow beneath chassis
    ctx.save();
    ctx.fillStyle = 'rgba(29, 29, 31, 0.08)';
    ctx.beginPath();
    ctx.ellipse(WB * 0.48, -1, WB * 0.56, R * 0.14, 0, 0, TWO_PI);
    ctx.fill();
    ctx.restore();

    // 2. Tubular Steel Chassis Frame
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Lower floor pan & main side rail
    var frameY = -R * 0.78;
    ctx.beginPath();
    ctx.moveTo(-R * 1.12, frameY - R * 0.12);
    ctx.lineTo(WB + R * 0.92, frameY);
    ctx.lineTo(WB + R * 0.52, frameY - R * 0.72); // angled nose cone
    ctx.lineTo(WB - R * 0.65, frameY - R * 0.95);
    ctx.lineTo(WB - R * 1.55, frameY - R * 1.62); // steering column hoop
    ctx.lineTo(WB - R * 2.15, frameY);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(3.2, R * 0.135);
    ctx.stroke();

    // Frame metallic highlight
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1, R * 0.038);
    ctx.stroke();

    // Rear engine sub-frame & raised deck supporting engine + gearbox cleanly above rear wheel
    ctx.beginPath();
    ctx.moveTo(-R * 1.15, frameY - R * 0.12);
    ctx.lineTo(-R * 1.02, frameY - R * 1.24);
    ctx.lineTo(R * 1.30, frameY - R * 1.24);
    ctx.lineTo(R * 1.40, frameY);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(2.6, R * 0.105);
    ctx.stroke();

    // Nose fairing aerodynamic shell
    ctx.beginPath();
    ctx.moveTo(WB + R * 0.92, frameY - R * 0.04);
    ctx.quadraticCurveTo(WB + R * 0.72, frameY - R * 0.82, WB - R * 0.62, frameY - R * 0.96);
    ctx.lineTo(WB - R * 0.62, frameY - R * 0.12);
    ctx.closePath();
    ctx.fillStyle = '#edf5ff';
    ctx.fill();
    ctx.strokeStyle = C.blue;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Small "G7" racing decal on nose fairing
    if (R >= 24) {
      ctx.font = '700 ' + Math.round(R * 0.30) + 'px ' + FONT_MONO;
      ctx.fillStyle = C.blue;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('G7', WB + R * 0.08, frameY - R * 0.44);
    }

    // Steering shaft & wheel
    var stX = WB - R * 1.52;
    var stY = frameY - R * 1.55;
    ctx.beginPath();
    ctx.moveTo(WB - R * 0.35, frameY - R * 0.15);
    ctx.lineTo(stX, stY);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(2, R * 0.08);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(stX - R * 0.12, stY - R * 0.28);
    ctx.lineTo(stX + R * 0.12, stY + R * 0.28);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = Math.max(2.8, R * 0.11);
    ctx.stroke();
    ctx.restore();

    // 3. Driver Silhouette & Racing Bucket Seat (clean minimal technical profile)
    ctx.save();
    // Bucket seat shell
    ctx.beginPath();
    ctx.moveTo(R * 1.55, frameY - R * 1.72);
    ctx.quadraticCurveTo(R * 1.50, frameY - R * 0.22, R * 2.15, frameY - R * 0.08);
    ctx.lineTo(R * 3.18, frameY - R * 0.10);
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = Math.max(3.5, R * 0.14);
    ctx.lineCap = 'round';
    ctx.stroke();

    // Driver torso & legs
    ctx.fillStyle = '#52525b';
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(R * 1.72, frameY - R * 1.98); // shoulder
    ctx.lineTo(R * 2.38, frameY - R * 1.72); // chest
    ctx.lineTo(R * 2.98, frameY - R * 0.56); // hip/thigh
    ctx.lineTo(WB - R * 0.88, frameY - R * 0.42); // knee
    ctx.lineTo(WB - R * 0.36, frameY - R * 0.12); // foot near pedal
    ctx.lineTo(WB - R * 0.58, frameY - R * 0.05);
    ctx.lineTo(R * 2.15, frameY - R * 0.18);
    ctx.lineTo(R * 1.66, frameY - R * 1.45);
    ctx.closePath();
    ctx.fill();

    // Driver arm reaching to steering wheel
    ctx.beginPath();
    ctx.moveTo(R * 2.15, frameY - R * 1.68);
    ctx.lineTo(R * 3.35, frameY - R * 1.38);
    ctx.lineTo(WB - R * 1.58, frameY - R * 1.52);
    ctx.strokeStyle = '#3f3f46';
    ctx.lineWidth = Math.max(3.2, R * 0.16);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Driver Racing Helmet
    var helmX = R * 2.16;
    var helmY = frameY - R * 2.48;
    var helmR = R * 0.52;
    ctx.beginPath();
    ctx.arc(helmX, helmY, helmR, 0, TWO_PI);
    ctx.fillStyle = '#f4f4f5';
    ctx.fill();
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Helmet visor
    ctx.beginPath();
    ctx.arc(helmX + helmR * 0.08, helmY - helmR * 0.04, helmR * 0.88, -0.45, 0.35);
    ctx.lineTo(helmX + helmR * 0.15, helmY + helmR * 0.15);
    ctx.closePath();
    ctx.fillStyle = '#1d1d1f';
    ctx.fill();
    ctx.restore();

    // 4. Rear Honda GP160H Engine Block, Crank Pulley, Belt, Gearbox & Chain
    // Positioned cleanly on the raised rear deck CLEAR ABOVE the rear tire (top of tire = -2.0R)
    var engX = R * 0.78;
    var engY = frameY - R * 1.62;
    var gbX = -R * 0.62;
    var gbY = frameY - R * 1.52;

    // Grind shake offset when shifting badly
    var shX = 0;
    var shY = 0;
    if (k.grindTimer > 0) {
      var gAmp = clamp(k.grindTimer, 0, 1.4) * 2.6;
      shX = Math.sin(this.animT * 92) * gAmp;
      shY = Math.cos(this.animT * 114) * gAmp;
    }

    ctx.save();
    // Rear exhaust muffler (mounted cleanly behind upper engine head, clear of gearbox)
    roundRectPath(ctx, engX - R * 1.08, engY - R * 0.92, R * 0.56, R * 0.30, 3);
    ctx.fillStyle = '#52525b';
    ctx.fill();
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Crankcase aluminum block
    roundRectPath(ctx, engX - R * 0.52, engY - R * 0.35, R * 1.08, R * 0.70, 4);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Angled finned cylinder barrel
    ctx.save();
    ctx.translate(engX + R * 0.08, engY - R * 0.30);
    ctx.rotate(0.26);
    roundRectPath(ctx, -R * 0.34, -R * 0.56, R * 0.68, R * 0.56, 3);
    ctx.fillStyle = '#cbd5e1';
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // Cooling fins
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    for (var fi = 1; fi <= 4; fi++) {
      var fy = -fi * (R * 0.115);
      ctx.beginPath();
      ctx.moveTo(-R * 0.32, fy);
      ctx.lineTo(R * 0.32, fy);
      ctx.stroke();
    }
    ctx.restore();

    // Iconic Honda Red recoil starter shroud & top cover
    roundRectPath(ctx, engX - R * 0.58, engY - R * 0.88, R * 0.72, R * 0.58, 5);
    ctx.fillStyle = C.hondaRed;
    ctx.fill();
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Black fuel cap & air filter box
    roundRectPath(ctx, engX - R * 0.02, engY - R * 0.98, R * 0.54, R * 0.30, 3);
    ctx.fillStyle = '#27272a';
    ctx.fill();

    // Spinning Belt / Primary Drive from Engine Crank to Gearbox
    var rEngPulley = R * 0.28;
    var rGbPulley = R * 0.22;
    var gxS = gbX + shX;
    var gyS = gbY + shY;

    ctx.save();
    ctx.strokeStyle = '#3f3f46';
    ctx.lineWidth = Math.max(2, R * 0.08);
    ctx.beginPath();
    ctx.moveTo(engX, engY - rEngPulley * 0.9);
    ctx.lineTo(gxS, gyS - rGbPulley * 0.9);
    ctx.moveTo(engX, engY + rEngPulley * 0.9);
    ctx.lineTo(gxS, gyS + rGbPulley * 0.9);
    ctx.stroke();

    // Animated belt dashes moving with theta_e
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.lineDashOffset = -k.thetaE * rEngPulley;
    ctx.beginPath();
    ctx.moveTo(engX, engY - rEngPulley * 0.9);
    ctx.lineTo(gxS, gyS - rGbPulley * 0.9);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Spinning Engine Crank Pulley (strictly theta_e)
    ctx.save();
    ctx.translate(engX, engY);
    ctx.rotate(k.thetaE);
    ctx.beginPath();
    ctx.arc(0, 0, rEngPulley, 0, TWO_PI);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (var ps = 0; ps < 3; ps++) {
      var pa = ps * (TWO_PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(pa) * rEngPulley * 0.82, Math.sin(pa) * rEngPulley * 0.82);
      ctx.strokeStyle = (ps === 0) ? C.hondaRed : '#64748b';
      ctx.lineWidth = (ps === 0) ? 2.2 : 1.4;
      ctx.stroke();
    }
    ctx.restore();

    // Animated Drive Chain from Gearbox Output Sprocket down to Rear Axle Sprocket (strictly theta_w)
    var rRearSpr = R * 0.42;
    var rGbSpr = R * 0.21;
    var rxS = 0;
    var ryS = -R;

    var angC = Math.atan2(ryS - gyS, rxS - gxS);
    var nxC = -Math.sin(angC);
    var nyC = Math.cos(angC);

    ctx.save();
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = Math.max(2.2, R * 0.085);
    ctx.beginPath();
    ctx.moveTo(gxS + nxC * rGbSpr, gyS + nyC * rGbSpr);
    ctx.lineTo(rxS + nxC * rRearSpr, ryS + nyC * rRearSpr);
    ctx.moveTo(gxS - nxC * rGbSpr, gyS - nyC * rGbSpr);
    ctx.lineTo(rxS - nxC * rRearSpr, ryS - nyC * rRearSpr);
    ctx.stroke();

    // Chain links animated strictly at theta_w * rRearSpr
    ctx.strokeStyle = '#d4d4d8';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([3, 3.5]);
    ctx.lineDashOffset = -k.thetaW * rRearSpr;
    ctx.beginPath();
    ctx.moveTo(gxS + nxC * rGbSpr, gyS + nyC * rGbSpr);
    ctx.lineTo(rxS + nxC * rRearSpr, ryS + nyC * rRearSpr);
    ctx.stroke();
    ctx.lineDashOffset = k.thetaW * rRearSpr;
    ctx.beginPath();
    ctx.moveTo(gxS - nxC * rGbSpr, gyS - nyC * rGbSpr);
    ctx.lineTo(rxS - nxC * rRearSpr, ryS - nyC * rRearSpr);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.restore();

    // 5. Front Wheel (rotates strictly with road travel x / r_front)
    this._drawWheel(ctx, WB, -Rf, Rf, k.thetaFront, {
      isRear: false,
      accentColor: '#64748b',
      treadCount: 10
    });

    // 6. Prominent Rear Drive Wheel (rotates strictly at state.theta_w!)
    var rearAccent = k.wheelSpinning ? C.red : (k.wheelLocked ? C.amber : C.blue);
    this._drawWheel(ctx, 0, -R, R, k.thetaW, {
      isRear: true,
      accentColor: rearAccent,
      treadCount: 12,
      sprocketR: rRearSpr,
      wheelSpinning: k.wheelSpinning,
      wheelLocked: k.wheelLocked
    });

    // 7. Gearbox Housing + Live Gear Badge & Grind Sparks (rendered on top & clear above rear tire!)
    ctx.save();
    ctx.translate(gxS, gyS);
    var gbW = R * 0.88;
    var gbH = R * 0.68;
    roundRectPath(ctx, -gbW * 0.5, -gbH * 0.5, gbW, gbH, 5);
    ctx.fillStyle = (k.grindTimer > 0) ? C.redSoft : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = (k.grindTimer > 0) ? C.red : (k.gear === 'N' ? C.muted : C.blue);
    ctx.lineWidth = (k.grindTimer > 0) ? 2.4 : 1.7;
    ctx.stroke();

    // Animated dog-teeth clash sparks around gearbox when grinding
    if (k.grindTimer > 0) {
      ctx.strokeStyle = (Math.floor(this.animT * 24) % 2 === 0) ? C.red : C.amber;
      ctx.lineWidth = 1.9;
      for (var gs = 0; gs < 8; gs++) {
        var ga = gs * (TWO_PI / 8) + this.animT * 9;
        var g0 = gbW * 0.58;
        var g1 = gbW * 0.96 + (gs % 2) * 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ga) * g0, Math.sin(ga) * g0);
        ctx.lineTo(Math.cos(ga) * g1, Math.sin(ga) * g1);
        ctx.stroke();
      }
    }

    var gLabel = k.gear === 'OLD' ? 'เดิม' : String(k.gear);
    ctx.font = '700 ' + Math.round(clamp(R * 0.36, 9.5, 13)) + 'px ' + FONT_MONO;
    ctx.fillStyle = (k.grindTimer > 0) ? C.red : (k.gear === 'N' ? C.muted : C.blue);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gLabel, 0, 0.5);
    ctx.restore();
  };

  KartRoadView.prototype._drawWheel = function (ctx, cx, cy, R, angle, opts) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    var rTireOut = R;
    var rRim = R * 0.60;
    var treadN = opts.treadCount || 12;

    // Main rubber tire carcass
    ctx.beginPath();
    ctx.arc(0, 0, rTireOut, 0, TWO_PI);
    ctx.fillStyle = C.tire;
    ctx.fill();

    // Bold radial tire tread blocks around outer circumference
    var treadArc = (TWO_PI / treadN) * 0.45;
    for (var ti = 0; ti < treadN; ti++) {
      var ta = ti * (TWO_PI / treadN);
      ctx.beginPath();
      ctx.arc(0, 0, rTireOut + 1.2, ta, ta + treadArc);
      ctx.arc(0, 0, rTireOut - R * 0.13, ta + treadArc, ta, true);
      ctx.closePath();
      ctx.fillStyle = (ti % 2 === 0) ? '#3f3f46' : '#18181b';
      ctx.fill();
    }

    // Sidewall highlight ring
    ctx.beginPath();
    ctx.arc(0, 0, rTireOut - R * 0.16, 0, TWO_PI);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Metallic wheel rim
    ctx.beginPath();
    ctx.arc(0, 0, rRim, 0, TWO_PI);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Rear sprocket ring visible inside rim on rear wheel
    if (opts.isRear && opts.sprocketR) {
      ctx.beginPath();
      ctx.arc(0, 0, opts.sprocketR * 0.92, 0, TWO_PI);
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 5 Bold Radial Spokes (Spoke 0 colored with accent so wheel RPM & lockup are crystal clear!)
    for (var sp = 0; sp < 5; sp++) {
      var sa = sp * (TWO_PI / 5);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(sa) * (rRim - 1.5), Math.sin(sa) * (rRim - 1.5));
      ctx.strokeStyle = (sp === 0) ? opts.accentColor : '#64748b';
      ctx.lineWidth = (sp === 0) ? Math.max(3.2, R * 0.14) : Math.max(2.2, R * 0.095);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Rim dot marker aligned with Spoke 0 on rubber sidewall
    ctx.beginPath();
    ctx.arc(rRim + (rTireOut - rRim) * 0.45, 0, Math.max(2.2, R * 0.085), 0, TWO_PI);
    ctx.fillStyle = opts.accentColor;
    ctx.fill();

    // Center axle hub & nut
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, R * 0.19), 0, TWO_PI);
    ctx.fillStyle = opts.wheelLocked ? C.amber : '#334155';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();

    // Brake lockup caliper heat ring (non-rotating)
    if (opts.isRear && opts.wheelLocked) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.34, -0.7, 0.7);
      ctx.strokeStyle = C.amber;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
  };

  /* ==========================================================================
   * 3. GaugesView — มาตรวัดคู่ (รอบเครื่อง N_e + รอบล้อ n_w + หน้าจอความเร็วจักรยาน)
   * ========================================================================== */
  function GaugesView(canvas) {
    BaseCanvasView.call(this, canvas);
  }
  GaugesView.prototype = Object.create(BaseCanvasView.prototype);
  GaugesView.prototype.constructor = GaugesView;

  GaugesView.prototype.render = function (state, dt) {
    if (!this.beginFrame(C.bg)) return;
    state = state || {};

    var ctx = this.ctx;
    var w = this.w;
    var h = this.h;

    var Ne = clamp(num(state.N_e, 0), 0, 4500);
    var Nd = clamp(num(state.N_d, 0), 0, 4500);
    var Ncl = clamp(num(state.N_cl, 1800), 1200, 3000);
    var Nstop = clamp(num(state.N_stop, 2500), 2500, 4000);
    var Te = num(state.T_e, 0);
    var nw = Math.max(0, num(state.n_w, 0));
    var v = Math.max(0, num(state.v, 0));
    var vKmh = num(state.v_kmh, v * 3.6);
    var nRoad = (v / WHEEL_RADIUS_M) * (60 / TWO_PI);
    var clutchState = state.clutchState || 'disengaged';
    var throttleStopped = !!state.throttleStopped;
    var wheelSpinning = !!state.wheelSpinning;
    var wheelLocked = !!state.wheelLocked;
    var grindTimer = num(state.grindTimer, 0);
    var safeToShift = !!state.safeToShift;
    var vRel = num(state.v_release_kmh, 0);
    var gear = state.gear || 'N';

    var stacked = (w < 310 && h > w * 1.15);
    var footH = h < 260 ? 28 : 34;
    var topH = h < 260 ? 18 : 22;

    var cx1, cy1, cx2, cy2, R, maxBoxBot1, maxBoxBot2;
    if (!stacked) {
      var halfW = w * 0.5;
      var dialAreaH = h - footH - topH;
      R = Math.min(halfW * 0.41, dialAreaH * 0.435);
      R = clamp(R, 44, 118);
      cx1 = halfW * 0.50;
      cx2 = halfW * 1.50;
      var estBoxH = R < 88 ? 42 : 50;
      var totalNeeded = R * 1.50 + estBoxH;
      var extraY = Math.max(2, (dialAreaH - totalNeeded) * 0.40);
      cy1 = topH + R + extraY;
      cy2 = cy1;
      maxBoxBot1 = h - footH - 4;
      maxBoxBot2 = maxBoxBot1;

      // Subtle hairline center divider between the two instruments
      ctx.save();
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(halfW, 12);
      ctx.lineTo(halfW, h - footH - 6);
      ctx.stroke();
      ctx.restore();
    } else {
      var halfH = (h - footH) * 0.5;
      R = clamp(Math.min(w * 0.37, (halfH - topH) * 0.41), 36, 92);
      cx1 = w * 0.5;
      cy1 = topH + R + 2;
      cx2 = w * 0.5;
      cy2 = halfH + topH + R + 2;
      maxBoxBot1 = halfH - 4;
      maxBoxBot2 = h - footH - 4;
    }

    var compact = R < 88;

    // 1. Left Dial — รอบเครื่องยนต์ (Engine RPM, 0-4000 rpm)
    this._drawEngineDial(ctx, cx1, cy1, R, compact, {
      Ne: Ne,
      Nd: Nd,
      Ncl: Ncl,
      Nstop: Nstop,
      Te: Te,
      clutchState: clutchState,
      throttleStopped: throttleStopped,
      grindTimer: grindTimer,
      maxBoxBot: maxBoxBot1
    });

    // 2. Right Dial — รอบล้อหลัง (Wheel RPM, 0-350 rpm) + Bike Speedometer LCD
    this._drawWheelDial(ctx, cx2, cy2, R, compact, {
      nw: nw,
      nRoad: nRoad,
      vKmh: vKmh,
      vRel: vRel,
      gear: gear,
      wheelSpinning: wheelSpinning,
      wheelLocked: wheelLocked,
      maxBoxBot: maxBoxBot2
    });

    // 3. Bottom Strip: Micro-Legend + Shift-Ready Pill
    var footY = h - footH + 4;
    var pillH = footH - 8;

    var shiftText, shiftBg, shiftBd, shiftInk, shiftDot;
    if (gear === 'N') {
      shiftText = 'เกียร์ว่าง (N) — พร้อมเข้าเกียร์';
      shiftBg = C.blueSoft; shiftBd = C.blueBd; shiftInk = C.blue; shiftDot = C.blue;
    } else if (safeToShift) {
      shiftText = vRel > 0.1
        ? ('เปลี่ยนเกียร์ได้ (< ' + fmt(vRel, 1) + ' km/h)')
        : 'เปลี่ยนเกียร์ได้';
      shiftBg = C.greenSoft; shiftBd = C.greenBd; shiftInk = C.green; shiftDot = C.green;
    } else {
      var severe = vKmh > vRel + 2.0;
      shiftText = vRel > 0.1
        ? ('คลัตช์ยังจับ (รอ < ' + fmt(vRel, 1) + ' km/h)')
        : 'คลัตช์ยังจับอยู่';
      shiftBg = severe ? C.redSoft : C.amberSoft;
      shiftBd = severe ? C.redBd : C.amberBd;
      shiftInk = severe ? C.red : C.amber;
      shiftDot = severe ? C.red : C.amber;
    }

    if (!stacked && w >= 420) {
      // Left side micro-legend explaining ghost needles
      ctx.save();
      var ly = footY + pillH * 0.5;
      ctx.font = '500 10px ' + FONT_UI;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      // Blue ghost needle icon
      ctx.fillStyle = 'rgba(0, 102, 204, 0.55)';
      ctx.fillRect(14, ly - 2, 12, 4);
      ctx.fillStyle = C.muted;
      ctx.fillText('ดรัม N_d', 30, ly + 0.5);

      // Green ghost needle icon
      ctx.fillStyle = 'rgba(31, 138, 76, 0.55)';
      ctx.fillRect(88, ly - 2, 12, 4);
      ctx.fillStyle = C.muted;
      ctx.fillText('ถนน n_road', 104, ly + 0.5);
      ctx.restore();

      // Right-aligned Shift-Ready Pill
      drawPill(ctx, w - 12, footY, shiftText, {
        bg: shiftBg, border: shiftBd, color: shiftInk, dotColor: shiftDot,
        font: '700 ' + (w < 490 ? '10.5px ' : '11.5px ') + FONT_UI,
        height: pillH, padX: 10, align: 'right'
      });
    } else {
      // Centered Shift-Ready Pill when narrow
      drawPill(ctx, w * 0.5, footY, shiftText, {
        bg: shiftBg, border: shiftBd, color: shiftInk, dotColor: shiftDot,
        font: '700 10.5px ' + FONT_UI,
        height: pillH, padX: 9, align: 'center'
      });
    }
  };

  GaugesView.prototype._drawEngineDial = function (ctx, cx, cy, R, compact, d) {
    var A0 = Math.PI * (5 / 6);   // 150 deg
    var SWEEP = Math.PI * (4 / 3); // 240 deg
    var maxRpm = 4000;
    var angOf = function (rpm) { return A0 + clamp(rpm / maxRpm, 0, 1.04) * SWEEP; };
    var arcW = clamp(R * 0.115, 6.5, 12.5);
    var rArc = R - arcW * 0.5;

    // Dial Title
    ctx.save();
    ctx.font = '700 ' + (compact ? '10.5px ' : '11.5px ') + FONT_UI;
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('รอบเครื่องยนต์ (RPM)', cx, cy - R - 4);
    ctx.restore();

    // Dial clean pearl face
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TWO_PI);
    ctx.fillStyle = C.pearl;
    ctx.fill();
    ctx.strokeStyle = C.hairline;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Color-coded outer arc zones
    var zones = [
      { a: 0, b: 1400, col: '#d1d5db' },                         // idle / below
      { a: 1400, b: d.Ncl, col: '#f59e0b' },                     // clutch disengaged band
      { a: d.Ncl, b: Math.max(d.Ncl, 2500), col: C.green },      // prime working torque zone
      { a: Math.max(d.Ncl, 2500), b: Math.min(d.Nstop, 3600), col: C.blue }, // cruise to throttle stop
      { a: Math.min(d.Nstop, 3600), b: 3600, col: '#f59e0b' },   // above throttle stop
      { a: 3600, b: 4000, col: C.red }                           // redline
    ];

    ctx.lineCap = 'butt';
    ctx.lineWidth = arcW;
    for (var zi = 0; zi < zones.length; zi++) {
      if (zones[zi].b <= zones[zi].a) continue;
      ctx.beginPath();
      ctx.arc(cx, cy, rArc, angOf(zones[zi].a), angOf(zones[zi].b));
      ctx.strokeStyle = zones[zi].col;
      ctx.stroke();
    }

    // Subtle slip wedge between N_d and N_e when slipping
    if (d.clutchState === 'slipping' && Math.abs(d.Ne - d.Nd) > 35) {
      var aLo = angOf(Math.min(d.Ne, d.Nd));
      var aHi = angOf(Math.max(d.Ne, d.Nd));
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R - arcW - 2, aLo, aHi);
      ctx.closePath();
      ctx.fillStyle = 'rgba(230, 119, 0, 0.14)';
      ctx.fill();
    }

    // Major & Minor Ticks (0..4000 every 500, minor every 250)
    var rTickOut = R - arcW - 1;
    var rLbl = R - arcW - clamp(R * 0.175, 13, 21);
    ctx.font = '600 ' + (compact ? '8.5px ' : '10px ') + FONT_MONO;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (var rpm = 0; rpm <= 4000; rpm += 250) {
      var a = angOf(rpm);
      var isMajor = (rpm % 500 === 0);
      var tLen = isMajor ? clamp(R * 0.08, 5, 8.5) : clamp(R * 0.042, 3, 4.5);

      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rTickOut, cy + Math.sin(a) * rTickOut);
      ctx.lineTo(cx + Math.cos(a) * (rTickOut - tLen), cy + Math.sin(a) * (rTickOut - tLen));
      ctx.strokeStyle = rpm >= 3600 ? C.red : (isMajor ? C.ink80 : '#9ca3af');
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.stroke();

      if (isMajor && (!compact || rpm % 1000 === 0 || rpm === 2500)) {
        var lbl = rpm === 0 ? '0' : (rpm % 1000 === 0 ? String(rpm / 1000) : (rpm / 1000).toFixed(1));
        ctx.fillStyle = rpm >= 3600 ? C.red : C.muted;
        ctx.fillText(lbl, cx + Math.cos(a) * rLbl, cy + Math.sin(a) * rLbl);
      }
    }

    // Special Marker 1: Dashed radial line at N_cl labeled "คลัตช์"
    var aCl = angOf(d.Ncl);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(aCl) * (R * 0.30), cy + Math.sin(aCl) * (R * 0.30));
    ctx.lineTo(cx + Math.cos(aCl) * (R + 2), cy + Math.sin(aCl) * (R + 2));
    ctx.strokeStyle = C.amber;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 2.5]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small crisp label inside upper open space (never collides with ticks or top title!)
    var clLblR = R * 0.45;
    var clX = cx + Math.cos(aCl) * clLblR;
    var clY = cy + Math.sin(aCl) * clLblR;
    drawPill(ctx, clX, clY - 7, 'คลัตช์', {
      bg: 'rgba(255, 246, 234, 0.94)', border: C.amberBd, color: C.amber,
      font: '700 ' + (compact ? '8.5px ' : '9.5px ') + FONT_UI,
      height: compact ? 14 : 16, padX: 4, align: 'center'
    });
    ctx.restore();

    // Special Marker 2: Peak Torque tick at 2500 rpm
    var aTmax = angOf(2500);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(aTmax) * (R + 1.5), cy + Math.sin(aTmax) * (R + 1.5), 3, 0, TWO_PI);
    ctx.fillStyle = C.green;
    ctx.fill();

    // Special Marker 3: Throttle Stop notch at N_stop
    var aStop = angOf(d.Nstop);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(aStop) * (R - arcW - 3), cy + Math.sin(aStop) * (R - arcW - 3));
    ctx.lineTo(cx + Math.cos(aStop) * (R + 4), cy + Math.sin(aStop) * (R + 4));
    ctx.strokeStyle = d.throttleStopped ? C.amber : C.blue;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();

    // Subtle unit caption above digital box
    ctx.font = '500 ' + (compact ? '8.5px ' : '9.5px ') + FONT_MONO;
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('×1000', cx, cy + R * 0.27);

    // DUAL NEEDLES
    // 1. Translucent Blue Ghost Needle for Clutch Drum N_d
    this._drawNeedle(ctx, cx, cy, R - arcW - 3, angOf(d.Nd), {
      fill: 'rgba(0, 102, 204, 0.38)',
      stroke: C.blue,
      width: compact ? 4.5 : 5.5,
      ghost: true
    });

    // 2. Solid Primary Needle for Engine N_e
    var engNeedleCol = (d.Ne >= 3600 || d.grindTimer > 0) ? C.red : C.ink;
    this._drawNeedle(ctx, cx, cy, R - arcW - 1, angOf(d.Ne), {
      fill: engNeedleCol,
      stroke: null,
      width: compact ? 3.8 : 4.6,
      ghost: false
    });

    // Center pivot cap
    ctx.beginPath();
    ctx.arc(cx, cy, clamp(R * 0.085, 5, 8), 0, TWO_PI);
    ctx.fillStyle = C.ink;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, clamp(R * 0.036, 2, 3.4), 0, TWO_PI);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Digital Readout Box strictly clear BELOW the 0 & 4 bottom-end tick labels
    var boxW = clamp(R * 1.46, 104, 166);
    var boxH = compact ? 42 : 50;
    var boxX = cx - boxW * 0.5;
    var idealBoxY = cy + Math.max(R * 0.50, rLbl * 0.50 + 9);
    var boxY = d.maxBoxBot ? Math.min(idealBoxY, d.maxBoxBot - boxH) : idealBoxY;

    roundRectPath(ctx, boxX, boxY, boxW, boxH, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = (d.Ne >= 3600) ? C.redBd : C.hairline;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Big Engine RPM readout
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '700 ' + (compact ? '14.5px ' : '18.5px ') + FONT_MONO;
    ctx.fillStyle = (d.Ne >= 3600) ? C.red : C.ink;
    ctx.fillText(String(Math.round(d.Ne)), cx - (compact ? 11 : 14), boxY + (compact ? 3 : 5));

    ctx.font = '500 ' + (compact ? '9px ' : '10px ') + FONT_UI;
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'left';
    ctx.fillText('rpm', cx + (compact ? 14 : 18), boxY + (compact ? 8 : 11));

    // Sub-row: Drum Nd & Engine Torque Te (zero-clamped so -0.0 never shows)
    var subY = boxY + (compact ? 24 : 29);
    ctx.beginPath();
    ctx.moveTo(boxX + 6, subY - 3);
    ctx.lineTo(boxX + boxW - 6, subY - 3);
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.stroke();

    var teDisp = Math.abs(d.Te) < 0.05 ? 0 : d.Te;
    ctx.font = '600 ' + (compact ? '9.5px ' : '10.5px ') + FONT_MONO;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.blue;
    ctx.fillText('ดรัม ' + Math.round(d.Nd), boxX + 7, subY + 1);

    ctx.textAlign = 'right';
    ctx.fillStyle = teDisp > 8.5 ? C.green : C.ink80;
    ctx.fillText('T ' + fmt(teDisp, 1) + ' N·m', boxX + boxW - 7, subY + 1);

    ctx.restore();
  };

  GaugesView.prototype._drawWheelDial = function (ctx, cx, cy, R, compact, d) {
    var A0 = Math.PI * (5 / 6);
    var SWEEP = Math.PI * (4 / 3);
    var maxNw = 350;
    var angOf = function (rpm) { return A0 + clamp(rpm / maxNw, 0, 1.05) * SWEEP; };
    var arcW = clamp(R * 0.115, 6.5, 12.5);
    var rArc = R - arcW * 0.5;
    var limit15Rpm = (15 / 3.6 / WHEEL_RADIUS_M) * (60 / TWO_PI); // ~248.7 rpm

    // Dial Title
    ctx.save();
    ctx.font = '700 ' + (compact ? '10.5px ' : '11.5px ') + FONT_UI;
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('รอบล้อหลัง & ความเร็ว', cx, cy - R - 4);
    ctx.restore();

    ctx.save();
    // Dial face
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TWO_PI);
    ctx.fillStyle = C.pearl;
    ctx.fill();
    ctx.strokeStyle = C.hairline;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Outer Arc: safe <= 15 km/h (green/blue) and > 15 km/h limit (red)
    ctx.lineWidth = arcW;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(cx, cy, rArc, angOf(0), angOf(limit15Rpm));
    ctx.strokeStyle = C.green;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, rArc, angOf(limit15Rpm), angOf(maxNw));
    ctx.strokeStyle = C.red;
    ctx.stroke();

    // Slip / Lockup wedge between n_w and n_road when needles diverge
    if (Math.abs(d.nw - d.nRoad) > 10) {
      var wLo = angOf(Math.min(d.nw, d.nRoad));
      var wHi = angOf(Math.max(d.nw, d.nRoad));
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R - arcW - 2, wLo, wHi);
      ctx.closePath();
      ctx.fillStyle = d.nw > d.nRoad
        ? 'rgba(217, 45, 32, 0.16)'
        : 'rgba(230, 119, 0, 0.16)';
      ctx.fill();
    }

    // Major & Minor Ticks (0..350 every 50, minor every 25)
    var rTickOut = R - arcW - 1;
    var rLbl = R - arcW - clamp(R * 0.18, 13, 21);
    ctx.font = '600 ' + (compact ? '8.5px ' : '9.5px ') + FONT_MONO;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (var wr = 0; wr <= maxNw; wr += 25) {
      var a = angOf(wr);
      var isMajor = (wr % 50 === 0);
      var tLen = isMajor ? clamp(R * 0.08, 5, 8.5) : clamp(R * 0.042, 3, 4.5);

      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rTickOut, cy + Math.sin(a) * rTickOut);
      ctx.lineTo(cx + Math.cos(a) * (rTickOut - tLen), cy + Math.sin(a) * (rTickOut - tLen));
      ctx.strokeStyle = wr > limit15Rpm ? C.red : (isMajor ? C.ink80 : '#9ca3af');
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.stroke();

      if (isMajor && (!compact || wr % 100 === 0 || wr === 250 || wr === 350)) {
        ctx.fillStyle = wr > limit15Rpm ? C.red : C.muted;
        ctx.fillText(String(wr), cx + Math.cos(a) * rLbl, cy + Math.sin(a) * rLbl);
      }
    }

    // Subtle dashed release-speed marker for current gear
    if (d.gear !== 'N' && d.vRel > 0.5 && d.vRel < 20) {
      var relRpm = (d.vRel / 3.6 / WHEEL_RADIUS_M) * (60 / TWO_PI);
      if (relRpm < maxNw) {
        var aRel = angOf(relRpm);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(aRel) * (R * 0.36), cy + Math.sin(aRel) * (R * 0.36));
        ctx.lineTo(cx + Math.cos(aRel) * (R + 2), cy + Math.sin(aRel) * (R + 2));
        ctx.strokeStyle = 'rgba(230, 119, 0, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 2.5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 15 km/h red limit tick on outer rim
    var aLim = angOf(limit15Rpm);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(aLim) * (R - arcW - 2), cy + Math.sin(aLim) * (R - arcW - 2));
    ctx.lineTo(cx + Math.cos(aLim) * (R + 4), cy + Math.sin(aLim) * (R + 4));
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Subtle wheel rpm caption
    ctx.font = '500 ' + (compact ? '8.5px ' : '9.5px ') + FONT_MONO;
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('rpm ล้อ', cx, cy + R * 0.27);

    // DUAL NEEDLES
    // 1. Translucent Green Ghost Needle for True Road Speed Equivalent n_road
    this._drawNeedle(ctx, cx, cy, R - arcW - 3, angOf(d.nRoad), {
      fill: 'rgba(31, 138, 76, 0.38)',
      stroke: C.green,
      width: compact ? 4.5 : 5.5,
      ghost: true
    });

    // 2. Solid Primary Needle for Actual Rear Wheel n_w
    var wNeedleCol = d.wheelSpinning ? C.red : (d.wheelLocked ? C.amber : C.ink);
    this._drawNeedle(ctx, cx, cy, R - arcW - 1, angOf(d.nw), {
      fill: wNeedleCol,
      stroke: null,
      width: compact ? 3.8 : 4.6,
      ghost: false
    });

    // Center pivot cap
    ctx.beginPath();
    ctx.arc(cx, cy, clamp(R * 0.085, 5, 8), 0, TWO_PI);
    ctx.fillStyle = C.ink;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, clamp(R * 0.036, 2, 3.4), 0, TWO_PI);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Prominent Bike Speedometer Digital LCD Box strictly clear BELOW the 0 & 350 tick labels
    var boxW = clamp(R * 1.48, 108, 170);
    var boxH = compact ? 42 : 50;
    var boxX = cx - boxW * 0.5;
    var idealBoxY = cy + Math.max(R * 0.50, rLbl * 0.50 + 9);
    var boxY = d.maxBoxBot ? Math.min(idealBoxY, d.maxBoxBot - boxH) : idealBoxY;

    roundRectPath(ctx, boxX, boxY, boxW, boxH, 8);
    ctx.fillStyle = '#f3f7f4'; // crisp bike-computer LCD tint
    ctx.fill();
    ctx.strokeStyle = d.wheelSpinning ? C.red : (d.wheelLocked ? C.amber : '#374151');
    ctx.lineWidth = (d.wheelSpinning || d.wheelLocked) ? 1.6 : 1.3;
    ctx.stroke();

    // Prominent km/h speed digits
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '700 ' + (compact ? '15.5px ' : '19.5px ') + FONT_MONO;
    ctx.fillStyle = d.vKmh > 15.1 ? C.red : C.ink;
    ctx.fillText(fmt(d.vKmh, 1), cx - (compact ? 14 : 18), boxY + (compact ? 2.5 : 4));

    ctx.font = '700 ' + (compact ? '9.5px ' : '10.5px ') + FONT_UI;
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'left';
    ctx.fillText('km/h', cx + (compact ? 12 : 16), boxY + (compact ? 7 : 10));

    // Sub-row inside speedometer box: Wheel RPM + live spin/lock status
    var subY = boxY + (compact ? 24 : 29);
    ctx.beginPath();
    ctx.moveTo(boxX + 6, subY - 3);
    ctx.lineTo(boxX + boxW - 6, subY - 3);
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = '600 ' + (compact ? '9.5px ' : '10.5px ') + FONT_MONO;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink80;
    ctx.fillText('ล้อ ' + Math.round(d.nw) + (d.nw > maxNw ? '+' : ''), boxX + 7, subY + 1);

    ctx.textAlign = 'right';
    if (d.wheelSpinning) {
      ctx.fillStyle = C.red;
      ctx.font = '700 ' + (compact ? '9.5px ' : '10.5px ') + FONT_UI;
      ctx.fillText('ล้อฟรี!', boxX + boxW - 7, subY + 1);
    } else if (d.wheelLocked) {
      ctx.fillStyle = C.amber;
      ctx.font = '700 ' + (compact ? '9.5px ' : '10.5px ') + FONT_UI;
      ctx.fillText('ล้อล็อก!', boxX + boxW - 7, subY + 1);
    } else {
      ctx.fillStyle = C.green;
      ctx.fillText('ถนน ' + Math.round(d.nRoad), boxX + boxW - 7, subY + 1);
    }

    ctx.restore();
  };

  GaugesView.prototype._drawNeedle = function (ctx, cx, cy, len, angle, opts) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    var hw = (opts.width || 4.2) * 0.5;
    var tail = opts.ghost ? 6 : 11;

    ctx.beginPath();
    ctx.moveTo(len, 0);
    ctx.lineTo(-tail, -hw);
    ctx.lineTo(-tail, hw);
    ctx.closePath();

    ctx.fillStyle = opts.fill;
    ctx.fill();
    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // Crisp tip marker dot for ghost needles so overlap/separation pops instantly
    if (opts.ghost) {
      ctx.beginPath();
      ctx.arc(len - 2, 0, 2.5, 0, TWO_PI);
      ctx.fillStyle = opts.stroke;
      ctx.fill();
    }
    ctx.restore();
  };

  /* ==========================================================================
   * 4. TelemetryChartView — กราฟเวลาจริง 15 วินาที (Live Dual Strip Chart)
   * ========================================================================== */
  function TelemetryChartView(canvas) {
    BaseCanvasView.call(this, canvas);
  }
  TelemetryChartView.prototype = Object.create(BaseCanvasView.prototype);
  TelemetryChartView.prototype.constructor = TelemetryChartView;

  function mapEventTag(tag) {
    if (!tag) return null;
    var raw = typeof tag === 'string' ? tag : (tag.label || tag.type || '');
    if (!raw) return null;
    var low = raw.toLowerCase();
    if (low.indexOf('overrev') >= 0) return { label: 'รอบเกิน!', col: C.red, bg: C.redSoft };
    if (low.indexOf('grind') >= 0) return { label: 'เฟืองบด!', col: C.red, bg: C.redSoft };
    if (low.indexOf('lurch') >= 0) return { label: 'กระตุก', col: C.amber, bg: C.amberSoft };
    if (low.indexOf('wheelspin') >= 0 || low.indexOf('spin') >= 0) return { label: 'ล้อฟรี', col: C.red, bg: C.redSoft };
    if (low.indexOf('lock') >= 0) return { label: 'ล้อล็อก', col: C.amber, bg: C.amberSoft };
    if (low.indexOf('disengage') >= 0 || low.indexOf('release') >= 0) return { label: 'ปลดคลัตช์', col: C.green, bg: C.greenSoft };
    if (low.indexOf('shift') >= 0 || low.indexOf('clean') >= 0) return { label: 'เปลี่ยนเกียร์', col: C.blue, bg: C.blueSoft };
    return { label: raw.length > 12 ? raw.slice(0, 12) : raw, col: C.blue, bg: C.blueSoft };
  }

  TelemetryChartView.prototype.render = function (state, dt) {
    if (!this.beginFrame(C.bg)) return;
    state = state || {};

    var ctx = this.ctx;
    var w = this.w;
    var h = this.h;
    var compact = (w < 380 || h < 265);

    var padL = compact ? 36 : 42;
    var padR = 12;
    var padTop = compact ? 20 : 22;
    var padBot = compact ? 20 : 22;
    var gapMid = compact ? 22 : 26;

    var plotW = Math.max(40, w - padL - padR);
    var availH = Math.max(60, h - padTop - padBot - gapMid);
    var topH = Math.floor(availH * 0.52);
    var botH = availH - topH;

    var topY = padTop;
    var botY = padTop + topH + gapMid;

    var Ncl = clamp(num(state.N_cl, 1800), 1200, 3200);
    var history = Array.isArray(state.history) ? state.history : [];

    // Collect points in the last 15 s window
    var WINDOW_S = 15.0;
    var pts = [];
    var tNow = num(state.t, 0);
    if (history.length > 0) {
      var lastPtT = num(history[history.length - 1].t, tNow);
      if (lastPtT > tNow) tNow = lastPtT;
      var tMin = tNow - WINDOW_S;
      for (var i = 0; i < history.length; i++) {
        var pt = history[i];
        if (pt && typeof pt.t === 'number' && pt.t >= tMin - 0.15 && pt.t <= tNow + 0.15) {
          pts.push(pt);
        }
      }
    }
    var tStart = tNow - WINDOW_S;
    var xOfT = function (t) { return padL + clamp((t - tStart) / WINDOW_S, 0, 1) * plotW; };

    // Determine Bottom Plot Y-Max dynamically (default 20 km/h, auto-scales up smoothly if OLD gear goes higher)
    var maxSpd = 20;
    for (var s = 0; s < pts.length; s++) {
      var vk = num(pts[s].v_kmh, 0);
      var vwk = num(pts[s].v_wheel_kmh, 0);
      if (vk > maxSpd - 1) maxSpd = vk + 2;
      if (vwk > maxSpd - 1) maxSpd = vwk + 2;
    }
    var yMaxSpd = maxSpd <= 20 ? 20 : Math.ceil(maxSpd / 5) * 5;
    if (yMaxSpd > 80) yMaxSpd = Math.ceil(yMaxSpd / 10) * 10;

    // 1. Sub-plot Backgrounds & Grid Frames
    this._drawPlotBox(ctx, padL, topY, plotW, topH);
    this._drawPlotBox(ctx, padL, botY, plotW, botH);

    // Top Plot Y Grid (0..4000 rpm)
    var rpmMax = 4000;
    var yOfRpm = function (r) { return topY + topH - clamp(r / rpmMax, 0, 1) * topH; };
    var rpmTicks = topH < 88 ? [0, 2000, 4000] : [0, 1000, 2000, 3000, 4000];

    ctx.save();
    ctx.font = '500 9.5px ' + FONT_MONO;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (var rt = 0; rt < rpmTicks.length; rt++) {
      var ry = yOfRpm(rpmTicks[rt]);
      ctx.beginPath();
      ctx.moveTo(padL, ry);
      ctx.lineTo(padL + plotW, ry);
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = C.muted;
      var rLbl = rpmTicks[rt] === 0 ? '0' : (rpmTicks[rt] / 1000) + 'k';
      ctx.fillText(rLbl, padL - 5, ry);
    }

    // Bottom Plot Y Grid (0..yMaxSpd km/h)
    var yOfSpd = function (v) { return botY + botH - clamp(v / yMaxSpd, 0, 1) * botH; };
    var spdStep = yMaxSpd <= 20 ? (botH < 82 ? 10 : 5) : (yMaxSpd <= 40 ? 10 : 20);
    for (var sv = 0; sv <= yMaxSpd; sv += spdStep) {
      var sy = yOfSpd(sv);
      ctx.beginPath();
      ctx.moveTo(padL, sy);
      ctx.lineTo(padL + plotW, sy);
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = C.muted;
      ctx.fillText(String(sv), padL - 5, sy);
    }

    // Shared Vertical Time Grid (-15s, -10s, -5s, 0s)
    var timeTicks = [-15, -10, -5, 0];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (var tt = 0; tt < timeTicks.length; tt++) {
      var tx = padL + ((timeTicks[tt] + WINDOW_S) / WINDOW_S) * plotW;
      ctx.beginPath();
      ctx.moveTo(tx, topY);
      ctx.lineTo(tx, topY + topH);
      ctx.moveTo(tx, botY);
      ctx.lineTo(tx, botY + botH);
      ctx.strokeStyle = 'rgba(224, 224, 224, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = C.muted;
      var tLbl = timeTicks[tt] === 0 ? 'ตอนนี้' : (timeTicks[tt] + 's');
      ctx.fillText(tLbl, tt === timeTicks.length - 1 ? tx - 8 : (tt === 0 ? tx + 8 : tx), botY + botH + 4);
    }
    ctx.restore();

    // 2. Plot Titles & Compact Inline Legends
    ctx.save();
    ctx.font = '600 ' + (compact ? '10px ' : '10.5px ') + FONT_UI;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink;
    ctx.fillText('รอบเครื่อง / ดรัม (rpm)', padL, topY - 4);

    // Top mini-legend (right-aligned)
    this._drawMiniLegend(ctx, padL + plotW, topY - 9, [
      { label: 'N_e', col: C.ink, dash: false },
      { label: 'N_d', col: C.amber, dash: true },
      { label: 'ลื่น', col: 'rgba(230,119,0,0.28)', box: true }
    ]);

    ctx.font = '600 ' + (compact ? '10px ' : '10.5px ') + FONT_UI;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink;
    ctx.fillText('ความเร็วรถ & ขอบล้อ (km/h)', padL, botY - 4);

    this._drawMiniLegend(ctx, padL + plotW, botY - 9, [
      { label: 'v รถ', col: C.green, dash: false },
      { label: 'v ล้อ', col: C.red, dash: true }
    ]);
    ctx.restore();

    // 3. Reference Threshold Dashed Lines (N_cl, 2500 T_max, 15 km/h limit)
    var yCl = yOfRpm(Ncl);
    var yTmax = yOfRpm(2500);
    var yLim15 = yOfSpd(15);

    ctx.save();
    // Top: N_cl dashed amber line
    ctx.beginPath();
    ctx.moveTo(padL, yCl);
    ctx.lineTo(padL + plotW, yCl);
    ctx.strokeStyle = 'rgba(230, 119, 0, 0.70)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();

    // Top: 2500 rpm T_max dashed green line
    ctx.beginPath();
    ctx.moveTo(padL, yTmax);
    ctx.lineTo(padL + plotW, yTmax);
    ctx.strokeStyle = 'rgba(31, 138, 76, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 3]);
    ctx.stroke();

    // Bottom: 15 km/h red dashed limit line
    if (yLim15 >= botY && yLim15 <= botY + botH) {
      ctx.beginPath();
      ctx.moveTo(padL, yLim15);
      ctx.lineTo(padL + plotW, yLim15);
      ctx.strokeStyle = 'rgba(217, 45, 32, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Helper: left-aligned crisp haloed reference tags (clear of live right-edge curves near "ตอนนี้")
    var drawRefTags = function () {
      var clTagY = clamp(yCl - 15, topY + 2, topY + topH - 15);
      var tmTagY = clamp(yTmax - 15, topY + 2, topY + topH - 15);
      var tmTagX = padL + 5;
      if (Math.abs(clTagY - tmTagY) < 15) {
        tmTagX = padL + 74;
      }
      drawPill(ctx, padL + 5, clTagY, 'คลัตช์ ' + Math.round(Ncl), {
        bg: 'rgba(255, 255, 255, 0.90)', border: C.amberBd, color: C.amber,
        font: '700 8.5px ' + FONT_MONO, height: 14, padX: 4, align: 'left'
      });
      drawPill(ctx, tmTagX, tmTagY, 'Tmax 2500', {
        bg: 'rgba(255, 255, 255, 0.90)', border: C.greenBd, color: C.green,
        font: '700 8.5px ' + FONT_MONO, height: 14, padX: 4, align: 'left'
      });
      if (yLim15 >= botY && yLim15 <= botY + botH) {
        var limTagY = clamp(yLim15 - 15, botY + 2, botY + botH - 15);
        drawPill(ctx, padL + 5, limTagY, 'จำกัด 15 km/h', {
          bg: 'rgba(255, 255, 255, 0.90)', border: C.redBd, color: C.red,
          font: '700 8.5px ' + FONT_MONO, height: 14, padX: 4, align: 'left'
        });
      }
    };

    // 4. Graceful Empty State when history.length < 2
    if (pts.length < 2) {
      drawRefTags();
      ctx.save();
      ctx.font = '500 11.5px ' + FONT_UI;
      ctx.fillStyle = C.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('กำลังบันทึกข้อมูลเวลาจริง...', padL + plotW * 0.5, topY + topH * 0.5);
      ctx.fillText('กดคันเร่งหรือเลือกโหมดจำลองเพื่อดูเส้นกราฟ', padL + plotW * 0.5, botY + botH * 0.5);
      ctx.restore();
      return;
    }

    // 5. Shaded State Bands (Clutch Slipping in Top Plot, Wheelspin in Bottom Plot)
    ctx.save();
    for (var bi = 1; bi < pts.length; bi++) {
      var x0 = xOfT(pts[bi - 1].t);
      var x1 = xOfT(pts[bi].t);
      var bw = Math.max(1, x1 - x0);
      if (pts[bi].clutchState === 'slipping') {
        ctx.fillStyle = 'rgba(230, 119, 0, 0.13)';
        ctx.fillRect(x0, topY + 1, bw, topH - 2);
      }
      if (pts[bi].wheelSpinning) {
        ctx.fillStyle = 'rgba(217, 45, 32, 0.12)';
        ctx.fillRect(x0, botY + 1, bw, botH - 2);
      }
    }
    ctx.restore();

    // 6. Plot Curves (clipped strictly inside plot boxes)
    // Top Plot: N_e (solid charcoal matching .sw-ne) & N_d (dashed orange on top so lockstep stays readable)
    this._drawSeries(ctx, padL, topY, plotW, topH, pts, xOfT, function (p) { return yOfRpm(num(p.N_e, 0)); }, {
      color: C.ink, lineWidth: 2.2, dash: null
    });
    this._drawSeries(ctx, padL, topY, plotW, topH, pts, xOfT, function (p) { return yOfRpm(num(p.N_d, 0)); }, {
      color: C.amber, lineWidth: 1.9, dash: [5, 4]
    });

    // Bottom Plot: v_wheel_kmh (dashed red underneath clean green v_kmh so wheelspin/lockup jumps out cleanly)
    this._drawSeries(ctx, padL, botY, plotW, botH, pts, xOfT, function (p) { return yOfSpd(num(p.v_wheel_kmh, 0)); }, {
      color: C.red, lineWidth: 1.9, dash: [4, 3]
    });
    this._drawSeries(ctx, padL, botY, plotW, botH, pts, xOfT, function (p) { return yOfSpd(num(p.v_kmh, 0)); }, {
      color: C.green, lineWidth: 2.2, dash: null
    });

    // Live endpoint dots on right edge
    var lastPt = pts[pts.length - 1];
    var lx = xOfT(lastPt.t);
    this._drawDot(ctx, lx, yOfRpm(num(lastPt.N_e, 0)), 3.5, C.ink);
    this._drawDot(ctx, lx, yOfRpm(num(lastPt.N_d, 0)), 3, C.amber);
    this._drawDot(ctx, lx, yOfSpd(num(lastPt.v_wheel_kmh, 0)), 3, C.red);
    this._drawDot(ctx, lx, yOfSpd(num(lastPt.v_kmh, 0)), 3.5, C.green);

    // 6b. Left-aligned crisp white-haloed threshold tags drawn cleanly over curves
    drawRefTags();

    // 7. Vertical Event Tick Tags (de-duplicated so labels never overlap)
    var lastTagX = -999;
    ctx.save();
    for (var ei = 0; ei < pts.length; ei++) {
      var ev = mapEventTag(pts[ei].eventTag);
      if (!ev) continue;
      var ex = xOfT(pts[ei].t);
      if (ex - lastTagX < 46) continue;
      lastTagX = ex;

      // Vertical hairline across both sub-plots
      ctx.beginPath();
      ctx.moveTo(ex, topY);
      ctx.lineTo(ex, topY + topH);
      ctx.moveTo(ex, botY);
      ctx.lineTo(ex, botY + botH);
      ctx.strokeStyle = ev.col;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      var tagX = clamp(ex, padL + 28, padL + plotW - 28);
      drawPill(ctx, tagX, topY + 3, ev.label, {
        bg: ev.bg, border: ev.col, color: ev.col,
        font: '700 9px ' + FONT_UI, height: 15, padX: 5, align: 'center'
      });
    }
    ctx.restore();
  };

  TelemetryChartView.prototype._drawPlotBox = function (ctx, x, y, w, h) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 6);
    ctx.fillStyle = C.pearl;
    ctx.fill();
    ctx.strokeStyle = C.hairline;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  };

  TelemetryChartView.prototype._drawSeries = function (ctx, px, py, pw, ph, pts, xOfT, yFn, opts) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(px + 1, py + 1, pw - 2, ph - 2);
    ctx.clip();

    ctx.beginPath();
    for (var i = 0; i < pts.length; i++) {
      var x = xOfT(pts[i].t);
      var y = yFn(pts[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = opts.color;
    ctx.lineWidth = opts.lineWidth || 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (opts.dash) ctx.setLineDash(opts.dash);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  };

  TelemetryChartView.prototype._drawDot = function (ctx, x, y, r, color) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TWO_PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };

  TelemetryChartView.prototype._drawMiniLegend = function (ctx, rightX, centerY, items) {
    ctx.save();
    ctx.font = '600 9.5px ' + FONT_UI;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    var curX = rightX;
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      var tw = ctx.measureText(it.label).width;
      var swW = it.box ? 9 : 13;
      curX -= tw;
      ctx.fillStyle = C.muted;
      ctx.fillText(it.label, curX, centerY);

      curX -= (swW + 4);
      if (it.box) {
        ctx.fillStyle = it.col;
        ctx.fillRect(curX, centerY - 4, swW, 8);
      } else {
        ctx.beginPath();
        ctx.moveTo(curX, centerY);
        ctx.lineTo(curX + swW, centerY);
        ctx.strokeStyle = it.col;
        ctx.lineWidth = 2;
        if (it.dash) ctx.setLineDash([3, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      curX -= 10;
    }
    ctx.restore();
  };

  /* ==================== EXPORT TO window.G7Sim.Visuals ==================== */
  G7Sim.Visuals = {
    ClutchCutawayView: ClutchCutawayView,
    KartRoadView: KartRoadView,
    GaugesView: GaugesView,
    TelemetryChartView: TelemetryChartView
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = G7Sim.Visuals;
  }
})(typeof window !== 'undefined' ? window : globalThis);
