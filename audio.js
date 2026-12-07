(function (global) {
  'use strict';

  var G7 = (global.G7Sim = global.G7Sim || {});

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function shiftKey(sh) {
    if (!sh || typeof sh !== 'object' || sh.type === 'noop') return '';
    return (sh.type || '') + '|' + (sh.messageTh || '') + '|' +
      Math.round(Number(sh.rpmBefore) || 0) + '|' + Math.round(Number(sh.rpmAfter) || 0);
  }

  function parseSeverity(sev, type) {
    if (typeof sev === 'number' && isFinite(sev)) return clamp(sev, 0.25, 1.0);
    if (sev === 'danger' || type === 'overrev') return 1.0;
    if (sev === 'warn' || type === 'grind' || type === 'lurch') return 0.72;
    return 0.45;
  }

  function EngineAudio() {
    this.ctx = null;
    this.enabled = false;
    this.ready = false;

    // Nodes
    this.masterGain = null;
    this.engOsc1 = null;
    this.engOsc2 = null;
    this.engLfo = null;
    this.engLfoDepth = null;
    this.engPulseGain = null;
    this.engFilter = null;
    this.engGain = null;
    this.exhNoiseGain = null;

    this.slipFilter = null;
    this.slipGain = null;

    this.tireFilter = null;
    this.tireOsc = null;
    this.tireOscGain = null;
    this.tireGain = null;

    this.noiseBuffer = null;

    // Edge-detection state for one-shot mechanical sounds
    this._prevGrindTimer = 0;
    this._prevGear = null;
    this._lastShiftKey = '';
  }

  EngineAudio.prototype._createNoiseBuffer = function (ctx) {
    var sr = ctx.sampleRate || 44100;
    var len = Math.floor(sr * 2.0);
    var buf = ctx.createBuffer(1, len, sr);
    var data = buf.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0;
    for (var i = 0; i < len; i++) {
      var white = Math.random() * 2 - 1;
      // Slightly warm pink-ish noise
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = clamp((b0 + b1 + b2 + white * 0.35) * 0.65, -1, 1);
    }
    return buf;
  };

  EngineAudio.prototype._initGraph = function () {
    if (this.ready) return true;
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      var ctx = new AudioCtx();
      this.ctx = ctx;

      // Master bus with gentle ceiling
      var master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
      this.masterGain = master;

      this.noiseBuffer = this._createNoiseBuffer(ctx);

      // ---- 1. 4-Stroke Single-Cylinder Engine (Honda GP160H) ----
      var engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 210;
      engFilter.Q.value = 2.1;

      var engPulseGain = ctx.createGain();
      engPulseGain.gain.value = 0.65;

      var engGain = ctx.createGain();
      engGain.gain.value = 0.0001;

      // Crank fundamental (sawtooth gives rich combustion harmonics)
      var osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 24;

      var osc1Gain = ctx.createGain();
      osc1Gain.gain.value = 0.55;

      // Second harmonic body (triangle warmth)
      var osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 48;

      var osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.40;

      // Exhaust chuff noise mixed into engine filter
      var exhSrc = ctx.createBufferSource();
      exhSrc.buffer = this.noiseBuffer;
      exhSrc.loop = true;

      var exhNoiseGain = ctx.createGain();
      exhNoiseGain.gain.value = 0.16;

      // 4-stroke firing pulse LFO modulating engPulseGain
      var lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 11.7;

      var lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.32;

      lfo.connect(lfoDepth);
      lfoDepth.connect(engPulseGain.gain);

      osc1.connect(osc1Gain);
      osc2.connect(osc2Gain);
      exhSrc.connect(exhNoiseGain);

      osc1Gain.connect(engFilter);
      osc2Gain.connect(engFilter);
      exhNoiseGain.connect(engFilter);

      engFilter.connect(engPulseGain);
      engPulseGain.connect(engGain);
      engGain.connect(master);

      osc1.start();
      osc2.start();
      exhSrc.start();
      lfo.start();

      this.engOsc1 = osc1;
      this.engOsc2 = osc2;
      this.engLfo = lfo;
      this.engLfoDepth = lfoDepth;
      this.engPulseGain = engPulseGain;
      this.engFilter = engFilter;
      this.engGain = engGain;
      this.exhNoiseGain = exhNoiseGain;

      // ---- 2. Centrifugal Clutch Slip Hiss ----
      var slipSrc = ctx.createBufferSource();
      slipSrc.buffer = this.noiseBuffer;
      slipSrc.loop = true;

      var slipFilter = ctx.createBiquadFilter();
      slipFilter.type = 'bandpass';
      slipFilter.frequency.value = 2300;
      slipFilter.Q.value = 1.8;

      var slipGain = ctx.createGain();
      slipGain.gain.value = 0.0001;

      slipSrc.connect(slipFilter);
      slipFilter.connect(slipGain);
      slipGain.connect(master);
      slipSrc.start();

      this.slipFilter = slipFilter;
      this.slipGain = slipGain;

      // ---- 3. Tire Spin / Lockup Chirp-Screech ----
      var tireSrc = ctx.createBufferSource();
      tireSrc.buffer = this.noiseBuffer;
      tireSrc.loop = true;

      var tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1180;
      tireFilter.Q.value = 5.5;

      var tireOsc = ctx.createOscillator();
      tireOsc.type = 'sine';
      tireOsc.frequency.value = 1090;

      var tireOscGain = ctx.createGain();
      tireOscGain.gain.value = 0.12;

      var tireGain = ctx.createGain();
      tireGain.gain.value = 0.0001;

      tireSrc.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireOsc.connect(tireOscGain);
      tireOscGain.connect(tireGain);
      tireGain.connect(master);

      tireSrc.start();
      tireOsc.start();

      this.tireFilter = tireFilter;
      this.tireOsc = tireOsc;
      this.tireOscGain = tireOscGain;
      this.tireGain = tireGain;

      this.ready = true;
      return true;
    } catch (_err) {
      this.ready = false;
      return false;
    }
  };

  EngineAudio.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    try {
      if (this.enabled) {
        if (!this.ready && !this._initGraph()) {
          this.enabled = false;
          return false;
        }
        if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
          this.ctx.resume().catch(function () {});
        }
        if (this.masterGain && this.ctx) {
          this.masterGain.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.04);
        }
      } else if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
      }
    } catch (_err) {
      // Never throw on audio policy failures
    }
    return this.enabled;
  };

  EngineAudio.prototype.isEnabled = function () {
    return this.enabled;
  };

  EngineAudio.prototype.triggerGrind = function (severity) {
    if (!this.enabled || !this.ready || !this.ctx || this.ctx.state !== 'running') return;
    try {
      var ctx = this.ctx;
      var now = ctx.currentTime;
      var sev = clamp(Number(severity) || 0.7, 0.25, 1.0);
      var dur = 0.18 + 0.22 * sev;

      // Metallic noise crunch
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400 + 600 * sev, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + dur);
      bp.Q.value = 3.2;

      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.45 * sev, now + 0.012);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      src.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      src.start(now);
      src.stop(now + dur + 0.02);

      // Dual detuned metallic dog-clutch clank
      var freqs = [340, 565];
      for (var i = 0; i < freqs.length; i++) {
        var osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freqs[i] * (0.95 + 0.15 * sev), now);
        osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.42, now + dur * 0.85);

        var g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.22 * sev, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, now + dur * 0.85);

        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + dur);
      }
    } catch (_err) {
      // ignore
    }
  };

  EngineAudio.prototype.triggerShiftClick = function () {
    if (!this.enabled || !this.ready || !this.ctx || this.ctx.state !== 'running') return;
    try {
      var ctx = this.ctx;
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.045);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.05);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.055);
    } catch (_err) {
      // ignore
    }
  };

  EngineAudio.prototype.update = function (state) {
    if (!state) return;

    // Detect one-shot shift/grind events even if paused briefly
    var grindTimer = Number(state.grindTimer) || 0;
    var shiftObj = state.lastShift || null;
    var sKey = shiftKey(shiftObj);
    var isNewShift = !!sKey && sKey !== this._lastShiftKey;
    var grindJustTriggered = grindTimer > this._prevGrindTimer + 0.15;

    if (this.enabled && this.ready && this.ctx && this.ctx.state === 'running') {
      try {
        var ctx = this.ctx;
        var now = ctx.currentTime;
        var tau = 0.045;

        // 1. Engine RPM + throttle tone
        var running = state.engineRunning !== false;
        var rpm = Math.max(0, Number(state.N_e) || 0);
        var th = clamp(Number(state.throttleActual != null ? state.throttleActual : state.throttleCmd) || 0, 0, 1);

        if (running && rpm > 120) {
          var fFire = Math.max(3.5, (rpm / 60) * 0.5); // 4-stroke firing Hz
          var fCrank = fFire * 2.0;
          var rpmNorm = clamp((rpm - 1200) / 2400, 0, 1.2);

          this.engOsc1.frequency.setTargetAtTime(fCrank, now, tau);
          this.engOsc2.frequency.setTargetAtTime(fCrank * 2.0, now, tau);
          this.engLfo.frequency.setTargetAtTime(fFire, now, tau);

          // Stronger thump at idle, smoother hum at high RPM
          this.engLfoDepth.gain.setTargetAtTime(0.36 - 0.16 * clamp(rpmNorm, 0, 1), now, tau);

          // Open exhaust filter with throttle & RPM
          var cutoff = 165 + 240 * th + 230 * clamp(rpmNorm, 0, 1.2);
          this.engFilter.frequency.setTargetAtTime(cutoff, now, tau);
          this.exhNoiseGain.gain.setTargetAtTime(0.10 + 0.22 * th, now, tau);

          var engVol = 0.18 + 0.28 * th + 0.14 * clamp(rpmNorm, 0, 1);
          this.engGain.gain.setTargetAtTime(engVol, now, tau);
        } else {
          this.engGain.gain.setTargetAtTime(0.0001, now, 0.08);
        }

        // 2. Clutch slip hiss (P_slip > 50 W)
        var pSlip = Number(state.P_slip) || 0;
        var isSlipping = state.clutchState === 'slipping' && pSlip > 50;
        if (isSlipping) {
          var slipNorm = clamp((pSlip - 50) / 1600, 0, 1);
          this.slipFilter.frequency.setTargetAtTime(1900 + 1100 * slipNorm, now, 0.05);
          this.slipGain.gain.setTargetAtTime(0.025 + 0.16 * slipNorm, now, 0.05);
        } else {
          this.slipGain.gain.setTargetAtTime(0.0001, now, 0.07);
        }

        // 3. Tire chirp / screech
        var spinning = !!state.wheelSpinning;
        var locked = !!state.wheelLocked;
        var dv = Math.abs((Number(state.v_wheel_kmh) || 0) - (Number(state.v_kmh) || 0));
        if ((spinning || locked) && dv > 0.6) {
          var tireNorm = clamp(dv / 10, 0.15, 1);
          var freqBase = locked ? 960 : 1220;
          this.tireFilter.frequency.setTargetAtTime(freqBase + 260 * tireNorm, now, 0.04);
          this.tireOsc.frequency.setTargetAtTime(freqBase - 60 + 180 * tireNorm, now, 0.04);
          this.tireGain.gain.setTargetAtTime(0.04 + 0.14 * tireNorm, now, 0.04);
        } else {
          this.tireGain.gain.setTargetAtTime(0.0001, now, 0.06);
        }

        // 4. One-shot gear grind / clean shift
        if (grindJustTriggered) {
          var sev = shiftObj ? parseSeverity(shiftObj.severity, shiftObj.type) : 0.72;
          this.triggerGrind(sev);
        } else if (isNewShift && shiftObj.type === 'clean') {
          this.triggerShiftClick();
        } else if (!isNewShift && this._prevGear !== null && state.gear !== this._prevGear && grindTimer <= 0.01) {
          this.triggerShiftClick();
        }
      } catch (_err) {
        // Never throw in render loop
      }
    }

    this._prevGrindTimer = grindTimer;
    this._prevGear = state.gear;
    this._lastShiftKey = sKey;
  };

  // Singleton instance + class constructor exported on window.G7Sim.Audio
  var singleton = new EngineAudio();
  G7.Audio = {
    EngineAudio: EngineAudio,
    setEnabled: function (on) { return singleton.setEnabled(on); },
    isEnabled: function () { return singleton.isEnabled(); },
    update: function (state) { return singleton.update(state); },
    triggerGrind: function (sev) { return singleton.triggerGrind(sev); },
    triggerShiftClick: function () { return singleton.triggerShiftClick(); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
