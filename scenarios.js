/**
 * G7 Go-Kart Scripted Auto-Driver Scenarios
 * 5 interactive physics demonstrations attached to window.G7Sim.Scenarios.
 *
 * Works both over file:// (<script src="scenarios.js">) and in Node.js.
 */
(function (root) {
  'use strict';

  var G7Sim = (root.G7Sim = root.G7Sim || {});

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  // Clutch-release speed in the high gear (N_cl 1800 rpm), computed from the
  // current gear table so the notes follow the ratio (10.35:1 -> ~10.5 km/h).
  function vRel() {
    var P = G7Sim.Physics, G = G7Sim.GEARS;
    var ratio = (G && G['2']) ? G['2'].ratio : 10.35;
    return (P && P.speedAtRpm) ? P.speedAtRpm(1800, ratio) : 10.5;
  }
  function vRelTxt() {
    return vRel().toFixed(1);
  }

  // ---------------------------------------------------------------------------
  // 1. Gentle Launch (ออกตัวนุ่มนวล — เกียร์สูง 72% ไม่ล้อฟรี → 12 km/h)
  // ---------------------------------------------------------------------------
  function makeGentleLaunch() {
    var ctx = { reached12: false };
    var initial = {
      gear: '2',
      trackMode: 'free',
      slopeDeg: 0,
      mu: 0.80,
      N_cl: 1800,
      N_stop: 2500
    };

    function resetCtx() {
      ctx.reached12 = false;
    }

    function control(t, state) {
      if (t < 0.04) resetCtx();

      if (t < 0.6) {
        return {
          throttle: 0,
          brake: 0,
          noteTh: 'เดินเบา 1,400 rpm (เกียร์สูง) — คลัตช์ปลด ล้อนิ่ง'
        };
      }
      if (t < 1.3) {
        var ramp = ((t - 0.6) / 0.7) * 0.72;
        return {
          throttle: clamp(ramp, 0, 0.72),
          brake: 0,
          noteTh: 'ค่อย ๆ กดคันเร่งถึง 72% — ผ้าคลัตช์เหวี่ยงเริ่มลื่นจับนุ่มนวล'
        };
      }
      if (t < 9.0) {
        if (state.v_kmh >= 11.8) ctx.reached12 = true;
        var thr;
        if (!ctx.reached12) {
          thr = 0.72;
        } else {
          // Smooth cruise hold right at 12.0 km/h (~2060 rpm in 10.35:1)
          var err = 12.0 - state.v_kmh;
          thr = clamp(0.64 + 0.10 * err, 0.55, 0.72);
        }
        return {
          throttle: thr,
          brake: 0,
          noteTh: ctx.reached12
            ? 'คงความเร็ว 12.0 km/h (~2,060 rpm) — คลัตช์จับแน่น ไม่มีล้อฟรี!'
            : 'เร่งนุ่มนวลด้วยคันเร่ง 72% (แรงขับ < ยางเกาะ 754 N → ไม่ล้อฟรี)'
        };
      }
      if (t < 13.5) {
        return {
          throttle: 0,
          brake: 0,
          noteTh: state.clutchState === 'disengaged'
            ? 'คลัตช์ปลดแล้วที่ < ' + vRelTxt() + ' km/h! เครื่องตกลงเดินเบา 1,400 rpm'
            : 'ถอนคันเร่ง 0% — สังเกตคลัตช์ยังจับจนรถช้ากว่า ' + vRelTxt() + ' km/h'
        };
      }
      return {
        throttle: 0,
        brake: state.v_kmh > 0.15 ? 0.35 : 0.2,
        noteTh: state.v_kmh > 0.15
          ? 'แตะเบรกเบา ๆ ชะลอหยุดนิ่ง'
          : 'จอดสนิทอย่างนุ่มนวล (จบชุดจำลองออกตัวนุ่มนวล)',
        done: t >= 17.5
      };
    }

    return {
      id: 'gentle_launch',
      nameTh: 'ออกตัวนุ่มนวล',
      shortTh: 'ออกตัวนุ่มนวล',
      descTh: 'เกียร์สูง 72% → ไม่ล้อฟรี → ถึง 12 km/h',
      durationSec: 18,
      initial: initial,
      setup: function (sim) {
        resetCtx();
        if (sim && sim.reset) sim.reset(initial);
      },
      control: control,
      step: control
    };
  }

  // ---------------------------------------------------------------------------
  // 2. WOT (เหยียบคันเร่งสุด 100% — เกียร์ต่ำ + เทียบเกียร์สูง; since 2026-12 rear share 0.709 + 16.10:1 -> no spin on dry road)
  // ---------------------------------------------------------------------------
  function makeWotWheelspin() {
    var ctx = { shiftedHigh: false };
    var initial = {
      gear: '1',
      trackMode: 'free',
      slopeDeg: 0,
      mu: 0.80,
      N_cl: 1800,
      N_stop: 2500
    };

    function resetCtx() {
      ctx.shiftedHigh = false;
    }

    function control(t, state) {
      if (t < 0.04) resetCtx();

      if (t < 0.6) {
        return {
          throttle: 0,
          brake: 0,
          noteTh: 'เกียร์ต่ำ (16.10:1) — เตรียมเหยียบคันเร่งสุด 100%!'
        };
      }
      if (t < 4.2) {
        return {
          throttle: 1.0,
          brake: 0,
          noteTh: state.wheelSpinning
            ? 'เหยียบ 100%! แรงล้อ 933 N > ยางเกาะ → ล้อฟรี + คลัตช์ลื่น!'
            : 'เหยียบคันเร่งเต็ม 100% ในเกียร์ต่ำ — แรงล้อ ~933 N แต่น้ำหนักถ่ายมาล้อหลังตอนเร่ง ยางถนนแห้งยังเกาะ'
        };
      }
      if (t < 7.8) {
        var shiftTo = null;
        if (!ctx.shiftedHigh && state.gear !== '2' && state.clutchState === 'disengaged' && state.v_kmh < 4.0) {
          shiftTo = '2';
          ctx.shiftedHigh = true;
        }
        return {
          throttle: 0,
          brake: state.v_kmh > 0.2 ? 0.55 : 0.2,
          shiftTo: shiftTo,
          noteTh: ctx.shiftedHigh
            ? 'เปลี่ยนเข้าเกียร์สูงแล้ว — เตรียมลองกด 100% เทียบตัวหยุดคันเร่ง'
            : 'เบรกชะลอหยุดเพื่อเปลี่ยนไปเกียร์สูง (10.35:1)'
        };
      }
      if (t < 13.8) {
        var shiftFallback = (!ctx.shiftedHigh && state.gear !== '2') ? '2' : null;
        if (shiftFallback) ctx.shiftedHigh = true;
        return {
          throttle: 1.0,
          brake: 0,
          shiftTo: shiftFallback,
          noteTh: state.throttleStopped
            ? 'เกียร์สูง กด 100% ชนตัวหยุด 2,500 rpm — ความเร็วถูกคุมที่ ~14.6 km/h (≤15!)'
            : 'เกียร์สูง กด 100% — ออกตัวแรง 600 N จนชนตัวหยุดคันเร่ง 2,500 rpm'
        };
      }
      return {
        throttle: 0,
        brake: state.v_kmh > 0.15 ? 0.5 : 0.2,
        noteTh: state.v_kmh > 0.15
          ? 'ถอนคันเร่งและเบรกหยุดรถ'
          : 'จอดสนิท (จบชุดจำลองเหยียบคันเร่งสุด)',
        done: t >= 18.0
      };
    }

    return {
      id: 'wot_wheelspin',
      nameTh: 'เหยียบคันเร่งสุด',
      shortTh: 'เหยียบคันเร่งสุด',
      descTh: 'เกียร์ต่ำ/สูง 100% → เห็นคลัตช์ลื่น + แรงล้อเทียบยางเกาะ (ถนนแห้งไม่ฟรี, ถนนเปียกล้อฟรี) + คุมความเร็ว 2,500 rpm',
      durationSec: 18,
      initial: initial,
      setup: function (sim) {
        resetCtx();
        if (sim && sim.reset) sim.reset(initial);
      },
      control: control,
      step: control
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Stop and Go (ขับ ๆ หยุด ๆ — เร่ง → ปล่อยไหลจนคลัตช์ปลด → เบรกหยุด → ออกตัวใหม่)
  // ---------------------------------------------------------------------------
  function makeStopAndGo() {
    var initial = {
      gear: '2',
      trackMode: 'free',
      slopeDeg: 0,
      mu: 0.80,
      N_cl: 1800,
      N_stop: 2500
    };

    function control(t, state) {
      if (t < 0.5) {
        return {
          throttle: 0,
          brake: 0,
          noteTh: 'รอบที่ 1: เดินเบา 1,400 rpm คลัตช์ปลด รอออกตัว'
        };
      }
      if (t < 3.4) {
        return {
          throttle: 0.52,
          brake: 0,
          noteTh: 'รอบที่ 1: กดคันเร่ง 52% — คลัตช์เหวี่ยงจับแน่น เร่งถึง ~12 km/h'
        };
      }
      if (t < 6.4) {
        return {
          throttle: 0,
          brake: 0,
          noteTh: state.clutchState === 'disengaged'
            ? 'คลัตช์ปลดเองแล้ว! ดูตัวจับเวลา Q2 (เวลารอคลัตช์ปลด)'
            : 'ถอนคันเร่งปล่อยไหล — จับเวลาจนรถช้ากว่า ' + vRelTxt() + ' km/h เพื่อปลดคลัตช์'
        };
      }
      if (t < 9.0) {
        return {
          throttle: 0,
          brake: state.v_kmh > 0.1 ? 0.6 : 0.25,
          noteTh: state.v_kmh > 0.1
            ? 'เหยียบเบรกหยุดรถ — คลัตช์ปลดอยู่ เครื่องไม่ดับ!'
            : 'หยุดสนิท (เครื่องเดินเบา 1,400 rpm) — เตรียมออกตัวรอบที่ 2'
        };
      }
      if (t < 12.2) {
        return {
          throttle: 0.62,
          brake: 0,
          noteTh: 'รอบที่ 2: กดคันเร่งออกตัวใหม่ — คลัตช์เหวี่ยงจับอัตโนมัติ!'
        };
      }
      if (t < 15.2) {
        return {
          throttle: 0,
          brake: 0,
          noteTh: state.clutchState === 'disengaged'
            ? 'คลัตช์ปลดรอบ 2 แล้ว — เตรียมเบรกหนักเพื่อหยุด'
            : 'ถอนคันเร่งปล่อยไหลรอคลัตช์ปลดที่ ' + vRelTxt() + ' km/h'
        };
      }
      return {
        throttle: 0,
        brake: state.v_kmh > 0.15 ? 0.92 : 0.25,
        noteTh: state.wheelLocked
          ? 'เบรกหนัก 92%! ล้อหลังล็อกไถลเล็กน้อยก่อนหยุดสนิท'
          : (state.v_kmh > 0.15 ? 'เบรกหนักชะลอหยุดสนิท' : 'หยุดนิ่ง เครื่องยังเดินเบาปกติ (จบชุดขับ ๆ หยุด ๆ)'),
        done: t >= 19.5
      };
    }

    return {
      id: 'stop_and_go',
      nameTh: 'ขับ ๆ หยุด ๆ',
      shortTh: 'ขับ ๆ หยุด ๆ',
      descTh: 'เร่ง → ปล่อยไหลจนคลัตช์ปลด → เบรกหยุด → ออกตัวใหม่',
      durationSec: 20,
      initial: initial,
      setup: function (sim) {
        if (sim && sim.reset) sim.reset(initial);
      },
      control: control,
      step: control
    };
  }

  // ---------------------------------------------------------------------------
  // 4. Bad vs Good Shift (เปลี่ยนเกียร์ผิดตอน 12 km/h vs รอ < 10.5 km/h นุ่มนวล)
  // ---------------------------------------------------------------------------
  function makeBadVsGoodShift() {
    var ctx = {
      phase: 'bad_accel',
      didReset: false,
      goodShiftTime: -1
    };
    var initial = {
      gear: '2',
      trackMode: 'free',
      slopeDeg: 0,
      mu: 0.80,
      N_cl: 1800,
      N_stop: 2500
    };

    function resetCtx() {
      ctx.phase = 'bad_accel';
      ctx.didReset = false;
      ctx.goodShiftTime = -1;
    }

    function control(t, state) {
      if (t < 0.04) resetCtx();

      // --- PART 1: BAD SHIFT AT 12 km/h ---
      if (ctx.phase === 'bad_accel') {
        if (t < 0.4) {
          return {
            throttle: 0,
            brake: 0,
            noteTh: 'ช่วงที่ 1 (ตัวอย่างผิด): ออกตัวเกียร์สูงไปที่ 12 km/h'
          };
        }
        if (state.v_kmh >= 12.0 || t >= 3.8) {
          ctx.phase = 'bad_after';
          return {
            throttle: 0,
            brake: 0,
            shiftTo: '1',
            noteTh: '❌ ลดเกียร์สูง→ต่ำ ตอน 12 km/h! คลัตช์ยังจับ → เฟืองบด + รอบกระชากขึ้นทันที!'
          };
        }
        return {
          throttle: 0.62,
          brake: 0,
          noteTh: 'ช่วงที่ 1 (ตัวอย่างผิด): เร่งเกียร์สูง ถึง 12 km/h (' + state.v_kmh.toFixed(1) + ' km/h)'
        };
      }

      if (ctx.phase === 'bad_after') {
        if (t < 7.6) {
          return {
            throttle: 0,
            brake: t > 5.4 && state.v_kmh > 0.2 ? 0.45 : 0,
            noteTh: '❌ ดูกราฟ! รอบกระโดดขึ้น + รถกระชากแรงเพราะคลัตช์ยังไม่ปลด'
          };
        }
        ctx.phase = 'good_prep';
        if (!ctx.didReset) {
          ctx.didReset = true;
          return {
            throttle: 0,
            brake: 0,
            resetTo: initial,
            noteTh: '🔄 รีเซ็ตเริ่มใหม่ — ช่วงที่ 2 (วิธีที่ถูกต้อง: รอคลัตช์ปลด < ' + vRelTxt() + ' km/h)'
          };
        }
      }

      // --- PART 2: GOOD SHIFT (< 10.5 km/h after clutch disengages) ---
      if (ctx.phase === 'good_prep') {
        // Fallback if caller did not process resetTo: gently stop & shift back to gear 2
        if (state.gear !== '2') {
          if (state.clutchState === 'disengaged' && state.v_kmh < 4.5) {
            return {
              throttle: 0,
              brake: 0.2,
              shiftTo: '2',
              noteTh: 'เตรียมเกียร์สูงสำหรับสาธิตวิธีเปลี่ยนเกียร์ที่ถูกต้อง'
            };
          }
          return {
            throttle: 0,
            brake: 0.7,
            noteTh: 'ชะลอหยุดเพื่อเริ่มสาธิตวิธีเปลี่ยนเกียร์ที่ถูกต้อง'
          };
        }
        ctx.phase = 'good_accel';
      }

      if (ctx.phase === 'good_accel') {
        if (state.v_kmh >= 12.0 || t >= 12.0) {
          ctx.phase = 'good_coast';
          return {
            throttle: 0,
            brake: 0,
            noteTh: '✅ วิธีถูก: ถึง 12 km/h แล้วถอนคันเร่ง 0% รอรถไหลต่ำกว่า ' + vRelTxt() + ' km/h'
          };
        }
        return {
          throttle: 0.62,
          brake: 0,
          noteTh: '✅ ช่วงที่ 2 (วิธีถูก): เร่งเกียร์สูง ไปที่ 12 km/h (' + state.v_kmh.toFixed(1) + ' km/h)'
        };
      }

      if (ctx.phase === 'good_coast') {
        if (state.clutchState === 'disengaged' && state.v_kmh < vRel() - 0.05) {
          ctx.phase = 'good_drive';
          ctx.goodShiftTime = t;
          return {
            throttle: 0,
            brake: 0,
            shiftTo: '1',
            noteTh: '✅ คลัตช์ปลดที่ ' + state.v_kmh.toFixed(1) + ' km/h → เปลี่ยนลงเกียร์ต่ำ นุ่มนวล ไร้เสียงบด!'
          };
        }
        return {
          throttle: 0,
          brake: 0,
          noteTh: '✅ ถอนคันเร่งปล่อยไหล (' + state.v_kmh.toFixed(1) + ' km/h) — รอต่ำกว่า ' + vRelTxt() + ' km/h...'
        };
      }

      // Drive smoothly in Gear 1 after clean shift
      var dtSince = t - ctx.goodShiftTime;
      if (dtSince < 0.35) {
        return {
          throttle: 0,
          brake: 0,
          noteTh: '✅ เข้าเกียร์ต่ำ นุ่มนวลแล้ว! เตรียมกดคันเร่งต่อ'
        };
      }
      if (dtSince < 4.5) {
        var err = 8.0 - state.v_kmh;
        return {
          throttle: clamp(0.24 + 0.14 * err, 0.12, 0.45),
          brake: 0,
          noteTh: '✅ กดคันเร่งต่อในเกียร์ต่ำ ที่ 8.0 km/h (~2,140 rpm) นุ่มนวลพร้อมขึ้นเนิน!'
        };
      }
      return {
        throttle: 0,
        brake: state.v_kmh > 0.15 ? 0.4 : 0.2,
        noteTh: '✅ สรุป: เปลี่ยนเกียร์ตอน < ' + vRelTxt() + ' km/h ถนอมเฟืองและเครื่องยนต์!',
        done: dtSince >= 6.5
      };
    }

    return {
      id: 'bad_vs_good_shift',
      nameTh: 'เปลี่ยนเกียร์ผิด vs ถูก',
      shortTh: 'เปลี่ยนเกียร์ผิด vs ถูก',
      descTh: 'ลดเกียร์ตอน 12 km/h (เฟืองบด!) แล้วเทียบกับรอ < 10.5 km/h (นุ่มนวล!)',
      durationSec: 20,
      initial: initial,
      setup: function (sim) {
        resetCtx();
        if (sim && sim.reset) sim.reset(initial);
      },
      control: control,
      step: control
    };
  }

  // ---------------------------------------------------------------------------
  // 5. G7 Full Course (สนาม G7 ครบ 3 ช่วง: 0-3m → 3-8m เปลี่ยนเกียร์ → 8-28m เนิน 11°)
  // ---------------------------------------------------------------------------
  function makeG7FullCourse() {
    var ctx = {
      phase: 'launch',
      shiftedLow: false,
      shiftTime: -1
    };
    var initial = {
      gear: '2',
      trackMode: 'g7_11',
      slopeDeg: 0,
      mu: 0.80,
      N_cl: 1800,
      N_stop: 2500
    };

    function resetCtx() {
      ctx.phase = 'launch';
      ctx.shiftedLow = false;
      ctx.shiftTime = -1;
    }

    function control(t, state) {
      if (t < 0.04) resetCtx();
      var x = state.x;

      if (t < 0.35 && x < 0.1) {
        return {
          throttle: 0,
          brake: 0,
          noteTh: 'จุดสตาร์ท 0 m (สนาม G7 เนิน 11°) — เกียร์สูง พร้อมออกตัว'
        };
      }

      // Segment 1: 0-3 m flat launch in High gear (2) targeting ~12 km/h without wheelspin
      if (ctx.phase === 'launch') {
        if (x >= 3.0 || state.v_kmh >= 12.0) {
          ctx.phase = 'coast_shift';
        } else {
          // ~66% throttle hits ~12 km/h around 3 m while staying below 754 N grip limit
          var thrLaunch = state.wheelSpinning ? 0.50 : 0.66;
          return {
            throttle: thrLaunch,
            brake: 0,
            noteTh: 'ช่วง 1 (0–3 m): ออกตัวเกียร์สูงถึง 12 km/h (' + x.toFixed(1) + ' m, ' + state.v_kmh.toFixed(1) + ' km/h)'
          };
        }
      }

      // Segment 2: 3-8 m flat coast-down until clutch disengages (< 10.5 km/h), then clean shift high -> low!
      if (ctx.phase === 'coast_shift') {
        if (!ctx.shiftedLow && state.gear === '2') {
          if (state.clutchState === 'disengaged' && state.v_kmh < vRel() - 0.05) {
            ctx.shiftedLow = true;
            ctx.shiftTime = t;
            ctx.phase = 'approach_hill';
            return {
              throttle: 0,
              brake: 0,
              shiftTo: '1',
              noteTh: '✅ คลัตช์ปลดที่ ' + state.v_kmh.toFixed(1) + ' km/h (' + x.toFixed(1) + ' m) → เปลี่ยนลงเกียร์ต่ำ!'
            };
          }
          // Gentle trail brake only if getting close to hill foot (x > 6.4 m) and still above the clutch-release speed
          var assistBrake = (x > 6.2 && state.v_kmh > vRel()) ? 0.25 : 0;
          return {
            throttle: 0,
            brake: assistBrake,
            noteTh: 'ช่วง 2 (3–8 m): ถอนคันเร่งรอคลัตช์ปลด < ' + vRelTxt() + ' km/h (' + state.v_kmh.toFixed(1) + ' km/h, x=' + x.toFixed(1) + ' m)'
          };
        }
        ctx.phase = 'approach_hill';
      }

      // Short smooth handoff into Segment 3 (foot of 11 deg slope at x = 8 m)
      if (ctx.phase === 'approach_hill') {
        if (x >= 8.0) {
          ctx.phase = 'climb';
        } else {
          var dtAfter = t - ctx.shiftTime;
          if (dtAfter < 0.15) {
            return {
              throttle: 0.15,
              brake: 0,
              noteTh: 'เข้าเกียร์ต่ำแล้ว — เริ่มเติมคันเร่งก่อนเข้าเชิงเนิน 8 m'
            };
          }
          var errApp = 8.0 - state.v_kmh;
          return {
            throttle: clamp(0.26 + 0.14 * errApp, 0.15, 0.55),
            brake: 0,
            noteTh: 'เข้าเชิงเนินที่ 8 m ด้วยเกียร์ต่ำ (' + state.v_kmh.toFixed(1) + ' km/h)'
          };
        }
      }

      // Segment 3: 8-28 m 11° uphill climb holding steady 8.0 km/h (~2140 rpm) in Low gear (key 1 = 16.10:1)
      if (ctx.phase === 'climb') {
        if (x > 28.0) {
          ctx.phase = 'finish';
        } else {
          // Ensure low gear if still somehow in gear 2
          var errClimb = 8.0 - state.v_kmh;
          var thrClimb = clamp(0.32 + 0.16 * errClimb, 0.16, 0.85);
          return {
            throttle: thrClimb,
            brake: 0,
            noteTh: 'ช่วง 3 (8–28 m): ไต่เนิน 11° เกียร์ต่ำ คงที่ ' + state.v_kmh.toFixed(1) + ' km/h (' + Math.round(state.N_e) + ' rpm, ' + x.toFixed(1) + '/28 m)'
          };
        }
      }

      // Finish (>28 m flat): smooth brake to stop
      return {
        throttle: 0,
        brake: state.v_kmh > 0.15 ? 0.48 : 0.25,
        noteTh: state.v_kmh > 0.15
          ? '🏁 ผ่านยอดเนิน 28 m สำเร็จ! ชะลอเบรกเข้าเส้นชัย'
          : '🏁 พิชิตสนาม G7 ครบ 3 ช่วงสำเร็จ! (ระยะ ' + x.toFixed(1) + ' m)',
        done: state.v_kmh < 0.2 && x > 28.0
      };
    }

    return {
      id: 'g7_full_course',
      nameTh: 'สนาม G7 ครบ 3 ช่วง',
      shortTh: 'สนาม G7 ครบ 3 ช่วง',
      descTh: '0–3 m ออกตัวเกียร์สูง → 3–8 m รอคลัตช์ปลด → 8–28 m ไต่เนิน 11° ที่ 8 km/h',
      durationSec: 22,
      initial: initial,
      setup: function (sim) {
        resetCtx();
        if (sim && sim.reset) sim.reset(initial);
      },
      control: control,
      step: control
    };
  }

  // ---------------------------------------------------------------------------
  // Build Scenario Registry Array + Lookup Helpers
  // ---------------------------------------------------------------------------
  var scenarios = [
    makeGentleLaunch(),
    makeWotWheelspin(),
    makeStopAndGo(),
    makeBadVsGoodShift(),
    makeG7FullCourse()
  ];

  var byId = {};
  for (var idx = 0; idx < scenarios.length; idx++) {
    byId[scenarios[idx].id] = scenarios[idx];
  }

  scenarios.byId = byId;
  scenarios.get = function (id) {
    return byId[id] || null;
  };

  /**
   * Convenience stateful runner for a scenario: wraps setup, resetTo, shiftTo, setInputs & step.
   */
  scenarios.createRunner = function (id, sim) {
    var scn = byId[id];
    if (!scn) throw new Error('Unknown G7 scenario: ' + id);
    scn.setup(sim);
    var tScn = 0;
    var lastNote = '';
    var done = false;

    return {
      scenario: scn,
      get t() { return tScn; },
      get noteTh() { return lastNote; },
      get done() { return done; },
      step: function (dt) {
        var st = sim.getState();
        var cmd = scn.control(tScn, st);
        if (cmd) {
          if (cmd.resetTo) {
            sim.reset(cmd.resetTo);
          }
          if (cmd.shiftTo) {
            sim.shiftGear(cmd.shiftTo);
          }
          sim.setInputs({
            throttle: cmd.throttle !== undefined ? cmd.throttle : 0,
            brake: cmd.brake !== undefined ? cmd.brake : 0
          });
          if (cmd.noteTh) lastNote = cmd.noteTh;
          if (cmd.done) done = true;
        }
        var nextState = sim.step(dt);
        tScn += dt;
        return { cmd: cmd, state: nextState, t_scn: tScn, noteTh: lastNote, done: done };
      }
    };
  };

  G7Sim.Scenarios = scenarios;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = G7Sim;
  }
})(typeof window !== 'undefined' ? window : globalThis);
