/**
 * G7 Go-Kart Real-World Multi-DOF Mechanical Physics Engine
 * Honda GP160H + Centrifugal Clutch (Stick-Slip) + 2-Speed Gearbox + Pacejka Tire-Road
 *
 * Classic browser <script> module attaching to window.G7Sim (works over file:// and Node.js).
 */
(function (root) {
  'use strict';

  var G7Sim = (root.G7Sim = root.G7Sim || {});

  var TWO_PI = 2 * Math.PI;
  var RPM_TO_RAD = TWO_PI / 60;
  var RAD_TO_RPM = 60 / TWO_PI;

  // ---------------------------------------------------------------------------
  // Exact G7 Go-Kart Parameters (from G7 Gear Calculation & Understanding Reports)
  // ---------------------------------------------------------------------------
  var DEFAULTS = {
    // Vehicle & road
    m: 135.6,               // kg (kart 85.6 + driver 50)
    g: 9.81,                // m/s^2
    r: 0.16,                // m (tyre OD 32 cm)
    Crr: 0.058,             // rolling resistance coefficient
    CdA: 0.34,              // m^2 (CFD: Cd 0.65 * A 0.529)
    rho: 1.164,             // kg/m^3 (air 30 C)
    eta: 0.90,              // overall drivetrain efficiency (belt + gearbox + chain)
    rearWeightFrac: 0.709,  // static rear axle weight fraction (x_CG 0.3346 m ahead of rear axle, L 1.1502 m -> 0.709)
    wheelbase: 1.155,       // m (measured 115.5 cm; CAD 1.1502 m)
    h_cg: 0.34,             // m (CG height above ground incl. driver, G7 decision 2026-12-12)
    mu: 0.80,               // peak tire-road friction (dry=0.80, gravel=0.55, wet=0.45)

    // Rotational inertias
    J_e: 0.010,             // kg*m^2 (crank + flywheel + clutch spider/shoes)
    J_d: 0.002,             // kg*m^2 (clutch drum + gearbox input shaft)
    J_w: 0.12,              // kg*m^2 (rear solid axle + 2 wheels + sprocket + brake disc)

    // Engine Honda GP160H
    N_idle: 1400,           // rpm (mechanical idle governor)
    N_stall: 650,           // rpm (stalls if dragged below)
    N_stop: 2500,           // rpm (throttle stop screw = design rpm at peak torque; toggleable to 3600)
    N_redline: 3600,        // rpm (rated continuous max RPM)
    throttleTau: 0.07,      // s (throttle linkage & intake response lag)

    // Centrifugal clutch
    N_cl: 1800,             // rpm (engage/disengage threshold, adjustable 1500-2500)
    clutchRefSpanRpm: 500,  // rpm above N_cl where cap reaches clutchCapAtRef
    clutchCapAtRef: 13.5,   // N*m at N_cl + 500 rpm (>=12 N*m @ 2300, >=16 N*m @ 2500 for N_cl=1800)

    // Brakes
    T_brake_max: 140,       // N*m at rear axle (~875 N at tire)

    // Environment & defaults
    slopeDeg: 0,
    trackMode: 'free',      // 'free' | 'g7_11' | 'g7_13'
    initialGear: '2'
  };

  var GEARS = {
    N:      { id: 'N',      label: 'N (ว่าง)',       short: 'N',     ratio: 0 },
    // G7 drive (since 2026-12-09): pulley 100->140, 3F1R gearbox 11/7/4.5, chain 14T->23T
    // key '1' = low  = gearbox gear 2 -> i = 1.40 x 7   x 23/14 = 16.10
    // key '2' = high = gearbox gear 3 -> i = 1.40 x 4.5 x 23/14 = 10.35
    '1':    { id: '1',      label: 'ต่ำ = เกียร์ 2 (16.10:1)', short: 'ต่ำ', ratio: 16.10 },
    '2':    { id: '2',      label: 'สูง = เกียร์ 3 (10.35:1)', short: 'สูง', ratio: 10.35 },
    OLD:    { id: 'OLD',    label: 'เดิม (3.615:1)', short: 'เดิม',  ratio: 47 / 13 },
    CUSTOM: { id: 'CUSTOM', label: 'ปรับอิสระ',      short: 'อิสระ', ratio: 10.35 }
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function sign(x) {
    return x > 0 ? 1 : (x < 0 ? -1 : 0);
  }

  // ---------------------------------------------------------------------------
  // Honda GP160H WOT Torque Curve (PCHIP monotone cubic Hermite interpolation)
  // Exact anchors: 7.2 @ 1400, 9.996 @ 1800, 10.201 @ 2100, 10.3 @ 2500, 9.5493 @ 3600
  // From 1800 rpm (clutch-in) up, the knots lie on the gear_explorer parabola
  // T = 10.3 - K (N - 2500)^2, K = (10.3 - 9.5493) / 1100^2 = 6.204e-7, so both tools agree.
  // ---------------------------------------------------------------------------
  var TORQUE_KNOTS_X = [0, 500, 900, 1400, 1800, 2100, 2500, 3050, 3600, 3900, 4200, 4500];
  var TORQUE_KNOTS_Y = [0, 3.0, 5.2, 7.2,  9.996, 10.201, 10.3, 10.1123, 9.5493, 7.4, 3.2, 0.0];

  var TORQUE_SLOPES = (function computePchipSlopes(xs, ys) {
    var n = xs.length;
    var h = new Array(n - 1);
    var d = new Array(n - 1);
    var m = new Array(n);
    var i;
    for (i = 0; i < n - 1; i++) {
      h[i] = xs[i + 1] - xs[i];
      d[i] = (ys[i + 1] - ys[i]) / h[i];
    }
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for (i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) {
        m[i] = 0; // local extremum (exact 0 slope at 2500 rpm peak!)
      } else {
        var w1 = 2 * h[i] + h[i - 1];
        var w2 = h[i] + 2 * h[i - 1];
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
    return m;
  })(TORQUE_KNOTS_X, TORQUE_KNOTS_Y);

  /**
   * Honda GP160H maximum net shaft torque at wide-open throttle (N*m).
   * @param {number} rpm Engine speed in rpm
   * @returns {number} Torque in N*m
   */
  function engineMaxTorque(rpm) {
    if (!Number.isFinite(rpm) || rpm <= 0) return 0;
    var xs = TORQUE_KNOTS_X;
    var ys = TORQUE_KNOTS_Y;
    var ms = TORQUE_SLOPES;
    var last = xs.length - 1;
    if (rpm >= xs[last]) return 0;

    var i = 0;
    while (i < last - 1 && rpm > xs[i + 1]) i++;

    var h = xs[i + 1] - xs[i];
    var t = (rpm - xs[i]) / h;
    var t2 = t * t;
    var t3 = t2 * t;
    var h00 = 2 * t3 - 3 * t2 + 1;
    var h10 = t3 - 2 * t2 + t;
    var h01 = -2 * t3 + 3 * t2;
    var h11 = t3 - t2;
    var val = h00 * ys[i] + h10 * h * ms[i] + h01 * ys[i + 1] + h11 * h * ms[i + 1];
    return val > 0 ? val : 0;
  }

  /**
   * Vehicle speed (km/h) at a given engine/drum RPM when clutch is locked.
   * @param {number} rpm Engine or drum speed (rpm)
   * @param {number} ratio Overall gear ratio i
   * @param {number} [r=0.16] Tire outer radius (m)
   * @returns {number} Speed in km/h
   */
  function speedAtRpm(rpm, ratio, r) {
    var rad = r === undefined ? DEFAULTS.r : r;
    if (!ratio || ratio <= 0 || !Number.isFinite(rpm)) return 0;
    return ((TWO_PI * rad * rpm) / (60 * ratio)) * 3.6;
  }

  /**
   * Engine/drum RPM at a given vehicle speed (km/h) when clutch is locked.
   * @param {number} v_kmh Vehicle speed in km/h
   * @param {number} ratio Overall gear ratio i
   * @param {number} [r=0.16] Tire outer radius (m)
   * @returns {number} Speed in rpm
   */
  function rpmAtSpeed(v_kmh, ratio, r) {
    var rad = r === undefined ? DEFAULTS.r : r;
    if (!ratio || ratio <= 0 || !Number.isFinite(v_kmh)) return 0;
    var v_ms = v_kmh / 3.6;
    return (v_ms / rad) * RAD_TO_RPM * ratio;
  }

  /**
   * Engine motoring / compression / friction braking torque when throttle closed (N*m).
   */
  function engineDragTorque(omega_e) {
    if (omega_e <= 0) return 0;
    var N_e = omega_e * RAD_TO_RPM;
    var mag = 0.45 + 0.00025 * N_e;
    // Smooth ramp near 0 rad/s so drag never drives crank backward
    return mag * Math.tanh(omega_e / 8.0);
  }

  /**
   * Smooth C1 Pacejka-like longitudinal tire friction curve mu_eff(kappa) and derivative.
   * Peaks at exact mu at |kappa| = 0.12, tapers smoothly to 0.85 * mu at full spin/lock.
   */
  var KAPPA_PEAK = 0.12;
  var SLIDE_RATIO = 0.85;
  var SLIDE_DECAY = 0.28;

  function tireFriction(kappa, mu) {
    var s = Math.abs(kappa);
    var sgn = kappa >= 0 ? 1 : -1;
    var eff;
    var slope;
    if (s <= KAPPA_PEAK) {
      var z = s / KAPPA_PEAK;
      var w = 2 * z - z * z;
      var u = (Math.PI * 0.5) * w;
      eff = mu * Math.sin(u);
      slope = mu * (Math.PI * 0.5) * Math.cos(u) * (2 * (1 - z) / KAPPA_PEAK);
    } else {
      var d = (s - KAPPA_PEAK) / SLIDE_DECAY;
      eff = mu * (SLIDE_RATIO + (1 - SLIDE_RATIO) * Math.exp(-d * d));
      slope = 0; // non-negative tangent for implicit stiffness on rising branch only
    }
    return {
      muEff: sgn * eff,
      slope: slope
    };
  }

  // ---------------------------------------------------------------------------
  // Multi-DOF G7 Go-Kart Physics Simulator
  // ---------------------------------------------------------------------------
  function Simulator(initialParams) {
    this.params = Object.assign({}, DEFAULTS);
    if (initialParams) {
      this._applyParams(initialParams);
    }
    this._recomputeClutchConst();
    this.reset({ gear: this.params.initialGear });
  }

  Simulator.prototype._applyParams = function (partial) {
    if (!partial || typeof partial !== 'object') return;
    var p = this.params;

    if (Number.isFinite(partial.m)) p.m = clamp(partial.m, 30, 500);
    if (Number.isFinite(partial.g)) p.g = clamp(partial.g, 1, 20);
    if (Number.isFinite(partial.r)) p.r = clamp(partial.r, 0.05, 0.5);
    if (Number.isFinite(partial.Crr)) p.Crr = clamp(partial.Crr, 0.005, 0.25);
    if (Number.isFinite(partial.CdA)) p.CdA = clamp(partial.CdA, 0, 2.0);
    if (Number.isFinite(partial.rho)) p.rho = clamp(partial.rho, 0.5, 2.0);
    if (Number.isFinite(partial.eta)) p.eta = clamp(partial.eta, 0.4, 1.0);
    if (Number.isFinite(partial.rearWeightFrac)) p.rearWeightFrac = clamp(partial.rearWeightFrac, 0.25, 0.85);
    if (Number.isFinite(partial.wheelbase)) p.wheelbase = clamp(partial.wheelbase, 0.5, 2.5);
    if (Number.isFinite(partial.h_cg)) p.h_cg = clamp(partial.h_cg, 0.1, 0.9);
    if (Number.isFinite(partial.mu)) p.mu = clamp(partial.mu, 0.1, 1.5);

    if (Number.isFinite(partial.J_e)) p.J_e = clamp(partial.J_e, 0.002, 0.05);
    if (Number.isFinite(partial.J_d)) p.J_d = clamp(partial.J_d, 0.0005, 0.02);
    if (Number.isFinite(partial.J_w)) p.J_w = clamp(partial.J_w, 0.02, 0.6);

    if (Number.isFinite(partial.N_idle)) p.N_idle = clamp(partial.N_idle, 900, 1800);
    if (Number.isFinite(partial.N_stall)) p.N_stall = clamp(partial.N_stall, 400, 900);
    if (Number.isFinite(partial.N_stop)) p.N_stop = clamp(partial.N_stop, 2200, 4000);
    if (Number.isFinite(partial.N_redline)) p.N_redline = clamp(partial.N_redline, 3000, 4200);
    if (Number.isFinite(partial.throttleTau)) p.throttleTau = clamp(partial.throttleTau, 0.01, 0.5);

    if (Number.isFinite(partial.N_cl)) p.N_cl = clamp(partial.N_cl, 1450, 2600);
    if (Number.isFinite(partial.T_brake_max)) p.T_brake_max = clamp(partial.T_brake_max, 20, 400);

    if (Number.isFinite(partial.slopeDeg)) p.slopeDeg = clamp(partial.slopeDeg, -15, 25);
    if (partial.trackMode === 'free' || partial.trackMode === 'g7_11' || partial.trackMode === 'g7_13') {
      p.trackMode = partial.trackMode;
    }
    if (typeof partial.initialGear === 'string' && GEARS[partial.initialGear]) {
      p.initialGear = partial.initialGear;
    }
  };

  Simulator.prototype._recomputeClutchConst = function () {
    var p = this.params;
    var wCl = p.N_cl * RPM_TO_RAD;
    var wRef = (p.N_cl + p.clutchRefSpanRpm) * RPM_TO_RAD;
    var denom = Math.max(1e-3, wRef * wRef - wCl * wCl);
    this._K_c = p.clutchCapAtRef / denom;
  };

  Simulator.prototype.setParams = function (partial) {
    if (!partial || typeof partial !== 'object') return;
    this._applyParams(partial);
    this._recomputeClutchConst();

    if (typeof partial.engineRunning === 'boolean') {
      if (partial.engineRunning && !this.engineRunning) {
        this.restartEngine();
      } else if (!partial.engineRunning) {
        this.engineRunning = false;
      }
    }
    if (typeof partial.gear === 'string' && GEARS[partial.gear]) {
      this.gear = partial.gear;
      this.ratio = GEARS[this.gear].ratio;
      if (this.ratio > 0) {
        this.omega_d = this.ratio * this.omega_w;
      }
    }
    this._updateDerived();
  };

  Simulator.prototype.setInputs = function (inputs) {
    if (!inputs || typeof inputs !== 'object') return;
    if (Number.isFinite(inputs.throttle)) {
      this.throttleCmd = clamp(inputs.throttle, 0, 1);
    }
    if (Number.isFinite(inputs.brake)) {
      this.brakeCmd = clamp(inputs.brake, 0, 1);
    }
  };

  Simulator.prototype.restartEngine = function () {
    this.engineRunning = true;
    var wIdle = this.params.N_idle * RPM_TO_RAD;
    if (this.omega_e < wIdle) {
      this.omega_e = wIdle;
    }
    this._updateDerived();
  };

  Simulator.prototype.stopEngine = function () {
    this.engineRunning = false;
    this._updateDerived();
  };

  Simulator.prototype.reset = function (opts) {
    if (opts && typeof opts === 'object') {
      this._applyParams(opts);
      this._recomputeClutchConst();
    }

    var p = this.params;
    var gearId = (opts && typeof opts.gear === 'string' && GEARS[opts.gear])
      ? opts.gear
      : p.initialGear;

    this.t = 0;
    this.x = (opts && Number.isFinite(opts.x)) ? opts.x : 0;

    this.gear = gearId;
    this.ratio = GEARS[gearId].ratio;

    this.engineRunning = (opts && typeof opts.engineRunning === 'boolean') ? opts.engineRunning : true;
    this.throttleCmd = 0;
    this.throttleActual = 0;
    this.brakeCmd = 0;

    var initV = (opts && Number.isFinite(opts.v_kmh) && opts.v_kmh > 0) ? (opts.v_kmh / 3.6) : 0;
    this.v = initV;
    this.omega_w = initV / p.r;
    this.theta_w = 0;

    this.omega_d = this.ratio > 0 ? this.ratio * this.omega_w : 0;
    this.theta_d = 0;

    var wIdle = p.N_idle * RPM_TO_RAD;
    var wCl = p.N_cl * RPM_TO_RAD;
    if (this.engineRunning) {
      this.omega_e = (this.ratio > 0 && this.omega_d >= wCl) ? this.omega_d : wIdle;
    } else {
      this.omega_e = 0;
    }
    this.theta_e = 0;

    this.clutchState = (this.ratio > 0 && this.omega_e >= wCl && Math.abs(this.omega_e - this.omega_d) < 2)
      ? 'locked'
      : 'disengaged';
    this.shoeExtend = this._targetShoeExtend(this.omega_e);
    this.T_clutch = 0;
    this.T_clutch_cap = this._clutchCap(this.omega_e);
    this.P_slip = 0;
    this.clutchTemp = 0;

    this.T_e = 0;
    this.T_e_max = engineMaxTorque(this.omega_e * RAD_TO_RPM);
    this.P_e = 0;
    this.throttleStopped = false;

    this.a = 0;
    this.a_filt = 0;
    this.slipRatio = 0;
    this.wheelSpinning = false;
    this.wheelLocked = false;

    this.N_rear = p.m * p.g * p.rearWeightFrac;
    this.f_max = p.mu * this.N_rear;
    this.F_drive = 0;
    this.F_cmd_wheel = 0;
    this.F_resist = 0;
    this.F_grade = 0;
    this.F_roll = 0;
    this.F_drag = 0;
    this.F_brake = 0;

    this.grindTimer = 0;
    this.lastShift = null;

    this.accelTimer = {
      active: false,
      elapsedSec: 0,
      lastCompletedSec: null,
      targetRpm: 2500
    };
    this.coastTimer = {
      active: false,
      elapsedSec: 0,
      lastCompletedSec: null,
      startSpeedKmh: 0,
      disengageSpeedKmh: null
    };
    this._prevThrottleCmd = 0;
    this._coastDoneFlag = false;
    this._wasWheelSpinning = false;
    this._wasWheelLocked = false;

    this._histAccum = 0;
    this._pendingEventTag = null;
    this.history = [];

    this._updateDerived();
    this._pushHistory();
  };

  Simulator.prototype._clutchCap = function (omega_e) {
    var wCl = this.params.N_cl * RPM_TO_RAD;
    if (omega_e <= wCl) return 0;
    return this._K_c * (omega_e * omega_e - wCl * wCl);
  };

  Simulator.prototype._targetShoeExtend = function (omega_e) {
    var wCl = this.params.N_cl * RPM_TO_RAD;
    var wStart = 0.80 * wCl;
    if (omega_e <= wStart) return 0;
    if (omega_e >= wCl) return 1;
    return (omega_e * omega_e - wStart * wStart) / (wCl * wCl - wStart * wStart);
  };

  Simulator.prototype._evaluateTrack = function () {
    var mode = this.params.trackMode;
    if (mode === 'g7_11' || mode === 'g7_13') {
      var hillDeg = mode === 'g7_13' ? 13 : 11;
      var x = this.x;
      if (x < 3) {
        return { slopeDeg: 0, segment: '1 ออกตัว (0–3 m)' };
      }
      if (x < 8) {
        return { slopeDeg: 0, segment: '2 ชะลอเปลี่ยนเกียร์ (3–8 m)' };
      }
      if (x <= 28) {
        return { slopeDeg: hillDeg, segment: '3 ไต่เนิน ' + hillDeg + '° (8–28 m)' };
      }
      return { slopeDeg: 0, segment: '4 เส้นชัย (>28 m)' };
    }
    return {
      slopeDeg: this.params.slopeDeg,
      segment: this.params.slopeDeg === 0
        ? 'ทางอิสระ (ทางราบ 0°)'
        : ('ทางอิสระ (เนิน ' + this.params.slopeDeg.toFixed(1) + '°)')
    };
  };

  /**
   * Set an arbitrary free gear ratio directly (continuous slider / custom input).
   */
  Simulator.prototype.setCustomRatio = function (ratioVal) {
    var val = clamp(Number(ratioVal) || 10.35, 0.5, 60);
    GEARS.CUSTOM.ratio = val;
    GEARS.CUSTOM.label = 'อิสระ (' + val.toFixed(val < 5 ? 3 : 1) + ':1)';
    this.gear = 'CUSTOM';
    this.ratio = val;
    this.omega_d = val * this.omega_w;
    this._updateDerived();
    return this.getState();
  };

  /**
   * Evaluate net engine shaft torque T_e (N*m), WOT max torque, and All-Speed Governor state.
   * Honda GP160 stock governor is an All-Speed Mechanical Governor:
   *   Foot pedal (throttleAct 0..1) sets target RPM setpoint N_target in [N_idle, N_stop].
   *   Centrifugal flyweights vs governor spring auto-adjust carb butterfly valve (0..100%)
   *   to hold N_e near N_target with realistic mechanical droop (~220 rpm band).
   */
  Simulator.prototype._evaluateEngine = function (omega_e, throttleAct) {
    var p = this.params;
    var N_e = omega_e * RAD_TO_RPM;
    var T_max = engineMaxTorque(N_e);
    var T_drag = engineDragTorque(omega_e);

    if (!this.engineRunning) {
      return {
        T_e: -T_drag,
        T_e_max: T_max,
        N_target: 0,
        uButterfly: 0,
        throttleStopped: false
      };
    }

    // All-Speed Governor target RPM setpoint (foot pedal pulls governor spring)
    var N_target = p.N_idle + throttleAct * (p.N_stop - p.N_idle);

    // Mechanical idle governor: keeps engine alive at N_idle (~1,400 rpm) when pedal is released
    var uIdle = 0;
    if (N_e < p.N_idle + 55) {
      var T_drag_idle = 0.45 + 0.00025 * p.N_idle;
      var T_max_idle = Math.max(1.0, engineMaxTorque(p.N_idle));
      var uAirEq = T_drag_idle / (T_max_idle + T_drag_idle);
      uIdle = clamp(uAirEq + 0.0032 * (p.N_idle - N_e), 0, 0.42);
    }

    // All-Speed Mechanical Governor proportional droop band (~220 rpm)
    // Opens carb butterfly to 100% when N_e < N_target - govBand (e.g. launching or climbing steep hill),
    // and smoothly throttles down as N_e reaches N_target (holding RPM steady on flat ground or in Neutral).
    var uGov = 0;
    if (throttleAct > 0.005) {
      var govBand = 220;
      uGov = clamp((N_target + 35 - N_e) / govBand, 0, 1);
    }

    // Absolute redline breathing ceiling (4200 rpm) even if N_stop is raised
    var gAbs = clamp((4250 - N_e) / 200, 0, 1);
    var uButterfly = Math.max(uGov * gAbs, uIdle);

    var T_e = uButterfly * T_max - (1 - uButterfly) * T_drag;
    var stopped = throttleAct >= 0.95 && N_e >= p.N_stop - 160 && uButterfly < 0.96;

    return {
      T_e: T_e,
      T_e_max: T_max,
      N_target: N_target,
      uButterfly: uButterfly,
      throttleStopped: stopped
    };
  };

  /**
   * Shift gearbox to gearId ('N', '1', '2', 'OLD') at ANY RPM with real mechanical consequences.
   */
  Simulator.prototype.shiftGear = function (gearId) {
    if (!GEARS[gearId]) {
      return {
        ok: false,
        type: 'noop',
        messageTh: 'ไม่พบเกียร์ ' + gearId,
        rpmBefore: this.omega_e * RAD_TO_RPM,
        rpmAfter: this.omega_e * RAD_TO_RPM,
        severity: 'none'
      };
    }

    var p = this.params;
    var oldGear = this.gear;
    var rpmBefore = this.omega_e * RAD_TO_RPM;

    if (gearId === oldGear) {
      return {
        ok: true,
        type: 'noop',
        messageTh: 'อยู่ในเกียร์ ' + GEARS[gearId].short + ' แล้ว',
        rpmBefore: rpmBefore,
        rpmAfter: rpmBefore,
        severity: 'none'
      };
    }

    var newRatio = GEARS[gearId].ratio;
    var engaged = this.clutchState !== 'disengaged' && Math.abs(this.T_clutch) >= 0.5;
    var clutchTouch = this.clutchState !== 'disengaged';

    var result;

    // Shifting TO Neutral
    if (gearId === 'N') {
      this.gear = 'N';
      this.ratio = 0;
      if (engaged) {
        this.grindTimer = Math.max(this.grindTimer, 0.45);
        this._pendingEventTag = 'grind';
        result = {
          ok: true,
          type: 'lurch',
          messageTh: 'ปลดเข้าเกียร์ว่างขณะคลัตช์จับ (มีแรงกระตุก)',
          rpmBefore: rpmBefore,
          rpmAfter: this.omega_e * RAD_TO_RPM,
          severity: 'warn'
        };
      } else {
        this._pendingEventTag = 'shift';
        result = {
          ok: true,
          type: 'clean',
          messageTh: 'เข้าเกียร์ว่าง (N) นุ่มนวล',
          rpmBefore: rpmBefore,
          rpmAfter: this.omega_e * RAD_TO_RPM,
          severity: 'none'
        };
      }
      this.lastShift = result;
      this._updateDerived();
      return result;
    }

    // Shifting TO a Drive Gear ('1', '2', 'OLD')
    var omega_d_target = newRatio * this.omega_w;
    var N_d_target = omega_d_target * RAD_TO_RPM;
    var vRelPrev = this.ratio > 0 ? speedAtRpm(p.N_cl, this.ratio, p.r) : 0;

    // 1. Over-rev downshift check (e.g. 2 -> 1 at 12 km/h gives target drum RPM = 3739 > 3600!)
    if (N_d_target > p.N_redline) {
      this.gear = gearId;
      this.ratio = newRatio;
      this.grindTimer = 1.4;
      this._pendingEventTag = 'overrev';

      // Impulse shock: brief dog-tooth impact (~10 ms) causes tire-limited jolt while drum & clutch slam upward
      var vDrop = clamp(0.045 * (N_d_target - rpmBefore) / 1200, 0.02, 0.06);
      this.v = Math.max(0, this.v - vDrop);
      this.omega_w = this.v / p.r;
      this.omega_d = newRatio * this.omega_w;

      // Engaged centrifugal clutch yanks engine RPM sharply up into redline (> 3600 rpm at 12 km/h!)
      var shockBlend = clutchTouch ? 0.97 : 0.72;
      this.omega_e = this.omega_e + shockBlend * (this.omega_d - this.omega_e);
      if (this.omega_e >= p.N_cl * RPM_TO_RAD) {
        this.clutchState = 'slipping';
      }
      this.clutchTemp = clamp(this.clutchTemp + 0.14, 0, 1);

      var rpmAfterOver = this.omega_e * RAD_TO_RPM;
      var overHead = rpmAfterOver >= p.N_redline
        ? 'รอบพุ่งเกิน 3,600 rpm! เฟืองบดรุนแรง ('
        : 'รอบเฟืองพุ่งเกิน 3,600 rpm! เฟืองบดรุนแรง (';
      result = {
        ok: true,
        type: 'overrev',
        messageTh: overHead + Math.round(rpmBefore) + ' → ' + Math.round(rpmAfterOver) + ' rpm)',
        rpmBefore: rpmBefore,
        rpmAfter: rpmAfterOver,
        severity: 'danger'
      };
      this.lastShift = result;
      this._updateDerived();
      return result;
    }

    // 2. Clean shift: clutch disengaged (or negligible torque) & safe target RPM
    if (!clutchTouch || (Math.abs(this.T_clutch) < 0.5 && rpmBefore < p.N_cl + 25)) {
      this.gear = gearId;
      this.ratio = newRatio;
      this.omega_d = omega_d_target;
      this._pendingEventTag = 'shift';

      result = {
        ok: true,
        type: 'clean',
        messageTh: 'เปลี่ยนเข้าเกียร์ ' + GEARS[gearId].short + ' นุ่มนวล! (คลัตช์ปลดอยู่)',
        rpmBefore: rpmBefore,
        rpmAfter: this.omega_e * RAD_TO_RPM,
        severity: 'none'
      };
      this.lastShift = result;
      this._updateDerived();
      return result;
    }

    // 3. Shifting while clutch is ENGAGED (under torque / speed mismatch, e.g. high->low at 10.5-13.5 km/h or low->high under gas)
    var isDownshift = newRatio > this.ratio;
    this.gear = gearId;
    this.ratio = newRatio;
    this.grindTimer = 0.9;
    this._pendingEventTag = 'grind';

    // Conserve angular momentum across (J_e + J_d) and vehicle equivalent inertia reflected to new drum shaft
    var J_engSide = p.J_e + p.J_d;
    var J_vehWheel = p.J_w + p.m * p.r * p.r;
    var J_vehDrum = J_vehWheel / (newRatio * newRatio);
    var omega_common = (J_engSide * this.omega_e + J_vehDrum * omega_d_target) / (J_engSide + J_vehDrum);

    // Clamp instantaneous vehicle delta-v to tire friction impulse over ~0.08 s shock duration
    var vCommon = (omega_common / newRatio) * p.r;
    var maxShockDv = (this.f_max / p.m) * 0.08;
    var dv = clamp(vCommon - this.v, -maxShockDv, maxShockDv);

    this.v = Math.max(0, this.v + dv);
    this.omega_w = this.v / p.r;
    this.omega_d = newRatio * this.omega_w;
    // Engine snaps partway toward new drum speed via engaged clutch impulse
    this.omega_e = this.omega_e + 0.78 * (this.omega_d - this.omega_e);
    if (this.omega_e < p.N_cl * RPM_TO_RAD) {
      this.clutchState = 'disengaged';
    } else {
      this.clutchState = 'slipping';
    }
    this.clutchTemp = clamp(this.clutchTemp + 0.07, 0, 1);

    var rpmAfterGrind = this.omega_e * RAD_TO_RPM;
    var shiftType = isDownshift ? 'grind' : 'lurch';
    var hint = vRelPrev > 0 ? (' (ควรรอ < ' + vRelPrev.toFixed(1) + ' km/h)') : '';
    var msg = isDownshift
      ? ('เฟืองบด! คลัตช์ยังจับอยู่' + hint + ' รอบกระชาก ' + Math.round(rpmBefore) + '→' + Math.round(rpmAfterGrind))
      : ('รถกระตุก! เปลี่ยนเกียร์ขึ้นขณะกดคันเร่ง (' + Math.round(rpmBefore) + '→' + Math.round(rpmAfterGrind) + ' rpm)');

    result = {
      ok: true,
      type: shiftType,
      messageTh: msg,
      rpmBefore: rpmBefore,
      rpmAfter: rpmAfterGrind,
      severity: 'warn'
    };
    this.lastShift = result;
    this._updateDerived();
    return result;
  };

  /**
   * Solve semi-implicit tire longitudinal force + Coulomb rear brake on wheel-chassis pair.
   * Unconditionally stable down to v = 0 and preserves Pacejka peak/sliding traction physics.
   */
  Simulator.prototype._solveTireAndBrake = function (h, J_w_eff, T_drive_w, F_resist_net, F_grade, F_roll_mag) {
    var p = this.params;
    var r = p.r;
    var m = p.m;
    var mu = p.mu;
    var N_rear = this.N_rear;
    var f_max = mu * N_rear;
    var T_brake_cap = this.brakeCmd * p.T_brake_max;

    var v_wheel = this.omega_w * r;
    var v_slip = v_wheel - this.v;
    var v_ref = Math.max(Math.abs(v_wheel), Math.abs(this.v), 0.35);
    var kappa = v_slip / v_ref;

    var tf = tireFriction(kappa, mu);
    var F_0 = N_rear * tf.muEff;
    var K_s = (N_rear * tf.slope) / v_ref; // >= 0

    // Determine effective braking torque opposing forward wheel rotation without reversing wheel
    var T_brake_applied = 0;
    if (T_brake_cap > 0) {
      if (this.omega_w > 0.05) {
        // Estimate max brake torque before stopping wheel in step h
        var T_to_stop = (J_w_eff * this.omega_w) / h + T_drive_w - F_0 * r;
        T_brake_applied = clamp(T_brake_cap, 0, Math.max(0, T_to_stop));
      } else {
        // Wheel at or near rest: static brake torque cancels net forward torque up to T_brake_cap
        var T_hold = Math.max(0, T_drive_w - F_0 * r);
        T_brake_applied = Math.min(T_brake_cap, T_hold);
      }
    }

    var T_net_w = T_drive_w - T_brake_applied;
    var inv_m_comb = (r * r) / J_w_eff + 1 / m;

    // Linearized implicit step for tire longitudinal force
    var F_tire;
    if (K_s > 0) {
      var free_slip_acc = (r * T_net_w) / J_w_eff + F_resist_net / m;
      F_tire = (F_0 + K_s * h * free_slip_acc) / (1 + h * K_s * inv_m_comb);
      F_tire = clamp(F_tire, -f_max, f_max);
    } else {
      // On Pacejka sliding plateau (|kappa| > 0.12): pure kinetic tire force
      F_tire = clamp(F_0, -f_max, f_max);
    }

    // Re-check brake saturation with updated F_tire so wheel cannot spin backward from brake alone
    if (T_brake_cap > 0 && this.omega_w <= 0.05) {
      // When wheel is locked at ~0 while moving forward (v > 0.05), F_tire is negative (-mu_slide * N_rear)
      // so -F_tire * r tries to spin wheel forward; brake holds wheel at 0 if T_brake_cap >= T_drive_w - F_tire * r
      var T_needed_lock = Math.max(0, T_drive_w - F_tire * r);
      if (T_brake_cap >= T_needed_lock) {
        T_brake_applied = T_needed_lock;
      } else {
        T_brake_applied = T_brake_cap;
      }
    } else if (T_brake_cap > 0) {
      var T_stop_exact = (J_w_eff * this.omega_w) / h + T_drive_w - F_tire * r;
      T_brake_applied = clamp(T_brake_cap, 0, Math.max(0, T_stop_exact));
    }

    return {
      F_tire: F_tire,
      T_brake_applied: T_brake_applied,
      kappa: kappa,
      f_max: f_max,
      F_grade: F_grade,
      F_roll_mag: F_roll_mag
    };
  };

  /**
   * Single sub-step integration (h <= 1/480 s).
   */
  Simulator.prototype._stepSub = function (h) {
    var p = this.params;
    var r = p.r;
    var m = p.m;
    var i = this.ratio;
    var eta = p.eta;
    var etaRev = 1 / eta;

    // 1. Track & slope
    var track = this._evaluateTrack();
    this.slopeDeg = track.slopeDeg;
    this.trackSegment = track.segment;
    var th = this.slopeDeg * Math.PI / 180;

    // 2. Throttle response lag
    var alphaThr = Math.min(1, h / p.throttleTau);
    this.throttleActual += (this.throttleCmd - this.throttleActual) * alphaThr;

    // 3. Engine stall check & torque evaluation
    var N_e = this.omega_e * RAD_TO_RPM;
    if (this.engineRunning && N_e < p.N_stall) {
      this.engineRunning = false;
    }
    var eng = this._evaluateEngine(this.omega_e, this.throttleActual);
    var T_e = eng.T_e;
    this.T_e = T_e;
    this.T_e_max = eng.T_e_max;
    this.N_target = eng.N_target;
    this.uButterfly = eng.uButterfly;
    this.throttleStopped = eng.throttleStopped;

    // 4. Normal force on rear axle (static + grade + dynamic longitudinal weight transfer)
    var cosTh = Math.cos(th);
    var sinTh = Math.sin(th);
    var mg = m * p.g;
    var N_rear_raw = mg * (p.rearWeightFrac * cosTh + (p.h_cg / p.wheelbase) * sinTh)
      + m * this.a_filt * (p.h_cg / p.wheelbase);
    this.N_rear = clamp(N_rear_raw, 0.20 * mg * cosTh, 0.95 * mg * cosTh);
    this.f_max = p.mu * this.N_rear;

    // 5. Road resistance forces
    var F_grade = mg * sinTh;
    var F_roll_mag = p.Crr * mg * cosTh;
    var F_roll = this.v > 1e-4 ? F_roll_mag * Math.tanh(this.v / 0.04) : 0;
    var F_drag = 0.5 * p.rho * p.CdA * this.v * Math.abs(this.v);
    var F_resist_net = F_grade + F_roll + F_drag;

    // 6. Centrifugal clutch shoe extension & torque capacity
    var targetExt = this._targetShoeExtend(this.omega_e);
    this.shoeExtend += (targetExt - this.shoeExtend) * Math.min(1, h / 0.025);
    var T_cap = this._clutchCap(this.omega_e);
    this.T_clutch_cap = T_cap;

    // 7. Coupled Engine-Clutch-Gearbox-Wheel-Chassis dynamics
    var F_tire = 0;
    var T_brake_applied = 0;
    var T_clutch = 0;
    var newClutchState = 'disengaged';
    var LOCK_EPS = 1.5; // rad/s (~14 rpm) lock capture window

    if (i <= 0) {
      // ----- NEUTRAL GEAR: drum decoupled from rear wheel -----
      var T_drum_drag = this.omega_d > 0 ? (0.02 + 0.0005 * this.omega_d) * Math.tanh(this.omega_d / 4) : 0;

      if (T_cap <= 0) {
        newClutchState = 'disengaged';
        T_clutch = 0;
        this.omega_e = Math.max(0, this.omega_e + (T_e / p.J_e) * h);
        this.omega_d = Math.max(0, this.omega_d - (T_drum_drag / p.J_d) * h);
      } else {
        var slipN = this.omega_e - this.omega_d;
        var T_lock_N = (p.J_d * T_e + p.J_e * T_drum_drag) / (p.J_e + p.J_d);
        if (Math.abs(slipN) <= LOCK_EPS && Math.abs(T_lock_N) <= T_cap) {
          newClutchState = 'locked';
          T_clutch = T_lock_N;
          var alphaN = (T_e - T_drum_drag) / (p.J_e + p.J_d);
          var wCommonN = (p.J_e * this.omega_e + p.J_d * this.omega_d) / (p.J_e + p.J_d) + alphaN * h;
          this.omega_e = Math.max(0, wCommonN);
          this.omega_d = this.omega_e;
        } else {
          newClutchState = 'slipping';
          T_clutch = T_cap * (slipN >= 0 ? 1 : -1);
          var aeN = (T_e - T_clutch) / p.J_e;
          var adN = (T_clutch - T_drum_drag) / p.J_d;
          var slipNextN = slipN + (aeN - adN) * h;
          if (slipN * slipNextN <= 0 && Math.abs(T_lock_N) <= T_cap) {
            newClutchState = 'locked';
            T_clutch = T_lock_N;
            var wSnapN = (p.J_e * (this.omega_e + aeN * h) + p.J_d * (this.omega_d + adN * h)) / (p.J_e + p.J_d);
            this.omega_e = Math.max(0, wSnapN);
            this.omega_d = this.omega_e;
          } else {
            this.omega_e = Math.max(0, this.omega_e + aeN * h);
            this.omega_d = Math.max(0, this.omega_d + adN * h);
          }
        }
      }

      // Free rear wheel + brake + road
      var resN = this._solveTireAndBrake(h, p.J_w, 0, F_resist_net, F_grade, F_roll_mag);
      F_tire = resN.F_tire;
      T_brake_applied = resN.T_brake_applied;
      var awN = (-F_tire * r - T_brake_applied) / p.J_w;
      this.omega_w = Math.max(0, this.omega_w + awN * h);
    } else {
      // ----- IN GEAR (ratio = i > 0): omega_d === i * omega_w -----
      this.omega_d = i * this.omega_w;
      var J_w_drum = p.J_w + p.J_d * i * i;
      var J_load_d = p.J_d + p.J_w / (i * i);

      if (T_cap <= 0) {
        // Clutch disengaged (N_e < N_cl)
        newClutchState = 'disengaged';
        T_clutch = 0;
        this.omega_e = Math.max(0, this.omega_e + (T_e / p.J_e) * h);

        var resD = this._solveTireAndBrake(h, J_w_drum, 0, F_resist_net, F_grade, F_roll_mag);
        F_tire = resD.F_tire;
        T_brake_applied = resD.T_brake_applied;
        var awD = (-F_tire * r - T_brake_applied) / J_w_drum;
        this.omega_w = Math.max(0, this.omega_w + awD * h);
        this.omega_d = i * this.omega_w;
      } else {
        var slipG = this.omega_e - this.omega_d;

        // Evaluate candidate locked state (exact bi-directional drive / engine-brake transfer)
        var etaLock = T_e >= 0 ? eta : etaRev;
        var J_w_lock = J_w_drum + etaLock * p.J_e * i * i;
        var resL = this._solveTireAndBrake(h, J_w_lock, T_e * i * etaLock, F_resist_net, F_grade, F_roll_mag);
        var T_ext_wL = resL.F_tire * r + resL.T_brake_applied;
        var T_load_dL = T_ext_wL / i;
        var numLock = J_load_d * T_e + p.J_e * T_load_dL;
        var etaEffL = numLock >= 0 ? eta : etaRev;
        var T_lock_G = numLock / (etaEffL * p.J_e + J_load_d);

        // If direction differed from initial guess (e.g. light throttle on downhill or heavy brake), refine once
        if (etaEffL !== etaLock) {
          J_w_lock = J_w_drum + etaEffL * p.J_e * i * i;
          resL = this._solveTireAndBrake(h, J_w_lock, T_e * i * etaEffL, F_resist_net, F_grade, F_roll_mag);
          T_ext_wL = resL.F_tire * r + resL.T_brake_applied;
          T_load_dL = T_ext_wL / i;
          numLock = J_load_d * T_e + p.J_e * T_load_dL;
          etaEffL = numLock >= 0 ? eta : etaRev;
          T_lock_G = numLock / (etaEffL * p.J_e + J_load_d);
        }

        var canLock = Math.abs(T_lock_G) <= T_cap;

        if (Math.abs(slipG) <= LOCK_EPS && canLock) {
          // ----- LOCKED STATE (true 1:1 lockstep, transmits drive AND engine braking!) -----
          newClutchState = 'locked';
          T_clutch = T_lock_G;
          F_tire = resL.F_tire;
          T_brake_applied = resL.T_brake_applied;

          var alpha_wL = (T_clutch * i * etaEffL - T_ext_wL) / J_w_drum;
          // Gently merge tiny residual slip (< LOCK_EPS) conserving angular momentum
          var w_d_merged = (p.J_e * this.omega_e + J_load_d * this.omega_d) / (p.J_e + J_load_d);
          this.omega_w = Math.max(0, (w_d_merged / i) + alpha_wL * h);
          this.omega_d = i * this.omega_w;
          this.omega_e = this.omega_d;
        } else {
          // ----- SLIPPING STATE (centrifugal shoes sliding on drum) -----
          newClutchState = 'slipping';
          var dirS = slipG >= 0 ? 1 : -1;
          T_clutch = T_cap * dirS;
          var etaS = T_clutch >= 0 ? eta : etaRev;

          var resS = this._solveTireAndBrake(h, J_w_drum, T_clutch * i * etaS, F_resist_net, F_grade, F_roll_mag);
          F_tire = resS.F_tire;
          T_brake_applied = resS.T_brake_applied;

          var aeS = (T_e - T_clutch) / p.J_e;
          var awS = (T_clutch * i * etaS - F_tire * r - T_brake_applied) / J_w_drum;
          var slipNextG = slipG + (aeS - i * awS) * h;

          if (slipG * slipNextG <= 0 && canLock) {
            // Crossed zero relative speed inside substep -> capture lock cleanly!
            newClutchState = 'locked';
            T_clutch = T_lock_G;
            var w_e_tmp = this.omega_e + aeS * h;
            var w_d_tmp = i * (this.omega_w + awS * h);
            var w_snap = (p.J_e * w_e_tmp + J_load_d * w_d_tmp) / (p.J_e + J_load_d);
            this.omega_w = Math.max(0, w_snap / i);
            this.omega_d = i * this.omega_w;
            this.omega_e = this.omega_d;
          } else {
            this.omega_e = Math.max(0, this.omega_e + aeS * h);
            this.omega_w = Math.max(0, this.omega_w + awS * h);
            this.omega_d = i * this.omega_w;
          }
        }
      }
    }

    // 8. Vehicle translational integration with clean static-standstill & brake hold
    var F_net_veh = F_tire - F_resist_net;
    var v_prev = this.v;
    var v_next = v_prev + (F_net_veh / m) * h;

    // Static hold when nearly stopped and forces cannot overcome rolling/brake resistance or hill stop
    var isHoldingStill = false;
    if (v_next <= 0) {
      v_next = 0;
      isHoldingStill = true;
    } else if (v_prev < 0.025 && this.brakeCmd > 0.05 && F_net_veh <= 0) {
      v_next = 0;
      isHoldingStill = true;
    } else if (v_prev < 0.02 && this.throttleActual < 0.02 && newClutchState === 'disengaged' && F_grade <= F_roll_mag) {
      v_next = 0;
      isHoldingStill = true;
    }

    if (isHoldingStill) {
      this.v = 0;
      this.a = 0;
      if (this.brakeCmd > 0.05 || newClutchState === 'disengaged' || i <= 0) {
        if (this.omega_w < 0.25) {
          this.omega_w = 0;
          if (i > 0) this.omega_d = 0;
        }
      }
      // Static rolling resistance balances residual force up to F_roll_mag
      F_roll = clamp(F_tire - F_grade, -F_roll_mag, F_roll_mag);
    } else {
      this.v = v_next;
      this.a = (this.v - v_prev) / h;
    }

    // Smooth filtered acceleration for chassis pitch / dynamic weight transfer (tau ~ 0.12 s)
    this.a_filt += (this.a - this.a_filt) * Math.min(1, h / 0.12);

    // Integrate positions & angles
    this.x += this.v * h;
    this.theta_e = (this.theta_e + this.omega_e * h) % TWO_PI;
    this.theta_d = (this.theta_d + this.omega_d * h) % TWO_PI;
    this.theta_w = (this.theta_w + this.omega_w * h) % TWO_PI;

    // 9. Clutch state, slip power & thermal model
    this.clutchState = newClutchState;
    this.T_clutch = T_clutch;
    this.P_slip = Math.abs(T_clutch * (this.omega_e - this.omega_d));
    var dTemp = (this.P_slip / 12000) - (this.clutchTemp / 18);
    this.clutchTemp = clamp(this.clutchTemp + dTemp * h, 0, 1);

    // 10. Force telemetry
    this.F_drive = F_tire;
    this.F_grade = F_grade;
    this.F_roll = F_roll;
    this.F_drag = F_drag;
    this.F_resist = F_grade + F_roll + F_drag;
    this.F_brake = T_brake_applied / r;
    if (i <= 0 || newClutchState === 'disengaged') {
      this.F_cmd_wheel = 0;
    } else if (newClutchState === 'locked') {
      this.F_cmd_wheel = Math.max(0, T_e * i * eta / r);
    } else {
      this.F_cmd_wheel = Math.max(0, T_clutch * i * eta / r);
    }

    // 11. Timers & decay
    this.t += h;
    if (this.grindTimer > 0) {
      this.grindTimer = Math.max(0, this.grindTimer - h);
    }

    // Auto-timers (Q1: accelTimer, Q2: coastTimer)
    this._updateTimers(h);
  };

  Simulator.prototype._updateTimers = function (h) {
    var N_e = this.omega_e * RAD_TO_RPM;
    var v_kmh = this.v * 3.6;

    // Q1 Accel timer: starts when throttle crosses > 15% below target RPM, stops at 2500 rpm
    if (!this.accelTimer.active) {
      var throttlePressed = (this.throttleCmd > 0.15 && this._prevThrottleCmd <= 0.15)
        || (this.throttleCmd > 0.15 && v_kmh < 0.3 && N_e < this.params.N_idle + 120);
      if (throttlePressed && this.engineRunning && N_e < this.accelTimer.targetRpm - 50) {
        this.accelTimer.active = true;
        this.accelTimer.elapsedSec = 0;
      }
    } else {
      if (this.throttleCmd < 0.05 || !this.engineRunning) {
        this.accelTimer.active = false;
      } else {
        this.accelTimer.elapsedSec += h;
        if (N_e >= this.accelTimer.targetRpm) {
          this.accelTimer.lastCompletedSec = this.accelTimer.elapsedSec;
          this.accelTimer.active = false;
        }
      }
    }

    // Q2 Coast-down timer: starts when throttle lifted to 0 while clutch engaged, stops on clutch disengage
    if (this.throttleCmd > 0.05) {
      this._coastDoneFlag = false;
      if (this.coastTimer.active) {
        this.coastTimer.active = false;
      }
    } else if (this.throttleCmd <= 0.02) {
      if (!this.coastTimer.active && !this._coastDoneFlag && this.gear !== 'N' && this.clutchState !== 'disengaged') {
        this.coastTimer.active = true;
        this.coastTimer.elapsedSec = 0;
        this.coastTimer.startSpeedKmh = v_kmh;
      } else if (this.coastTimer.active) {
        this.coastTimer.elapsedSec += h;
        if (this.clutchState === 'disengaged' || this.gear === 'N') {
          this.coastTimer.lastCompletedSec = this.coastTimer.elapsedSec;
          this.coastTimer.disengageSpeedKmh = v_kmh;
          this.coastTimer.active = false;
          this._coastDoneFlag = true;
        }
      }
    }

    this._prevThrottleCmd = this.throttleCmd;
  };

  Simulator.prototype._updateDerived = function () {
    var p = this.params;
    var track = this._evaluateTrack();
    this.slopeDeg = track.slopeDeg;
    this.trackSegment = track.segment;

    var N_e = this.omega_e * RAD_TO_RPM;
    var N_d = this.omega_d * RAD_TO_RPM;
    var n_w = this.omega_w * RAD_TO_RPM;
    var v_kmh = this.v * 3.6;
    var v_wheel = this.omega_w * p.r;
    var v_wheel_kmh = v_wheel * 3.6;
    var v_ref = Math.max(Math.abs(v_wheel), Math.abs(this.v), 0.35);
    var slipRatio = (v_wheel - this.v) / v_ref;

    this.slipRatio = slipRatio;
    this.P_e = this.T_e * this.omega_e;

    // Detect real tire wheelspin & brake lockup
    var spinning = (v_wheel - this.v > 0.12) && (slipRatio > 0.115) && (this.F_cmd_wheel > 20);
    var locked = (this.brakeCmd > 0.15) && (this.v > 0.35)
      && ((this.v - v_wheel > 0.15 && slipRatio < -0.15) || this.omega_w < 0.5);

    if (spinning && !this._wasWheelSpinning && !this._pendingEventTag) {
      this._pendingEventTag = 'spin';
    }
    if (locked && !this._wasWheelLocked && !this._pendingEventTag) {
      this._pendingEventTag = 'lock';
    }
    this._wasWheelSpinning = spinning;
    this._wasWheelLocked = locked;

    this.wheelSpinning = spinning;
    this.wheelLocked = locked;

    var vRel = this.ratio > 0 ? speedAtRpm(p.N_cl, this.ratio, p.r) : 0;
    var safe = (this.clutchState === 'disengaged')
      || (Math.abs(this.T_clutch) < 0.5 && N_e < p.N_cl + 25);

    // Live concise Thai physical status banner
    var statusTh;
    var statusTone;
    if (!this.engineRunning) {
      statusTh = 'เครื่องดับ! กดปุ่มสตาร์ทเครื่องใหม่';
      statusTone = 'bad';
    } else if (this.grindTimer > 0) {
      if (this.lastShift && this.lastShift.type === 'overrev') {
        statusTh = 'รอบพุ่งเกิน 3,600 rpm! ห้ามลดเกียร์ขณะวิ่งเร็ว';
      } else {
        statusTh = 'เฟืองบด/กระตุก! คลัตช์ยังจับอยู่ (ควรรอ < ' + vRel.toFixed(1) + ' km/h)';
      }
      statusTone = 'bad';
    } else if (locked) {
      statusTh = 'ล้อหลังล็อก! ยางไถลขณะเบรกหนัก';
      statusTone = 'warn';
    } else if (spinning) {
      statusTh = 'ล้อฟรี! แรงขับ ' + Math.round(this.F_cmd_wheel) + ' N > ยางเกาะ ' + Math.round(this.f_max) + ' N';
      statusTone = 'bad';
    } else if (this.throttleStopped) {
      statusTh = 'ชนตัวหยุดคันเร่ง ' + Math.round(p.N_stop) + ' rpm — จำกัดความเร็ว ≤ 15 km/h';
      statusTone = 'ok';
    } else if (this.clutchState === 'slipping') {
      var dRpm = Math.round(Math.abs(N_e - N_d));
      statusTh = 'คลัตช์กำลังลื่นจับ (Δ' + dRpm + ' rpm) — รถเริ่มส่งแรงออกตัว';
      statusTone = 'warn';
    } else if (this.clutchState === 'locked') {
      if (this.T_clutch < -0.25) {
        statusTh = 'คลัตช์ยังจับ (Engine Brake) — รอช้ากว่า ' + vRel.toFixed(1) + ' km/h จึงปลด';
        statusTone = 'warn';
      } else if (this.slopeDeg >= 8) {
        statusTh = 'ไต่เนิน ' + this.slopeDeg.toFixed(0) + '° คลัตช์จับแน่น (' + v_kmh.toFixed(1) + ' km/h)';
        statusTone = 'ok';
      } else {
        statusTh = 'คลัตช์จับแน่น 1:1 — รอบเครื่องผูกตรงกับความเร็วรถ';
        statusTone = 'ok';
      }
    } else if (this.gear === 'N') {
      statusTh = 'เกียร์ว่าง (N) — เครื่องหมุนอิสระ ไม่ส่งแรงไปล้อ';
      statusTone = 'neutral';
    } else if (v_kmh >= 0.2) {
      statusTh = 'คลัตช์ปลดแล้ว (< ' + vRel.toFixed(1) + ' km/h) — เปลี่ยนเกียร์ได้ปลอดภัย';
      statusTone = 'ok';
    } else if (this.brakeCmd > 0.1) {
      statusTh = 'จอดสนิท (เหยียบเบรก) — คลัตช์ปลด เครื่องเดินเบา ' + Math.round(N_e) + ' rpm';
      statusTone = 'neutral';
    } else {
      statusTh = 'เดินเบา ' + Math.round(N_e) + ' rpm — คลัตช์ปลด ล้อนิ่ง เปลี่ยนเกียร์ได้';
      statusTone = 'neutral';
    }

    this._cached = {
      N_e: N_e,
      N_d: N_d,
      n_w: n_w,
      v_kmh: v_kmh,
      v_wheel_kmh: v_wheel_kmh,
      v_release_kmh: vRel,
      safeToShift: safe,
      statusTh: statusTh,
      statusTone: statusTone
    };
  };

  Simulator.prototype._pushHistory = function () {
    var c = this._cached;
    this.history.push({
      t: this.t,
      N_e: c.N_e,
      N_d: c.N_d,
      n_w: c.n_w,
      v_kmh: c.v_kmh,
      v_wheel_kmh: c.v_wheel_kmh,
      clutchState: this.clutchState,
      wheelSpinning: this.wheelSpinning,
      eventTag: this._pendingEventTag
    });
    this._pendingEventTag = null;
    if (this.history.length > 450) {
      this.history.shift();
    }
  };

  /**
   * Advance simulation by dt seconds using fixed sub-steps <= 1/480 s.
   */
  Simulator.prototype.step = function (dt) {
    if (!Number.isFinite(dt) || dt <= 0) return this.getState();
    var dtClamped = Math.min(dt, 0.1);
    var maxSub = 1 / 480;
    var nSteps = Math.max(1, Math.ceil(dtClamped / maxSub));
    var h = dtClamped / nSteps;

    for (var s = 0; s < nSteps; s++) {
      this._stepSub(h);
    }

    this._updateDerived();

    // Sample history ring buffer at ~30 Hz (450 points = 15 s)
    this._histAccum += dtClamped;
    var histPeriod = 1 / 30;
    if (this._histAccum >= histPeriod || this._pendingEventTag) {
      this._histAccum = this._histAccum >= histPeriod ? (this._histAccum % histPeriod) : this._histAccum;
      this._pushHistory();
    }

    return this.getState();
  };

  /**
   * Return complete snapshot of current physical state matching shared G7Sim contract.
   */
  Simulator.prototype.getState = function () {
    var p = this.params;
    var c = this._cached;
    return {
      // Time & track
      t: this.t,
      x: this.x,
      slopeDeg: this.slopeDeg,
      trackSegment: this.trackSegment,
      trackMode: p.trackMode,

      // Driver inputs
      engineRunning: this.engineRunning,
      throttleCmd: this.throttleCmd,
      throttleActual: this.throttleActual,
      brakeCmd: this.brakeCmd,

      // Engine
      omega_e: this.omega_e,
      theta_e: this.theta_e,
      N_e: c.N_e,
      T_e: this.T_e,
      T_e_max: this.T_e_max,
      P_e: this.P_e,
      N_target: this.N_target != null ? this.N_target : p.N_idle,
      uButterfly: this.uButterfly != null ? this.uButterfly : 0,
      throttleStopped: this.throttleStopped,

      // Clutch drum & centrifugal clutch
      omega_d: this.omega_d,
      theta_d: this.theta_d,
      N_d: c.N_d,
      N_cl: p.N_cl,
      N_stop: p.N_stop,
      N_idle: p.N_idle,
      clutchState: this.clutchState,
      shoeExtend: this.shoeExtend,
      T_clutch: this.T_clutch,
      T_clutch_cap: this.T_clutch_cap,
      slipRpm: c.N_e - c.N_d,
      P_slip: this.P_slip,
      clutchTemp: this.clutchTemp,

      // Gearbox
      gear: this.gear,
      ratio: this.ratio,
      v_release_kmh: c.v_release_kmh,
      safeToShift: c.safeToShift,
      grindTimer: this.grindTimer,
      lastShift: this.lastShift ? Object.assign({}, this.lastShift) : null,

      // Rear wheel & chassis kinematics
      omega_w: this.omega_w,
      theta_w: this.theta_w,
      n_w: c.n_w,
      v: this.v,
      v_kmh: c.v_kmh,
      v_wheel_kmh: c.v_wheel_kmh,
      a: this.a,
      slipRatio: this.slipRatio,
      wheelSpinning: this.wheelSpinning,
      wheelLocked: this.wheelLocked,

      // Forces & traction
      N_rear: this.N_rear,
      f_max: this.f_max,
      F_drive: this.F_drive,
      F_cmd_wheel: this.F_cmd_wheel,
      F_resist: this.F_resist,
      F_grade: this.F_grade,
      F_roll: this.F_roll,
      F_drag: this.F_drag,
      F_brake: this.F_brake,

      // Auto-timers (Q1 & Q2)
      accelTimer: Object.assign({}, this.accelTimer),
      coastTimer: Object.assign({}, this.coastTimer),

      // Live Thai status
      statusTh: c.statusTh,
      statusTone: c.statusTone,

      // Active physics params (convenience for UI/visuals)
      mu: p.mu,
      J_e: p.J_e,
      r: p.r,
      m: p.m,
      eta: p.eta,

      // 15 s ring buffer (~450 points @ 30 Hz)
      history: this.history
    };
  };

  // Export to window.G7Sim
  G7Sim.DEFAULTS = DEFAULTS;
  G7Sim.GEARS = GEARS;
  G7Sim.Physics = {
    Simulator: Simulator,
    engineMaxTorque: engineMaxTorque,
    speedAtRpm: speedAtRpm,
    rpmAtSpeed: rpmAtSpeed
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = G7Sim;
  }
})(typeof window !== 'undefined' ? window : globalThis);
