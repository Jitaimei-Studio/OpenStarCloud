/*
 * Android 运行时覆盖开关。
 * 由 App WebView 的 UA 末尾追加 OpenStarCloudAndroid/... 触发；
 * 普通浏览器（Windows/Linux/macOS）不会命中，网页端行为完全不变。
 */
(function () {
  var ua = String(navigator.userAgent || '');
  if (!/OpenStarCloudAndroid/i.test(ua)) {
    return;
  }
  window.OSC_ANDROID = true;
  try {
    document.documentElement.className += ' osc-android';
  } catch (e) { /* 忽略 */ }
})();
