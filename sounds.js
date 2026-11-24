// Subtle tactile UI micro-sounds synthesized with Web Audio API (zero external audio files).
// Acoustic profile matched to ultra-short filtered noise impulses:
// - Hover: 6-8 kHz airy detent tick (~2 ms decay, slight organic pitch variation)
// - Press: 165 Hz micro-body + 6.9 kHz filtered snap (~6 ms decay)
// - Release: lighter 740 Hz return + 6.5 kHz air tick (~5 ms decay)
(function () {
  var AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  var ctx = null;
  var noiseBuf = null;
  var lastHoverAt = 0;
  var lastHoverEl = null;
  var downEl = null;
  var downAt = 0;
  var counts = { hover: 0, down: 0, up: 0 };

  var SELECTOR = "a, button, .banner";

  function ensureContext() {
    try {
      if (!ctx) {
        ctx = new AudioCtx();
      }
      if (ctx.state === "suspended") {
        ctx.resume().catch(function () {});
      }
      if (!noiseBuf && ctx) {
        var len = Math.max(1, Math.floor(ctx.sampleRate * 0.03));
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var data = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }
      return ctx;
    } catch (e) {
      return null;
    }
  }

  function unlock() {
    ensureContext();
  }

  // Try eager init (succeeds when browser permits autoplay); always unlock on first gesture.
  ensureContext();
  ["pointerdown", "keydown", "touchstart", "click"].forEach(function (ev) {
    document.addEventListener(ev, unlock, { capture: true, passive: true });
  });

  function playNoiseBurst(ac, t, opts) {
    if (!noiseBuf) return;
    var src = ac.createBufferSource();
    src.buffer = noiseBuf;

    var hp = ac.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(opts.hp || 2800, t);

    var bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(opts.freq, t);
    bp.Q.setValueAtTime(opts.q || 1.7, t);

    var gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(opts.gain, t + 0.0008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);

    src.connect(hp);
    hp.connect(bp);
    bp.connect(gain);
    gain.connect(ac.destination);

    src.start(t);
    src.stop(t + opts.dur + 0.004);
  }

  function playTone(ac, t, opts) {
    var osc = ac.createOscillator();
    var gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(opts.f0, t);
    osc.frequency.exponentialRampToValueAtTime(opts.f1, t + opts.dur);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(opts.gain, t + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);

    osc.connect(gain);
    gain.connect(ac.destination);

    osc.start(t);
    osc.stop(t + opts.dur + 0.004);
  }

  function playHover() {
    var nowMs = performance.now();
    if (nowMs - lastHoverAt < 42) return;
    lastHoverAt = nowMs;

    var ac = ensureContext();
    if (!ac || ac.state !== "running") return;

    var t = ac.currentTime;
    // Slight organic pitch shift (6.0 to 8.4 kHz) like a mechanical detent
    var center = 6100 + Math.random() * 2300;
    playNoiseBurst(ac, t, { hp: 3200, freq: center, q: 1.9, gain: 0.048, dur: 0.007 });
    counts.hover++;
  }

  function playDown() {
    var ac = ensureContext();
    if (!ac) return;
    if (ac.state === "suspended") {
      ac.resume().then(function () {
        fireDown(ac);
      }).catch(function () {});
      return;
    }
    fireDown(ac);
  }

  function fireDown(ac) {
    var t = ac.currentTime;
    playTone(ac, t, { f0: 168, f1: 72, gain: 0.075, dur: 0.015 });
    playNoiseBurst(ac, t, { hp: 2200, freq: 6950, q: 1.6, gain: 0.11, dur: 0.013 });
    counts.down++;
  }

  function playUp() {
    var ac = ensureContext();
    if (!ac || ac.state !== "running") return;
    var t = ac.currentTime;
    playTone(ac, t, { f0: 740, f1: 480, gain: 0.032, dur: 0.01 });
    playNoiseBurst(ac, t, { hp: 3000, freq: 6550, q: 1.8, gain: 0.08, dur: 0.01 });
    counts.up++;
  }

  function findInteractive(target) {
    if (!target || typeof target.closest !== "function") return null;
    return target.closest(SELECTOR);
  }

  document.addEventListener("pointerover", function (event) {
    if (event.pointerType === "touch") return;
    var el = findInteractive(event.target);
    if (!el) {
      lastHoverEl = null;
      return;
    }
    if (el === lastHoverEl) return;
    lastHoverEl = el;
    playHover();
  }, { passive: true });

  document.addEventListener("pointerout", function (event) {
    if (!lastHoverEl) return;
    var next = findInteractive(event.relatedTarget);
    if (next !== lastHoverEl) lastHoverEl = null;
  }, { passive: true });

  document.addEventListener("pointerdown", function (event) {
    var el = findInteractive(event.target);
    if (!el || el.id === "theme-toggle") {
      downEl = null;
      return;
    }
    downEl = el;
    downAt = performance.now();
    playDown();
  }, { passive: true });

  document.addEventListener("pointerup", function () {
    if (!downEl) return;
    var elapsed = performance.now() - downAt;
    downEl = null;
    if (elapsed >= 20 && elapsed <= 650) {
      playUp();
    }
  }, { passive: true });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    var el = findInteractive(event.target);
    if (!el || el.id === "theme-toggle") return;
    playDown();
  }, { passive: true });

  window.__uiSound = {
    counts: counts,
    state: function () { return ctx ? ctx.state : "uninitialized"; },
    playHover: playHover,
    playDown: playDown,
    playUp: playUp
  };
})();
