(function (global) {
  'use strict';

  var G7 = global.G7Sim;
  if (!G7 || !G7.Physics || !G7.Visuals) {
    console.error('[G7Sim] Missing required modules (physics.js / visuals.js).');
    return;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function fmt(v, digits) {
    var n = Number(v);
    if (!isFinite(n)) return '0';
    var eps = 0.5 * Math.pow(10, -(digits || 0));
    if (Math.abs(n) < eps) n = 0;
    return n.toFixed(digits);
  }

  function shiftKey(sh) {
    if (!sh || typeof sh !== 'object' || sh.type === 'noop') return '';
    return (sh.type || '') + '|' + (sh.messageTh || '') + '|' +
      Math.round(Number(sh.rpmBefore) || 0) + '|' + Math.round(Number(sh.rpmAfter) || 0);
  }

  // ---- Normalize Scenarios Registry (supports Array or Object/Map) ----
  function getScenarioList() {
    var src = G7.Scenarios;
    if (!src) return [];
    if (Array.isArray(src)) return src;
    if (Array.isArray(src.list)) return src.list;
    if (typeof src.getAll === 'function') return src.getAll();
    var out = [];
    var keys = Object.keys(src);
    for (var i = 0; i < keys.length; i++) {
      var item = src[keys[i]];
      if (item && typeof item === 'object' && (item.id || item.name || item.titleTh || item.step || item.update || item.control)) {
        if (!item.id) item.id = keys[i];
        out.push(item);
      }
    }
    return out;
  }

  var FALLBACK_SCENARIO_TITLES = {
    gentle_launch: 'ออกตัวนุ่มนวล',
    wot_wheelspin: 'เหยียบคันเร่งสุด',
    stop_and_go: 'ขับๆ หยุดๆ',
    bad_vs_good_shift: 'เปลี่ยนเกียร์ผิด vs ถูก',
    g7_full_course: 'สนาม G7 ครบ 3 ช่วง'
  };

  var TRACK_SEGMENT_TH = {
    launch: '0–3m ออกตัว',
    shift: '3–8m ชะลอเปลี่ยนเกียร์',
    shift_zone: '3–8m ชะลอเปลี่ยนเกียร์',
    hill: '8–28m ไต่เนิน',
    climb: '8–28m ไต่เนิน',
    finish: '>28m ทางราบเส้นชัย',
    flat: 'ทางราบ'
  };

  function initApp() {
    var sim = new G7.Physics.Simulator();
    var defaults = G7.DEFAULTS || { N_cl: 1800, N_stop: 2500, J_e: 0.010, mu: 0.80 };

    // ---- Instantiate 4 Canvas Views ----
    var cvRoad = document.getElementById('cv-road');
    var cvClutch = document.getElementById('cv-clutch');
    var cvGauges = document.getElementById('cv-gauges');
    var cvChart = document.getElementById('cv-chart');

    var views = {
      road: new G7.Visuals.KartRoadView(cvRoad),
      clutch: new G7.Visuals.ClutchCutawayView(cvClutch),
      gauges: new G7.Visuals.GaugesView(cvGauges),
      chart: new G7.Visuals.TelemetryChartView(cvChart)
    };

    var audio = G7.Audio || { setEnabled: function () { return false; }, isEnabled: function () { return false; }, update: function () {} };

    // ---- DOM References ----
    var el = {
      btnPlay: document.getElementById('btn-play'),
      icPlay: document.getElementById('ic-play'),
      lblPlay: document.getElementById('lbl-play'),
      scaleBtns: document.querySelectorAll('.tb-seg-btn'),
      btnReset: document.getElementById('btn-reset'),
      btnEngine: document.getElementById('btn-engine'),
      lblEngine: document.getElementById('lbl-engine'),
      btnAudio: document.getElementById('btn-audio'),
      icAudioWaves: document.getElementById('ic-audio-waves'),
      lblAudio: document.getElementById('lbl-audio'),
      btnPhysDrawer: document.getElementById('btn-physics-drawer'),
      physModDot: document.getElementById('phys-mod-dot'),

      dockScroll: document.getElementById('dock-scroll'),
      btnManual: document.getElementById('btn-manual'),
      scnList: document.getElementById('scn-list'),
      scnActiveBar: document.getElementById('scn-active-bar'),
      scnNote: document.getElementById('scn-note'),

      btnThrottlePedal: document.getElementById('btn-throttle-pedal'),
      slThrottle: document.getElementById('sl-throttle'),
      valThrottle: document.getElementById('val-throttle'),
      valGovMeta: document.getElementById('val-gov-meta'),
      tagThrottleStop: document.getElementById('tag-throttle-stop'),
      throttlePresets: document.querySelectorAll('#throttle-presets button'),

      btnBrakePedal: document.getElementById('btn-brake-pedal'),
      slBrake: document.getElementById('sl-brake'),
      valBrake: document.getElementById('val-brake'),

      valGearRatio: document.getElementById('val-gear-ratio'),
      gearBtns: document.querySelectorAll('#gear-grid .gear-btn'),
      slGearRatio: document.getElementById('sl-gear-ratio'),
      inpGearRatio: document.getElementById('inp-gear-ratio'),
      shiftHint: document.getElementById('shift-hint'),
      shiftHintText: document.getElementById('shift-hint-text'),

      valSlope: document.getElementById('val-slope'),
      trackBtns: document.querySelectorAll('#track-pills button'),
      slSlope: document.getElementById('sl-slope'),
      slopeAutoTag: document.getElementById('slope-auto-tag'),
      muBtns: document.querySelectorAll('#mu-pills button'),

      physicsDrawer: document.getElementById('physics-drawer'),
      btnAccToggle: document.getElementById('btn-acc-toggle'),
      accBody: document.getElementById('acc-body'),
      accSummary: document.getElementById('acc-summary'),
      slNcl: document.getElementById('sl-ncl'),
      valNcl: document.getElementById('val-ncl'),
      nstopBtns: document.querySelectorAll('#nstop-pills button'),
      slJe: document.getElementById('sl-je'),
      valJe: document.getElementById('val-je'),
      btnResetParams: document.getElementById('btn-reset-params'),

      rdTe: document.getElementById('rd-te'),
      rdTc: document.getElementById('rd-tc'),
      rdFdrive: document.getElementById('rd-fdrive'),
      rdFres: document.getElementById('rd-fres'),
      rdFmax: document.getElementById('rd-fmax'),
      rdPe: document.getElementById('rd-pe'),
      rdSlip: document.getElementById('rd-slip'),
      rdPslip: document.getElementById('rd-pslip'),

      statusStrip: document.getElementById('status-strip'),
      statusText: document.getElementById('status-text'),
      shiftBadge: document.getElementById('shift-badge'),
      chipAccel: document.getElementById('chip-accel'),
      valAccelTimer: document.getElementById('val-accel-timer'),
      chipCoast: document.getElementById('chip-coast'),
      valCoastTimer: document.getElementById('val-coast-timer'),

      vpSpeed: document.getElementById('vp-speed'),
      vpDist: document.getElementById('vp-dist'),
      vpSegment: document.getElementById('vp-segment'),
      vpClutchState: document.getElementById('vp-clutch-state'),
      vpClutchDn: document.getElementById('vp-clutch-dn'),
      vpRpm: document.getElementById('vp-rpm'),
      vpNw: document.getElementById('vp-nw')
    };

    // ---- Controller State ----
    var paused = false;
    var timeScale = 1.0;
    var drawerOpen = false;

    // Manual pedal/slider state
    var manualThrottle = 0; // 0..1
    var manualBrake = 0;    // 0..1
    var throttleHeldBtn = false;
    var throttleHeldKey = false;
    var brakeHeldBtn = false;
    var brakeHeldKey = false;
    var throttleWasHeld = false;
    var brakeWasHeld = false;

    // Auto-scenario state
    var scenarios = getScenarioList();
    var activeScenario = null;
    var scenarioElapsed = 0;
    var scenarioNote = '';
    var scenarioLastShiftTarget = null;

    // Tuning params cache
    var tunedParams = {
      N_cl: Number(defaults.N_cl) || 1800,
      N_stop: Number(defaults.N_stop) || 2500,
      J_e: Number(defaults.J_e) || 0.010,
      mu: Number(defaults.mu) || 0.80,
      trackMode: 'free',
      slopeDeg: 0
    };

    // Shift badge display persistence & per-button grind-flash timers
    var lastShownShiftKey = '';
    var shiftBadgeHideAt = 0;
    var gearFlashTimers = {};

    function clearGearFlashes() {
      var keys = Object.keys(gearFlashTimers);
      for (var k = 0; k < keys.length; k++) {
        clearTimeout(gearFlashTimers[keys[k]]);
        delete gearFlashTimers[keys[k]];
      }
      for (var i = 0; i < el.gearBtns.length; i++) {
        el.gearBtns[i].classList.remove('grind-flash', 'danger-hint');
      }
    }

    // ---- Resize All Canvases Sharply ----
    function resizeAllViews() {
      if (views.road && views.road.resize) views.road.resize();
      if (views.clutch && views.clutch.resize) views.clutch.resize();
      if (views.gauges && views.gauges.resize) views.gauges.resize();
      if (views.chart && views.chart.resize) views.chart.resize();
    }

    if (typeof ResizeObserver === 'function') {
      var ro = new ResizeObserver(function () {
        resizeAllViews();
      });
      var bodies = document.querySelectorAll('.viz-body');
      for (var i = 0; i < bodies.length; i++) {
        ro.observe(bodies[i]);
      }
    }
    global.addEventListener('resize', resizeAllViews);

    // ---- Build Scenario Pills ----
    function buildScenarioUI() {
      el.scnList.innerHTML = '';
      if (!scenarios.length) {
        el.scnList.innerHTML = '<div style="font-size:11px;color:#8e8e93">ไม่พบรายการโหมดอัตโนมัติ</div>';
        return;
      }
      for (var i = 0; i < scenarios.length; i++) {
        var sc = scenarios[i];
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'scn-pill' + (i === scenarios.length - 1 && scenarios.length % 2 === 1 ? ' span-2' : '');
        btn.dataset.scn = sc.id;
        var title = sc.shortTh || sc.nameTh || sc.titleTh || sc.label || sc.name || FALLBACK_SCENARIO_TITLES[sc.id] || sc.id;
        btn.title = sc.descTh || sc.description || title;
        btn.innerHTML = '<span class="scn-num">' + (i + 1) + '</span><span class="scn-lbl"></span>';
        btn.querySelector('.scn-lbl').textContent = title;
        (function (id) {
          btn.addEventListener('click', function () {
            runScenario(id);
          });
        })(sc.id);
        el.scnList.appendChild(btn);
      }
    }

    function syncScenarioButtons() {
      var activeId = activeScenario ? activeScenario.id : null;
      el.btnManual.classList.toggle('active', !activeId);
      var pills = el.scnList.querySelectorAll('.scn-pill');
      for (var i = 0; i < pills.length; i++) {
        pills[i].classList.toggle('active', pills[i].dataset.scn === activeId);
      }
      if (activeScenario) {
        el.scnActiveBar.hidden = false;
        el.scnNote.textContent = scenarioNote || activeScenario.nameTh || activeScenario.titleTh || activeScenario.name || 'กำลังทำงานอัตโนมัติ';
      } else {
        el.scnActiveBar.hidden = true;
      }
    }

    // ---- Sync Controls from Sim State ----
    function syncThrottleUI(th01) {
      var pct = Math.round(clamp(th01, 0, 1) * 100);
      el.slThrottle.value = String(pct);
      el.valThrottle.textContent = pct + '%';
      for (var i = 0; i < el.throttlePresets.length; i++) {
        var p = Number(el.throttlePresets[i].dataset.th);
        el.throttlePresets[i].classList.toggle('active', Math.abs(pct - p) <= 1);
      }
    }

    function syncBrakeUI(br01) {
      var pct = Math.round(clamp(br01, 0, 1) * 100);
      el.slBrake.value = String(pct);
      el.valBrake.textContent = pct + '%';
    }

    function syncEnvironmentUI(st) {
      var mode = st.trackMode || tunedParams.trackMode || 'free';
      tunedParams.trackMode = mode;
      for (var i = 0; i < el.trackBtns.length; i++) {
        el.trackBtns[i].classList.toggle('active', el.trackBtns[i].dataset.track === mode);
      }
      var isFree = mode === 'free';
      el.slSlope.disabled = !isFree;
      el.slopeAutoTag.hidden = isFree;
      var deg = Number(st.slopeDeg);
      if (isFinite(deg)) {
        el.slSlope.value = String(clamp(deg, -5, 15));
        el.valSlope.textContent = (deg > 0 ? '+' : '') + deg.toFixed(1) + '°';
      }
      var mu = Number(tunedParams.mu);
      for (var j = 0; j < el.muBtns.length; j++) {
        var bm = Number(el.muBtns[j].dataset.mu);
        el.muBtns[j].classList.toggle('active', Math.abs(bm - mu) < 0.02);
      }
    }

    function syncTuningUI() {
      el.slNcl.value = String(tunedParams.N_cl);
      el.valNcl.textContent = Math.round(tunedParams.N_cl) + ' rpm';
      el.slJe.value = String(tunedParams.J_e.toFixed(3));
      el.valJe.textContent = tunedParams.J_e.toFixed(3) + ' kg·m²';
      for (var i = 0; i < el.nstopBtns.length; i++) {
        var ns = Number(el.nstopBtns[i].dataset.nstop);
        el.nstopBtns[i].classList.toggle('active', ns === Math.round(tunedParams.N_stop));
      }
      el.accSummary.textContent = Math.round(tunedParams.N_cl) + ' rpm · ' + Math.round(tunedParams.N_stop);
      var isModified = Math.round(tunedParams.N_cl) !== Math.round(defaults.N_cl || 1800) ||
                       Math.round(tunedParams.N_stop) !== Math.round(defaults.N_stop || 2500) ||
                       Math.abs(tunedParams.J_e - (defaults.J_e || 0.010)) > 0.0004;
      el.physModDot.classList.toggle('on', isModified);
    }

    // ---- Actions ----
    function stopScenario() {
      if (!activeScenario) return;
      activeScenario = null;
      scenarioElapsed = 0;
      scenarioNote = '';
      scenarioLastShiftTarget = null;
      syncScenarioButtons();
    }

    function runScenario(id) {
      var found = null;
      for (var i = 0; i < scenarios.length; i++) {
        if (scenarios[i].id === id) { found = scenarios[i]; break; }
      }
      if (!found) return false;

      // Release manual pedal holds
      throttleHeldBtn = throttleHeldKey = brakeHeldBtn = brakeHeldKey = false;
      el.btnThrottlePedal.classList.remove('held');
      el.btnBrakePedal.classList.remove('held');

      activeScenario = found;
      scenarioElapsed = 0;
      scenarioLastShiftTarget = null;
      scenarioNote = found.descTh || found.nameTh || found.titleTh || found.name || '';
      el.shiftBadge.hidden = true;
      lastShownShiftKey = '';
      clearGearFlashes();

      // Reset & configure simulator according to scenario definition
      if (typeof found.setup === 'function') {
        found.setup(sim);
      } else if (typeof found.init === 'function') {
        found.init(sim);
      } else if (found.initial && typeof found.initial === 'object') {
        sim.reset(found.initial);
      } else {
        sim.reset();
      }

      // Sync UI controls from scenario's configured state
      var st = sim.getState();
      if (st.N_cl != null) tunedParams.N_cl = st.N_cl;
      if (st.N_stop != null) tunedParams.N_stop = st.N_stop;
      if (st.J_e != null) tunedParams.J_e = st.J_e;
      if (st.mu != null) tunedParams.mu = st.mu;
      if (st.trackMode != null) tunedParams.trackMode = st.trackMode;
      if (st.slopeDeg != null) tunedParams.slopeDeg = st.slopeDeg;

      setPaused(false);
      syncScenarioButtons();
      syncEnvironmentUI(st);
      syncTuningUI();
      updateDOM(st, true);
      return true;
    }

    function setThrottle(val01, fromManual) {
      if (fromManual !== false) stopScenario();
      manualThrottle = clamp(Number(val01) || 0, 0, 1);
      sim.setInputs({ throttle: manualThrottle, brake: manualBrake });
      syncThrottleUI(manualThrottle);
    }

    function setBrake(val01, fromManual) {
      if (fromManual !== false) stopScenario();
      manualBrake = clamp(Number(val01) || 0, 0, 1);
      sim.setInputs({ throttle: manualThrottle, brake: manualBrake });
      syncBrakeUI(manualBrake);
    }

    function showShiftFeedback(res, targetGear) {
      if (!res || res.type === 'noop') return;
      lastShownShiftKey = shiftKey(res);
      shiftBadgeHideAt = performance.now() + 4500;
      var msg = res.messageTh || (res.ok ? 'เปลี่ยนเกียร์เรียบร้อย' : 'เปลี่ยนเกียร์ขณะคลัตช์จับ!');
      el.shiftBadge.textContent = msg;
      el.shiftBadge.hidden = false;
      el.shiftBadge.className = 'shift-badge';
      if (res.type === 'overrev' || res.type === 'grind' || res.severity === 'danger') {
        el.shiftBadge.classList.add('bad');
      } else if (res.type === 'lurch' || res.severity === 'warn' || !res.ok) {
        el.shiftBadge.classList.add('warn');
      } else {
        el.shiftBadge.classList.add('ok');
      }

      if (res.type === 'overrev' || res.type === 'grind' || res.type === 'lurch') {
        for (var i = 0; i < el.gearBtns.length; i++) {
          if (el.gearBtns[i].dataset.gear === targetGear) {
            (function (btn, gid) {
              if (gearFlashTimers[gid]) {
                clearTimeout(gearFlashTimers[gid]);
                delete gearFlashTimers[gid];
              }
              btn.classList.remove('grind-flash');
              void btn.offsetWidth; // trigger CSS reflow for re-animation
              btn.classList.add('grind-flash');
              gearFlashTimers[gid] = setTimeout(function () {
                btn.classList.remove('grind-flash');
                delete gearFlashTimers[gid];
              }, 550);
            })(el.gearBtns[i], targetGear);
          }
        }
      } else if (res.type === 'clean') {
        if (gearFlashTimers[targetGear]) {
          clearTimeout(gearFlashTimers[targetGear]);
          delete gearFlashTimers[targetGear];
        }
        for (var cIdx = 0; cIdx < el.gearBtns.length; cIdx++) {
          if (el.gearBtns[cIdx].dataset.gear === targetGear) {
            el.gearBtns[cIdx].classList.remove('grind-flash');
          }
        }
      }
    }

    function shiftGear(gearId, fromManual) {
      if (fromManual !== false) stopScenario();
      var res = sim.shiftGear(gearId);
      showShiftFeedback(res, gearId);
      updateDOM(sim.getState(), true);
      return res;
    }

    function setPaused(p) {
      paused = !!p;
      el.btnPlay.classList.toggle('paused', paused);
      el.lblPlay.textContent = paused ? 'เล่นต่อ' : 'หยุด';
      el.icPlay.innerHTML = paused
        ? '<path d="M4 2.5L13 8l-9 5.5z" fill="currentColor"/>'
        : '<rect x="3.5" y="2.5" width="3" height="11" rx="0.8" fill="currentColor"/><rect x="9.5" y="2.5" width="3" height="11" rx="0.8" fill="currentColor"/>';
    }

    function setTimeScale(scale) {
      var s = Number(scale);
      if (!isFinite(s) || s <= 0) return;
      timeScale = s;
      for (var i = 0; i < el.scaleBtns.length; i++) {
        el.scaleBtns[i].classList.toggle('active', Math.abs(Number(el.scaleBtns[i].dataset.scale) - s) < 0.01);
      }
    }

    function setTrackMode(mode, fromManual) {
      if (fromManual !== false) stopScenario();
      tunedParams.trackMode = mode;
      if (mode === 'free') {
        sim.setParams({ trackMode: 'free', slopeDeg: tunedParams.slopeDeg });
      } else {
        sim.reset({ trackMode: mode, gear: '2', mu: tunedParams.mu, N_cl: tunedParams.N_cl, N_stop: tunedParams.N_stop, J_e: tunedParams.J_e });
        manualThrottle = 0;
        manualBrake = 0;
        el.shiftBadge.hidden = true;
        lastShownShiftKey = '';
        clearGearFlashes();
        syncThrottleUI(0);
        syncBrakeUI(0);
      }
      var st = sim.getState();
      syncEnvironmentUI(st);
      updateDOM(st, true);
    }

    function setSlope(deg, fromManual) {
      if (fromManual !== false) stopScenario();
      var d = clamp(Number(deg) || 0, -5, 15);
      tunedParams.slopeDeg = d;
      tunedParams.trackMode = 'free';
      sim.setParams({ trackMode: 'free', slopeDeg: d });
      syncEnvironmentUI(sim.getState());
    }

    function setMu(muVal, fromManual) {
      if (fromManual !== false) stopScenario();
      var m = clamp(Number(muVal) || 0.8, 0.1, 1.5);
      tunedParams.mu = m;
      sim.setParams({ mu: m });
      syncEnvironmentUI(sim.getState());
    }

    function toggleDrawer(forceState) {
      drawerOpen = typeof forceState === 'boolean' ? forceState : !drawerOpen;
      el.accBody.hidden = !drawerOpen;
      el.btnAccToggle.setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
      el.btnPhysDrawer.setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
      el.btnPhysDrawer.classList.toggle('active-toggle', drawerOpen);
      if (drawerOpen && el.dockScroll) {
        setTimeout(function () {
          el.dockScroll.scrollTo({ top: el.dockScroll.scrollHeight, behavior: 'smooth' });
        }, 30);
      }
    }

    function resetAll() {
      stopScenario();
      manualThrottle = 0;
      manualBrake = 0;
      throttleHeldBtn = throttleHeldKey = brakeHeldBtn = brakeHeldKey = false;
      el.btnThrottlePedal.classList.remove('held');
      el.btnBrakePedal.classList.remove('held');

      sim.reset({
        gear: '2',
        trackMode: tunedParams.trackMode,
        slopeDeg: tunedParams.trackMode === 'free' ? tunedParams.slopeDeg : 0,
        mu: tunedParams.mu,
        N_cl: tunedParams.N_cl,
        N_stop: tunedParams.N_stop,
        J_e: tunedParams.J_e
      });
      el.shiftBadge.hidden = true;
      lastShownShiftKey = '';
      clearGearFlashes();
      syncThrottleUI(0);
      syncBrakeUI(0);
      var st = sim.getState();
      syncEnvironmentUI(st);
      syncTuningUI();
      updateDOM(st, true);
    }

    // ---- Topbar Events ----
    el.btnPlay.addEventListener('click', function () {
      setPaused(!paused);
    });

    for (var sIdx = 0; sIdx < el.scaleBtns.length; sIdx++) {
      el.scaleBtns[sIdx].addEventListener('click', function () {
        setTimeScale(Number(this.dataset.scale));
      });
    }

    el.btnReset.addEventListener('click', resetAll);

    el.btnEngine.addEventListener('click', function () {
      var st = sim.getState();
      if (st.engineRunning) {
        stopScenario();
        if (typeof sim.stopEngine === 'function') {
          sim.stopEngine();
        } else if (typeof sim.setEngineRunning === 'function') {
          sim.setEngineRunning(false);
        } else {
          sim.setParams({ engineRunning: false });
        }
      } else {
        sim.restartEngine();
      }
      updateDOM(sim.getState(), true);
    });

    el.btnAudio.addEventListener('click', function () {
      var next = !audio.isEnabled();
      var on = audio.setEnabled(next);
      el.btnAudio.setAttribute('aria-pressed', on ? 'true' : 'false');
      el.btnAudio.classList.toggle('active-toggle', on);
      el.lblAudio.textContent = on ? 'เสียง: เปิด' : 'เสียง: ปิด';
      el.icAudioWaves.setAttribute('d', on
        ? 'M10.8 5.2a3.8 3.8 0 0 1 0 5.6M12.7 3.4a6.2 6.2 0 0 1 0 9.2'
        : 'M11 5.5l3 5m0-5l-3 5');
    });

    el.btnPhysDrawer.addEventListener('click', function () {
      toggleDrawer();
    });
    el.btnAccToggle.addEventListener('click', function () {
      toggleDrawer();
    });

    // ---- Dock Control Events ----
    el.btnManual.addEventListener('click', function () {
      stopScenario();
      var st = sim.getState();
      manualThrottle = st.throttleCmd || 0;
      manualBrake = st.brakeCmd || 0;
      syncThrottleUI(manualThrottle);
      syncBrakeUI(manualBrake);
    });

    // Hold Throttle Pedal (Pointer events for mouse + touch)
    function startThrottleHold(e) {
      if (e && e.preventDefault) e.preventDefault();
      stopScenario();
      throttleHeldBtn = true;
      throttleWasHeld = true;
      el.btnThrottlePedal.classList.add('held');
      if (e && e.pointerId != null && el.btnThrottlePedal.setPointerCapture) {
        try { el.btnThrottlePedal.setPointerCapture(e.pointerId); } catch (_e) {}
      }
    }
    function endThrottleHold() {
      throttleHeldBtn = false;
      if (!throttleHeldKey) el.btnThrottlePedal.classList.remove('held');
    }
    el.btnThrottlePedal.addEventListener('pointerdown', startThrottleHold);
    el.btnThrottlePedal.addEventListener('pointerup', endThrottleHold);
    el.btnThrottlePedal.addEventListener('pointercancel', endThrottleHold);
    el.btnThrottlePedal.addEventListener('lostpointercapture', endThrottleHold);

    // Throttle Slider & Quick Presets
    el.slThrottle.addEventListener('input', function () {
      throttleWasHeld = false;
      setThrottle(Number(this.value) / 100, true);
    });
    for (var pIdx = 0; pIdx < el.throttlePresets.length; pIdx++) {
      el.throttlePresets[pIdx].addEventListener('click', function () {
        throttleWasHeld = false;
        setThrottle(Number(this.dataset.th) / 100, true);
      });
    }

    // Hold Brake Pedal
    function startBrakeHold(e) {
      if (e && e.preventDefault) e.preventDefault();
      stopScenario();
      brakeHeldBtn = true;
      brakeWasHeld = true;
      el.btnBrakePedal.classList.add('held');
      if (e && e.pointerId != null && el.btnBrakePedal.setPointerCapture) {
        try { el.btnBrakePedal.setPointerCapture(e.pointerId); } catch (_e) {}
      }
    }
    function endBrakeHold() {
      brakeHeldBtn = false;
      if (!brakeHeldKey) el.btnBrakePedal.classList.remove('held');
    }
    el.btnBrakePedal.addEventListener('pointerdown', startBrakeHold);
    el.btnBrakePedal.addEventListener('pointerup', endBrakeHold);
    el.btnBrakePedal.addEventListener('pointercancel', endBrakeHold);
    el.btnBrakePedal.addEventListener('lostpointercapture', endBrakeHold);

    el.slBrake.addEventListener('input', function () {
      brakeWasHeld = false;
      setBrake(Number(this.value) / 100, true);
    });

    // Gear Shifter Buttons + Free Ratio Slider & Input
    for (var gIdx = 0; gIdx < el.gearBtns.length; gIdx++) {
      el.gearBtns[gIdx].addEventListener('click', function () {
        shiftGear(this.dataset.gear, true);
      });
    }

    function parseRatioExpr(raw) {
      var clean = String(raw || '').replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
      if (!clean || !/^[0-9.*\/]+$/.test(clean)) return NaN;
      var parts = clean.split(/([*\/])/).filter(Boolean);
      var acc = parseFloat(parts[0]);
      if (!isFinite(acc)) return NaN;
      for (var k = 1; k < parts.length; k += 2) {
        var op = parts[k], rhs = parseFloat(parts[k + 1]);
        if (!isFinite(rhs) || (op === '/' && rhs === 0)) return NaN;
        acc = op === '*' ? acc * rhs : acc / rhs;
      }
      return acc;
    }

    function applyFreeGearRatio(val) {
      if (!isFinite(val) || val <= 0) return;
      stopScenario();
      var clamped = clamp(val, 0.5, 60);
      if (el.slGearRatio) {
        el.slGearRatio.min = clamped < 1 ? '0.5' : '1';
        el.slGearRatio.max = String(Math.max(30, Math.ceil(clamped / 5) * 5));
        el.slGearRatio.value = String(clamped);
      }
      if (el.inpGearRatio) {
        el.inpGearRatio.value = clamped.toFixed(clamped < 5 ? 2 : 1);
      }
      var st = sim.setCustomRatio(clamped);
      updateDOM(st, true);
    }

    if (el.slGearRatio) {
      el.slGearRatio.addEventListener('input', function () {
        applyFreeGearRatio(Number(this.value));
      });
    }
    if (el.inpGearRatio) {
      el.inpGearRatio.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          var v = parseRatioExpr(this.value);
          if (isFinite(v) && v > 0) applyFreeGearRatio(v);
          this.blur();
        } else if (e.key === 'Escape') {
          var st = sim.getState();
          this.value = st.ratio > 0 ? st.ratio.toFixed(st.ratio < 5 ? 2 : 1) : '0';
          this.blur();
        }
      });
      el.inpGearRatio.addEventListener('focus', function () { this.select(); });
      el.inpGearRatio.addEventListener('blur', function () {
        var v = parseRatioExpr(this.value);
        if (isFinite(v) && v > 0) {
          var cur = sim.getState().ratio;
          if (Math.abs(v - cur) > 0.015) applyFreeGearRatio(v);
        } else {
          var st = sim.getState();
          this.value = st.ratio > 0 ? st.ratio.toFixed(st.ratio < 5 ? 2 : 1) : '0';
        }
      });
    }

    // Track, Slope & Road Surface
    for (var tIdx = 0; tIdx < el.trackBtns.length; tIdx++) {
      el.trackBtns[tIdx].addEventListener('click', function () {
        setTrackMode(this.dataset.track, true);
      });
    }
    el.slSlope.addEventListener('input', function () {
      setSlope(Number(this.value), true);
    });
    for (var mIdx = 0; mIdx < el.muBtns.length; mIdx++) {
      el.muBtns[mIdx].addEventListener('click', function () {
        setMu(Number(this.dataset.mu), true);
      });
    }

    // Physics Tuning Controls
    el.slNcl.addEventListener('input', function () {
      tunedParams.N_cl = Number(this.value);
      sim.setParams({ N_cl: tunedParams.N_cl });
      syncTuningUI();
    });
    for (var nIdx = 0; nIdx < el.nstopBtns.length; nIdx++) {
      el.nstopBtns[nIdx].addEventListener('click', function () {
        tunedParams.N_stop = Number(this.dataset.nstop);
        sim.setParams({ N_stop: tunedParams.N_stop });
        syncTuningUI();
      });
    }
    el.slJe.addEventListener('input', function () {
      tunedParams.J_e = Number(this.value);
      sim.setParams({ J_e: tunedParams.J_e });
      syncTuningUI();
    });
    el.btnResetParams.addEventListener('click', function () {
      tunedParams.N_cl = Number(defaults.N_cl) || 1800;
      tunedParams.N_stop = Number(defaults.N_stop) || 2500;
      tunedParams.J_e = Number(defaults.J_e) || 0.010;
      sim.setParams({ N_cl: tunedParams.N_cl, N_stop: tunedParams.N_stop, J_e: tunedParams.J_e });
      syncTuningUI();
    });

    // ---- Keyboard Shortcuts ----
    global.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
      var isRange = tag === 'INPUT' && e.target.type === 'range';
      if ((tag === 'INPUT' && !isRange) || tag === 'TEXTAREA' || tag === 'SELECT') return;

      var code = e.code;
      var key = (e.key || '').toLowerCase();

      if (key === 'w' || (!isRange && code === 'ArrowUp')) {
        e.preventDefault();
        stopScenario();
        throttleHeldKey = true;
        throttleWasHeld = true;
        el.btnThrottlePedal.classList.add('held');
      } else if (key === 's' || (!isRange && code === 'ArrowDown') || code === 'Space') {
        e.preventDefault();
        stopScenario();
        brakeHeldKey = true;
        brakeWasHeld = true;
        el.btnBrakePedal.classList.add('held');
      } else if (key === '0' && !e.repeat) {
        shiftGear('N', true);
      } else if (key === '1' && !e.repeat) {
        shiftGear('1', true);
      } else if (key === '2' && !e.repeat) {
        shiftGear('2', true);
      } else if (key === '3' && !e.repeat) {
        shiftGear('OLD', true);
      } else if (key === 'p' && !e.repeat) {
        e.preventDefault();
        setPaused(!paused);
      } else if (key === 'r' && !e.repeat) {
        resetAll();
      } else if (key === 'escape' && drawerOpen) {
        toggleDrawer(false);
      }
    });

    global.addEventListener('keyup', function (e) {
      var code = e.code;
      var key = (e.key || '').toLowerCase();
      if (key === 'w' || code === 'ArrowUp') {
        throttleHeldKey = false;
        if (!throttleHeldBtn) el.btnThrottlePedal.classList.remove('held');
      } else if (key === 's' || code === 'ArrowDown' || code === 'Space') {
        brakeHeldKey = false;
        if (!brakeHeldBtn) el.btnBrakePedal.classList.remove('held');
      }
    });

    global.addEventListener('blur', function () {
      throttleHeldBtn = throttleHeldKey = brakeHeldBtn = brakeHeldKey = false;
      el.btnThrottlePedal.classList.remove('held');
      el.btnBrakePedal.classList.remove('held');
    });

    // ---- Timer Chip Formatting Helper ----
    function updateTimerChip(timerObj, chipEl, valEl, runClass) {
      if (!timerObj || typeof timerObj !== 'object') {
        chipEl.classList.remove(runClass);
        valEl.textContent = '—';
        return;
      }
      var isActive = !!(timerObj.active || timerObj.running);
      var elapsed = timerObj.elapsed != null ? timerObj.elapsed
        : (timerObj.elapsedSec != null ? timerObj.elapsedSec : timerObj.currentSec);
      var last = timerObj.lastCompletedSec != null ? timerObj.lastCompletedSec
        : (timerObj.lastSec != null ? timerObj.lastSec : timerObj.completedSec);

      if (isActive && isFinite(Number(elapsed))) {
        chipEl.classList.add(runClass);
        valEl.textContent = fmt(elapsed, 2) + ' วิ';
      } else {
        chipEl.classList.remove(runClass);
        if (last != null && isFinite(Number(last)) && Number(last) > 0) {
          valEl.textContent = fmt(last, 2) + ' วิ';
        } else {
          valEl.textContent = '—';
        }
      }
    }

    // ---- Throttled DOM Update (~20 Hz) ----
    var lastDomUpdate = 0;

    function updateDOM(st, force) {
      var now = performance.now();
      if (!force && now - lastDomUpdate < 50) return;
      lastDomUpdate = now;

      // Engine button
      var running = st.engineRunning !== false;
      el.btnEngine.classList.toggle('eng-on', running);
      el.btnEngine.classList.toggle('eng-off', !running);
      el.lblEngine.textContent = running ? 'เครื่องติด' : 'ดับ · สตาร์ท';

      // Throttle stop indicator & live All-Speed Governor telemetry
      el.tagThrottleStop.hidden = !st.throttleStopped;
      if (st.throttleStopped) {
        el.tagThrottleStop.textContent = 'ตัวหยุด ' + Math.round(st.N_stop || tunedParams.N_stop);
      }
      if (el.valGovMeta) {
        var nTgt = Math.round(Number(st.N_target) || Number(st.N_idle) || 1400);
        var bfly = Math.round(clamp(Number(st.uButterfly) || 0, 0, 1) * 100);
        el.valGovMeta.textContent = running
          ? ('เป้ารอบ ' + nTgt.toLocaleString('en-US') + ' rpm · ลิ้นปีกผีเสื้อ ' + bfly + '%')
          : 'เครื่องดับ · ลิ้นปีกผีเสื้อ 0%';
      }
      if (activeScenario) {
        syncThrottleUI(st.throttleCmd || 0);
        syncBrakeUI(st.brakeCmd || 0);
      }

      // Status strip
      var tone = st.statusTone || 'neutral';
      el.statusStrip.className = 'status-strip ' + tone;
      el.statusText.textContent = st.statusTh || 'พร้อมทำงาน';

      // Auto-detect new shift from scenario or sim
      var sKey = shiftKey(st.lastShift);
      if (sKey && sKey !== lastShownShiftKey) {
        showShiftFeedback(st.lastShift, st.gear);
      } else if (!el.shiftBadge.hidden && now > shiftBadgeHideAt && (Number(st.grindTimer) || 0) <= 0) {
        el.shiftBadge.hidden = true;
      }

      // Auto-Timers (Q1 & Q2)
      updateTimerChip(st.accelTimer, el.chipAccel, el.valAccelTimer, 'running');
      updateTimerChip(st.coastTimer, el.chipCoast, el.valCoastTimer, 'running-coast');

      // Gear selector highlight, custom ratio slider sync & live shift safety hint
      var curGear = st.gear || '2';
      var ratio = Number(st.ratio) || 0;
      el.valGearRatio.textContent = ratio > 0 ? ratio.toFixed(ratio < 5 ? 3 : 2) + ':1' : 'ว่าง';
      if (ratio > 0) {
        if (el.slGearRatio && document.activeElement !== el.slGearRatio) {
          var maxS = Math.max(30, Math.ceil(ratio / 5) * 5);
          if (Number(el.slGearRatio.max) < maxS) el.slGearRatio.max = String(maxS);
          el.slGearRatio.value = String(clamp(ratio, Number(el.slGearRatio.min), Number(el.slGearRatio.max)));
        }
        if (el.inpGearRatio && document.activeElement !== el.inpGearRatio) {
          el.inpGearRatio.value = ratio.toFixed(ratio < 5 ? 2 : 1);
        }
      }

      var vKmh = Number(st.v_kmh) || 0;
      var vRel = Number(st.v_release_kmh);
      if (!isFinite(vRel) || vRel <= 0) {
        vRel = (ratio > 0 && G7.Physics.speedAtRpm) ? G7.Physics.speedAtRpm(st.N_cl || 1800, ratio) : 10.5;
      }

      var wouldOverrevLow = (curGear === '2' || curGear === 'OLD') && !st.safeToShift &&
        G7.Physics.rpmAtSpeed && G7.Physics.rpmAtSpeed(vKmh, (G7.GEARS && G7.GEARS['1'] ? G7.GEARS['1'].ratio : 16.10)) > 3550;

      for (var i = 0; i < el.gearBtns.length; i++) {
        var gid = el.gearBtns[i].dataset.gear;
        el.gearBtns[i].classList.toggle('active', gid === curGear);
        el.gearBtns[i].classList.toggle('danger-hint', gid === '1' && wouldOverrevLow);
      }

      if (curGear === 'N') {
        el.shiftHint.className = 'shift-hint ok';
        el.shiftHintText.textContent = 'เกียร์ว่าง — เลือกเกียร์ต่ำหรือสูงเพื่อออกตัว';
      } else if (st.safeToShift) {
        el.shiftHint.className = 'shift-hint ok';
        el.shiftHintText.textContent = 'เปลี่ยนเกียร์ได้ — ปลดคลัตช์ที่ < ' + fmt(vRel, 1) + ' km/h';
      } else if (wouldOverrevLow) {
        el.shiftHint.className = 'shift-hint bad';
        el.shiftHintText.textContent = 'อันตราย! ลงเกียร์ต่ำตอนนี้รอบพุ่ง >3600 (รอ < ' + fmt(vRel, 1) + ' km/h)';
      } else {
        el.shiftHint.className = 'shift-hint warn';
        el.shiftHintText.textContent = 'คลัตช์ยังจับ — รอความเร็ว < ' + fmt(vRel, 1) + ' km/h เพื่อปลด';
      }

      // Slope sync when in track mode
      if (st.trackMode && st.trackMode !== 'free') {
        var deg = Number(st.slopeDeg) || 0;
        el.valSlope.textContent = (deg > 0 ? '+' : '') + deg.toFixed(1) + '°';
        el.slSlope.value = String(clamp(deg, -5, 15));
      }

      // Viz Card Header Pills
      el.vpSpeed.textContent = fmt(vKmh, 1) + ' km/h';
      el.vpDist.textContent = fmt(st.x || 0, 1) + ' m';
      if (st.trackMode && st.trackMode !== 'free' && st.trackSegment) {
        el.vpSegment.hidden = false;
        el.vpSegment.textContent = TRACK_SEGMENT_TH[st.trackSegment] || String(st.trackSegment);
      } else {
        el.vpSegment.hidden = true;
      }

      var cState = st.clutchState || 'disengaged';
      if (cState === 'locked') {
        el.vpClutchState.textContent = 'จับแน่น';
        el.vpClutchState.className = 'vp state ok';
      } else if (cState === 'slipping') {
        el.vpClutchState.textContent = 'กำลังลื่น';
        el.vpClutchState.className = 'vp state warn';
      } else {
        el.vpClutchState.textContent = 'ปลด';
        el.vpClutchState.className = 'vp state neutral';
      }
      var dn = Math.round(Number(st.slipRpm != null ? st.slipRpm : ((st.N_e || 0) - (st.N_d || 0))));
      el.vpClutchDn.textContent = 'Δ' + (dn > 0 ? '+' : '') + dn + ' rpm';

      el.vpRpm.textContent = Math.round(Number(st.N_e) || 0) + ' rpm';
      el.vpNw.textContent = Math.round(Number(st.n_w) || 0) + ' rpm ล้อ';

      // Physics readout table (update when drawer is open)
      if (drawerOpen) {
        el.rdTe.textContent = fmt(st.T_e || 0, 2) + ' N·m';
        el.rdTc.textContent = fmt(st.T_clutch || 0, 2) + ' N·m';
        el.rdFdrive.textContent = Math.round(Number(st.F_drive) || 0) + ' N';
        el.rdFres.textContent = Math.round((Number(st.F_resist) || 0) + (Number(st.F_brake) || 0)) + ' N';
        el.rdFmax.textContent = Math.round(Number(st.f_max) || 0) + ' N';
        var pKw = (Number(st.P_e) || 0) / 1000;
        el.rdPe.textContent = fmt(pKw, 2) + ' kW';
        el.rdSlip.textContent = Math.round(Math.abs(Number(st.slipRatio) || 0) * 100) + '%';
        el.rdPslip.textContent = Math.round(Number(st.P_slip) || 0) + ' W';
      }

      if (activeScenario) {
        el.scnNote.textContent = scenarioNote || activeScenario.nameTh || activeScenario.titleTh || activeScenario.name || '';
      }
    }

    // ---- Step Active Scenario ----
    function stepScenario(simDt) {
      if (!activeScenario) return;
      var st = sim.getState();
      var fn = activeScenario.control || activeScenario.step || activeScenario.update || activeScenario.run;
      if (typeof fn !== 'function') return;

      var act = fn.call(activeScenario, scenarioElapsed, st, sim);
      scenarioElapsed += simDt;
      if (!act || typeof act !== 'object') return;

      var resetCfg = act.resetTo || act.reset;
      if (resetCfg) {
        sim.reset(typeof resetCfg === 'object' ? resetCfg : undefined);
        scenarioLastShiftTarget = null;
        lastShownShiftKey = '';
        el.shiftBadge.hidden = true;
        clearGearFlashes();
        st = sim.getState();
        syncEnvironmentUI(st);
      }
      if (act.setParams && typeof act.setParams === 'object') {
        sim.setParams(act.setParams);
      }
      var targetGear = act.shiftTo != null ? act.shiftTo : act.gear;
      if (targetGear && targetGear !== st.gear && targetGear !== scenarioLastShiftTarget) {
        var res = sim.shiftGear(targetGear);
        scenarioLastShiftTarget = targetGear;
        showShiftFeedback(res, targetGear);
      } else if (!targetGear) {
        scenarioLastShiftTarget = null;
      }

      var th = act.throttle != null ? clamp(Number(act.throttle), 0, 1) : (st.throttleCmd || 0);
      var br = act.brake != null ? clamp(Number(act.brake), 0, 1) : (st.brakeCmd || 0);
      sim.setInputs({ throttle: th, brake: br });

      if (act.noteTh) scenarioNote = act.noteTh;
      if (act.done) {
        manualThrottle = th;
        manualBrake = br;
        syncThrottleUI(th);
        syncBrakeUI(br);
        stopScenario();
      }
    }

    // ---- Main Animation Loop ----
    var lastRafTime = performance.now();

    function tick(now) {
      var rawDt = Math.min(Math.max((now - lastRafTime) / 1000, 0), 0.05);
      lastRafTime = now;

      // Smooth hold-pedal ramping in manual mode
      if (!activeScenario) {
        var thHolding = throttleHeldBtn || throttleHeldKey;
        var brHolding = brakeHeldBtn || brakeHeldKey;

        if (thHolding) {
          manualThrottle = clamp(manualThrottle + rawDt * 3.6, 0, 1);
          sim.setInputs({ throttle: manualThrottle, brake: manualBrake });
          syncThrottleUI(manualThrottle);
        } else if (throttleWasHeld && manualThrottle > 0) {
          manualThrottle = clamp(manualThrottle - rawDt * 5.2, 0, 1);
          if (manualThrottle <= 0.001) {
            manualThrottle = 0;
            throttleWasHeld = false;
          }
          sim.setInputs({ throttle: manualThrottle, brake: manualBrake });
          syncThrottleUI(manualThrottle);
        }

        if (brHolding) {
          manualBrake = clamp(manualBrake + rawDt * 4.5, 0, 1);
          sim.setInputs({ throttle: manualThrottle, brake: manualBrake });
          syncBrakeUI(manualBrake);
        } else if (brakeWasHeld && manualBrake > 0) {
          manualBrake = clamp(manualBrake - rawDt * 6.0, 0, 1);
          if (manualBrake <= 0.001) {
            manualBrake = 0;
            brakeWasHeld = false;
          }
          sim.setInputs({ throttle: manualThrottle, brake: manualBrake });
          syncBrakeUI(manualBrake);
        }
      }

      var simDt = paused ? 0 : rawDt * timeScale;

      if (!paused && simDt > 0) {
        if (activeScenario) {
          stepScenario(simDt);
        }
        sim.step(simDt);
      }

      var state = sim.getState();

      // Render all 4 canvases at 60 FPS
      if (views.road) views.road.render(state, simDt);
      if (views.clutch) views.clutch.render(state, simDt);
      if (views.gauges) views.gauges.render(state, simDt);
      if (views.chart) views.chart.render(state, simDt);

      // Update Web Audio (quietly silence when paused so it doesn't drone)
      if (paused) {
        audio.update({ engineRunning: false, N_e: 0, P_slip: 0, wheelSpinning: false, wheelLocked: false, grindTimer: 0 });
      } else {
        audio.update(state);
      }

      updateDOM(state, false);
      global.requestAnimationFrame(tick);
    }

    // ---- Boot ----
    buildScenarioUI();
    syncScenarioButtons();
    var initState = sim.getState();
    tunedParams.N_cl = initState.N_cl || tunedParams.N_cl;
    tunedParams.N_stop = initState.N_stop || tunedParams.N_stop;
    tunedParams.trackMode = initState.trackMode || 'free';
    tunedParams.slopeDeg = initState.slopeDeg || 0;
    syncThrottleUI(0);
    syncBrakeUI(0);
    syncEnvironmentUI(initState);
    syncTuningUI();
    resizeAllViews();
    updateDOM(initState, true);

    // Expose debug/test handle for automated verification
    global.__g7App = {
      sim: sim,
      views: views,
      audio: audio,
      runScenario: runScenario,
      stopScenario: stopScenario,
      getActiveScenario: function () { return activeScenario ? activeScenario.id : null; },
      setThrottle: function (v) { throttleWasHeld = false; setThrottle(v, true); },
      setBrake: function (v) { brakeWasHeld = false; setBrake(v, true); },
      shiftGear: function (g) { return shiftGear(g, true); },
      setTimeScale: setTimeScale,
      setTrackMode: function (m) { setTrackMode(m, true); },
      setSlope: function (d) { setSlope(d, true); },
      setMu: function (m) { setMu(m, true); },
      setPaused: setPaused,
      reset: resetAll,
      toggleDrawer: toggleDrawer,
      renderNow: function () {
        resizeAllViews();
        var st = sim.getState();
        if (views.road) views.road.render(st, 0);
        if (views.clutch) views.clutch.render(st, 0);
        if (views.gauges) views.gauges.render(st, 0);
        if (views.chart) views.chart.render(st, 0);
        updateDOM(st, true);
        return st;
      }
    };

    global.requestAnimationFrame(tick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(typeof window !== 'undefined' ? window : globalThis);
