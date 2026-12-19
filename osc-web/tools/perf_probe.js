/* OpenStarCloud performance capability probe (design phase, ES5, no auto switch) */
(function (window) {
  var CACHE_KEY = 'osc_perf_mode';
  var RESULT = null;

  function now() {
    return window.performance && window.performance.now ? window.performance.now() : new Date().getTime();
  }

  function readOverride() {
    try {
      var mode = window.localStorage.getItem(CACHE_KEY);
      return mode === 'low' || mode === 'high' ? mode : 'auto';
    } catch (e) {
      return 'auto';
    }
  }

  function detectLegacy() {
    var ua = navigator.userAgent || '';
    var android = /Android\s+([\d.]+)/i.exec(ua);
    var chrome = /Chrome\/(\d+)/i.exec(ua);
    var trident = /MSIE|Trident/i.test(ua);
    var androidMajor = android ? parseFloat(android[1]) : 0;
    var chromeMajor = chrome ? parseInt(chrome[1], 10) : 0;
    return trident || (androidMajor > 0 && androidMajor < 6) || (chromeMajor > 0 && chromeMajor < 40);
  }

  function measureCanvas() {
    var canvas;
    var ctx;
    var start;
    var i;
    var total = 0;
    var cost;
    try {
      canvas = document.createElement('canvas');
      canvas.width = 96;
      canvas.height = 96;
      ctx = canvas.getContext ? canvas.getContext('2d') : null;
      if (!ctx) return { ok: false, ms: 9999 };
      for (i = 0; i < 3; i++) {
        start = now();
        ctx.clearRect(0, 0, 96, 96);
        ctx.fillStyle = '#3f7cff';
        ctx.fillRect(0, 0, 48, 48);
        ctx.fillStyle = '#9ece6a';
        ctx.fillRect(24, 24, 48, 48);
        ctx.getImageData(0, 0, 1, 1);
        total += now() - start;
      }
      cost = total / 3;
      return { ok: true, ms: Math.round(cost * 100) / 100 };
    } catch (e) {
      return { ok: false, ms: 9999 };
    }
  }

  function detectWebGL() {
    var canvas;
    var gl;
    try {
      canvas = document.createElement('canvas');
      gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      return !!gl;
    } catch (e) {
      return false;
    }
  }

  function classify(signals) {
    var weak = false;
    var strong = false;
    if (signals.legacy || !signals.canvas.ok || signals.canvasMs > 40) weak = true;
    if (signals.cores && signals.cores <= 2) weak = true;
    if (signals.memory && signals.memory <= 2) weak = true;
    if (!signals.es5 || (signals.pdf && signals.pdf.ok === false)) weak = true;
    if (weak) return 'low';
    if (signals.cores >= 6 && signals.memory >= 6 && signals.webgl &&
        signals.canvasMs < 12 && signals.es5 && signals.dpr <= 3) {
      strong = true;
    }
    return strong ? 'high' : 'medium';
  }

  function run(force) {
    var start = now();
    var signals;
    var auto;
    var override;
    var effective;
    var pdf;
    if (!force && RESULT) return RESULT;
    if (window.__OSC_PDF_CAPABILITY__) pdf = window.__OSC_PDF_CAPABILITY__;
    signals = {
      cores: Number(navigator.hardwareConcurrency || 0),
      memory: Number(navigator.deviceMemory || 0),
      dpr: Number(window.devicePixelRatio || 1),
      webgl: detectWebGL(),
      canvas: measureCanvas(),
      legacy: detectLegacy(),
      es5: !!(window.JSON && window.XMLHttpRequest && document.querySelectorAll),
      pdf: pdf || null,
      network: (navigator.connection && navigator.connection.effectiveType) || 'unknown'
    };
    signals.canvasMs = signals.canvas.ok ? signals.canvas.ms : 9999;
    auto = classify(signals);
    override = readOverride();
    effective = override === 'low' || override === 'high' ? override : auto;
    RESULT = {
      autoTier: auto,
      override: override,
      effectiveTier: effective,
      signals: signals,
      durationMs: Math.round((now() - start) * 100) / 100,
      at: new Date().toISOString()
    };
    window.__OSC_PERF_PROBE__ = RESULT;
    return RESULT;
  }

  window.OSCPerfProbe = {
    run: run,
    get: function () { return RESULT || run(false); },
    key: CACHE_KEY,
    classify: classify
  };
})(window);
