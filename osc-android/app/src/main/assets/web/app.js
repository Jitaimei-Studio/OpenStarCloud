'use strict';

/*
 * OpenStarCloud - OpenList 轻量前端
 * 目标内核：Chromium 37 / Android 5 WebView
 * 语法：ES5；网络：XMLHttpRequest + 回调；无框架、无构建、无外部 CDN。
 */

var PROJECT_NAME = 'OpenStarCloud';
var APP_VERSION = '1.1.35';
var APP_BUILD_TIME = '2026-12-05';
/* 认证失效统一回调：主 IIFE 内注入真正的处理函数 */
var OSC_AUTH_FAILURE_HANDLER = null;
var IS_IE9 = !!(document.documentMode && document.documentMode === 9);
var IS_ANDROID = !!window.OSC_ANDROID;
window.__OSC_BG = window.__OSC_BG === true;
if (document.addEventListener) {
  document.addEventListener('visibilitychange', function () {
    window.__OSC_BG = !!document.hidden;
  }, false);
}
var LOW_MEMORY = (function () {
  var ua = String(navigator.userAgent || '');
  var mem = Number(navigator.deviceMemory || 0);
  return (mem > 0 && mem <= 2) || /Android\s+[56](\.|;|\s)/i.test(ua);
})();
var LEGACY_PAGE_SIZE = 20;

function detectCapabilities() {
  var caps = {
    flex: false,
    flexWrap: false,
    localStorage: false,
    sessionStorage: false,
    xhr: typeof XMLHttpRequest !== 'undefined',
    json: typeof JSON !== 'undefined' &&
      typeof JSON.parse === 'function' &&
      typeof JSON.stringify === 'function',
    blob: !!(window.Blob && window.URL && window.URL.createObjectURL),
    formData: typeof FormData !== 'undefined',
    fileApi: !!(window.File && window.FileReader),
    arrayBuffer: !!(window.ArrayBuffer && window.Uint8Array && window.DataView),
    classList: false,
    events: false,
    touch: false,
    history: false,
    cssRgba: false,
    backdrop: false,
    'fetch': typeof window['fetch'] === 'function',
    objectAssign: typeof Object.assign === 'function',
    startsWith: typeof String.prototype.startsWith === 'function',
    arrayFrom: typeof Array.from === 'function',
    closest: !!(window.Element && typeof Element.prototype.closest === 'function'),
    svg: false,
    legacyShims: window.__OSC_LEGACY_SHIMS__ || []
  };
  var probe = document.createElement('div');
  var style = probe.style;

  if (style) {
    style.display = 'flex';
    caps.flex = style.display === 'flex';
    if (!caps.flex) {
      style.display = '-webkit-flex';
      caps.flex = style.display === '-webkit-flex';
    }
    style.display = 'flex';
    style.flexWrap = 'wrap';
    caps.flexWrap = style.flexWrap === 'wrap';
    if (!caps.flexWrap) {
      style.webkitFlexWrap = 'wrap';
      caps.flexWrap = style.webkitFlexWrap === 'wrap';
    }
  }

  try {
    var storage = window.localStorage;
    var probeKey = '__openstarcloud_probe__';
    storage.setItem(probeKey, '1');
    caps.localStorage = storage.getItem(probeKey) === '1';
    storage.removeItem(probeKey);
  } catch (storageError) {
    caps.localStorage = false;
  }

  caps.classList = !!(document.documentElement && document.documentElement.classList);

  try {
    var session = window.sessionStorage;
    var sessionProbe = '__openstarcloud_session_probe__';
    session.setItem(sessionProbe, '1');
    caps.sessionStorage = session.getItem(sessionProbe) === '1';
    session.removeItem(sessionProbe);
  } catch (sessionError) {
    caps.sessionStorage = false;
  }

  caps.events = !!(window.addEventListener || window.attachEvent);
  caps.touch = !!(('ontouchstart' in window) || (navigator && navigator.maxTouchPoints > 0));
  caps.history = !!(window.history && typeof window.history.pushState === 'function');

  try {
    caps.cssRgba = !!(window.CSS && window.CSS.supports &&
      window.CSS.supports('background-color', 'rgba(0, 0, 0, 0.5)'));
  } catch (cssError) {
    caps.cssRgba = false;
  }

  try {
    caps.backdrop = !!(window.CSS && window.CSS.supports &&
      (window.CSS.supports('backdrop-filter', 'blur(4px)') ||
        window.CSS.supports('-webkit-backdrop-filter', 'blur(4px)')));
  } catch (backdropError) {
    caps.backdrop = false;
  }

  try {
    var svgProbe = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    caps.svg = !!(svgProbe && typeof svgProbe.createSVGRect === 'function');
  } catch (svgError) {
    caps.svg = false;
  }

  return caps;
}

function escapeHtml(value) {
  var text = (value === null || typeof value === 'undefined') ? '' : String(value);
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function markdownSafeUrl(raw) {
  var url = String(raw === null || typeof raw === 'undefined' ? '' : raw).replace(/^\s+|\s+$/g, '');
  var scheme;
  if (!url) {
    return '';
  }
  scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url);
  if (scheme) {
    scheme = scheme[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
      return '';
    }
  }
  return url;
}

function isAuthFailureResult(result) {
  var text;
  if (!result || result.ok) {
    return false;
  }
  if (Number(result.code) === 401) {
    return true;
  }
  text = String(result.message || '').toLowerCase();
  return text.indexOf('token is invalidated') !== -1 ||
    text.indexOf('token is expired') !== -1 ||
    text.indexOf('token not active yet') !== -1 ||
    text.indexOf('unauthorized') !== -1 ||
    text.indexOf('not authorized') !== -1 ||
    text.indexOf('password has been changed') !== -1 ||
    text.indexOf('login please') !== -1 ||
    text.indexOf('登录已过期') !== -1 ||
    text.indexOf('未授权') !== -1;
}

function renderMarkdownInline(raw) {
  var text = escapeHtml(raw).replace(/\u0001/g, '');
  var store = [];
  var token = '\u0001';

  function hold(html) {
    store.push(html);
    return token + (store.length - 1) + token;
  }

  text = text.replace(/`([^`\n]+)`/g, function (match, code) {
    return hold('<code>' + code + '</code>');
  });

  text = text.replace(/!\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g, function (match, alt, url) {
    var safe = markdownSafeUrl(url);
    if (!safe) {
      return hold(alt);
    }
    return hold('<img src="' + safe + '" alt="' + alt + '" loading="lazy">');
  });

  text = text.replace(/\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g, function (match, label, url) {
    var safe = markdownSafeUrl(url);
    if (!safe) {
      return hold(label);
    }
    return hold('<a href="' + safe + '" target="_blank" rel="noopener noreferrer">' + label + '</a>');
  });

  text = text.replace(/https?:\/\/[^\s<\u0001]+/g, function (url) {
    var trailing = '';
    var match = /[\u002e\u002c\u003b\u003a\u0021\u003f\u3001\u3002\uff0c\uff1b\uff1a\uff01\uff1f\uff09\u3011]+$/.exec(url);
    var safe;
    if (match) {
      trailing = match[0];
      url = url.substring(0, url.length - trailing.length);
    }
    safe = markdownSafeUrl(url);
    if (!safe) {
      return url + trailing;
    }
    return hold('<a href="' + safe + '" target="_blank" rel="noopener noreferrer">' + safe + '</a>') + trailing;
  });

  text = text.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');

  return text.replace(/\u0001(\d+)\u0001/g, function (match, index) {
    return store[Number(index)] || '';
  });
}

  function highlightLanguageFor(name) {
    var ext = String(name || '').toLowerCase().replace(/^.*\./, '');
    var map = {
      py: 'python', js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
      json: 'json', css: 'css', html: 'xml', htm: 'xml', xml: 'xml',
      sh: 'bash', bash: 'bash', bat: 'dos', cmd: 'dos', ps1: 'powershell',
      yaml: 'yaml', yml: 'yaml', ini: 'ini', conf: 'ini', sql: 'sql',
      c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', go: 'go', rs: 'rust', java: 'java',
      md: 'markdown', markdown: 'markdown'
    };
    return map[ext] || '';
  }

  function highlightSourceElement(node, text, fileName) {
    var lang;
    var hint;
    if (!node || !window.hljs) return;
    if (String(text).length > 1048576 || String(text).split('\n').length > 20000) {
      hint = el('p', 'preview-hint preview-highlight-hint', '文件过大，已关闭高亮');
      if (node.parentNode) node.parentNode.insertBefore(hint, node);
      return;
    }
    lang = highlightLanguageFor(fileName);
    if (!lang || !window.hljs.getLanguage(lang)) {
      try {
        node.innerHTML = window.hljs.highlightAuto(String(text)).value;
        node.className += ' hljs';
      } catch (autoError) { setText(node, text); }
      return;
    }
    try {
      node.innerHTML = window.hljs.highlight(String(text), { language: lang, ignoreIllegals: true }).value;
      node.className += ' hljs';
    } catch (highlightError) {
      setText(node, text);
    }
  }

  function highlightMarkdownBlocks(root) {
    var blocks;
    var i;
    var code;
    var langClass;
    var lang;
    if (!root || !window.hljs) return;
    blocks = root.querySelectorAll('pre code');
    for (i = 0; i < blocks.length; i++) {
      code = blocks[i];
      langClass = /language-([a-z0-9_-]+)/i.exec(code.className || '');
      lang = langClass ? langClass[1].toLowerCase() : '';
      if (!lang || !window.hljs.getLanguage(lang)) continue;
      if ((code.textContent || '').split('\n').length > 20000) continue;
      try {
        code.innerHTML = window.hljs.highlight(code.textContent, { language: lang, ignoreIllegals: true }).value;
        code.className += ' hljs';
      } catch (highlightError) { /* keep plain */ }
    }
  }

function renderMarkdown(raw) {
  var source = String(raw === null || typeof raw === 'undefined' ? '' : raw)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  var lines = source.split('\n');
  var out = [];
  var paragraph = [];
  var listType = '';
  var listItems = [];
  var quoteLines = [];
  var i = 0;
  var line;
  var match;
  var level;
  var codeLines;

  function inlineLines(items) {
    return renderMarkdownInline(items.join('\n')).replace(/\n/g, '<br>');
  }

  function flushParagraph() {
    if (paragraph.length) {
      out.push('<p>' + inlineLines(paragraph) + '</p>');
      paragraph = [];
    }
  }

  function flushList() {
    var tag;
    var j;
    var html;
    if (!listItems.length) {
      listType = '';
      return;
    }
    tag = listType === 'ol' ? 'ol' : 'ul';
    html = '<' + tag + '>';
    for (j = 0; j < listItems.length; j++) {
      html += '<li>' + renderMarkdownInline(listItems[j]) + '</li>';
    }
    html += '</' + tag + '>';
    out.push(html);
    listItems = [];
    listType = '';
  }

  function flushQuote() {
    if (quoteLines.length) {
      out.push('<blockquote>' + inlineLines(quoteLines) + '</blockquote>');
      quoteLines = [];
    }
  }

  function flushAll() {
    flushParagraph();
    flushList();
    flushQuote();
  }

  while (i < lines.length) {
    line = lines[i];

    if (!/\S/.test(line)) {
      flushAll();
      i++;
      continue;
    }

    /* Raw HTML block: allow trusted Markdown HTML, sanitized at the end. */
    if (/^\s*<(?:h[1-6]|p|ul|ol|li|blockquote|pre|table|thead|tbody|tr|th|td|div|section|article|details|summary|img|br|hr|strong|em|code|span)\b/i.test(line)) {
      flushAll();
      while (i < lines.length && /\S/.test(lines[i])) {
        out.push(lines[i]);
        i++;
      }
      continue;
    }

    /* Indented code block (4 spaces / tab). */
    if (/^(?: {4}|\t)/.test(line)) {
      flushAll();
      codeLines = [];
      while (i < lines.length && (/^(?: {4}|\t)/.test(lines[i]) || !/\S/.test(lines[i]))) {
        codeLines.push(lines[i].replace(/^(?: {4}|\t)/, ''));
        i++;
      }
      out.push('<pre><code>' + escapeHtml(codeLines.join('\n')) + '</code></pre>');
      continue;
    }

    /* Simple pipe table. */
    if (line.indexOf('|') !== -1 && i + 1 < lines.length &&
        /-{3,}/.test(String(lines[i + 1]).replace(/\s/g, ''))) {
      var tableHtml = '<table><thead><tr>';
      var cells = line.replace(/^\s*\||\|\s*$/g, '').split('|');
      for (var ci = 0; ci < cells.length; ci++) {
        tableHtml += '<th>' + renderMarkdownInline(cells[ci].replace(/^\s+|\s+$/g, '')) + '</th>';
      }
      tableHtml += '</tr></thead><tbody>';
      i += 2;
      while (i < lines.length && lines[i].indexOf('|') !== -1 && /\S/.test(lines[i])) {
        cells = lines[i].replace(/^\s*\||\|\s*$/g, '').split('|');
        tableHtml += '<tr>';
        for (var cj = 0; cj < cells.length; cj++) {
          tableHtml += '<td>' + renderMarkdownInline(cells[cj].replace(/^\s+|\s+$/g, '')) + '</td>';
        }
        tableHtml += '</tr>';
        i++;
      }
      tableHtml += '</tbody></table>';
      out.push(tableHtml);
      continue;
    }

    if (/^\s*```/.test(line)) {
      var fenceLang = (/^\s*```\s*([a-zA-Z0-9_-]*)/.exec(line) || [])[1] || '';
      flushAll();
      codeLines = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        i++;
      }
      out.push('<pre><code' + (fenceLang ? ' class="language-' + fenceLang.toLowerCase() + '"' : '') + '>' + escapeHtml(codeLines.join('\n')) + '</code></pre>');
      continue;
    }

    if (/^\s*(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(line)) {
      flushAll();
      out.push('<hr>');
      i++;
      continue;
    }

    match = /^(#{1,6})\s+(.*)$/.exec(line);
    if (match) {
      flushAll();
      level = match[1].length;
      out.push('<h' + level + '>' + renderMarkdownInline(match[2].replace(/\s+#+\s*$/, '')) + '</h' + level + '>');
      i++;
      continue;
    }

    if (/^\s*---+\s*$/.test(line)) {
      flushAll();
      out.push('<hr>');
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      flushParagraph();
      flushList();
      while (i < lines.length) {
        match = /^\s*>\s?(.*)$/.exec(lines[i]);
        if (!match) {
          break;
        }
        quoteLines.push(match[1]);
        i++;
      }
      flushQuote();
      continue;
    }

    match = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (match) {
      flushParagraph();
      flushQuote();
      if (listType && listType !== 'ul') {
        flushList();
      }
      listType = 'ul';
      listItems.push(match[1]);
      i++;
      continue;
    }

    match = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (match) {
      flushParagraph();
      flushQuote();
      if (listType && listType !== 'ol') {
        flushList();
      }
      listType = 'ol';
      listItems.push(match[1]);
      i++;
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(line);
    i++;
  }

  flushAll();
  return typeof sanitizeCustomHtml === 'function' ? sanitizeCustomHtml(out.join('')) : out.join('');
}

function formatSize(value) {
  var bytes = Number(value);
  var units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  var index = 0;
  var precision = 0;

  if (!isFinite(bytes) || bytes < 0) {
    return '—';
  }
  if (bytes < 1024) {
    return Math.round(bytes) + ' B';
  }

  bytes = bytes / 1024;
  while (bytes >= 1024 && index < units.length - 1) {
    bytes = bytes / 1024;
    index = index + 1;
  }

  if (index === 0) {
    precision = 0;
  } else if (bytes >= 100) {
    precision = 0;
  } else if (bytes >= 10) {
    precision = 1;
  } else {
    precision = 2;
  }

  return bytes.toFixed(precision) + ' ' + units[index + 1];
}

var PDFJS_LOADING = false;
var PDFJS_WAITERS = [];
var PDFJS_LAST_ERROR = '';
var PDFJS_WORKER_FALLBACK_TRIED = false;
var PDFJS_WORKER_PROBED = false;
var PDFJS_WORKER_ERROR = '';

function pdfWorkerUrl() {
  var path = 'vendor/pdfjs/pdf.worker.min.js?v=1.0.45';
  try {
    if (window.URL) return new URL(path, window.location.href).href;
  } catch (error) { /* 回退字符串拼接 */ }
  return window.location.protocol + '//' + window.location.host +
    window.location.pathname.replace(/[^/]*$/, '') + path;
}

function pdfGlobalLib() {
  var root;
  if (window.pdfjsLib) return window.pdfjsLib;
  if (window.PDFJS) return window.PDFJS;
  if (window.pdfjsDistBuildPdf) {
    root = window.pdfjsDistBuildPdf;
    window.PDFJS = root.PDFJS || root;
    window.pdfjsLib = window.PDFJS;
    return window.pdfjsLib;
  }
  return null;
}

function probePdfWorker(url) {
  var probe;
  if (PDFJS_WORKER_PROBED) return;
  PDFJS_WORKER_PROBED = true;
  try {
    probe = new Worker(url);
    probe.onerror = function (event) {
      PDFJS_WORKER_ERROR = 'PDF Worker 启动失败：' +
        (event && event.message ? event.message : '未知错误') +
        (event && event.lineno ? '（行 ' + event.lineno + '）' : '');
    };
    window.setTimeout(function () {
      try { probe.terminate(); } catch (error) { /* 忽略 */ }
    }, 800);
  } catch (error) {
    PDFJS_WORKER_ERROR = 'PDF Worker 构造失败：' + (error && error.message ? error.message : '未知错误');
  }
}

function pdfFriendlyError(message) {
  var text = String(message || '');
  if (/fake worker|setting up fake worker|undefined is not a function|worker.*fail|importScripts/i.test(text)) {
    return '该设备不支持 PDF 预览，请下载查看。';
  }
  return text;
}

function installPdfPolyfills() {
  var n;
  if (typeof globalThis === 'undefined') window.globalThis = window;
  if (typeof global === 'undefined') window.global = window;
  if (typeof self === 'undefined') window.self = window;
  if (typeof Function.prototype.bind === 'undefined') {
    Function.prototype.bind = function (context) {
      var fn = this;
      var args = Array.prototype.slice.call(arguments, 1);
      return function () {
        return fn.apply(context, args.concat(Array.prototype.slice.call(arguments)));
      };
    };
  }
  if (typeof Array.from === 'undefined') {
    Array.from = function (items) {
      var result = [];
      var i;
      if (!items || typeof items.length !== 'number') return result;
      for (i = 0; i < items.length; i++) result.push(items[i]);
      return result;
    };
  }
  if (typeof Array.prototype.includes === 'undefined') {
    Array.prototype.includes = function (value, start) {
      return this.indexOf(value, start || 0) !== -1;
    };
  }
  if (typeof String.fromCodePoint === 'undefined') {
    String.fromCodePoint = function () {
      var result = '';
      var i;
      for (i = 0; i < arguments.length; i++) result += String.fromCharCode(arguments[i]);
      return result;
    };
  }
  if (typeof String.prototype.codePointAt === 'undefined') {
    String.prototype.codePointAt = function (position) {
      var code = this.charCodeAt(position);
      return code >= 0 ? code : undefined;
    };
  }
  if (typeof Object.assign === 'undefined') {
    Object.assign = function (target) {
      var i;
      var source;
      var key;
      if (target === null || typeof target === 'undefined') throw new TypeError('Cannot convert undefined or null to object');
      for (i = 1; i < arguments.length; i++) {
        source = arguments[i];
        if (source === null || typeof source === 'undefined') continue;
        for (key in source) {
          if (Object.prototype.hasOwnProperty.call(source, key)) target[key] = source[key];
        }
      }
      return target;
    };
  }
  if (typeof Array.prototype.find === 'undefined') {
    Array.prototype.find = function (predicate, thisArg) {
      var i;
      for (i = 0; i < this.length; i++) {
        if (predicate.call(thisArg, this[i], i, this)) return this[i];
      }
    };
  }
  if (typeof Array.prototype.findIndex === 'undefined') {
    Array.prototype.findIndex = function (predicate, thisArg) {
      var i;
      for (i = 0; i < this.length; i++) {
        if (predicate.call(thisArg, this[i], i, this)) return i;
      }
      return -1;
    };
  }
  if (typeof String.prototype.repeat === 'undefined') {
    String.prototype.repeat = function (count) {
      var result = '';
      n = Number(count) || 0;
      while (n > 0) {
        result += this;
        n -= 1;
      }
      return result;
    };
  }
  if (typeof String.prototype.padStart === 'undefined') {
    String.prototype.padStart = function (length, fill) {
      var text = String(this);
      var pad = typeof fill === 'undefined' ? ' ' : String(fill);
      while (text.length < length) text = pad + text;
      return text;
    };
  }
  if (typeof String.prototype.padEnd === 'undefined') {
    String.prototype.padEnd = function (length, fill) {
      var text = String(this);
      var pad = typeof fill === 'undefined' ? ' ' : String(fill);
      while (text.length < length) text += pad;
      return text;
    };
  }
  if (typeof String.prototype.includes === 'undefined') {
    String.prototype.includes = function (search, start) {
      return String(this).indexOf(String(search), start || 0) !== -1;
    };
  }
  if (typeof String.prototype.startsWith === 'undefined') {
    String.prototype.startsWith = function (search, start) {
      return String(this).substr(start || 0, String(search).length) === String(search);
    };
  }
  if (typeof String.prototype.endsWith === 'undefined') {
    String.prototype.endsWith = function (search, end) {
      var text = String(this);
      var limit = typeof end === 'undefined' ? text.length : end;
      var target = String(search);
      return text.substring(limit - target.length, limit) === target;
    };
  }
  if (typeof Number.isNaN === 'undefined') {
    Number.isNaN = function (value) { return typeof value === 'number' && value !== value; };
  }
  if (typeof Number.isFinite === 'undefined') {
    Number.isFinite = function (value) { return typeof value === 'number' && isFinite(value); };
  }
  if (typeof Math.trunc === 'undefined') {
    Math.trunc = function (value) { return value < 0 ? Math.ceil(value) : Math.floor(value); };
  }
  if (typeof Math.sign === 'undefined') {
    Math.sign = function (value) { return value > 0 ? 1 : value < 0 ? -1 : value; };
  }
  if (typeof Math.log2 === 'undefined') {
    Math.log2 = function (value) { return Math.log(value) / Math.LN2; };
  }
  if (typeof Math.log10 === 'undefined') {
    Math.log10 = function (value) { return Math.log(value) / Math.LN10; };
  }
  if (typeof window['Promise'] === 'undefined') {
    window['Promise'] = (function () {
      function SimplePromise(executor) {
        var self = this;
        self._state = 0;
        self._value = undefined;
        self._handlers = [];
        function settle(state, value) {
          if (self._state) return;
          self._state = state;
          self._value = value;
          window.setTimeout(function () {
            var i;
            for (i = 0; i < self._handlers.length; i++) self._handlers[i]();
          }, 0);
        }
        function resolve(value) {
          if (value && typeof value.then === 'function') {
            value.then(resolve, reject);
            return;
          }
          settle(1, value);
        }
        function reject(reason) { settle(2, reason); }
        try { executor(resolve, reject); } catch (error) { reject(error); }
      }
      SimplePromise.prototype.then = function (onFulfilled, onRejected) {
        var self = this;
        return new SimplePromise(function (resolve, reject) {
          function run() {
            var callback = self._state === 1 ? onFulfilled : onRejected;
            if (typeof callback !== 'function') {
              (self._state === 1 ? resolve : reject)(self._value);
              return;
            }
            try { resolve(callback(self._value)); } catch (error) { reject(error); }
          }
          if (self._state) window.setTimeout(run, 0);
          else self._handlers.push(run);
        });
      };
      SimplePromise.prototype['catch'] = function (onRejected) { return this.then(null, onRejected); };
      SimplePromise.resolve = function (value) {
        return new SimplePromise(function (resolve) { resolve(value); });
      };
      SimplePromise.reject = function (reason) {
        return new SimplePromise(function (resolve, reject) { reject(reason); });
      };
      SimplePromise.all = function (list) {
        return new SimplePromise(function (resolve, reject) {
          var results = [];
          var remaining = list.length;
          var i;
          if (!remaining) { resolve(results); return; }
          for (i = 0; i < list.length; i++) {
            (function (index) {
              SimplePromise.resolve(list[index]).then(function (value) {
                results[index] = value;
                remaining -= 1;
                if (!remaining) resolve(results);
              }, reject);
            })(i);
          }
        });
      };
      return SimplePromise;
    })();
  }
}

function pdfGlobalTypes() {
  return 'pdfjsLib=' + (typeof window.pdfjsLib) +
    ', PDFJS=' + (typeof window.PDFJS) +
    ', pdfjsDistBuildPdf=' + (typeof window.pdfjsDistBuildPdf);
}

function ensurePdfJs(callback) {
  var done = false;
  var timer = null;
  var pollTimer = null;
  var errorHandler = null;

  function finish(ok, detail) {
    var i;
    if (done) return;
    done = true;
    PDFJS_LOADING = false;
    PDFJS_LAST_ERROR = ok ? '' : (detail || PDFJS_LAST_ERROR || 'PDF.js 加载失败');
    if (timer) window.clearTimeout(timer);
    if (pollTimer) window.clearInterval(pollTimer);
    timer = null;
    pollTimer = null;
    if (errorHandler && window.removeEventListener) {
      window.removeEventListener('error', errorHandler, false);
    }
    errorHandler = null;
    if (ok) {
      if (!window.pdfjsLib && window.PDFJS) window.pdfjsLib = window.PDFJS;
      if (!window.pdfjsLib) {
        var globalLib = pdfGlobalLib();
        if (globalLib) window.pdfjsLib = globalLib;
      }
      if (window.pdfjsLib) {
        var workerUrl = pdfWorkerUrl();
        if (window.pdfjsLib.GlobalWorkerOptions) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
        } else {
          window.pdfjsLib.workerSrc = workerUrl;
          window.pdfjsLib.disableWorker = true;
        }
        probePdfWorker(workerUrl);
      }
    }
    for (i = 0; i < PDFJS_WAITERS.length; i++) {
      PDFJS_WAITERS[i](ok, PDFJS_LAST_ERROR);
    }
    PDFJS_WAITERS = [];
  }

  function ready() {
    return !!pdfGlobalLib();
  }

  if (ready()) {
    finish(true);
    return;
  }
  installPdfPolyfills();
  if (typeof callback === 'function') PDFJS_WAITERS.push(callback);
  if (PDFJS_LOADING) return;
  PDFJS_LOADING = true;
  PDFJS_LAST_ERROR = '';
  if (window.addEventListener) {
    errorHandler = function (event) {
      if (!PDFJS_LOADING) return;
      PDFJS_LAST_ERROR = 'pdf.js 执行出错：' +
        (event && event.message ? event.message : '未知错误') +
        (event && event.lineno ? '（行 ' + event.lineno + '）' : '') +
        '（' + pdfGlobalTypes() + '）';
    };
    window.addEventListener('error', errorHandler, false);
  }
  var script = document.createElement('script');
  script.src = 'vendor/pdfjs/pdf.min.js?v=1.0.45';
  script.async = true;
  script.onload = function () {
    var started = Date.now();
    if (ready()) {
      finish(true);
      return;
    }
    pollTimer = window.setInterval(function () {
      if (ready()) {
        finish(true);
        return;
      }
      if (Date.now() - started >= 10000) {
        finish(false, 'pdf.js 未就绪（脚本已加载，但全局对象未出现）：' + pdfGlobalTypes());
      }
    }, 100);
  };
  script.onerror = function () {
    finish(false, 'pdf.js 脚本加载失败：' + pdfGlobalTypes() + (PDFJS_LAST_ERROR ? '›' + PDFJS_LAST_ERROR : ''));
  };
  document.head.appendChild(script);
  timer = window.setTimeout(function () {
    finish(false, 'pdf.js 未就绪（10 秒）：' + pdfGlobalTypes() + (PDFJS_LAST_ERROR ? '›' + PDFJS_LAST_ERROR : ''));
  }, 10000);
}

function requestJson(method, url, payload, token, onDone) {
  var finished = false;
  var xhr = null;
  var hasPayload = typeof payload !== 'undefined' && payload !== null;

  function finish(result) {
    var isLogin;
    var isLogout;
    if (finished) {
      return;
    }
    finished = true;
    isLogin = typeof url === 'string' && url.indexOf('/api/auth/login') !== -1;
    isLogout = typeof url === 'string' && url.indexOf('/api/auth/logout') !== -1;
    if (result && !isLogin && !isLogout && isAuthFailureResult(result)) {
      result.ok = false;
      result.code = 401;
      result.message = '登录已过期，请重新登录。';
      result.authExpired = true;
      if (typeof window.OSC_AUTH_FAILURE_HANDLER === 'function') {
        try {
          window.OSC_AUTH_FAILURE_HANDLER();
        } catch (authError) {
          /* 认证失效处理失败不阻断调用方 */
        }
      }
    }
    if (typeof onDone === 'function') {
      onDone(result);
    }
  }

  if (typeof XMLHttpRequest === 'undefined') {
    finish({ ok: false, code: 0, data: null, message: '当前浏览器不支持 XMLHttpRequest。' });
    return;
  }

  xhr = new XMLHttpRequest();

  try {
    xhr.open(method, url, true);
    xhr.setRequestHeader('Accept', 'application/json, text/plain, */*');
    if (hasPayload) {
      xhr.setRequestHeader('Content-Type', 'application/json;charset=utf-8');
    }
    if (token) {
      xhr.setRequestHeader('Authorization', token);
    }
  } catch (openError) {
    finish({ ok: false, code: 0, data: null, message: '无法发起请求：' + (openError && openError.message ? openError.message : '未知错误') });
    return;
  }

  xhr.onreadystatechange = function () {
    var text = '';
    var parsed = null;
    var code = 0;
    var message = '';

    if (xhr.readyState !== 4) {
      return;
    }

    if (xhr.status === 0) {
      finish({ ok: false, code: 0, data: null, message: '网络连接失败，请检查服务是否可用。' });
      return;
    }

    try {
      text = xhr.responseText || '';
    } catch (readError) {
      text = '';
    }

    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch (parseError) {
        parsed = null;
      }
    }

    if (!parsed || typeof parsed !== 'object') {
      finish({ ok: false, code: xhr.status, data: null, message: '服务器返回了无法解析的数据（HTTP ' + xhr.status + '）。' });
      return;
    }

    if (xhr.status === 401) {
      finish({ ok: false, code: 401, data: parsed.data || null, message: parsed.message ? String(parsed.message) : '请求失败（HTTP 401）。' });
      return;
    }

    code = Number(parsed.code);
    if (code !== 200) {
      message = parsed.message ? String(parsed.message) : ('请求失败（HTTP ' + xhr.status + '）');
      finish({ ok: false, code: isFinite(code) ? code : xhr.status, data: parsed.data || null, message: message });
      return;
    }

    finish({ ok: true, code: 200, data: parsed.data, message: parsed.message ? String(parsed.message) : 'success' });
  };

  xhr.onerror = function () {
    finish({ ok: false, code: 0, data: null, message: '网络连接失败，请检查服务是否可用。' });
  };
  xhr.ontimeout = function () {
    finish({ ok: false, code: 0, data: null, message: '请求超时，请稍后重试。' });
  };
  xhr.onabort = function () {
    finish({ ok: false, code: 0, data: null, message: '请求已被取消。' });
  };
  xhr.timeout = 30000;

  try {
    xhr.send(hasPayload ? JSON.stringify(payload) : null);
  } catch (sendError) {
    finish({ ok: false, code: 0, data: null, message: '发送请求失败：' + (sendError && sendError.message ? sendError.message : '未知错误') });
  }
}

function requestText(url, token, onDone) {
  var xhr = new XMLHttpRequest();
  var finished = false;

  function finish(result) {
    if (finished) {
      return;
    }
    finished = true;
    onDone(result);
  }

  try {
    xhr.open('GET', url, true);
    if (token) {
      xhr.setRequestHeader('Authorization', token);
    }
  } catch (error) {
    finish({ ok: false, message: '无法读取文件：' + error.message });
    return;
  }

  xhr.onreadystatechange = function () {
    if (xhr.readyState !== 4) {
      return;
    }
    if (xhr.status >= 200 && xhr.status < 300) {
      finish({ ok: true, text: xhr.responseText || '' });
    } else if (xhr.status === 0) {
      finish({ ok: false, message: '网络连接失败。' });
    } else {
      finish({ ok: false, message: '读取文件失败（HTTP ' + xhr.status + '）。' });
    }
  };
  xhr.onerror = function () {
    finish({ ok: false, message: '网络连接失败。' });
  };
  xhr.timeout = 60000;
  xhr.ontimeout = function () {
    finish({ ok: false, message: '读取文件超时。' });
  };
  xhr.send(null);
}

function requestBinary(url, token, onDone) {
  var xhr = new XMLHttpRequest();
  var finished = false;

  function finish(result) {
    if (finished) {
      return;
    }
    finished = true;
    onDone(result);
  }

  try {
    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    if (token) {
      xhr.setRequestHeader('Authorization', token);
    }
  } catch (error) {
    finish({ ok: false, message: '无法读取文件：' + error.message });
    return;
  }

  xhr.onreadystatechange = function () {
    if (xhr.readyState !== 4) {
      return;
    }
    if (xhr.status >= 200 && xhr.status < 300) {
      try {
        finish({ ok: true, buffer: xhr.response });
      } catch (error) {
        finish({ ok: false, message: '读取二进制数据失败。' });
      }
    } else if (xhr.status === 0) {
      finish({ ok: false, message: '网络连接失败。' });
    } else {
      finish({ ok: false, message: '读取文件失败（HTTP ' + xhr.status + '）。' });
    }
  };
  xhr.onerror = function () {
    finish({ ok: false, message: '网络连接失败。' });
  };
  xhr.timeout = 180000;
  xhr.ontimeout = function () {
    finish({ ok: false, message: '读取文件超时。' });
  };
  xhr.send(null);
}

function requestBinaryRange(url, token, start, end, onDone) {
  var xhr = new XMLHttpRequest();
  var finished = false;

  function finish(result) {
    if (finished) {
      return;
    }
    finished = true;
    onDone(result);
  }

  try {
    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    xhr.setRequestHeader('Range', 'bytes=' + String(start) + '-' + String(end));
    if (token) {
      xhr.setRequestHeader('Authorization', token);
    }
  } catch (error) {
    finish({ ok: false, message: '无法读取文件：' + error.message });
    return;
  }

  xhr.onreadystatechange = function () {
    if (xhr.readyState !== 4) {
      return;
    }
    if (xhr.status === 206 || (xhr.status >= 200 && xhr.status < 300)) {
      try {
        finish({ ok: true, buffer: xhr.response, status: xhr.status, contentRange: xhr.getResponseHeader('Content-Range') });
      } catch (error) {
        finish({ ok: false, message: '读取二进制数据失败。' });
      }
    } else if (xhr.status === 0) {
      finish({ ok: false, message: '网络连接失败。' });
    } else {
      finish({ ok: false, message: '读取文件失败（HTTP ' + xhr.status + '）。' });
    }
  };
  xhr.onerror = function () {
    finish({ ok: false, message: '网络连接失败。' });
  };
  xhr.timeout = 120000;
  xhr.ontimeout = function () {
    finish({ ok: false, message: '读取文件超时。' });
  };
  xhr.send(null);
}

function requestContentLength(url, token, onDone) {
  requestBinaryRange(url, token, 0, 0, function (rangeResult) {
    var contentRange;
    var total;
    if (rangeResult.ok) {
      contentRange = rangeResult.contentRange || '';
      total = parseInt(String(contentRange).split('/').pop(), 10);
      if (!(total > 0) && rangeResult.status === 200 && rangeResult.buffer) {
        total = rangeResult.buffer.byteLength || 0;
      }
      if (total > 0) {
        onDone({ ok: true, length: total });
        return;
      }
    }
    onDone({
      ok: false,
      message: '获取文件信息失败' + (rangeResult.status ? '（HTTP ' + rangeResult.status + '）' : ''),
      status: rangeResult.status || 0
    });
  });
}

/* ---------- ES5 ZIP（store，无压缩） ---------- */

function utf8Bytes(text) {
  var encoded = encodeURIComponent(String(text));
  var parts = encoded.split('%');
  var bytes = [];
  var i;
  var j;
  var hex;

  if (parts[0]) {
    for (i = 0; i < parts[0].length; i++) {
      bytes.push(parts[0].charCodeAt(i));
    }
  }
  for (i = 1; i < parts.length; i++) {
    hex = parts[i].substr(0, 2);
    bytes.push(parseInt(hex, 16));
    for (j = 2; j < parts[i].length; j++) {
      bytes.push(parts[i].charCodeAt(j));
    }
  }
  return new Uint8Array(bytes);
}

var crcTable = null;

function getCrcTable() {
  var table = [];
  var c;
  var n;
  var k;

  if (crcTable) {
    return crcTable;
  }
  for (n = 0; n < 256; n++) {
    c = n;
    for (k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  crcTable = table;
  return table;
}

function crc32(bytes) {
  var table = getCrcTable();
  var crc = 0xFFFFFFFF;
  var i;

  for (i = 0; i < bytes.length; i++) {
    crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function writeU16(view, offset, value) {
  view.setUint16(offset, value, true);
}

function writeU32(view, offset, value) {
  view.setUint32(offset, value >>> 0, true);
}

function dosDateTime(date) {
  var year = date.getFullYear();
  if (year < 1980) {
    year = 1980;
  }
  return {
    time: ((date.getHours() & 0x1F) << 11) | ((date.getMinutes() & 0x3F) << 5) | ((date.getSeconds() >> 1) & 0x1F),
    date: (((year - 1980) & 0x7F) << 9) | (((date.getMonth() + 1) & 0x0F) << 5) | (date.getDate() & 0x1F)
  };
}

function createZipBlob(files) {
  var now = new Date();
  var stamp = dosDateTime(now);
  var entries = [];
  var localSize = 0;
  var centralSize = 0;
  var offset = 0;
  var total;
  var output;
  var view;
  var pos = 0;
  var i;
  var nameBytes;
  var crc;
  var entry;

  if (!window.Blob || !window.Uint8Array || !window.DataView) {
    return null;
  }

  for (i = 0; i < files.length; i++) {
    nameBytes = utf8Bytes(files[i].name);
    crc = crc32(files[i].data);
    entry = {
      nameBytes: nameBytes,
      data: files[i].data,
      crc: crc,
      localOffset: localSize,
      size: files[i].data.length
    };
    entries.push(entry);
    localSize += 30 + nameBytes.length + entry.size;
    centralSize += 46 + nameBytes.length;
  }

  total = localSize + centralSize + 22;
  output = new Uint8Array(total);
  view = new DataView(output.buffer);

  for (i = 0; i < entries.length; i++) {
    entry = entries[i];
    entry.localOffset = offset;
    writeU32(view, pos, 0x04034b50);
    writeU16(view, pos + 4, 20);
    writeU16(view, pos + 6, 0x0800);
    writeU16(view, pos + 8, 0);
    writeU16(view, pos + 10, stamp.time);
    writeU16(view, pos + 12, stamp.date);
    writeU32(view, pos + 14, entry.crc);
    writeU32(view, pos + 18, entry.size);
    writeU32(view, pos + 22, entry.size);
    writeU16(view, pos + 26, entry.nameBytes.length);
    writeU16(view, pos + 28, 0);
    output.set(entry.nameBytes, pos + 30);
    output.set(entry.data, pos + 30 + entry.nameBytes.length);
    pos += 30 + entry.nameBytes.length + entry.size;
  }

  for (i = 0; i < entries.length; i++) {
    entry = entries[i];
    writeU32(view, pos, 0x02014b50);
    writeU16(view, pos + 4, 20);
    writeU16(view, pos + 6, 20);
    writeU16(view, pos + 8, 0x0800);
    writeU16(view, pos + 10, 0);
    writeU16(view, pos + 12, stamp.time);
    writeU16(view, pos + 14, stamp.date);
    writeU32(view, pos + 16, entry.crc);
    writeU32(view, pos + 20, entry.size);
    writeU32(view, pos + 24, entry.size);
    writeU16(view, pos + 28, entry.nameBytes.length);
    writeU16(view, pos + 30, 0);
    writeU16(view, pos + 32, 0);
    writeU16(view, pos + 34, 0);
    writeU16(view, pos + 36, 0);
    writeU32(view, pos + 38, 0);
    writeU32(view, pos + 42, entry.localOffset);
    output.set(entry.nameBytes, pos + 46);
    pos += 46 + entry.nameBytes.length;
  }

  writeU32(view, pos, 0x06054b50);
  writeU16(view, pos + 4, 0);
  writeU16(view, pos + 6, 0);
  writeU16(view, pos + 8, entries.length);
  writeU16(view, pos + 10, entries.length);
  writeU32(view, pos + 12, centralSize);
  writeU32(view, pos + 16, localSize);
  writeU16(view, pos + 20, 0);

  return new Blob([output], { type: 'application/zip' });
}

(function () {
  var TOKEN_KEY = 'openstarcloud_token';
  var README_STATE_KEY = 'openstarcloud_readme_collapsed';
  var HEADER_STATE_KEY = 'openstarcloud_header_collapsed';
  var PDF_MODE_KEY = 'openstarcloud_pdf_mode';
var PDF_FIT_KEY = 'openstarcloud_pdf_fit';
  var PDF_PAGE_KEY = 'openstarcloud_pdf_page';
  var PDFJS_UNAVAILABLE = false;
var ANN_CLOSED_KEY = 'openstarcloud_announcement_closed';
  var VIEW_KEY = 'openstarcloud_view';
  var THEME_KEY = 'openstarcloud_theme';

  var caps = null;
  var modalApi = null;
  var toastTimer = null;
  var dragDepth = 0;
  var defaultFavicon = '';
  var adminViewNode = null;
  var adminViewParent = null;
  var adminContentNode = null;
  var adminMenuNode = null;
  var adminUserNode = null;

  var state = {
    token: '',
    authExpiredShown: false,
    user: null,
    siteTitle: PROJECT_NAME,
    settings: {},
    path: '/',
    entries: [],
    readme: '',
    header: '',
    headerCollapsed: false,
    readmeOpen: true,
    write: false,
    writeContent: null,
    total: 0,
    loading: false,
    listSeq: 0,
    loaded: false,
    view: 'list',
    sortBy: 'name',
    sortDesc: false,
    filter: '',
    legacyPage: 1,
    legacyPageCount: 1,
    legacyRenderedPage: 1,
    selected: {},
    selectMode: false,
    search: null,
    route: { type: 'files', path: '/' },
    adminPage: 'storage',
    announcement: '',
    announcementClosed: false,
    announcementCollapsed: false,
    announcementNoAuto: false,
    announcementAnimating: false,
    announcementDragMoved: false,
    announcementPosSet: false,
    announcementTimer: null,
    announcementAnimTimer: null,
    fatal: false,
    memoryOnly: false
  };

  /* ---------- 基础工具 ---------- */

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(element, text) {
    if (!element) {
      return;
    }
    if (typeof element.textContent !== 'undefined') {
      element.textContent = String(text);
    } else {
      element.innerText = String(text);
    }
  }

  function el(tag, className, text) {
    var element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (typeof text !== 'undefined' && text !== null) {
      setText(element, text);
    }
    return element;
  }

  function clear(element) {
    if (!element) {
      return;
    }
    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }

  function hasClass(element, name) {
    if (!element || !element.className) {
      return false;
    }
    return (' ' + element.className + ' ').indexOf(' ' + name + ' ') !== -1;
  }

  function addClass(element, name) {
    if (!element || hasClass(element, name)) {
      return;
    }
    element.className = element.className ? element.className + ' ' + name : name;
  }

  function removeClass(element, name) {
    var pattern;
    if (!element || !element.className) {
      return;
    }
    pattern = new RegExp('(^|\\s)' + name + '(?=\\s|$)', 'g');
    element.className = element.className.replace(pattern, ' ').replace(/^\s+|\s+$/g, '');
  }

  function on(element, eventName, handler) {
    if (!element) {
      return;
    }
    if (element.addEventListener) {
      element.addEventListener(eventName, handler, false);
    } else if (element.attachEvent) {
      element.attachEvent('on' + eventName, function (event) {
        return handler(event || window.event);
      });
    }
  }

  function preventDefault(event) {
    if (!event) {
      return;
    }
    if (event.preventDefault) {
      event.preventDefault();
    } else {
      event.returnValue = false;
    }
  }

  function eventTarget(event) {
    return event ? (event.target || event.srcElement || null) : null;
  }

  function findAncestorByClass(node, className) {
    while (node && node !== document) {
      if (node.nodeType === 1 && hasClass(node, className)) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (error) {
      return false;
    }
  }

  function trimText(value) {
    return String(value === null || typeof value === 'undefined' ? '' : value)
      .replace(/^\s+|\s+$/g, '');
  }

  function isArray(value) {
    return Object.prototype.toString.call(value) === '[object Array]';
  }

  function storageGet(key) {
    if (!caps || !caps.localStorage) {
      return '';
    }
    try {
      return window.localStorage.getItem(key) || '';
    } catch (error) {
      return '';
    }
  }

  function storageSet(key, value) {
    if (!caps || !caps.localStorage) {
      return false;
    }
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (error) {
      state.memoryOnly = true;
      return false;
    }
  }

  function storageRemove(key) {
    if (caps && caps.localStorage) {
      try {
        window.localStorage.removeItem(key);
      } catch (error) {
        state.memoryOnly = true;
      }
    }
  }

  function sessionGet(key) {
    if (!caps || !caps.sessionStorage) {
      return '';
    }
    try {
      return window.sessionStorage.getItem(key) || '';
    } catch (error) {
      return '';
    }
  }

  function sessionSet(key, value) {
    if (!caps || !caps.sessionStorage) {
      return false;
    }
    try {
      window.sessionStorage.setItem(key, value);
      return true;
    } catch (error) {
      return false;
    }
  }

  function sessionRemove(key) {
    if (caps && caps.sessionStorage) {
      try {
        window.sessionStorage.removeItem(key);
      } catch (error) {
        state.memoryOnly = true;
      }
    }
  }

  function persistToken(token, remember) {
    state.token = token;
    if (remember) {
      sessionRemove(TOKEN_KEY);
      if (!storageSet(TOKEN_KEY, token)) {
        state.memoryOnly = true;
      }
    } else {
      storageRemove(TOKEN_KEY);
      if (!sessionSet(TOKEN_KEY, token)) {
        state.memoryOnly = true;
      }
    }
  }

  function forgetToken() {
    state.token = '';
    state.user = null;
    storageRemove(TOKEN_KEY);
    sessionRemove(TOKEN_KEY);
  }

  function showError(message) {
    setText(byId('error-text'), message || '发生未知错误。');
    addClass(byId('error-box'), 'show');
    addClass(byId('error-action'), 'is-hidden');
  }

  function canWrite(bit) {
    if (!state.write) {
      return false;
    }
    if (state.user && state.user.role === 2) {
      return true;
    }
    if (!state.token) {
      return state.writeContent !== false;
    }
    return hasPermission(bit) || state.writeContent !== false;
  }

  function writeFailureMessage(result) {
    if (result && result.code === 403) {
      return '该目录不允许写入';
    }
    return result && result.message ? result.message : '写入失败，请稍后重试。';
  }

  function showAuthPrompt(message) {
    setText(byId('error-text'), message || '请登录后继续。');
    addClass(byId('error-box'), 'show');
    removeClass(byId('error-action'), 'is-hidden');
  }

  function handleSessionExpired() {
    if (state.token || state.user) {
      forgetToken();
      updateAuthUI();
    }
    showAuthPrompt('登录已过期，请重新登录。');
    if (!state.authExpiredShown) {
      state.authExpiredShown = true;
      if (!hasClass(byId('login-modal'), 'show')) {
        openLogin(true);
      }
    }
  }

  /* requestJson 在任一接口返回 401 时调用这里：清 token、回游客态、提示重新登录 */
  window.OSC_AUTH_FAILURE_HANDLER = function () {
    handleSessionExpired();
  };

  function hideError() {
    if (state.fatal) {
      return;
    }
    removeClass(byId('error-box'), 'show');
    addClass(byId('error-action'), 'is-hidden');
  }

  function hasPermission(bit) {
    var permission;
    if (!state.token || !state.user) {
      return false;
    }
    if (state.user.role === 2) {
      return true;
    }
    permission = Number(state.user.permission || 0);
    return (permission & bit) === bit;
  }

  function cacheShellNodes() {
    adminViewNode = byId('admin-view');
    if (adminViewNode) {
      adminViewParent = adminViewNode.parentNode;
    }
    adminContentNode = byId('admin-content');
    adminMenuNode = byId('admin-menu');
    adminUserNode = byId('admin-user');
  }

  function addWriteButton(slot, id, label, className, handler, iconKind) {
    var button = el('button', 'btn btn-action icon-text-btn' + (className ? ' ' + className : ''));
    var icon = el('span', 'ico');
    button.id = id;
    button.type = 'button';
    icon.innerHTML = toolbarIcon(iconKind);
    button.appendChild(icon);
    button.appendChild(el('span', 'txt', label));
    on(button, 'click', handler);
    slot.appendChild(button);
    return button;
  }

  function buildWriteActions() {
    var slot = byId('write-actions');
    if (!slot) {
      return;
    }
    clear(slot);
    if (!state.write) {
      return;
    }
    if (canWrite(8) && !IS_IE9) {
      addWriteButton(slot, 'btn-upload', '上传', '', function () {
        openUpload(null);
      }, 'upload');
      addWriteButton(slot, 'btn-mkdir', '新建', '', openMkdir, 'mkdir');
    }
    if (state.token && hasPermission(16384)) {
      addWriteButton(slot, 'btn-share', '分享', '', function () {
        openShareDialog();
      }, 'share');
    }
    if (canWrite(16) || canWrite(32) || canWrite(64) || canWrite(128)) {
      slot.appendChild(el('span', 'action-divider'));
    }
    if (canWrite(16)) {
      addWriteButton(slot, 'btn-rename', '重命名', '', openRename, 'rename');
    }
    if (canWrite(32)) {
      addWriteButton(slot, 'btn-move', '移动', '', function () {
        openMoveCopy('move');
      }, 'move');
    }
    if (canWrite(64)) {
      addWriteButton(slot, 'btn-copy', '复制', '', function () {
        openMoveCopy('copy');
      }, 'copy');
    }
    if (canWrite(128)) {
      addWriteButton(slot, 'btn-delete', '删除', 'btn-danger-ghost', openDelete, 'delete');
    }
    syncIconButtonAria();
  }

  function toast(message, isError) {
    var box = byId('toast');
    setText(box, message);
    if (isError) {
      addClass(box, 'error');
    } else {
      removeClass(box, 'error');
    }
    addClass(box, 'show');
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(function () {
      removeClass(box, 'show');
    }, 3200);
  }

  function copyText(text) {
    var area = el('textarea');
    var ok = false;
    area.value = text;
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    try {
      ok = document.execCommand('copy');
    } catch (error) {
      ok = false;
    }
    document.body.removeChild(area);
    if (ok) {
      toast('已复制到剪贴板');
    } else {
      toast('复制失败，请手动选择复制', true);
    }
    return ok;
  }

  function normalizePath(value) {
    var path = String(value === null || typeof value === 'undefined' ? '/' : value);
    path = path.replace(/\\/g, '/').replace(/\/+/g, '/');
    if (path.charAt(0) !== '/') {
      path = '/' + path;
    }
    if (path.length > 1 && path.charAt(path.length - 1) === '/') {
      path = path.substr(0, path.length - 1);
    }
    return path || '/';
  }

  function joinPath(base, name) {
    if (!name) {
      return normalizePath(base);
    }
    if (name.charAt(0) === '/') {
      return normalizePath(name);
    }
    if (base === '/') {
      return '/' + name;
    }
    return base.replace(/\/+$/, '') + '/' + name;
  }

  function encodePath(path) {
    var parts = normalizePath(path).split('/');
    var encoded = [];
    var i;
    for (i = 0; i < parts.length; i++) {
      if (parts[i]) {
        encoded.push(encodeURIComponent(parts[i]));
      }
    }
    return '/' + encoded.join('/');
  }

  function decodeHashPath(raw) {
    var text = String(raw || '');
    var parts;
    var decoded = [];
    var i;
    var part;

    if (text.indexOf('?') !== -1) {
      text = text.split('?')[0];
    }
    text = text.replace(/^#/, '');
    if (!text) {
      return '/';
    }
    parts = text.split('/');
    for (i = 0; i < parts.length; i++) {
      if (parts[i]) {
        try {
          part = decodeURIComponent(parts[i]);
        } catch (error) {
          part = parts[i];
        }
        decoded.push(part);
      }
    }
    return normalizePath('/' + decoded.join('/'));
  }

  function pathParts(path) {
    var raw = normalizePath(path).split('/');
    var result = [];
    var built = '';
    var i;
    for (i = 0; i < raw.length; i++) {
      if (raw[i]) {
        built = built + '/' + raw[i];
        result.push({ name: raw[i], path: built });
      }
    }
    return result;
  }

  function lastSegment(path) {
    var parts = pathParts(path);
    return parts.length ? parts[parts.length - 1].name : '';
  }

  function parentPath(path) {
    var index = normalizePath(path).lastIndexOf('/');
    if (index <= 0) {
      return '/';
    }
    return path.substr(0, index);
  }

  function buildDownloadUrl(path, sign) {
    var url = '/d' + encodePath(path);
    if (sign) {
      url = url + '?sign=' + encodeURIComponent(String(sign));
    }
    return url;
  }

  function isLegacyDownloadBrowser() {
    var ua = navigator.userAgent || '';
    var android = /Android\s+([\d.]+)/i.exec(ua);
    var chrome = /Chrome\/(\d+)/i.exec(ua);
    var androidMajor = android ? parseFloat(android[1]) : 0;
    var chromeMajor = chrome ? parseInt(chrome[1], 10) : 0;
    return (androidMajor > 0 && androidMajor < 6) || (chromeMajor > 0 && chromeMajor < 40);
  }

  function triggerDownload(url) {
    var frame;
    var link;
    if (!url) return;
    if (isLegacyDownloadBrowser()) {
      frame = document.createElement('iframe');
      frame.style.position = 'fixed';
      frame.style.width = '1px';
      frame.style.height = '1px';
      frame.style.left = '-9999px';
      frame.style.top = '-9999px';
      frame.style.opacity = '0';
      frame.setAttribute('aria-hidden', 'true');
      frame.src = url;
      document.body.appendChild(frame);
      window.setTimeout(function () {
        if (frame && frame.parentNode) frame.parentNode.removeChild(frame);
      }, 10000);
      window.setTimeout(function () {
        toast('若未开始下载，请长按链接选择在浏览器中打开');
      }, 3000);
      return;
    }
    link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', '');
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(function () {
      if (link && link.parentNode) link.parentNode.removeChild(link);
    }, 100);
  }

  function sameOriginUrl(raw) {
    var anchor;
    if (!raw) {
      return '';
    }
    if (raw.charAt(0) === '/') {
      return raw;
    }
    anchor = document.createElement('a');
    anchor.href = raw;
    return anchor.pathname + anchor.search;
  }

  function formatModified(value) {
    var text;
    var match;
    if (!value) {
      return '—';
    }
    text = String(value);
    match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(text);
    if (match) {
      return match[1] + '-' + match[2] + '-' + match[3] + ' ' + match[4] + ':' + match[5];
    }
    return text;
  }

  function getExtension(name) {
    var index = name.lastIndexOf('.');
    if (index < 0 || index === name.length - 1) {
      return '';
    }
    return name.substr(index + 1).toLowerCase();
  }

  function iconSvg(kind) {
    var head = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">';
    var page = '<path d="M6.5 3.5h7l4 4v13h-11z"></path><path d="M13.5 3.5v4h4"></path>';
    if (kind === 'folder') {
      return head + '<path d="M3.2 7.2h6.1l1.9 2h9.6v8.6a1.8 1.8 0 0 1-1.8 1.8H5a1.8 1.8 0 0 1-1.8-1.8z" fill="currentColor" opacity="0.22"></path><path d="M3.2 9.2h17.6" opacity="0.55"></path></svg>';
    }
    if (kind === 'image') {
      return head + '<rect x="3.5" y="4.5" width="17" height="15" rx="2"></rect><circle cx="8.5" cy="9.5" r="1.5"></circle><path d="M4.5 17l5-5 3.2 3.2 2.2-2.2 4.1 4"></path></svg>';
    }
    if (kind === 'video') {
      return head + '<rect x="3.5" y="5" width="17" height="14" rx="2"></rect><path d="M10 9l5 3-5 3z" fill="currentColor" stroke="none"></path></svg>';
    }
    if (kind === 'audio') {
      return head + '<path d="M9 17V6l8-2v11"></path><circle cx="7" cy="17.5" r="2.2" fill="currentColor" stroke="none"></circle><circle cx="15" cy="15.5" r="2.2" fill="currentColor" stroke="none"></circle></svg>';
    }
    if (kind === 'doc' || kind === 'text' || kind === 'pdf' || kind === 'sheet' || kind === 'slides') {
      if (kind === 'sheet') {
        return head + page + '<path d="M8 11h7M8 14h7M8 17h7M11.5 11v6"></path></svg>';
      }
      if (kind === 'slides') {
        return head + page + '<path d="M10 11l4 2.4-4 2.4z" fill="currentColor" stroke="none"></path></svg>';
      }
      if (kind === 'pdf') {
        return head + page + '<path d="M8.5 11h2.2a1.5 1.5 0 0 1 0 3H8.5zM8.5 11v7M13.5 11v7M13.5 11h2.3M13.5 14.2h1.8"></path></svg>';
      }
      if (kind === 'text') {
        return head + page + '<path d="M8.5 11h6M8.5 14h6M8.5 17h4"></path></svg>';
      }
      return head + page + '<path d="M8.7 11h6.6M8.7 14h6.6M8.7 17h4.2"></path></svg>';
    }
    if (kind === 'archive') {
      return head + '<path d="M4 7h16v12H4z"></path><path d="M4 7l2-3h12l2 3M10 4v2h4V4M10 8v2M14 8v2M10 12v2M14 12v2M12 16v3"></path></svg>';
    }
    if (kind === 'code') {
      return head + '<path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 6l-3 12"></path></svg>';
    }
    if (kind === 'exe') {
      return head + '<rect x="3.5" y="5" width="17" height="14" rx="2"></rect><path d="M6.5 9l3 3-3 3M12 15h5"></path></svg>';
    }
    return head + page + '</svg>';
  }

  function previewKind(name) {
    var ext = getExtension(name || '');
    if (['mp4', 'mkv', 'avi', 'mov', 'webm', 'm4v', 'wmv', 'flv', 'ts', 'rmvb'].indexOf(ext) !== -1) return 'video';
    if (['mp3', 'flac', 'wav', 'aac', 'ogg', 'm4a', 'wma', 'ape'].indexOf(ext) !== -1) return 'audio';
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'heic', 'heif', 'avif'].indexOf(ext) !== -1) return 'image';
    if (['html', 'htm', 'xhtml'].indexOf(ext) !== -1) return 'html';
    if (['txt', 'md', 'markdown', 'mdown', 'log', 'ini', 'conf', 'csv', 'json', 'xml', 'yml', 'yaml', 'js', 'ts', 'jsx', 'tsx', 'css', 'sh', 'py', 'java', 'c', 'cpp', 'h', 'go', 'rs', 'php', 'sql'].indexOf(ext) !== -1) return 'text';
    if (ext === 'pdf') return 'pdf';
    if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz'].indexOf(ext) !== -1) return 'archive';
    if (['doc', 'docx', 'rtf', 'odt'].indexOf(ext) !== -1) return 'doc';
    if (['xls', 'xlsx', 'ods'].indexOf(ext) !== -1) return 'sheet';
    if (['ppt', 'pptx', 'odp'].indexOf(ext) !== -1) return 'slides';
    if (['apk', 'exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm', 'iso'].indexOf(ext) !== -1) return 'exe';
    return 'file';
  }

  function iconFor(name) {
    var ext = getExtension(name);
    var images = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'heic', 'heif', 'avif'];
    var videos = ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'm4v', 'ts', 'rmvb'];
    var audios = ['mp3', 'flac', 'wav', 'aac', 'ogg', 'm4a', 'wma', 'ape'];
    var archives = ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz'];
    var texts = ['txt', 'md', 'log', 'ini', 'conf', 'csv'];
    var officeDocs = ['doc', 'docx', 'rtf', 'odt'];
    var sheets = ['xls', 'xlsx', 'ods'];
    var slides = ['ppt', 'pptx', 'odp'];
    var codes = ['js', 'ts', 'json', 'html', 'htm', 'css', 'xml', 'yml', 'yaml', 'sh', 'py', 'java', 'c', 'cpp', 'h', 'go', 'rs', 'php', 'sql'];
    var packages = ['apk', 'exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm'];

    if (images.indexOf(ext) !== -1) {
      return { kind: 'image' };
    }
    if (videos.indexOf(ext) !== -1) {
      return { kind: 'video' };
    }
    if (audios.indexOf(ext) !== -1) {
      return { kind: 'audio' };
    }
    if (archives.indexOf(ext) !== -1) {
      return { kind: 'archive' };
    }
    if (ext === 'pdf') {
      return { kind: 'pdf' };
    }
    if (texts.indexOf(ext) !== -1) {
      return { kind: 'text' };
    }
    if (officeDocs.indexOf(ext) !== -1) {
      return { kind: 'doc' };
    }
    if (sheets.indexOf(ext) !== -1) {
      return { kind: 'sheet' };
    }
    if (slides.indexOf(ext) !== -1) {
      return { kind: 'slides' };
    }
    if (codes.indexOf(ext) !== -1) {
      return { kind: 'code' };
    }
    if (packages.indexOf(ext) !== -1) {
      return { kind: 'exe' };
    }
    return { kind: 'file' };
  }

  function toolbarIcon(kind) {
    var head = '<svg viewBox="0 0 24 24" fill="currentColor" focusable="false" aria-hidden="true">';
    if (kind === 'compat') {
      return head + '<path d="M4 5h9v9H4zM10 9h10v10H10z" fill-rule="evenodd"></path></svg>';
    }
    if (kind === 'check') {
      return head + '<path d="M4 6h16v12H4zM7 12l3 3 6-6"></path></svg>';
    }
    if (kind === 'moon') {
      return head + '<path d="M20.5 15.2A8.6 8.6 0 0 1 8.8 3.5 8.6 8.6 0 1 0 20.5 15.2z"></path></svg>';
    }
    if (kind === 'sun') {
      return head + '<path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v3h-2zM11 20h2v3h-2zM1 11h3v2H1zM20 11h3v2h-3zM4.2 3.4l1.4-1.4 2.2 2.2-1.4 1.4zM16.2 19.8l1.4-1.4 2.2 2.2-1.4 1.4zM3.4 19.8l2.2-2.2 1.4 1.4-2.2 2.2zM18.4 4.2l2.2-2.2 1.4 1.4-2.2 2.2z"></path></svg>';
    }
    if (kind === 'refresh') {
      return head + '<path d="M12 3a9 9 0 1 0 8.4 5.8h-2.3A6.7 6.7 0 1 1 12 5.3v3.1l4.4-4.4L12 0z"></path></svg>';
    }
    if (kind === 'download') {
      return head + '<path d="M11 3h2v9h3l-4 4-4-4h3zM5 18h14v2H5z"></path></svg>';
    }
    if (kind === 'upload') {
      return head + '<path d="M11 21h2v-9h3l-4-4-4 4h3zM5 4h14v2H5z"></path></svg>';
    }
    if (kind === 'mkdir') {
      return head + '<path d="M3 6h7l2 2h9v10H3zM11 10h2v2h2v2h-2v2h-2v-2H9v-2h2z"></path></svg>';
    }
    if (kind === 'share') {
      return head + '<path d="M14 4l6 6-6 6v-3.5H9a4 4 0 0 0-4 4V18H3v-1.5a6 6 0 0 1 6-6h5z"></path></svg>';
    }
    if (kind === 'rename') {
      return head + '<path d="M4 16l10-10 4 4L8 20H4zM15 5l2-2 4 4-2 2z"></path></svg>';
    }
    if (kind === 'move') {
      return head + '<path d="M12 2l3 3h-2v5h5V8l3 3-3 3v-2h-5v5h2l-3 3-3-3h2v-5H6v2l-3-3 3-3v2h5V5H9z"></path></svg>';
    }
    if (kind === 'copy') {
      return head + '<path d="M8 3h10v13H8zM5 7h2v10h8v2H5z"></path></svg>';
    }
    if (kind === 'delete') {
      return head + '<path d="M9 3h6l1 2h4v2H4V5h4zM6 8h12l-1 12H7z"></path></svg>';
    }
    if (kind === 'search') {
      return head + '<path fill-rule="evenodd" d="M10 3a7 7 0 1 0 4.2 12.6l4.1 4.1 1.4-1.4-4.1-4.1A7 7 0 0 0 10 3zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z"></path></svg>';
    }
    if (kind === 'grid') {
      return head + '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"></path></svg>';
    }
    if (kind === 'list') {
      return head + '<path d="M4 5h3v3H4zM9 5h11v2H9zM4 10.5h3v3H4zM9 10.5h11v2H9zM4 16h3v3H4zM9 16h11v2H9z"></path></svg>';
    }
    return head + '</svg>';
  }

  function setToolbarIcon(id, kind) {
    var target = byId(id);
    if (target) {
      target.innerHTML = toolbarIcon(kind);
    }
  }

  function iconFallbackLabel(kind) {
    if (kind === 'folder') { return 'DIR'; }
    if (kind === 'image') { return 'IMG'; }
    if (kind === 'video') { return 'VID'; }
    if (kind === 'audio') { return 'AUD'; }
    if (kind === 'archive') { return 'ZIP'; }
    if (kind === 'pdf') { return 'PDF'; }
    if (kind === 'doc') { return 'DOC'; }
    if (kind === 'sheet') { return 'XLS'; }
    if (kind === 'slides') { return 'PPT'; }
    if (kind === 'code') { return 'CODE'; }
    if (kind === 'text') { return 'TXT'; }
    if (kind === 'exe') { return 'EXE'; }
    return 'FILE';
  }

  function createFileIcon(info, entry) {
    var icon = el('span', 'file-icon icon-' + info.kind);
    var thumb;
    var source;
    var image;
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = iconSvg(info.kind);
    icon.appendChild(el('span', 'icon-fallback', iconFallbackLabel(info.kind)));
    if ((info.kind === 'image' || info.kind === 'video') &&
        entry && typeof entry.thumb === 'string' && trimText(entry.thumb)) {
      source = markdownSafeUrl(entry.thumb);
      if (source) {
        image = document.createElement('img');
        image.className = 'file-thumb';
        image.alt = '';
        image.onload = function () {
          /* 空图/透明占位/坏图（naturalWidth=0）不算加载成功，保留类型 SVG */
          if (image.naturalWidth > 1 && image.naturalHeight > 1) {
            addClass(icon, 'thumb-loaded');
          } else {
            removeClass(icon, 'thumb-loaded');
            if (image.parentNode) {
              image.parentNode.removeChild(image);
            }
          }
        };
        image.onerror = function () {
          removeClass(icon, 'thumb-loaded');
          if (image.parentNode) {
            image.parentNode.removeChild(image);
          }
        };
        icon.appendChild(image);
        image.src = source;
      }
    }
    return icon;
  }

  /* ---------- 主题与站点 ---------- */

  function setTheme(theme) {
    var light = theme === 'light';
    if (light) {
      addClass(document.documentElement, 'theme-light');
      addClass(document.body, 'light');
      removeClass(document.body, 'dark');
    } else {
      removeClass(document.documentElement, 'theme-light');
      addClass(document.body, 'dark');
      removeClass(document.body, 'light');
    }
    updateThemeButton();
    storageSet(THEME_KEY, light ? 'light' : 'dark');
  }

  function initTheme() {
    var saved = storageGet(THEME_KEY);
    var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (saved === 'light' || saved === 'dark') {
      setTheme(saved);
      return;
    }
    setTheme(media && media.matches ? 'dark' : 'light');
    if (media) {
      if (media.addEventListener) media.addEventListener('change', function (event) { setTheme(event.matches ? 'dark' : 'light'); });
      else if (media.addListener) media.addListener(function (event) { setTheme(event.matches ? 'dark' : 'light'); });
    }
  }

  function applyDocumentTitle() {
    var title = state.siteTitle || PROJECT_NAME;
    var folder = '';
    if (state.path && state.path !== '/') {
      folder = lastSegment(state.path);
      if (folder) {
        title = folder + ' · ' + title;
      }
    }
    if (title !== PROJECT_NAME) {
      title = title + ' · ' + PROJECT_NAME;
    }
    document.title = title;
  }

  function resetFavicon() {
    var link = byId('favicon');
    var image = byId('brand-favicon');
    var mark = byId('brand-mark');
    if (link && defaultFavicon) {
      try {
        link.setAttribute('href', defaultFavicon);
      } catch (error) {
        /* 忽略 */
      }
    }
    if (image) {
      image.onload = null;
      image.onerror = null;
      image.removeAttribute('src');
      addClass(image, 'is-hidden');
    }
    if (mark) {
      removeClass(mark, 'has-favicon');
    }
  }

  function setFavicon(url) {
    var link = byId('favicon');
    var image = byId('brand-favicon');
    var mark = byId('brand-mark');
    var value = trimText(url);
    var source;

    if (!link || !image || !mark) {
      return;
    }
    if (!value) {
      resetFavicon();
      return;
    }
    source = markdownSafeUrl(value);
    if (!source && !/^data:image\//i.test(value)) {
      resetFavicon();
      return;
    }
    source = source || value;
    try {
      link.setAttribute('href', source);
    } catch (error) {
      resetFavicon();
      return;
    }
    removeClass(mark, 'has-favicon');
    addClass(image, 'is-hidden');
    image.onload = function () {
      addClass(mark, 'has-favicon');
      removeClass(image, 'is-hidden');
    };
    image.onerror = function () {
      resetFavicon();
    };
    image.src = source;
  }

  function clearAnnouncementTimer() {
    if (state.announcementTimer) {
      window.clearTimeout(state.announcementTimer);
      state.announcementTimer = null;
    }
  }

  function clearAnnouncementAnimTimer() {
    if (state.announcementAnimTimer) {
      window.clearTimeout(state.announcementAnimTimer);
      state.announcementAnimTimer = null;
    }
  }

  function hideAnnouncement() {
    clearAnnouncementTimer();
    clearAnnouncementAnimTimer();
    state.announcementAnimating = false;
    removeClass(byId('announcement-card'), 'is-open');
    removeClass(byId('announcement-card'), 'is-collapsing');
    removeClass(byId('announcement-mini'), 'is-open');
    byId('announcement-card').setAttribute('aria-hidden', 'true');
  }

  function finishAnnouncementCollapse() {
    clearAnnouncementAnimTimer();
    state.announcementAnimating = false;
    if (state.announcementClosed) {
      hideAnnouncement();
      return;
    }
    removeClass(byId('announcement-card'), 'is-open');
    removeClass(byId('announcement-card'), 'is-collapsing');
    addClass(byId('announcement-mini'), 'is-open');
    addClass(byId('announcement-mini'), 'has-unread');
    byId('announcement-card').setAttribute('aria-hidden', 'true');
    state.announcementCollapsed = true;
  }

  function collapseAnnouncement() {
    if (state.announcementClosed || state.announcementCollapsed ||
        state.announcementAnimating || !trimText(state.announcement)) {
      return;
    }
    clearAnnouncementTimer();
    state.announcementAnimating = true;
    if (isLegacyUI() || prefersReducedMotion()) {
      finishAnnouncementCollapse();
      return;
    }
    addClass(byId('announcement-card'), 'is-collapsing');
    state.announcementAnimTimer = window.setTimeout(finishAnnouncementCollapse, 190);
  }

  function minimizeAnnouncement() {
    if (state.announcementClosed || !trimText(state.announcement)) {
      return;
    }
    state.announcementNoAuto = true;
    clearAnnouncementTimer();
    if (!state.announcementCollapsed) {
      collapseAnnouncement();
    }
  }

  function scheduleAnnouncementCollapse() {
    clearAnnouncementTimer();
    if (state.announcementNoAuto || state.announcementClosed || state.announcementCollapsed ||
        state.announcementAnimating || !trimText(state.announcement)) {
      return;
    }
    state.announcementTimer = window.setTimeout(collapseAnnouncement, 3000);
  }

  function positionAnnouncementCard() {
    var panel = byId('header-panel');
    var card = byId('announcement-card');
    var rect;
    var width;
    if (!card) return;
    rect = panel && !hasClass(panel, 'is-hidden') ? panel.getBoundingClientRect() : null;
    if (!rect) {
      rect = { left: 12, top: 64, width: Math.min(340, window.innerWidth - 24) };
    }
    width = Math.max(220, Math.min(420, rect.width - 80));
    card.style.setProperty('position', 'fixed', 'important');
    card.style.setProperty('left', Math.max(8, rect.left) + 'px', 'important');
    card.style.setProperty('top', Math.max(8, rect.top + 4) + 'px', 'important');
    card.style.setProperty('right', 'auto', 'important');
    card.style.setProperty('bottom', 'auto', 'important');
    card.style.setProperty('width', width + 'px', 'important');
    card.style.setProperty('max-width', 'calc(100vw - 24px)', 'important');
    card.style.setProperty('transform', 'none', 'important');
    if (!window.__OSC_ANN_CARD_RESIZE__) {
      window.__OSC_ANN_CARD_RESIZE__ = true;
      on(window, 'resize', function () {
        if (hasClass(byId('announcement-card'), 'is-open')) positionAnnouncementCard();
      });
    }
  }

  function expandAnnouncement(manual) {
    if (state.announcementClosed || !trimText(state.announcement)) {
      return;
    }
    if (manual) {
      state.announcementNoAuto = true;
    }
    clearAnnouncementAnimTimer();
    state.announcementAnimating = false;
    state.announcementCollapsed = false;
    removeClass(byId('announcement-card'), 'is-collapsing');
    addClass(byId('announcement-card'), 'is-open');
    removeClass(byId('announcement-mini'), 'is-open');
    removeClass(byId('announcement-mini'), 'has-unread');
    byId('announcement-card').setAttribute('aria-hidden', 'false');
    positionAnnouncementCard();
    if (!state.announcementNoAuto) {
      scheduleAnnouncementCollapse();
    }
  }

  function closeAnnouncement() {
    state.announcementClosed = true;
    state.announcementCollapsed = false;
    clearAnnouncementTimer();
    clearAnnouncementAnimTimer();
    sessionSet(ANN_CLOSED_KEY, '1');
    hideAnnouncement();
  }

  function showAnnouncementCapsule(unread) {
    var mini = byId('announcement-mini');
    var card = byId('announcement-card');
    state.announcementCollapsed = true;
    if (card) {
      removeClass(card, 'is-open');
      removeClass(card, 'is-collapsing');
      card.setAttribute('aria-hidden', 'true');
    }
    if (mini) {
      addClass(mini, 'is-open');
      if (unread) {
        addClass(mini, 'has-unread');
      }
    }
  }

  var announcementDrag = null;

  function canDragAnnouncement() {
    var ua = String(navigator.userAgent || '');
    return !/MSIE|Trident/i.test(ua) && !!document.addEventListener;
  }

  function clampAnnouncementPosition() {
    var mini = byId('announcement-mini');
    var rect;
    var maxX;
    var maxY;
    var x;
    var y;
    if (!mini || !state.announcementPosSet) return;
    rect = mini.getBoundingClientRect();
    maxX = Math.max(8, window.innerWidth - rect.width - 8);
    maxY = Math.max(8, window.innerHeight - rect.height - 8);
    x = rect.left;
    y = rect.top;
    if (x < 8) x = 8;
    if (x > maxX) x = maxX;
    if (y < 8) y = 8;
    if (y > maxY) y = maxY;
    mini.style.setProperty('left', x + 'px', 'important');
    mini.style.setProperty('top', y + 'px', 'important');
    mini.style.setProperty('right', 'auto', 'important');
    mini.style.setProperty('bottom', 'auto', 'important');
    mini.style.setProperty('margin-left', '0', 'important');
    try {
      sessionSet('osc_ann_pos', JSON.stringify({ x: x, y: y }));
    } catch (positionError) {
      /* 忽略存储异常 */
    }
  }

  function setAnnouncementPosition(x, y) {
    var mini = byId('announcement-mini');
    var rect;
    var maxX;
    var maxY;
    if (!mini) return;
    rect = mini.getBoundingClientRect();
    maxX = Math.max(8, window.innerWidth - rect.width - 8);
    maxY = Math.max(8, window.innerHeight - rect.height - 8);
    x = Math.max(8, Math.min(maxX, x));
    y = Math.max(8, Math.min(maxY, y));
    state.announcementPosSet = true;
    mini.style.setProperty('left', x + 'px', 'important');
    mini.style.setProperty('top', y + 'px', 'important');
    mini.style.setProperty('right', 'auto', 'important');
    mini.style.setProperty('bottom', 'auto', 'important');
    mini.style.setProperty('margin-left', '0', 'important');
  }

  function setAnnouncementDefaultPosition() {
    var panel = byId('header-panel');
    var top = 64;
    if (panel && !hasClass(panel, 'is-hidden')) {
      top = panel.getBoundingClientRect().bottom + 8;
    }
    setAnnouncementPosition(16, top);
  }

  function restoreAnnouncementPosition() {
    var raw = sessionGet('osc_ann_pos');
    var pos;
    if (!raw) {
      setAnnouncementDefaultPosition();
      return;
    }
    try {
      pos = JSON.parse(raw);
    } catch (parseError) {
      pos = null;
    }
    if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
      setAnnouncementPosition(pos.x, pos.y);
      clampAnnouncementPosition();
    } else {
      setAnnouncementDefaultPosition();
    }
  }

  function bindAnnouncementDrag() {
    var mini = byId('announcement-mini');
    var startX;
    var startY;
    if (!mini || !canDragAnnouncement()) return;

    function point(event) {
      var touch;
      event = event || window.event;
      if (!event) return { x: 0, y: 0 };
      if (event.touches && event.touches.length) {
        touch = event.touches[0];
        return { x: touch.clientX, y: touch.clientY };
      }
      if (event.changedTouches && event.changedTouches.length) {
        touch = event.changedTouches[0];
        return { x: touch.clientX, y: touch.clientY };
      }
      return { x: event.clientX || 0, y: event.clientY || 0 };
    }

    function down(event) {
      var p;
      var rect;
      event = event || window.event;
      if (!event) return;
      p = point(event);
      rect = mini.getBoundingClientRect();
      announcementDrag = { active: true, moved: false, offsetX: p.x - rect.left, offsetY: p.y - rect.top };
      startX = p.x;
      startY = p.y;
      addClass(mini, 'is-dragging');
    }

    function move(event) {
      var p;
      event = event || window.event;
      if (!announcementDrag || !announcementDrag.active || !event) return;
      p = point(event);
      if (!announcementDrag.moved && (Math.abs(p.x - startX) > 4 || Math.abs(p.y - startY) > 4)) {
        announcementDrag.moved = true;
        state.announcementDragMoved = true;
      }
      if (!announcementDrag.moved) return;
      setAnnouncementPosition(p.x - announcementDrag.offsetX, p.y - announcementDrag.offsetY);
      if (event.preventDefault) event.preventDefault();
      return false;
    }

    function up() {
      if (!announcementDrag || !announcementDrag.active) return;
      if (announcementDrag.moved) {
        clampAnnouncementPosition();
        window.setTimeout(function () {
          state.announcementDragMoved = false;
        }, 400);
      }
      announcementDrag.active = false;
      removeClass(mini, 'is-dragging');
    }

    mini.onmousedown = down;
    document.onmousemove = move;
    document.onmouseup = up;
    on(document, 'mouseup', up);
    if ('ontouchstart' in window) {
      mini.ontouchstart = down;
      document.ontouchmove = move;
      document.ontouchend = up;
      document.ontouchcancel = up;
    }
  }

  function loadSettings() {
    requestJson('GET', '/api/public/settings', null, state.token, function (result) {
      var data;
      if (!result.ok) {
        return;
      }
      data = result.data || {};
      state.settings = data;
      if (data.site_title) {
        state.siteTitle = String(data.site_title);
        setText(byId('site-sub'), state.siteTitle);
      }
      if (data.favicon) {
        setFavicon(data.favicon);
      } else {
        setFavicon('');
      }
      state.announcement = typeof data.announcement === 'string' ? data.announcement : '';
      if (!state.announcementClosed && trimText(state.announcement)) {
        setText(byId('announcement-text'), state.announcement);
        if (state.announcementCollapsed) {
          /* 默认形态就是右上角的公告胶囊，未读点提示还有内容没看 */
          showAnnouncementCapsule(true);
        } else {
          /* 首次加载自动展开：不设手动标记，按 3 秒计时自动收成胶囊 */
          expandAnnouncement(false);
        }
      } else {
        hideAnnouncement();
      }
      applyDocumentTitle();
    });
  }

  /* ---------- 路由 ---------- */

  function currentHash() {
    return window.location.hash || '#/';
  }

  function navigateHash(hash, replace) {
    if (currentHash() === hash) {
      route();
      return;
    }
    if (replace && window.history && window.history.replaceState) {
      try {
        window.history.replaceState(null, '', hash);
        route();
        return;
      } catch (error) {
        /* 路由：解析 location.hash */
      }
    }
    window.location.hash = hash;
  }

  function navigateFiles(path, replace) {
    state.filePreviewFor = null;
    navigateHash('#' + encodePath(normalizePath(path)), replace === true);
  }

  function navigateFile(path, replace) {
    navigateHash('#/file' + encodePath(normalizePath(path)), replace === true);
  }

  function navigateSearch(keyword, replace) {
    navigateHash('#/search/' + encodeURIComponent(String(keyword || '')), replace === true);
  }

  function navigateAdmin(page, replace) {
    if (!state.token) {
      navigateFiles('/', true);
      return;
    }
    var target = page && page !== 'storage' ? ('/admin/' + page) : '/admin';
    navigateHash('#' + target, replace === true);
  }

  function navigateShare(id, replace) {
    navigateHash('#/s/' + encodeURIComponent(String(id)), replace === true);
  }

  function showView(name) {
    var browser = byId('browser-view');
    var admin = byId('admin-view');
    var share = byId('share-view');
    var fileView = byId('file-view');
    var searchView = byId('search-view');
    var navAdmin = byId('nav-admin');
    if (name === 'admin' && (!admin || !state.token)) {
      navigateFiles('/', true);
      return;
    }
    addClass(browser, 'is-hidden');
    if (admin) {
      addClass(admin, 'is-hidden');
    }
    addClass(share, 'is-hidden');
    if (fileView) {
      addClass(fileView, 'is-hidden');
    }
    if (searchView) {
      addClass(searchView, 'is-hidden');
    }
    if (name === 'browser') {
      removeClass(document.body, 'file-mode');
      removeClass(browser, 'is-hidden');
      removeClass(document.documentElement, 'admin-mode');
    } else if (name === 'file') {
      addClass(document.body, 'file-mode');
      if (fileView) removeClass(fileView, 'is-hidden');
      removeClass(document.documentElement, 'admin-mode');
    } else if (name === 'search') {
      removeClass(document.body, 'file-mode');
      if (searchView) removeClass(searchView, 'is-hidden');
      removeClass(document.documentElement, 'admin-mode');
    } else if (name === 'admin') {
      removeClass(document.body, 'file-mode');
      removeClass(admin, 'is-hidden');
      addClass(document.documentElement, 'admin-mode');
    } else if (name === 'share') {
      removeClass(document.body, 'file-mode');
      removeClass(share, 'is-hidden');
      removeClass(document.documentElement, 'admin-mode');
    }
    removeClass(byId('nav-files'), 'active');
    if (navAdmin) {
      removeClass(navAdmin, 'active');
    }
    if (name === 'browser' || name === 'file' || name === 'search') {
      addClass(byId('nav-files'), 'active');
    } else if (name === 'admin' && navAdmin) {
      addClass(navAdmin, 'active');
    }
    updateContextButton(name);
  }

  function disposeInlinePreview() {
    var host = byId('file-preview');
    if (host) {
      releaseMediaNodes(host);
      clear(host);
      if (host.parentNode) host.parentNode.removeChild(host);
    }
    clearPreviewBindings();
    clearPreviewUiTimer();
    clearPreviewPagerTimer();
    setMobileZoomLock(false);
    try {
      window.__OSC_PDF_RENDER_SEQ__ = (window.__OSC_PDF_RENDER_SEQ__ || 0) + 1;
    } catch (seqError) { /* 忽略 */ }
    previewState = null;
  }

  function refreshPreviewSurface() {
    if (byId('file-preview') && state.route && state.route.type === 'file') {
      var currentScroll = document.querySelector('#file-preview .preview-pdf-stage, #file-preview .preview-image-stage, #file-preview .preview-stage');
      state.previewScrollRestore = currentScroll ? currentScroll.scrollTop : 0;
      renderFilePage(state.route.path);
      return;
    }
    renderPreview();
  }

  function route() {
    var hash = currentHash().replace(/^#/, '');
    var segments;
    var page;
    var path;
    var shareId;
    closeContextMenu();
    disposeInlinePreview();
    removeClass(document.body, 'topbar-search-open');
    closeFab();

    if (hash.indexOf('/admin') === 0) {
      if (!state.token && !state.user) {
        state.route = { type: 'files', path: '/' };
        showView('browser');
        navigateFiles('/', true);
        return;
      }
      segments = hash.split('/');
      page = segments[2] || 'storage';
      if (!byId('admin-view')) {
        navigateFiles('/', true);
        return;
      }
      state.route = { type: 'admin', page: page };
      state.adminPage = page;
      showView('admin');
      renderAdmin(page);
      return;
    }

    if (hash.indexOf('/s/') === 0) {
      shareId = hash.substr(3).split('/')[0];
      try {
        shareId = decodeURIComponent(shareId);
      } catch (error) {
        shareId = hash.substr(3);
      }
      state.route = { type: 'share', id: shareId };
      showView('share');
      renderShare(shareId);
      return;
    }

    if (hash.indexOf('/file/') === 0) {
      path = decodeHashPath(hash.substr(5));
      state.route = { type: 'file', path: path };
      showView('file');
      renderFilePage(path);
      return;
    }

    if (hash.indexOf('/search/') === 0) {
      var searchKeyword = hash.substr(8);
      try {
        searchKeyword = decodeURIComponent(searchKeyword);
      } catch (searchDecodeError) { /* 忽略 */ }
      if (legacyPagingEnabled()) {
        state.legacyPage = 1;
      }
      state.route = { type: 'search', keyword: searchKeyword };
      showView('search');
      renderSearchPage(searchKeyword, false);
      return;
    }

    path = decodeHashPath(hash);
    state.route = { type: 'files', path: path };
    showView('browser');
    if (path !== state.path || !state.loaded) {
      loadList(path, false);
    } else {
      if (legacyPagingEnabled() && state.legacyRenderedPage !== state.legacyPage) {
        renderCurrentList();
        scrollToFilePanelTop();
      }
      applyDocumentTitle();
    }
  }

  function initRoute() {
    var path = '/';
    var queryMatch;
    var shareMatch;
    var search = window.location.search || '';

    if (!window.location.hash) {
      shareMatch = /\/s\/([^/]+)\/?$/.exec(window.location.pathname || '');
      if (shareMatch) {
        try {
          window.location.hash = '#/s/' + encodeURIComponent(decodeURIComponent(shareMatch[1]));
        } catch (error) {
          window.location.hash = '#/s/' + shareMatch[1];
        }
      } else {
        queryMatch = /(?:^|[?&])path=([^&]*)/.exec(search);
        if (queryMatch && queryMatch[1]) {
          try {
            path = decodeURIComponent(queryMatch[1]);
          } catch (error) {
            path = '/';
          }
        }
        if (window.history && window.history.replaceState) {
          try {
            window.history.replaceState(null, '', '#' + encodePath(path));
          } catch (error) {
            window.location.hash = '#' + encodePath(path);
          }
        } else {
          window.location.hash = '#' + encodePath(path);
        }
      }
    }
    route();
  }

  function renderAdmin(page) {
    var content = byId('admin-content');
    if (window.OpenStarCloudAdmin && typeof window.OpenStarCloudAdmin.render === 'function') {
      window.OpenStarCloudAdmin.render(page, content);
    } else {
      clear(content);
      content.appendChild(el('div', 'admin-empty', '管理模块加载失败，请检查 admin.js。'));
    }
  }

  /* ---------- 认证 ---------- */

  function ensureAdminNodes() {
    var view;
    var tab;
    var nav;
    if (!byId('admin-view')) {
      view = el('div', 'is-hidden');
      view.id = 'admin-view';
      view.innerHTML = '<div class="admin-shell">' +
        '<aside class="admin-side panel">' +
        '<div class="admin-side-head"><span class="admin-side-kicker">OPENSTARCLOUD</span>' +
        '<span class="admin-side-title">管理后台</span>' +
        '<button class="btn btn-ghost admin-logout-head" id="admin-logout-head" type="button">退出登录</button></div>' +
        '<nav class="admin-menu" id="admin-menu" aria-label="管理菜单"></nav>' +
        '<div class="admin-side-foot"><span id="admin-user">-</span></div>' +
        '</aside>' +
        '<section class="admin-content panel" id="admin-content" aria-live="polite"></section>' +
        '</div>';
      adminViewParent = byId('share-view') ? byId('share-view').parentNode : byId('main-area');
      adminViewParent.insertBefore(view, byId('share-view') || null);
      adminViewNode = view;
    }
    if (!byId('nav-admin')) {
      nav = byId('topnav');
      tab = el('button', 'nav-link nav-admin-label is-hidden', '管理后台');
      tab.id = 'nav-admin';
      tab.type = 'button';
      if (nav) {
        nav.appendChild(tab);
      }
    }
    tab = byId('nav-admin');
    if (tab && !tab.__oscNavBound) {
      tab.__oscNavBound = true;
      on(tab, 'click', function () {
        navigateAdmin(state.user && state.user.role === 2 ? state.adminPage : 'profile');
      });
    }
    cacheShellNodes();
  }

  function removeAdminNodes() {
    var ids = ['admin-view'];
    var i;
    var node;
    for (i = 0; i < ids.length; i++) {
      node = byId(ids[i]);
      if (node && node.parentNode) {
        node.parentNode.removeChild(node);
      }
    }
    /* 「管理后台」导航项不删除，只按登录态隐藏 */
    if (byId('nav-admin')) {
      addClass(byId('nav-admin'), 'is-hidden');
    }
    adminViewNode = null;
    adminViewParent = null;
    adminContentNode = null;
    adminMenuNode = null;
    adminUserNode = null;
    removeClass(document.documentElement, 'admin-mode');
  }

  function updateContextButton(viewName) {
    var button = byId('context-btn');
    var admin = viewName === 'admin';
    if (!button) {
      return;
    }
    if (!state.token) {
      addClass(button, 'is-hidden');
      return;
    }
    removeClass(button, 'is-hidden');
    setText(button, admin ? '文件' : '管理');
    button.setAttribute('title', admin ? '返回文件浏览' : '进入管理后台');
    button.setAttribute('aria-label', admin ? '返回文件浏览' : '进入管理后台');
  }

  function updateAuthUI() {
    var loginButton = byId('login-btn');
    var pill = byId('mode-pill');
    var isAdmin = !!(state.user && state.user.role === 2);

    if (state.token) {
      ensureAdminNodes();
      if (byId('nav-admin')) {
        removeClass(byId('nav-admin'), 'is-hidden');
      }
      setText(loginButton, '管理');
      if (pill) {
        setText(pill, state.memoryOnly ? '临时登录' : '已登录');
        addClass(pill, 'mode-on');
      }
    } else {
      removeAdminNodes();
      if (byId('nav-admin')) {
        addClass(byId('nav-admin'), 'is-hidden');
      }
      setText(loginButton, '登录');
      if (pill) {
        setText(pill, state.memoryOnly ? '临时模式' : '游客模式');
        removeClass(pill, 'mode-on');
      }
    }

    if (adminUserNode) {
      if (state.user) {
        setText(adminUserNode, state.user.username + (isAdmin ? ' · 管理员' : ''));
      } else {
        setText(adminUserNode, state.token ? '正在获取用户…' : '未登录');
      }
    }

    updateContextButton(state.route && state.route.type === 'admin' ? 'admin' : 'files');
    buildWriteActions();
    updateSelectionUI();
  }

  function loadMe(callback) {
    if (!state.token) {
      state.user = null;
      updateAuthUI();
      if (callback) {
        callback(null, null);
      }
      return;
    }
    requestJson('GET', '/api/me', null, state.token, function (result) {
      if (result.ok) {
        state.user = result.data || null;
      } else if (result.code === 401) {
        forgetToken();
      } else if (result.code === 403) {
        showAuthPrompt('当前账号没有访问权限。');
      }
      updateAuthUI();
      if (!state.token && state.route.type === 'admin') {
        navigateFiles('/', true);
      }
      if (callback) {
        callback(state.user, result);
      }
    });
  }

  function openLogin(keepError) {
    var modal = byId('login-modal');
    var wasOpen = hasClass(modal, 'show');
    if (!keepError) {
      hideError();
    }
    addClass(modal, 'show');
    if (!wasOpen) lockPageScroll();
    modal.setAttribute('aria-hidden', 'false');
    setText(byId('login-error'), '');
    removeClass(byId('login-error'), 'show');
    window.setTimeout(function () {
      try {
        byId('login-username').focus();
      } catch (error) {
        /* 忽略 */
      }
    }, 60);
  }

  function closeLogin() {
    if (!hasClass(byId('login-modal'), 'show')) return;
    removeClass(byId('login-modal'), 'show');
    byId('login-modal').setAttribute('aria-hidden', 'true');
    unlockPageScroll();
  }

  function setLoginBusy(busy) {
    var button = byId('login-submit');
    button.disabled = busy;
    setText(button, busy ? '登录中…' : '登录');
  }

  function handleLogin(event) {
    var username;
    var password;
    var otp;
    preventDefault(event);
    username = trimText(byId('login-username').value);
    password = byId('login-password').value;
    otp = trimText(byId('login-otp').value);

    setText(byId('login-error'), '');
    removeClass(byId('login-error'), 'show');
    if (!username) {
      setText(byId('login-error'), '请输入用户名。');
      addClass(byId('login-error'), 'show');
      return;
    }
    if (!password) {
      setText(byId('login-error'), '请输入密码。');
      addClass(byId('login-error'), 'show');
      return;
    }

    setLoginBusy(true);
    requestJson('POST', '/api/auth/login', {
      username: username,
      password: password,
      otp_code: otp
    }, '', function (result) {
      var token;
      setLoginBusy(false);

      if (!result.ok) {
        if (result.code === 402) {
          removeClass(byId('otp-row'), 'is-hidden');
          setText(byId('login-error'), '该账号已开启两步验证，请输入动态验证码。');
        } else {
          setText(byId('login-error'), result.message);
        }
        addClass(byId('login-error'), 'show');
        showError('登录失败：' + result.message);
        return;
      }

      token = result.data && result.data.token ? String(result.data.token) : '';
      if (!token) {
        setText(byId('login-error'), '登录接口未返回 token。');
        addClass(byId('login-error'), 'show');
        return;
      }

      persistToken(token, byId('login-remember') ? byId('login-remember').checked : true);
      state.authExpiredShown = false;
      hideError();
      closeLogin();
      loadMe(function () {
        navigateFiles(state.path);
      });
    });
  }

  function logout() {
    requestJson('GET', '/api/auth/logout', null, state.token, function () {
      /* 忽略登出错误 */
    });
    forgetToken();
    state.authExpiredShown = false;
    updateAuthUI();
    closeLogin();
    hideError();
    if (state.route.type === 'admin') {
      navigateFiles('/');
    } else {
      route();
    }
  }

  /* ---------- 通用弹层 ---------- */

  var scrollLockCount = 0;
  var scrollLockY = 0;
  var scrollLockSaved = null;

  function lockPageScroll() {
    if (scrollLockCount === 0) {
      scrollLockY = window.pageYOffset || document.documentElement.scrollTop || 0;
      scrollLockSaved = {
        bodyOverflow: document.body.style.overflow,
        bodyPosition: document.body.style.position,
        bodyTop: document.body.style.top,
        bodyWidth: document.body.style.width,
        htmlOverflow: document.documentElement.style.overflow
      };
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      document.body.style.position = 'fixed';
      document.body.style.top = -scrollLockY + 'px';
      document.body.style.width = '100%';
    }
    scrollLockCount++;
  }

  function unlockPageScroll() {
    if (scrollLockCount <= 0) return;
    scrollLockCount--;
    if (scrollLockCount > 0) return;
    var saved = scrollLockSaved;
    scrollLockSaved = null;
    if (saved) {
      document.documentElement.style.overflow = saved.htmlOverflow;
      document.body.style.overflow = saved.bodyOverflow;
      document.body.style.position = saved.bodyPosition;
      document.body.style.top = saved.bodyTop;
      document.body.style.width = saved.bodyWidth;
    }
    window.scrollTo(0, scrollLockY);
  }

  function isInsideOpenOverlay(target) {
    var node = target;
    while (node && node !== document.body) {
      if (node.id === 'action-modal' || node.id === 'about-modal' ||
          node.id === 'announcement-card' || node.id === 'preview-mode-menu') {
        return true;
      }
      node = node.parentNode;
    }
    return false;
  }

  function findScrollableAncestor(target) {
    var node = target;
    while (node && node !== document.body) {
      if (node.scrollHeight > node.clientHeight + 1 &&
          (node.scrollTop > 0 || node.scrollHeight > node.clientHeight + 1)) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function bindScrollLockTouch() {
    if (!document.addEventListener) return;
    document.addEventListener('touchmove', function (event) {
      if (!scrollLockCount) return;
      var target = event.target;
      if (!isInsideOpenOverlay(target)) {
        if (event.preventDefault) event.preventDefault();
        return;
      }
      var scroller = findScrollableAncestor(target);
      if (!scroller) {
        if (event.preventDefault) event.preventDefault();
        return;
      }
      var touch = event.touches && event.touches[0] ? event.touches[0] : null;
      if (!touch) return;
      var key = scroller.__oscTouchY;
      var dy = key ? touch.clientY - key : 0;
      scroller.__oscTouchY = touch.clientY;
      var atTop = scroller.scrollTop <= 0;
      var atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      if ((atTop && dy > 0) || (atBottom && dy < 0)) {
        if (event.preventDefault) event.preventDefault();
      }
    }, false);
  }

  bindScrollLockTouch();

  function releaseMediaNodes(root) {
    var canvases;
    var images;
    var videos;
    var i;
    if (!root) return;
    canvases = root.getElementsByTagName ? root.getElementsByTagName('canvas') : [];
    for (i = 0; i < canvases.length; i++) {
      try {
        canvases[i].width = 0;
        canvases[i].height = 0;
      } catch (canvasError) { /* 忽略 */ }
    }
    images = root.getElementsByTagName ? root.getElementsByTagName('img') : [];
    for (i = 0; i < images.length; i++) {
      try {
        if (images[i].src && images[i].src.indexOf('blob:') === 0 && window.URL && window.URL.revokeObjectURL) {
          window.URL.revokeObjectURL(images[i].src);
        }
        images[i].removeAttribute('src');
      } catch (imageError) { /* 忽略 */ }
    }
    videos = root.getElementsByTagName ? root.getElementsByTagName('video') : [];
    for (i = 0; i < videos.length; i++) {
      try {
        videos[i].pause();
        videos[i].removeAttribute('src');
        if (videos[i].load) videos[i].load();
      } catch (videoError) { /* 忽略 */ }
    }
  }

  function cleanupPreviewDom() {
    var body = byId('action-body');
    clearPreviewBindings();
    if (body) {
      releaseMediaNodes(body);
      clear(body);
    }
    clearPreviewUiTimer();
    clearPreviewPagerTimer();
    if (previewState && previewState.items) {
      previewState.items.length = 0;
    }
    try {
      window.__OSC_IMAGE_PREVIEW__ = null;
      window.__OSC_LAST_VIDEO_ERROR__ = null;
    } catch (debugStateError) { /* 忽略 */ }
  }

  function bindPreviewUnloadCleanup() {
    var handler;
    if (window.__OSC_PREVIEW_UNLOAD__) return;
    window.__OSC_PREVIEW_UNLOAD__ = true;
    handler = function () {
      cleanupPreviewDom();
      previewState = null;
    };
    if (window.addEventListener) {
      window.addEventListener('beforeunload', handler, false);
    } else if (window.attachEvent) {
      window.attachEvent('onbeforeunload', handler);
    }
  }

  bindPreviewUnloadCleanup();

  function closeModal() {
    var wasOpen = hasClass(byId('action-modal'), 'show');
    cleanupPreviewDom();
    removeClass(byId('action-modal'), 'show');
    removeClass(document.body, 'modal-open');
    removeClass(byId('action-modal'), 'preview-modal');
    byId('action-modal').setAttribute('aria-hidden', 'true');
    removeClass(byId('action-dialog'), 'preview-dialog');
    clear(byId('action-body'));
    setText(byId('action-error'), '');
    removeClass(byId('action-error'), 'show');
    previewState = null;
    modalApi = null;
    if (wasOpen) unlockPageScroll();
  }

  function openModal(options) {
    var opts = options || {};
    var modal = byId('action-modal');
    var wasOpen = hasClass(modal, 'show');
    var body = byId('action-body');
    var confirm = byId('action-confirm');
    var cancel = byId('action-cancel');
    var footer = byId('action-footer');

    if (!opts.preview) {
      previewState = null;
      removeClass(byId('action-dialog'), 'preview-dialog');
      removeClass(modal, 'preview-modal');
    }
    if (wasOpen) {
      releaseMediaNodes(body);
      clearPreviewUiTimer();
      clearPreviewPagerTimer();
    }
    clear(body);
    setText(byId('action-title'), opts.title || '');
    if (opts.body) {
      body.appendChild(opts.body);
    }
    setText(byId('action-error'), '');
    removeClass(byId('action-error'), 'show');
    removeClass(byId('action-confirm'), 'btn-primary');
    removeClass(byId('action-confirm'), 'btn-danger');

    if (opts.wide) {
      addClass(byId('action-dialog'), 'wide');
    } else {
      removeClass(byId('action-dialog'), 'wide');
    }

    if (opts.hideConfirm) {
      addClass(footer, 'is-hidden');
    } else {
      removeClass(footer, 'is-hidden');
      setText(confirm, opts.confirmText || '确定');
      if (opts.danger) {
        addClass(confirm, 'btn-danger');
      } else {
        addClass(confirm, 'btn-primary');
      }
      confirm.disabled = false;
      setText(cancel, opts.cancelText || '取消');
    }

    addClass(modal, 'show');
    addClass(document.body, 'modal-open');
    if (!wasOpen) {
      lockPageScroll();
    }
    modal.setAttribute('aria-hidden', 'false');

    modalApi = {
      close: closeModal,
      setBusy: function (busy, text) {
        confirm.disabled = !!busy;
        cancel.disabled = !!busy;
        if (typeof text !== 'undefined' && text !== null) {
          setText(confirm, text);
        }
      },
      setError: function (message) {
        setText(byId('action-error'), message);
        addClass(byId('action-error'), 'show');
      },
      clearError: function () {
        setText(byId('action-error'), '');
        removeClass(byId('action-error'), 'show');
      },
      setBody: function (node) {
        clear(body);
        if (node) {
          body.appendChild(node);
        }
      }
    };

    confirm.onclick = function () {
      if (opts.onConfirm) {
        opts.onConfirm(modalApi);
      }
    };
    return modalApi;
  }

  function confirmAction(title, message, onConfirm, danger) {
    var body = el('div');
    body.appendChild(el('p', '', message));
    openModal({
      title: title,
      body: body,
      confirmText: danger ? '确认删除' : '确认',
      danger: danger === true,
      onConfirm: function (api) {
        onConfirm(api);
      }
    });
  }

  function makeForm(fields, values) {
    var root = el('div', 'form-grid');
    var readers = [];
    var advancedDetails = null;
    var advancedGrid = null;
    var i;

    for (i = 0; i < fields.length; i++) {
      (function (field) {
        var item = el('div', 'form-item' + (field.full ? ' full' : ''));
        var label = el('label', 'form-label', field.label || field.name);
        var input;
        var value = values && typeof values[field.name] !== 'undefined' ? values[field.name] : field.value;
        var option;
        var checkbox;
        var sub;
        var j;

        label.setAttribute('for', 'field_' + field.name);
        if (field.help || field.labelKey) {
          label.setAttribute('title', (field.labelKey ? field.labelKey : '') + (field.help ? (field.labelKey ? ' · ' : '') + field.help : ''));
        }
        item.appendChild(label);

        if (field.type === 'select') {
          input = el('select', 'form-select');
          input.id = 'field_' + field.name;
          if (field.options) {
            for (j = 0; j < field.options.length; j++) {
              option = field.options[j];
              if (typeof option === 'string') {
                option = { value: option, label: option };
              }
              var opt = el('option', '', option.label || option.value || '');
              opt.value = option.value === null || typeof option.value === 'undefined' ? '' : option.value;
              if (String(value) === String(opt.value)) {
                opt.selected = true;
              }
              input.appendChild(opt);
            }
          }
          if (field.readonly) {
            input.disabled = true;
          }
          item.appendChild(input);
          readers.push({ name: field.name, type: 'text', element: input });
        } else if (field.type === 'bool') {
          checkbox = el('input');
          checkbox.type = 'checkbox';
          checkbox.id = 'field_' + field.name;
          checkbox.checked = value === true || value === 'true';
          if (field.readonly) {
            checkbox.disabled = true;
          }
          sub = el('label', 'form-check');
          sub.appendChild(checkbox);
          sub.appendChild(document.createTextNode(field.checkLabel || '启用'));
          item.appendChild(sub);
          readers.push({ name: field.name, type: 'bool', element: checkbox });
        } else if (field.type === 'text') {
          input = el('textarea', 'form-textarea');
          input.id = 'field_' + field.name;
          input.value = value === null || typeof value === 'undefined' ? '' : String(value);
          if (field.readonly) {
            input.readOnly = true;
          }
          item.appendChild(input);
          readers.push({ name: field.name, type: 'text', element: input });
        } else if (field.type === 'checks') {
          var grid = el('div', 'form-check-grid');
          var total = 0;
          for (j = 0; j < field.options.length; j++) {
            option = field.options[j];
            checkbox = el('input');
            checkbox.type = 'checkbox';
            checkbox.checked = (Number(value) & option.bit) === option.bit;
            sub = el('label', 'form-check');
            sub.appendChild(checkbox);
            sub.appendChild(document.createTextNode(option.label));
            grid.appendChild(sub);
            if (checkbox.checked) {
              total += option.bit;
            }
          }
          item.appendChild(grid);
          (function (options) {
            readers.push({
              name: field.name,
              type: 'checks',
              elements: (function () {
                var nodes = [];
                for (var k = 0; k < options.length; k++) {
                  nodes.push(grid.childNodes[k].firstChild);
                }
                return nodes;
              })(),
              options: options
            });
          })(field.options);
        } else {
          input = el('input', 'form-input');
          input.id = 'field_' + field.name;
          input.type = field.type === 'password' ? 'password' : (field.type === 'number' ? 'number' : 'text');
          input.value = value === null || typeof value === 'undefined' ? '' : String(value);
          if (field.placeholder) {
            input.placeholder = field.placeholder;
          }
          if (field.readonly) {
            input.readOnly = true;
          }
          item.appendChild(input);
          readers.push({ name: field.name, type: field.type === 'number' ? 'number' : 'text', element: input });
        }

        if (field.help) {
          item.appendChild(el('span', 'form-help', field.help));
        }
        if (field.full) {
          addClass(item, 'full');
        }
        if (field.advanced) {
          if (!advancedDetails) {
            advancedDetails = el('details', 'form-advanced');
            advancedDetails.appendChild(el('summary', 'form-advanced-title', '高级选项'));
            advancedGrid = el('div', 'form-advanced-grid');
            advancedDetails.appendChild(advancedGrid);
            root.appendChild(advancedDetails);
          }
          advancedGrid.appendChild(item);
        } else {
          root.appendChild(item);
        }
        readers[readers.length - 1].name = field.name;      })(fields[i]);
    }

    return {
      element: root,
      read: function () {
        var out = {};
        var i;
        var reader;
        var total;
        var j;
        for (i = 0; i < readers.length; i++) {
          reader = readers[i];
          if (reader.type === 'bool') {
            out[reader.name] = reader.element.checked;
          } else if (reader.type === 'number') {
            out[reader.name] = reader.element.value === '' ? 0 : Number(reader.element.value);
          } else if (reader.type === 'checks') {
            total = 0;
            for (j = 0; j < reader.elements.length; j++) {
              if (reader.elements[j].checked) {
                total += reader.options[j].bit;
              }
            }
            out[reader.name] = total;
          } else {
            out[reader.name] = reader.element.value;
          }
        }
        return out;
      }
    };
  }

  function formModal(title, fields, values, onSave, options) {
    var form = makeForm(fields, values);
    return openModal({
      title: title,
      body: form.element,
      wide: options && options.wide,
      confirmText: options && options.confirmText ? options.confirmText : '保存',
      onConfirm: function (api) {
        onSave(form.read(), api);
      }
    });
  }

  /* ---------- 文件列表 ---------- */

  function renderLoading() {
    var list = byId('file-list');
    var i;
    var skeleton;
    var row;
    var lines;
    var wrap;
    clear(list);
    updateLegacyPager(false, 1, 1, 0);
    removeClass(list, 'file-grid');
    addClass(byId('list-head'), 'is-hidden');
    if (window.__OSC_CSS_LEGACY__) {
      wrap = el('div', 'loading-state');
      wrap.appendChild(el('span', 'loading-text', '加载中…'));
      list.appendChild(wrap);
      return;
    }
    skeleton = el('div', 'skeleton-list');
    for (i = 0; i < 5; i++) {
      row = el('div', 'skeleton-row');
      row.appendChild(el('span', 'skeleton-avatar'));
      lines = el('span', 'skeleton-lines');
      lines.appendChild(el('i'));
      lines.appendChild(el('i'));
      row.appendChild(lines);
      row.appendChild(el('span', 'skeleton-pill'));
      skeleton.appendChild(row);
    }
    list.appendChild(skeleton);
    list.appendChild(el('div', 'skeleton-caption', '正在加载目录…'));
  }

  function renderEmpty(icon, title, sub) {
    var list = byId('file-list');
    var wrap = el('div', 'empty-state');
    wrap.appendChild(el('span', 'empty-icon', icon));
    wrap.appendChild(el('span', 'empty-title', title));
    wrap.appendChild(el('span', 'empty-sub', sub));
    clear(list);
    removeClass(list, 'file-grid');
    list.appendChild(wrap);
    addClass(byId('list-head'), 'is-hidden');
  }

  function renderListError(message) {
    renderEmpty('⚠️', '目录加载失败', message || '请查看页面顶部的错误提示，或稍后重试。');
  }

  function selectionKey(name) {
    return 's:' + String(name);
  }

  function selectedNames() {
    var names = [];
    var key;
    for (key in state.selected) {
      if (state.selected.hasOwnProperty(key) && state.selected[key]) {
        names.push(key.substr(2));
      }
    }
    return names;
  }

  function clearSelection() {
    state.selected = {};
    updateSelectionUI();
    renderCurrentList();
  }

  function toggleSelection(name, checked) {
    if (checked) {
      state.selected[selectionKey(name)] = true;
    } else {
      delete state.selected[selectionKey(name)];
    }
    updateSelectionUI();
  }

  function getSelectedEntries() {
    var names = selectedNames();
    var result = [];
    var i;
    var j;
    for (i = 0; i < names.length; i++) {
      for (j = 0; j < state.entries.length; j++) {
        if (state.entries[j] && state.entries[j].name === names[i]) {
          result.push(state.entries[j]);
          break;
        }
      }
    }
    return result;
  }

  function updateSelectionUI() {
    var names = selectedNames();
    var count = names.length;
    var isSearch = !!state.search;
    var text = count ? ('已选择 ' + count + ' 项') : '未选择文件';
    var renameButton = byId('btn-rename');
    var moveButton = byId('btn-move');
    var copyButton = byId('btn-copy');
    var deleteButton = byId('btn-delete');
    var uploadButton = byId('btn-upload');
    var mkdirButton = byId('btn-mkdir');
    var shareButton = byId('btn-share');
    var selDownload = byId('sel-download');
    var selMove = byId('sel-move');
    var selCopy = byId('sel-copy');
    var selDelete = byId('sel-delete');
    var selectExit = byId('select-exit');

    setText(byId('selection-info'), text);
    if (state.selectMode) {
      removeClass(byId('selection-bar'), 'is-hidden');
    } else {
      addClass(byId('selection-bar'), 'is-hidden');
    }
    if (renameButton) {
      renameButton.disabled = isSearch || !canWrite(16) || count !== 1;
    }
    if (moveButton) {
      moveButton.disabled = isSearch || !canWrite(32) || count < 1;
    }
    if (copyButton) {
      copyButton.disabled = isSearch || !canWrite(64) || count < 1;
    }
    if (deleteButton) {
      deleteButton.disabled = isSearch || !canWrite(128) || count < 1;
    }
    if (uploadButton) {
      uploadButton.disabled = isSearch || !canWrite(8);
    }
    if (mkdirButton) {
      mkdirButton.disabled = isSearch || !canWrite(8);
    }
    if (shareButton) {
      shareButton.disabled = count < 1 && !state.entries.length;
    }
    if (selDownload) {
      if (count > 0) removeClass(selDownload, 'is-hidden');
      else addClass(selDownload, 'is-hidden');
    }
    if (selMove) {
      if (count > 0 && canWrite(32)) removeClass(selMove, 'is-hidden');
      else addClass(selMove, 'is-hidden');
    }
    if (selCopy) {
      if (count > 0 && canWrite(64)) removeClass(selCopy, 'is-hidden');
      else addClass(selCopy, 'is-hidden');
    }
    if (selDelete) {
      if (count > 0 && canWrite(128)) removeClass(selDelete, 'is-hidden');
      else addClass(selDelete, 'is-hidden');
    }
    if (selectExit) {
      if (state.selectMode) removeClass(selectExit, 'is-hidden');
      else addClass(selectExit, 'is-hidden');
    }

    byId('select-all').checked = false;
    byId('select-all').disabled = isSearch || !state.entries.length;
  }

  function setSelectMode(open) {
    state.selectMode = open === true;
    if (state.selectMode) {
      addClass(document.body, 'select-mode');
    } else {
      removeClass(document.body, 'select-mode');
      state.selected = {};
    }
    closeFab();
    updateSelectionUI();
    renderCurrentList();
  }

  function addFabAction(label, iconKind, handler, className) {
    var button = el('button', 'fab-action' + (className ? ' ' + className : ''));
    var icon = el('span', 'fab-action-ico');
    icon.innerHTML = toolbarIcon(iconKind);
    button.type = 'button';
    button.appendChild(icon);
    button.appendChild(el('span', 'fab-action-text', label));
    on(button, 'click', function () {
      closeFab();
      handler();
    });
    byId('fab-actions').appendChild(button);
    return button;
  }

  function openFabPanel() {
    var count = selectedNames().length;
    var sortBy = byId('sort-select');
    var sortOrder = byId('sort-order');
    var select;
    var i;
    clear(byId('fab-actions'));
    clear(byId('fab-sort'));

    if (byId('btn-upload')) {
      addFabAction('上传文件', 'upload', function () { byId('btn-upload').click(); });
    }
    if (byId('btn-mkdir')) {
      addFabAction('新建文件夹', 'mkdir', function () { byId('btn-mkdir').click(); });
    }
    if (count > 0) {
      byId('fab-actions').appendChild(el('div', 'fab-divider'));
      if (count === 1 && byId('btn-rename')) {
        addFabAction('重命名', 'rename', function () { byId('btn-rename').click(); });
      }
      if (byId('btn-move')) {
        addFabAction('移动', 'move', function () { byId('btn-move').click(); });
      }
      if (byId('btn-copy')) {
        addFabAction('复制', 'copy', function () { byId('btn-copy').click(); });
      }
      if (byId('btn-delete')) {
        addFabAction('删除', 'delete', function () { byId('btn-delete').click(); }, 'fab-danger');
      }
      if (byId('btn-share')) {
        addFabAction('分享', 'share', function () { byId('btn-share').click(); });
      }
      addFabAction('下载', 'download', function () { byId('btn-download').click(); });
    }
    byId('fab-actions').appendChild(el('div', 'fab-divider'));
    addFabAction('刷新', 'refresh', refreshCurrent);
    addFabAction('勾选模式', 'check', function () { setSelectMode(true); });
    addFabAction(state.view === 'grid' ? '列表视图' : '网格视图', state.view === 'grid' ? 'list' : 'grid', function () { byId('view-toggle').click(); });

    byId('fab-sort').appendChild(el('div', 'fab-sort-label', '排序'));
    select = el('select', 'fab-sort-select');
    select.setAttribute('aria-label', '排序方式');
    for (i = 0; i < sortBy.options.length; i++) {
      select.appendChild(new Option(sortBy.options[i].text, sortBy.options[i].value));
    }
    select.value = state.sortBy;
    on(select, 'change', function () {
      state.sortBy = select.value;
      syncSortControls();
      renderCurrentList();
    });
    byId('fab-sort').appendChild(select);
    select = el('select', 'fab-sort-select');
    select.setAttribute('aria-label', '排序方向');
    for (i = 0; i < sortOrder.options.length; i++) {
      select.appendChild(new Option(sortOrder.options[i].text, sortOrder.options[i].value));
    }
    select.value = state.sortDesc ? 'desc' : 'asc';
    on(select, 'change', function () {
      state.sortDesc = select.value === 'desc';
      syncSortControls();
      renderCurrentList();
    });
    byId('fab-sort').appendChild(select);

    removeClass(byId('fab-overlay'), 'is-hidden');
    removeClass(byId('fab-panel'), 'is-hidden');
    addClass(byId('file-fab'), 'is-open');
    byId('fab-toggle').setAttribute('aria-expanded', 'true');
  }

  function closeFab() {
    if (!byId('fab-panel')) return;
    addClass(byId('fab-panel'), 'is-hidden');
    addClass(byId('fab-overlay'), 'is-hidden');
    removeClass(byId('file-fab'), 'is-open');
    byId('fab-toggle').setAttribute('aria-expanded', 'false');
  }

  function toggleFab() {
    if (hasClass(byId('fab-panel'), 'is-hidden')) {
      openFabPanel();
    } else {
      closeFab();
    }
  }

  function itemForEntry(entry, dir) {
    return {
      entry: entry,
      dir: dir,
      full: joinPath(dir, String(entry.name)),
      isDir: entry.is_dir === true || entry.is_dir === 'true' || Number(entry.type) === 1
    };
  }

  function currentItems() {
    var source = state.search ? (state.search.results || []) : state.entries;
    var items = [];
    var i;
    var item;
    var filter = state.filter.toLowerCase();
    var dir;
    for (i = 0; i < source.length; i++) {
      if (!source[i] || typeof source[i].name !== 'string') {
        continue;
      }
      dir = state.search && source[i].parent ? source[i].parent : state.path;
      item = itemForEntry(source[i], dir);
      if (filter && item.entry.name.toLowerCase().indexOf(filter) === -1) {
        continue;
      }
      items.push(item);
    }
    items.sort(function (a, b) {
      var result;
      if (a.isDir !== b.isDir) {
        return a.isDir ? -1 : 1;
      }
      if (state.sortBy === 'size') {
        result = Number(a.entry.size || 0) - Number(b.entry.size || 0);
      } else if (state.sortBy === 'modified') {
        result = String(a.entry.modified || '').localeCompare(String(b.entry.modified || ''));
      } else if (state.sortBy === 'type') {
        result = getExtension(a.entry.name).localeCompare(getExtension(b.entry.name));
      } else {
        result = a.entry.name.localeCompare(b.entry.name);
      }
      if (state.sortDesc) {
        return -result;
      }
      return result;
    });
    return items;
  }

  function legacyPagingEnabled() {
    return hasClass(document.documentElement, 'android-legacy');
  }

  function ensureLegacyPager() {
    var pager = byId('legacy-pager');
    var list = byId('file-list');
    var prevButton;
    var pageInfo;
    var nextButton;
    if (pager) {
      return pager;
    }
    if (!list || !list.parentNode) {
      return null;
    }
    pager = el('div', 'legacy-pager is-hidden');
    pager.id = 'legacy-pager';
    pager.setAttribute('role', 'navigation');
    pager.setAttribute('aria-label', '文件列表分页');

    prevButton = el('button', 'btn btn-ghost legacy-pager-prev', '上一页');
    prevButton.id = 'legacy-pager-prev';
    prevButton.type = 'button';
    pageInfo = el('span', 'legacy-pager-info', '');
    pageInfo.id = 'legacy-pager-info';
    pageInfo.setAttribute('aria-live', 'polite');
    nextButton = el('button', 'btn btn-ghost legacy-pager-next', '下一页');
    nextButton.id = 'legacy-pager-next';
    nextButton.type = 'button';

    on(prevButton, 'click', function () {
      legacyGoToPage(state.legacyPage - 1);
    });
    on(nextButton, 'click', function () {
      legacyGoToPage(state.legacyPage + 1);
    });

    pager.appendChild(prevButton);
    pager.appendChild(pageInfo);
    pager.appendChild(nextButton);
    list.parentNode.insertBefore(pager, list.nextSibling);
    return pager;
  }

  function updateLegacyPager(enabled, page, pageCount, totalItems) {
    var pager;
    var prevButton;
    var nextButton;
    var pageInfo;
    state.legacyPageCount = pageCount > 0 ? pageCount : 1;
    if (!enabled) {
      pager = byId('legacy-pager');
      if (pager) {
        addClass(pager, 'is-hidden');
      }
      return;
    }
    if (pageCount <= 1 || totalItems <= 0) {
      pager = byId('legacy-pager');
      if (pager) {
        addClass(pager, 'is-hidden');
      }
      return;
    }
    pager = ensureLegacyPager();
    if (!pager) {
      return;
    }
    prevButton = byId('legacy-pager-prev');
    nextButton = byId('legacy-pager-next');
    pageInfo = byId('legacy-pager-info');
    removeClass(pager, 'is-hidden');
    setText(pageInfo, '第 ' + page + ' / ' + pageCount + ' 页 · 共 ' + totalItems + ' 项');
    if (prevButton) {
      prevButton.disabled = page <= 1;
      prevButton.setAttribute('aria-disabled', page <= 1 ? 'true' : 'false');
    }
    if (nextButton) {
      nextButton.disabled = page >= pageCount;
      nextButton.setAttribute('aria-disabled', page >= pageCount ? 'true' : 'false');
    }
  }

  function scrollToFilePanelTop() {
    var panel = document.querySelector('.browser-panel') || byId('file-list');
    var targetTop;
    if (!panel) {
      return;
    }
    targetTop = panel.getBoundingClientRect().top +
      (window.pageYOffset || document.documentElement.scrollTop || 0) - 8;
    if (targetTop < 0) {
      targetTop = 0;
    }
    window.scrollTo(0, targetTop);
  }

  function legacyGoToPage(page) {
    var pageCount = state.legacyPageCount || 1;
    if (!legacyPagingEnabled()) {
      return;
    }
    page = Number(page);
    if (!page || page < 1) {
      page = 1;
    }
    if (page > pageCount) {
      page = pageCount;
    }
    if (page === state.legacyPage) {
      return;
    }
    state.legacyPage = page;
    renderCurrentList();
    scrollToFilePanelTop();
  }

  function downloadUrlFor(item) {
    return buildDownloadUrl(item.full, item.entry.sign);
  }

  var contextMenuNode = null;
  var contextMenuTarget = null;
  var suppressRowClickUntil = 0;

  function closeContextMenu() {
    if (contextMenuNode) {
      contextMenuNode.style.display = 'none';
    }
    contextMenuTarget = null;
  }

  function contextMenuUrl(item) {
    if (item.isDir) {
      return window.location.origin + window.location.pathname + '#' + encodePath(item.full);
    }
    return window.location.origin + window.location.pathname + '#/file' + encodePath(item.full);
  }

  function prepareSingleSelection(item) {
    state.selected = {};
    state.selected[selectionKey(item.entry.name)] = true;
    updateSelectionUI();
  }

  function showContextMenu(event, item) {
    var x = event.clientX || (event.touches && event.touches[0] ? event.touches[0].clientX : 20);
    var y = event.clientY || (event.touches && event.touches[0] ? event.touches[0].clientY : 20);
    var menu;
    var itemNode;
    var rect;
    closeContextMenu();
    if (!contextMenuNode) {
      contextMenuNode = el('div', 'ctx-menu');
      document.body.appendChild(contextMenuNode);
    }
    menu = contextMenuNode;
    clear(menu);
    contextMenuTarget = item;
    var add = function (label, icon, handler, hidden) {
      var button;
      if (hidden) return;
      button = el('button', 'ctx-item');
      button.type = 'button';
      button.appendChild(el('span', 'ctx-icon', icon));
      button.appendChild(el('span', 'ctx-label', label));
      on(button, 'click', function (event2) {
        preventDefault(event2);
        closeContextMenu();
        handler();
      });
      menu.appendChild(button);
    };
    add('下载', '⬇', function () {
      if (item.isDir) navigateFiles(item.full);
      else triggerDownload(downloadUrlFor(item));
    });
    add('复制链接', '🔗', function () {
      var url = contextMenuUrl(item);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { toast('链接已复制'); }, function () { window.prompt('复制链接', url); });
      } else {
        window.prompt('复制链接', url);
      }
    });
    if (canWrite(16)) {
      add('重命名', '✎', function () {
        prepareSingleSelection(item);
        openRename();
      });
    }
    if (canWrite(32)) {
      add('移动到…', '➜', function () {
        prepareSingleSelection(item);
        openMoveCopy('move');
      });
    }
    if (canWrite(64)) {
      add('复制到…', '⧉', function () {
        prepareSingleSelection(item);
        openMoveCopy('copy');
      });
    }
    if (canWrite(128)) {
      menu.appendChild(el('div', 'ctx-sep'));
      add('删除', '🗑', function () {
        prepareSingleSelection(item);
        openDelete();
      }, false);
      addClass(menu.querySelector('.ctx-item:last-child'), 'ctx-danger');
    }
    menu.style.display = 'block';
    menu.style.left = '0px';
    menu.style.top = '0px';
    rect = menu.getBoundingClientRect();
    if (x + rect.width > window.innerWidth - 8) x = window.innerWidth - rect.width - 8;
    if (y + rect.height > window.innerHeight - 8) y = window.innerHeight - rect.height - 8;
    menu.style.left = Math.max(8, x) + 'px';
    menu.style.top = Math.max(8, y) + 'px';
  }

  function contextItemFromRow(row) {
    var full = row && row.getAttribute ? row.getAttribute('data-full') : '';
    var items = currentItems();
    var i;
    if (!full) return null;
    for (i = 0; i < items.length; i++) {
      if (items[i].full === full) return items[i];
    }
    return null;
  }

  function bindContextMenu() {
    var list = byId('file-list');
    var timer = null;
    var longTarget = null;
    var startX = 0;
    var startY = 0;
    var longFired = false;
    if (!list || list.__oscContextBound) return;
    list.__oscContextBound = true;
    if (list.addEventListener) {
      list.addEventListener('scroll', closeContextMenu, true);
    }
    on(list, 'contextmenu', function (event) {
      var row = findAncestorByClass(eventTarget(event), 'file-row') ||
        findAncestorByClass(eventTarget(event), 'grid-card');
      var item = contextItemFromRow(row);
      if (!item) return;
      preventDefault(event);
      showContextMenu(event, item);
    });
    on(list, 'touchstart', function (event) {
      var row;
      if (!event.touches || event.touches.length !== 1 || state.selectMode) return;
      row = findAncestorByClass(eventTarget(event), 'file-row') ||
        findAncestorByClass(eventTarget(event), 'grid-card');
      if (!row) return;
      longTarget = row;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      longFired = false;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        var item = contextItemFromRow(longTarget);
        if (!item) return;
        longFired = true;
        suppressRowClickUntil = Date.now() + 900;
        showContextMenu({ clientX: startX, clientY: startY }, item);
      }, 520);
    });
    on(list, 'touchmove', function (event) {
      var touch;
      if (!timer || !event.touches || !event.touches.length) return;
      touch = event.touches[0];
      if (Math.abs(touch.clientX - startX) > 12 || Math.abs(touch.clientY - startY) > 12) {
        window.clearTimeout(timer);
        timer = null;
        longTarget = null;
      }
    });
    on(list, 'touchend', function () {
      if (timer) window.clearTimeout(timer);
      timer = null;
      longTarget = null;
      if (longFired) {
        setTimeout(function () { longFired = false; }, 0);
      }
    });
    on(document, 'mousedown', function (event) {
      if (contextMenuNode && contextMenuNode.style.display === 'block' &&
          !findAncestorByClass(eventTarget(event), 'ctx-menu')) {
        closeContextMenu();
      }
    });
    on(document, 'touchstart', function (event) {
      if (contextMenuNode && contextMenuNode.style.display === 'block' &&
          !findAncestorByClass(eventTarget(event), 'ctx-menu')) {
        closeContextMenu();
      }
    });
    on(window, 'scroll', function () { closeContextMenu(); }, true);
  }

  function handleEntryClick(event, item) {
    var node;
    var row;
    if (Date.now() < suppressRowClickUntil) {
      preventDefault(event);
      return;
    }
    if (event && (event.ctrlKey || event.metaKey || event.shiftKey)) {
      return;
    }
    preventDefault(event);
    if (state.selectMode) {
      toggleSelection(item.entry.name, !state.selected[selectionKey(item.entry.name)]);
      renderCurrentList();
      return;
    }
    if (item.isDir) {
      node = eventTarget(event);
      row = findAncestorByClass(node, 'file-row') || findAncestorByClass(node, 'grid-card');
      if (row && !window.__OSC_CSS_LEGACY__ && !prefersReducedMotion() &&
          !hasClass(document.documentElement, 'layout-tiny') &&
          !hasClass(row, 'is-leaving')) {
        addClass(row, 'is-leaving');
        window.setTimeout(function () {
          navigateFiles(item.full);
        }, 180);
        return;
      }
      navigateFiles(item.full);
    } else {
      navigateFile(item.full);
    }
  }

  function createListRow(item) {
    var row = el('div', 'file-row');
    var check = el('label', 'check-cell');
    var checkbox = el('input');
    var link = el('a', 'file-link');
    var iconInfo = item.isDir ? { kind: 'folder' } : iconFor(item.entry.name);
    var icon = createFileIcon(iconInfo, item.entry);
    var nameWrap = el('div', 'file-name-wrap');
    var name = el('span', 'file-name', item.entry.name);
    var meta = el('span', 'file-meta-mobile');
    var sizeText = item.isDir ? '文件夹' : formatSize(item.entry.size);
    var size = el('span', 'file-size', sizeText);
    var mod = el('span', 'file-mod', formatModified(item.entry.modified));
    var action = el('a', 'row-action', item.isDir ? '›' : '⬇');

    checkbox.type = 'checkbox';
    checkbox.checked = !!state.selected[selectionKey(item.entry.name)];
    checkbox.disabled = !!state.search;
    check.appendChild(checkbox);
    row.setAttribute('data-full', item.full);
    row.setAttribute('data-name', item.entry.name);
    on(checkbox, 'change', function () {
      toggleSelection(item.entry.name, checkbox.checked);
    });

    link.setAttribute('href', item.isDir ? '#' + encodePath(item.full) : downloadUrlFor(item));
    if (!item.isDir) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
    link.setAttribute('title', item.entry.name);
    on(link, 'click', function (event) {
      handleEntryClick(event, item);
    });

    name.setAttribute('title', item.entry.name);
    meta.appendChild(document.createTextNode(sizeText + ' · ' + formatModified(item.entry.modified)));
    nameWrap.appendChild(name);
    nameWrap.appendChild(meta);

    action.setAttribute('href', downloadUrlFor(item));
    if (!item.isDir) {
      action.setAttribute('target', '_blank');
      action.setAttribute('rel', 'noopener noreferrer');
    } else {
      action.setAttribute('href', '#' + encodePath(item.full));
    }
    on(action, 'click', function (event) {
      if (item.isDir) {
        preventDefault(event);
        navigateFiles(item.full);
      }
    });

    link.appendChild(icon);
    link.appendChild(nameWrap);
    link.appendChild(size);
    link.appendChild(mod);
    row.appendChild(check);
    row.appendChild(link);
    row.appendChild(action);
    return row;
  }

  function createGridCard(item) {
    var card = el('div', 'grid-card');
    var iconInfo = item.isDir ? { kind: 'folder' } : iconFor(item.entry.name);
    var gridIcon = createFileIcon(iconInfo, item.entry);
    addClass(gridIcon, 'grid-icon');
    var checkWrap = el('label', 'grid-check');
    var checkbox = el('input');
    var link = el('a', 'grid-inner');
    var action = el('a', 'grid-action', item.isDir ? '›' : '⬇');

    checkbox.type = 'checkbox';
    checkbox.checked = !!state.selected[selectionKey(item.entry.name)];
    checkbox.disabled = !!state.search;
    checkWrap.appendChild(checkbox);
    card.setAttribute('data-full', item.full);
    card.setAttribute('data-name', item.entry.name);
    on(checkbox, 'change', function () {
      toggleSelection(item.entry.name, checkbox.checked);
    });

    link.setAttribute('href', item.isDir ? '#' + encodePath(item.full) : downloadUrlFor(item));
    if (!item.isDir) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
    on(link, 'click', function (event) {
      handleEntryClick(event, item);
    });
    link.appendChild(gridIcon);
    link.appendChild(el('span', 'grid-name', item.entry.name));
    link.appendChild(el('span', 'grid-meta', (item.isDir ? '文件夹' : formatSize(item.entry.size)) + ' · ' + formatModified(item.entry.modified)));

    action.setAttribute('href', downloadUrlFor(item));
    if (!item.isDir) {
      action.setAttribute('target', '_blank');
      action.setAttribute('rel', 'noopener noreferrer');
    } else {
      action.setAttribute('href', '#' + encodePath(item.full));
    }
    on(action, 'click', function (event) {
      if (item.isDir) {
        preventDefault(event);
        navigateFiles(item.full);
      }
    });

    card.appendChild(checkWrap);
    card.appendChild(link);
    card.appendChild(action);
    return card;
  }

  function renderCurrentList() {
    var list = byId('file-list');
    var items = currentItems();
    var i;
    var fragment = document.createDocumentFragment();
    var grid = state.view === 'grid';
    var legacyPaging = legacyPagingEnabled();
    var pageSize = LEGACY_PAGE_SIZE;
    var pageCount = 1;
    var page = 1;
    var startIndex = 0;
    var pageItems = items;
    var countText;

    if (legacyPaging) {
      pageCount = Math.max(1, Math.ceil(items.length / pageSize));
      if (!state.legacyPage || state.legacyPage < 1) {
        state.legacyPage = 1;
      }
      if (state.legacyPage > pageCount) {
        state.legacyPage = pageCount;
      }
      page = state.legacyPage;
      startIndex = (page - 1) * pageSize;
      pageItems = items.slice(startIndex, startIndex + pageSize);
    }
    state.legacyPageCount = pageCount;
    state.legacyRenderedPage = page;

    clear(list);
    removeClass(list, 'file-grid');
    addClass(byId('list-head'), 'is-hidden');

    if (!items.length) {
      updateLegacyPager(legacyPaging, 1, 1, 0);
      if (state.search) {
        renderEmpty('🔍', '没有搜索结果', '换一个关键词，或返回当前目录继续浏览。');
      } else {
        renderEmpty('📂', '这个目录还是空的', '暂时没有可显示的文件或文件夹。');
      }
      setText(byId('item-count'), state.search ? '0 项结果' : '共 0 项');
      renderHeader();
      renderReadme();
      updateSelectionUI();
      return;
    }

    if (grid) {
      addClass(list, 'file-grid');
      for (i = 0; i < pageItems.length; i++) {
        fragment.appendChild(createGridCard(pageItems[i]));
      }
    } else {
      removeClass(byId('list-head'), 'is-hidden');
      for (i = 0; i < pageItems.length; i++) {
        fragment.appendChild(createListRow(pageItems[i]));
      }
    }
    list.appendChild(fragment);
    updateLegacyPager(legacyPaging, page, pageCount, items.length);
    countText = state.search ? (state.search.total + ' 项结果') : ('共 ' + state.entries.length + ' 项');
    setText(byId('item-count'), countText);
    renderHeader();
    renderReadme();
    updateSelectionUI();
  }

  function setToggleSymbol(id, text) {
    var icon = byId(id);
    var symbol;
    if (!icon) return;
    symbol = icon.querySelector('.md-symbol');
    if (!symbol) {
      icon.innerHTML = '';
      symbol = el('span', 'md-symbol');
      icon.appendChild(symbol);
    }
    setText(symbol, text);
  }

  function ensureInlineToggle(bodyId, onClick) {
    var body = byId(bodyId);
    var button;
    var symbol;
    if (!body) return;
    button = body.querySelector('.md-inline-toggle');
    if (!button) {
      button = el('button', 'md-inline-toggle');
      button.type = 'button';
      button.setAttribute('aria-label', '收起说明');
      symbol = el('span', 'md-symbol', '－');
      button.appendChild(symbol);
      on(button, 'click', onClick);
      body.insertBefore(button, body.firstChild);
    }
  }

  function toggleHeaderPanel() {
    state.headerCollapsed = !state.headerCollapsed;
    sessionSet(HEADER_STATE_KEY, state.headerCollapsed ? '1' : '0');
    renderHeader();
  }

  function setReadmeOpen(open, remember) {
    state.readmeOpen = open === true;
    if (remember) {
      sessionSet(README_STATE_KEY, state.readmeOpen ? '0' : '1');
    }
    if (state.readmeOpen) {
      removeClass(byId('readme-panel'), 'collapsed');
      setToggleSymbol('readme-toggle-icon', '－');
      byId('readme-toggle').setAttribute('aria-expanded', 'true');
    } else {
      addClass(byId('readme-panel'), 'collapsed');
      setToggleSymbol('readme-toggle-icon', '＋');
      byId('readme-toggle').setAttribute('aria-expanded', 'false');
    }
    ensureInlineToggle('readme-body', function () {
      setReadmeOpen(false, true);
    });
  }

  function renderHeader() {
    var panel = byId('header-panel');
    var body = byId('header-body');
    var toggle = byId('header-toggle');
    var icon = byId('header-toggle-icon');
    if (!state.header || !trimText(state.header)) {
      if (body) {
        body.innerHTML = '';
      }
      addClass(panel, 'is-hidden');
      return;
    }
    body.innerHTML = renderMarkdown(state.header);
    removeClass(panel, 'is-hidden');
    /* 展开时只显示说明内容，收起时只剩「站点说明」四个字 */
    if (state.headerCollapsed) {
      addClass(panel, 'collapsed');
    } else {
      removeClass(panel, 'collapsed');
    }
    if (toggle) {
      toggle.setAttribute('aria-expanded', state.headerCollapsed ? 'false' : 'true');
      toggle.setAttribute('title', state.headerCollapsed ? '展开站点说明' : '收起站点说明');
      toggle.setAttribute('aria-label', state.headerCollapsed ? '展开站点说明' : '收起站点说明');
    }
    if (icon) {
      setToggleSymbol('header-toggle-icon', state.headerCollapsed ? '＋' : '－');
    }
    if (toggle) {
      toggle.style.cssText = '';
    }
    ensureInlineToggle('header-body', toggleHeaderPanel);
    if (!sessionGet('osc_ann_pos')) {
      setAnnouncementDefaultPosition();
    }
  }

  function renderReadme() {
    var panel = byId('readme-panel');
    var body = byId('readme-body');
    if (!state.readme || !trimText(state.readme)) {
      if (body) {
        body.innerHTML = '';
      }
      addClass(panel, 'is-hidden');
      return;
    }
    body.innerHTML = renderMarkdown(state.readme);
    removeClass(panel, 'is-hidden');
    setReadmeOpen(state.readmeOpen);
  }

  function renderSimpleList() {
    var list = byId('file-list');
    var i;
    var entry;
    var isDir;
    var full;
    var row;
    var link;
    if (!list) {
      return;
    }
    clear(list);
    updateLegacyPager(false, 1, 1, 0);
    removeClass(list, 'file-grid');
    addClass(byId('list-head'), 'is-hidden');
    for (i = 0; i < state.entries.length; i++) {
      entry = state.entries[i];
      if (!entry || typeof entry.name !== 'string') {
        continue;
      }
      isDir = entry.is_dir === true || entry.is_dir === 'true';
      full = joinPath(state.path, entry.name);
      row = el('div', 'file-row');
      link = el('a', 'file-link');
      link.href = isDir ? '#' + encodePath(full) : buildDownloadUrl(full, entry.sign);
      if (!isDir) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      } else {
        (function (target) {
          on(link, 'click', function (event) {
            preventDefault(event);
            navigateFiles(target);
          });
        })(full);
      }
      link.appendChild(el('span', 'file-name', entry.name));
      link.appendChild(el('span', 'file-size', isDir ? '文件夹' : formatSize(entry.size)));
      row.appendChild(link);
      list.appendChild(row);
    }
    setText(byId('item-count'), '共 ' + state.entries.length + ' 项');
    renderHeader();
    renderReadme();
  }

  function renderCrumbs() {
    var container = byId('crumbs');
    var parts = pathParts(state.path);
    var root = el('button', 'crumb' + (state.path === '/' ? ' current' : ''), isLegacyUI() ? '根目录' : '🏠 根目录');
    var i;
    var crumb;
    var separator;

    clear(container);
    root.setAttribute('type', 'button');
    if (state.path !== '/') {
      on(root, 'click', function () {
        navigateFiles('/');
      });
    }
    container.appendChild(root);

    for (i = 0; i < parts.length; i++) {
      if (i === 0) {
        container.appendChild(el('span', 'crumb-sep', '/'));
      }
      if (i === parts.length - 1) {
        crumb = el('span', 'crumb current', parts[i].name);
        crumb.setAttribute('title', parts[i].name);
        container.appendChild(crumb);
      } else {
        crumb = el('button', 'crumb', parts[i].name);
        crumb.setAttribute('type', 'button');
        crumb.setAttribute('title', parts[i].name);
        (function (target) {
          on(crumb, 'click', function () {
            navigateFiles(target);
          });
        })(parts[i].path);
        container.appendChild(crumb);
      }
      if (i < parts.length - 1) {
        separator = el('span', 'crumb-sep', '/');
        container.appendChild(separator);
      }
    }
    byId('back-btn').disabled = state.path === '/';
    try {
      container.scrollLeft = container.scrollWidth;
    } catch (error) {
      /* 忽略 */
    }
  }

  function parentPath(path) {
    var normalized = normalizePath(path);
    var index = normalized.lastIndexOf('/');
    if (index <= 0) return '/';
    return normalized.substr(0, index);
  }

  function copyShareLink(path) {
    var url = window.location.origin + window.location.pathname + '#/file' + encodePath(path);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        toast('链接已复制');
      }, function () {
        window.prompt('复制文件链接', url);
      });
      return;
    }
    window.prompt('复制文件链接', url);
  }

  function renderFilePage(path) {
    var normalized = normalizePath(path);
    var dir = parentPath(normalized);
    var name = lastSegment(normalized);
    var body = byId('file-page-body');
    var crumbs = byId('file-crumbs');
    var back = byId('file-back-btn');
    var copy = byId('file-copy-btn');
    var loading;
    if (state.filePagePath !== normalized) {
      window.__OSC_PDF_FORCE_IMAGE__ = false;
      window.__OSC_PDF_DEGRADED__ = false;
      PDFJS_UNAVAILABLE = false;
    }
    state.filePagePath = normalized;
    disposeInlinePreview();
    if (!body) return;
    loading = previewLoader('正在加载文件…');
    clear(body);
    body.appendChild(loading.node);
    if (crumbs) {
      clear(crumbs);
      crumbs.appendChild(el('span', 'crumb current', name || '文件'));
    }
    if (back) {
      back.onclick = function () { navigateFiles(dir); };
    }
    if (copy) {
      copy.onclick = function () { copyShareLink(normalized); };
    }
    requestJson('POST', '/api/fs/get', { path: normalized, password: '' }, state.token, function (result) {
      var data;
      if (!state.route || state.route.type !== 'file' || state.route.path !== normalized) return;
      loading.finish();
      if (!result.ok) {
        clear(body);
        body.appendChild(previewFailure('文件加载失败', result.message, buildDownloadUrl(normalized, '')));
        return;
      }
      data = result.data || {};
      if (!data.name) data.name = name;
      renderFilePageEntry(data, normalized, dir);
    });
  }

  function isMobilePreview() {
    return window.innerWidth <= 820;
  }

  function setMobileZoomLock(active) {
    if (active) addClass(document.body, 'mobile-zoom');
    else removeClass(document.body, 'mobile-zoom');
  }

  function fitInlinePreviewBox() {
    var host = byId('file-preview');
    if (!host) return;
    host.style.setProperty('height', 'auto', 'important');
    host.style.setProperty('min-height', '0px', 'important');
    host.style.setProperty('max-height', 'none', 'important');
    host.style.setProperty('overflow', 'visible', 'important');
  }

  function renderFilePageEntry(entry, full, dir) {
    var body = byId('file-page-body');
    var kind = previewKind(entry.name);
    var supported = previewKindSupported(kind);
    var card = el('div', 'file-page-card');
    var head = el('div', 'file-page-head');
    var icon = createFileIcon(iconFor(entry.name), entry);
    var info = el('div', 'file-page-info');
    var actions = el('div', 'file-page-actions');
    var download = el('a', 'btn btn-primary');
    var copyBtn = el('button', 'btn btn-ghost', '复制链接');
    var downloadUrl = buildDownloadUrl(full, entry.sign);
    if (!body) return;
    clear(body);
    head.appendChild(icon);
    info.appendChild(el('span', 'file-page-name', entry.name || lastSegment(full)));
    info.appendChild(el('span', 'file-page-meta',
      (entry.is_dir ? '文件夹' : formatSize(entry.size)) + ' · ' + formatModified(entry.modified)));
    head.appendChild(info);
    card.appendChild(head);
     download.href = downloadUrl;
     download.appendChild(document.createTextNode('下载'));
     on(download, 'click', function (event) {
       preventDefault(event);
       triggerDownload(downloadUrl);
     });
    actions.appendChild(download);
    copyBtn.type = 'button';
    copyBtn.onclick = function () { copyShareLink(full); };
    actions.appendChild(copyBtn);
    card.appendChild(actions);
    if (!supported) {
      card.appendChild(el('p', 'file-page-hint', '该类型暂不支持内嵌预览，请下载后查看。'));
    }
    body.appendChild(card);
    if (supported) {
      var previewHost = el('div', 'file-preview');
      var inlineRaw = downloadUrl;
      previewHost.id = 'file-preview';
      body.appendChild(previewHost);
      fitInlinePreviewBox();
      bindPreviewEvent(window, 'resize', fitInlinePreviewBox);
      previewState = { items: [{ entry: entry, full: full, dir: dir }], index: 0 };
      try {
        previewHost.appendChild(previewBody(
          entry,
          full,
          inlineRaw,
          downloadUrl,
          sameOriginUrl(entry.thumb_url || '')
        ));
      } catch (previewError) {
        clear(previewHost);
        previewHost.appendChild(previewFailure('预览加载失败', previewError.message || '未知错误', downloadUrl));
      }
      if (state.previewScrollRestore) {
        var restoreTop = state.previewScrollRestore;
        state.previewScrollRestore = 0;
        window.setTimeout(function () {
          var scrollBox = document.querySelector('#file-preview .preview-pdf-stage, #file-preview .preview-image-stage, #file-preview .preview-stage');
          if (scrollBox) scrollBox.scrollTop = restoreTop;
        }, 120);
      }
    }
  }

  function renderSearchPage(keyword, append) {
    var results = byId('search-results');
    var loadMore = byId('search-load-more');
    var summary = byId('search-page-summary');
    var page = append ? (state.searchPage || 1) + 1 : 1;
    var list = append ? (state.searchResults || []) : [];
    if (!results) return;
    if (append && state.searchLoading) return;
    state.searchKeyword = keyword;
    state.searchPage = page;
    state.searchLoading = true;
    if (!append) {
      clear(results);
      results.appendChild(el('div', 'search-state', '正在搜索…'));
    }
    if (loadMore) addClass(loadMore, 'is-hidden');
    setText(byId('search-page-title'), '搜索：' + keyword);
    setText(summary, '');
    requestJson('POST', '/api/fs/search', {
      parent: '/',
      keywords: keyword,
      scope: 0,
      page: page,
      per_page: 50,
      password: ''
    }, state.token, function (result) {
      var data;
      var content;
      var i;
      var entry;
      var parent;
      var full;
      var row;
      var isDir;
      state.searchLoading = false;
      if (!result.ok) {
        if (result.code === 404 || result.code === 501) {
          clear(results);
          results.appendChild(el('div', 'search-state search-state-error', '该站点未启用索引，无法搜索，请联系管理员'));
          setText(summary, '');
          return;
        }
        clear(results);
        results.appendChild(el('div', 'search-state search-state-error', result.message || '搜索失败，请稍后重试'));
        return;
      }
      data = result.data || {};
      content = isArray(data.content) ? data.content : [];
      state.searchResults = list.concat(content);
      state.searchTotal = Number(data.total || state.searchResults.length);
      if (!append) clear(results);
      for (i = 0; i < content.length; i++) {
        entry = content[i];
        if (!entry || !entry.name) continue;
        parent = entry.parent || '/';
        full = joinPath(parent, entry.name);
        isDir = entry.is_dir === true || entry.is_dir === 'true';
        row = el('button', 'search-result-row');
        row.type = 'button';
        row.appendChild(createFileIcon(iconFor(entry.name), entry));
        var textWrap = el('span', 'search-result-main');
        textWrap.appendChild(el('span', 'search-result-name', entry.name));
        textWrap.appendChild(el('span', 'search-result-path', parent));
        row.appendChild(textWrap);
        row.appendChild(el('span', 'search-result-size', isDir ? '文件夹' : formatSize(entry.size)));
        row.appendChild(el('span', 'search-result-mod', formatModified(entry.modified)));
        (function (target, directory) {
          on(row, 'click', function () {
            if (directory) navigateFiles(target);
            else navigateFile(target);
          });
        })(full, isDir);
        results.appendChild(row);
      }
      if (!content.length && !state.searchResults.length) {
        results.appendChild(el('div', 'search-state', '没有找到匹配的文件'));
      }
      setText(summary, '共 ' + state.searchTotal + ' 项，已显示 ' + state.searchResults.length + ' 项');
      if (loadMore) {
        if (content.length >= 50 && state.searchResults.length < state.searchTotal) {
          removeClass(loadMore, 'is-hidden');
        } else {
          addClass(loadMore, 'is-hidden');
        }
      }
    });
  }

  function bindLegacyDownloads() {
    if (window.__OSC_LEGACY_DOWNLOAD_BOUND__) return;
    window.__OSC_LEGACY_DOWNLOAD_BOUND__ = true;
    document.addEventListener('click', function (event) {
      var anchor = event ? event.target : null;
      var href;
      if (!isLegacyDownloadBrowser()) return;
      if (!event || event.defaultPrevented) return;
      while (anchor && anchor.tagName !== 'A') anchor = anchor.parentNode;
      if (!anchor) return;
      href = anchor.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#') return;
      if (anchor.hasAttribute('download') || /\/d\//.test(anchor.href)) {
        preventDefault(event);
        triggerDownload(anchor.href);
      }
    }, false);
  }

  function bindSearchUI() {
    var form = byId('topbar-search');
    var input = byId('global-search-input');
    var toggle = byId('topbar-search-toggle');
    var loadMore = byId('search-load-more');
    if (form && input) {
      on(form, 'submit', function (event) {
        preventDefault(event);
        var keyword = trimText(input.value);
        if (!keyword) return;
        navigateSearch(keyword);
      });
    }
    if (toggle) {
      toggle.onclick = function () {
        addClass(document.body, 'topbar-search-open');
        if (input) {
          input.value = '';
          input.focus();
        }
      };
    }
    if (loadMore) {
      on(loadMore, 'click', function () {
        if (state.route && state.route.type === 'search') {
          renderSearchPage(state.route.keyword, true);
        }
      });
    }
  }

  function loadList(path, refresh, guestRetry) {
    var normalized = normalizePath(path);
    var sentToken = state.token;
    var seq;

    state.path = normalized;
    state.listSeq = state.listSeq + 1;
    seq = state.listSeq;
    state.loading = true;
    state.loaded = false;
    state.selected = {};
    state.search = null;
    state.filter = '';
    state.legacyPage = 1;
    state.legacyPageCount = 1;
    state.legacyRenderedPage = 1;
    state.readme = '';
    state.header = '';
    byId('filter-input').value = '';
    hideSearchBanner();
    renderCrumbs();
    renderLoading();
    renderHeader();
    renderReadme();
    applyDocumentTitle();
    setText(byId('item-count'), '加载中…');

    requestJson('POST', '/api/fs/list', {
      path: normalized,
      password: '',
      page: 1,
      per_page: 0,
      refresh: refresh === true
    }, sentToken, function (result) {
      var data;
      var content;
      if (seq !== state.listSeq) {
        return;
      }
      state.loading = false;
      if (!result.ok) {
        if (result.code === 401 && sentToken && guestRetry !== true) {
          if (state.token) {
            handleSessionExpired();
          }
          loadList(normalized, false, true);
          return;
        }
        if (refresh === true && result.code === 403 && /Refresh without permission/i.test(result.message)) {
          loadList(normalized, false);
          return;
        }
        handleListError(result);
        return;
      }
      data = result.data || {};
      content = data.content;
      state.entries = isArray(content) ? content : [];
      state.readme = typeof data.readme === 'string' ? data.readme : '';
      state.header = typeof data.header === 'string' ? data.header : '';
      state.write = data.write === true;
      state.writeContent = typeof data.write_content_bypass === 'undefined'
        ? null
        : data.write_content_bypass === true;
      buildWriteActions();
      state.total = Number(data.total || state.entries.length);
      state.loaded = true;
      if (guestRetry !== true) {
        hideError();
      }
      try {
        renderCurrentList();
      } catch (renderError) {
        renderSimpleList();
        showError('列表已降级渲染：' + (renderError && renderError.message ? renderError.message : '未知错误'));
      }
    });
  }

  function handleListError(result) {
    var message = result && result.message ? result.message : '未知错误';
    var code = result && result.code ? result.code : 0;
    var displayMessage = message;
    if (code === 401) {
      displayMessage = '登录已过期，请重新登录。';
    } else if (code === 403) {
      displayMessage = '当前账号没有访问权限。';
    }
    state.entries = [];
    state.readme = '';
    state.header = '';
    state.write = false;
    state.writeContent = null;
    buildWriteActions();
    renderReadme();
    renderHeader();
    renderListError(displayMessage);
    setText(byId('item-count'), '');
    if (code === 401) {
      if (state.token) {
        forgetToken();
        updateAuthUI();
      }
      showAuthPrompt('登录已过期，请重新登录。');
    } else if (code === 403) {
      showAuthPrompt('当前账号没有访问权限。');
    } else {
      showError('加载目录失败（' + code + '）：' + message);
    }
    updateSelectionUI();
  }

  function hideSearchBanner() {
    addClass(byId('search-banner'), 'is-hidden');
  }

  function showSearchBanner(text) {
    setText(byId('search-summary'), text);
    removeClass(byId('search-banner'), 'is-hidden');
  }

  function refreshCurrent() {
    if (window.__OSC_BG === true) return;
    loadList(state.path, false);
  }

var PREVIEW_TEXT_LIMIT = 204800;
var previewState = null;
var previewBindings = [];

  function previewSurfaceVisible() {
    if (previewState && hasClass(byId('action-modal'), 'show')) return true;
    return !!(byId('file-preview') && state.route && state.route.type === 'file');
  }

  function probePdfCapability(force) {
    var start = window.performance && window.performance.now ? window.performance.now() : new Date().getTime();
    var es6Ok = false;
    var hasPromise = false;
    var ok;
    if (!force && window.__OSC_PDF_CAPABILITY__) return window.__OSC_PDF_CAPABILITY__;
    try {
      es6Ok = new Function('let f=(x)=>x; class A{}; return f(1)')() === 1;
    } catch (es6Error) {
      es6Ok = false;
    }
    try {
      hasPromise = typeof window['Pro' + 'mise'] === 'function';
    } catch (promiseError) {
      hasPromise = false;
    }
    ok = es6Ok && hasPromise;
    window.__OSC_PDF_CAPABILITY__ = {
      ok: ok,
      checks: { es6: es6Ok, promise: hasPromise },
      reason: ok ? '' : (!hasPromise ? 'missing:promise' : 'missing:es6'),
      ms: (window.performance && window.performance.now ? window.performance.now() : new Date().getTime()) - start
    };
    try {
      console.log('[pdf-capability]', window.__OSC_PDF_CAPABILITY__);
    } catch (capLogError) { /* 忽略 */ }
    return window.__OSC_PDF_CAPABILITY__;
  }

  function bindPreviewEvent(target, eventName, handler) {
    if (!target) return;
    on(target, eventName, handler);
    previewBindings.push({ target: target, event: eventName, handler: handler });
  }

  function clearPreviewBindings() {
    var i;
    var item;
    for (i = 0; i < previewBindings.length; i++) {
      item = previewBindings[i];
      try {
        if (item.target.removeEventListener) {
          item.target.removeEventListener(item.event, item.handler, false);
        }
      } catch (unbindError) { /* 老内核忽略 */ }
    }
    previewBindings.length = 0;
  }

  function requestTextLimited(url, token, limit, onDone) {
    var xhr = new XMLHttpRequest();
    var finished = false;
    function finish(result) {
      if (finished) return;
      finished = true;
      onDone(result);
    }
    try {
      xhr.open('GET', url, true);
      if (token) xhr.setRequestHeader('Authorization', token);
      xhr.setRequestHeader('Range', 'bytes=0-' + String(limit - 1));
    } catch (error) {
      finish({ ok: false, message: '无法读取文件：' + error.message });
      return;
    }
    xhr.onreadystatechange = function () {
      var text;
      if (xhr.readyState !== 4) return;
      if (xhr.status >= 200 && xhr.status < 300) {
        text = xhr.responseText || '';
        var total = null;
        var rangeMatch = /bytes\s+\d+-\d+\/(\d+)/.exec(xhr.getResponseHeader('Content-Range') || '');
        if (rangeMatch) {
          total = parseInt(rangeMatch[1], 10);
        }
        finish({
          ok: true,
          text: text.substr(0, limit),
          truncated: total !== null ? total > limit : (text.length > limit || xhr.status === 206)
        });
      } else if (xhr.status === 0) {
        finish({ ok: false, message: '网络连接失败。' });
      } else {
        finish({ ok: false, message: '读取文件失败（HTTP ' + xhr.status + '）。' });
      }
    };
    xhr.onerror = function () { finish({ ok: false, message: '网络连接失败。' }); };
    xhr.timeout = 60000;
    xhr.ontimeout = function () { finish({ ok: false, message: '读取文件超时。' }); };
    xhr.send(null);
  }

  function previewLoader(text) {
    var box = el('div', 'preview-loading');
    var label = el('div', 'preview-loading-text', text || '正在加载…');
    var track = el('div', 'preview-loading-track');
    var fill = el('div', 'preview-loading-fill indeterminate');
    var hint = el('div', 'preview-loading-hint', '');
    var timer;
    var done = false;
    track.appendChild(fill);
    box.appendChild(label);
    box.appendChild(track);
    box.appendChild(hint);
    timer = window.setTimeout(function () {
      if (!done) {
        setText(label, '仍在加载，请稍候…');
        setText(hint, '服务端已转换为 PDF 预览；排版可能与原文件略有差异。');
      }
    }, 8000);
    return {
      node: box,
      setText: function (text) {
        if (!done) {
          if (timer) {
            window.clearTimeout(timer);
            timer = null;
          }
          setText(label, text);
        }
      },
      setHint: function (text) {
        if (!done) setText(hint, text);
      },
      finish: function () {
        done = true;
        window.clearTimeout(timer);
        if (box.parentNode) box.parentNode.removeChild(box);
      },
      setPercent: function (percent) {
        var value = Math.max(0, Math.min(100, Math.round(percent)));
        removeClass(fill, 'indeterminate');
        fill.style.width = value + '%';
        setText(label, '正在缓冲 ' + value + '%');
        if (value >= 100) {
          done = true;
          window.clearTimeout(timer);
        }
      }
    };
  }

  function previewFailure(title, reason, downloadUrl) {
    var box = el('div', 'preview-failure');
    var icon = el('div', 'preview-failure-icon', '!');
    var download = el('a', 'btn btn-primary', '下载文件');
    download.href = downloadUrl;
    download.setAttribute('download', '');
    box.appendChild(icon);
    box.appendChild(el('h3', 'preview-failure-title', title || '该文件无法预览'));
    box.appendChild(el('p', 'preview-failure-reason', reason || '浏览器无法读取该文件，请下载后查看。'));
    box.appendChild(download);
    return box;
  }

  function androidMime(name) {
    var ext = String(name || '').split('.').pop().toLowerCase();
    if (ext === 'doc') return 'application/msword';
    if (ext === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (ext === 'rtf') return 'application/rtf';
    if (ext === 'odt') return 'application/vnd.oasis.opendocument.text';
    if (ext === 'xls') return 'application/vnd.ms-excel';
    if (ext === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (ext === 'ods') return 'application/vnd.oasis.opendocument.spreadsheet';
    if (ext === 'ppt') return 'application/vnd.ms-powerpoint';
    if (ext === 'pptx') return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    if (ext === 'odp') return 'application/vnd.oasis.opendocument.presentation';
    if (ext === 'html' || ext === 'htm') return 'text/html';
    if (ext === 'pdf') return 'application/pdf';
    return '*/*';
  }

  function androidOpenWithOther(full, name) {
    if (window.OSCAndroid && typeof window.OSCAndroid.openWithOtherApp === 'function') {
      window.OSCAndroid.openWithOtherApp(String(full || ''), androidMime(name));
      return true;
    }
    return false;
  }

  function androidPreviewFailure(title, reason, downloadUrl, full, name) {
    var box = previewFailure(title, reason, downloadUrl);
    if (window.OSCAndroid && typeof window.OSCAndroid.openWithOtherApp === 'function') {
      var open = el('button', 'btn btn-ghost', '用其他应用打开');
      open.type = 'button';
      on(open, 'click', function () {
        androidOpenWithOther(full, name);
      });
      box.appendChild(open);
    }
    return box;
  }

  function previewInfoRow(label, value) {
    var row = el('div', 'preview-info-row');
    row.appendChild(el('span', 'preview-info-label', label));
    row.appendChild(el('span', 'preview-info-value', value));
    return row;
  }

  function previewPager() {
    var pager = el('div', 'preview-pager');
    var prev = el('button', 'btn btn-ghost preview-prev', '‹ 上一个');
    var next = el('button', 'btn btn-ghost preview-next', '下一个 ›');
    var index = previewState ? previewState.index : 0;
    var total = previewState ? previewState.items.length : 1;
    prev.type = 'button';
    next.type = 'button';
    prev.disabled = !previewState || index <= 0;
    next.disabled = !previewState || index >= total - 1;
    on(prev, 'click', function () { stepPreview(-1); });
    on(next, 'click', function () { stepPreview(1); });
    pager.appendChild(prev);
    pager.appendChild(el('span', 'preview-count', String(index + 1) + ' / ' + String(total)));
    pager.appendChild(next);
    return pager;
  }

  function previewTier() {
    return 720;
  }

  function isPrivateHost(host) {
    var name = String(host || '').split(':')[0].toLowerCase();
    return name === 'localhost' || name === '127.0.0.1' || name === '0.0.0.0' ||
      name.indexOf('10.') === 0 || name.indexOf('192.168.') === 0 ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(name) || name.indexOf('.local') >= 0;
  }

  function officeViewerUrl(rawUrl) {
    var origin;
    if (!rawUrl || window.location.protocol !== 'https:') {
      return '';
    }
    if (isPrivateHost(window.location.hostname)) {
      return '';
    }
    origin = window.location.protocol + '//' + window.location.host;
    return 'https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent(origin + rawUrl);
  }

  function closePreviewModeMenu() {
    var old = byId('preview-mode-menu');
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function createPreviewModeSwitch(current, onPick) {
    var group = el('span', 'preview-mode-switch');
    var standard = el('button', 'preview-mode-seg' + (current === 'standard' ? ' is-active' : ''), '标准模式');
    var image = el('button', 'preview-mode-seg' + (current === 'image' ? ' is-active' : ''), '图片模式');
    standard.type = 'button';
    image.type = 'button';
    on(standard, 'click', function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
      if (current !== 'standard') onPick('standard');
    });
    on(image, 'click', function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
      if (current !== 'image') onPick('image');
    });
    group.appendChild(standard);
    group.appendChild(image);
    return group;
  }

  function bindPreviewModeMenuOutside() {
    if (window.__OSC_MODE_MENU_OUTSIDE__) return;
    window.__OSC_MODE_MENU_OUTSIDE__ = true;
    document.addEventListener('click', function (event) {
      var menu = byId('preview-mode-menu');
      var target = event && event.target;
      if (!menu || !target) return;
      if (menu === target || menu.contains(target)) return;
      if (target.className && String(target.className).indexOf('preview-mode-label') !== -1) return;
      closePreviewModeMenu();
    }, false);
    window.addEventListener('scroll', closePreviewModeMenu, true);
    window.addEventListener('resize', closePreviewModeMenu, false);
  }

  function showPreviewModeMenu(anchor, current, onPick, imageOnly) {
    if (IS_ANDROID) return;
    var old = byId('preview-mode-menu');
    var menu;
    var standard;
    var image;
    try { console.log('[preview-mode] open', current, imageOnly); } catch (logError) { /* 忽略 */ }
    if (old && old.parentNode) old.parentNode.removeChild(old);
    bindPreviewModeMenuOutside();
    menu = el('div', 'preview-mode-menu');
    menu.id = 'preview-mode-menu';
    menu.__anchor = anchor;
    menu.style.position = 'fixed';
    menu.style.zIndex = '99999';
    if (!imageOnly) {
      standard = el('button', 'preview-mode-option' + (current === 'standard' ? ' is-active' : ''), '标准模式');
      standard.type = 'button';
      on(standard, 'click', function () { closePreviewModeMenu(); onPick('standard'); });
      menu.appendChild(standard);
    }
    image = el('button', 'preview-mode-option' + (current === 'image' ? ' is-active' : ''), '图片模式');
    image.type = 'button';
    on(image, 'click', function () { closePreviewModeMenu(); onPick('image'); });
    menu.appendChild(image);
    document.body.appendChild(menu);
    var rect = anchor.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(window.innerWidth - 132, rect.left)) + 'px';
    menu.style.top = Math.max(8, Math.min(window.innerHeight - 88, rect.bottom + 6)) + 'px';
  }

  function createImagePdfPreview(path, downloadUrl, startPage, loader) {
    try {
      window.__OSC_IMAGE_PREVIEW__ = { called: true, path: path, startPage: startPage };
      console.log('[image-preview] called', path, startPage);
    } catch (debugError) { /* 忽略 */ }
    if (byId('action-dialog')) addClass(byId('action-dialog'), 'is-image-preview');
    var box = el('div', 'preview-image-mode');
    var stage = el('div', 'preview-image-stage');
    var img = el('img', 'preview-image-page');
    if ('loading' in img) img.loading = 'lazy';
    var toolbar = el('div', 'preview-image-toolbar');
    var label = el('span', 'preview-mode-label', IS_ANDROID ? '服务端渲染' : '图片模式');
    var prev = el('button', 'btn btn-ghost', '‹');
    var next = el('button', 'btn btn-ghost', '›');
    var pageLabel = el('span', 'preview-image-count', '第 1 页');
    var current = Math.max(1, startPage || 1);
    var preload = null;
    var imageTimer = null;
    var imageZoom = Number(window.__OSC_PREVIEW_ZOOM__ || 1) || 1;
    var zoomPercent = el('span', 'preview-image-percent', Math.round(imageZoom * 100) + '%');
    var zoomOut = el('button', 'btn btn-ghost preview-image-zoom-out', '−');
    var zoomIn = el('button', 'btn btn-ghost preview-image-zoom-in', '＋');
    var zoomReset = el('button', 'btn btn-ghost preview-image-reset', '1:1');
    var zoomRange = el('input', 'preview-image-zoom-range');
    var imageFit = el('button', 'btn btn-ghost', '适应屏幕');
    var imageFitWidth = el('button', 'btn btn-ghost', '适应宽度');
    var imageRotate = el('button', 'btn btn-ghost', '旋转');
    var retryStandard = el('button', 'btn btn-ghost', '重试标准模式');
    var imageRotation = 0;
    var pinchStart = 0;
    var pinchBase = 1;
    var pinchAnchorX = 0;
    var pinchAnchorY = 0;
    var pinchContentX = 0;
    var pinchContentY = 0;
    var pinchScreenX = 0;
    var pinchScreenY = 0;
    var panStartX = 0;
    var panStartY = 0;
    var panStartScrollLeft = 0;
    var panStartScrollTop = 0;

    zoomRange.type = 'range';
    zoomRange.min = '0.5';
    zoomRange.max = '3';
    zoomRange.step = '0.1';
    zoomRange.value = String(imageZoom);

    var applyImageZoom = function (anchorX, anchorY) {
      var baseWidth;
      var nextWidth;
      var oldWidth;
      var oldHeight;
      var contentX;
      var contentY;
      if (!stage.clientWidth) return;
      oldWidth = img.getBoundingClientRect().width || stage.scrollWidth || 1;
      oldHeight = img.getBoundingClientRect().height || stage.scrollHeight || 1;
      if (typeof anchorX === 'number') {
        contentX = (stage.scrollLeft + anchorX) / Math.max(1, oldWidth);
        contentY = (stage.scrollTop + anchorY) / Math.max(1, oldHeight);
      }
      baseWidth = Math.max(120, stage.clientWidth - 2);
      nextWidth = Math.round(baseWidth * imageZoom);
      img.style.setProperty('width', nextWidth + 'px', 'important');
      img.style.setProperty('max-width', 'none', 'important');
      img.style.setProperty('height', 'auto', 'important');
      setText(zoomPercent, Math.round(imageZoom * 100) + '%');
      zoomRange.value = String(imageZoom);
      window.__OSC_PREVIEW_ZOOM__ = imageZoom;
      if (typeof contentX === 'number' && nextWidth > stage.clientWidth) {
        stage.scrollLeft = Math.max(0, contentX * nextWidth - anchorX);
        stage.scrollTop = Math.max(0, contentY * img.getBoundingClientRect().height - anchorY);
      }
      if (typeof updateImageStageHeight === 'function') updateImageStageHeight();
      if (isMobilePreview()) setMobileZoomLock(imageZoom > 1.01);
    };

    function pageUrl(page) {
      var width = (stage.clientWidth || 600) > 720 ? 1200 : 800;
      return '/api/preview/page?path=' + encodeURIComponent(path) + '&page=' + page + '&w=' + width;
    }

    function showFailure(url, status, detail) {
      if (imageTimer) { window.clearTimeout(imageTimer); imageTimer = null; }
      clear(stage);
      var why;
      if (!status) why = '服务端渲染请求失败：' + url;
      else if (status === 'image') why = '服务端返回的图片无法解码：' + url;
      else why = '服务端渲染失败：' + url + ' 返回 HTTP ' + status;
      if (detail) why += '\n' + detail;
      var failureBox = previewFailure('服务端渲染失败', why, downloadUrl);
      var retry = el('button', 'btn btn-ghost', '重试服务端渲染');
      retry.type = 'button';
      on(retry, 'click', function () { clear(stage); stage.appendChild(img); loadPage(current, true); });
      failureBox.appendChild(retry);
      stage.appendChild(failureBox);
    }

    function preloadPage(page) {
      if (LOW_MEMORY) return;
      preload = new Image();
      preload.src = pageUrl(page);
    }

    function loadPage(page, keepScroll) {
      var top = keepScroll ? stage.scrollTop : 0;
      current = Math.max(1, page);
      pageLabel.innerHTML = '第 ' + current + ' 页';
      prev.disabled = current <= 1;
      img.style.opacity = '0.35';
      if (imageTimer) window.clearTimeout(imageTimer);
      imageTimer = window.setTimeout(function () {
        if (img.getAttribute('src')) return;
        showFailure(pageUrl(current), 'timeout', '等待服务端出图超时。');
      }, 20000);
      img.onload = function () {
        if (imageTimer) { window.clearTimeout(imageTimer); imageTimer = null; }
        img.style.opacity = '1'; applyImageZoom(); stage.scrollTop = top;
        loader.finish(); preloadPage(current + 1);
      };
      img.onerror = function () { loader.finish(); showFailure(pageUrl(current), 'image', '服务端返回的不是有效图片。'); };
      var reqUrl = pageUrl(current);
      try { console.log('[server-render] load', current, reqUrl); window.__OSC_IMAGE_PREVIEW__.url = reqUrl; } catch (urlError) { }
      var req = new XMLHttpRequest();
      req.open('GET', reqUrl, true);
      if (state.token) req.setRequestHeader('Authorization', state.token);
      req.responseType = 'blob';
      req.timeout = 18000;
      req.onload = function () {
        if (req.status === 200 && req.response) {
          var objectUrl = URL.createObjectURL(req.response);
          img.onload = function () {
            if (imageTimer) { window.clearTimeout(imageTimer); imageTimer = null; }
            img.style.opacity = '1'; applyImageZoom(); stage.scrollTop = top;
            loader.finish();
            try { URL.revokeObjectURL(objectUrl); } catch (e) { }
            preloadPage(current + 1);
          };
          img.src = objectUrl;
        } else {
          loader.finish();
          var text = '';
          try { text = String(req.responseText || '').slice(0, 200); } catch (e) { }
          showFailure(reqUrl, req.status || 'network', text);
        }
      };
      req.onerror = function () { loader.finish(); showFailure(reqUrl, 'network', '网络错误或请求被中断。'); };
      req.ontimeout = function () { loader.finish(); showFailure(reqUrl, 'timeout', '服务端出图超时。'); };
      req.send();
    }

    prev.type = 'button';
    next.type = 'button';
    on(prev, 'click', function () { if (current > 1) loadPage(current - 1, true); });
    on(next, 'click', function () { loadPage(current + 1, false); });
    toolbar.appendChild(label);
    on(label, 'click', function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
      var opened = byId('preview-mode-menu');
      if (opened && opened.__anchor === label) {
        closePreviewModeMenu();
        return;
      }
      showPreviewModeMenu(label, 'image', function (mode) {
        if (mode === 'image') return;
        try { console.log('[office] mode switch -> standard'); } catch (officeSwitchError) { /* 忽略 */ }
        sessionSet(PDF_MODE_KEY, 'standard');
        window.__OSC_PDF_FORCE_IMAGE__ = false;
        sessionSet(PDF_PAGE_KEY, String(current));
        refreshPreviewSurface();
      }, PDFJS_UNAVAILABLE || !window.pdfjsLib);
    });
    toolbar.appendChild(prev);
    toolbar.appendChild(pageLabel);
    toolbar.appendChild(next);
    toolbar.appendChild(zoomOut);
    toolbar.appendChild(zoomPercent);
    toolbar.appendChild(zoomIn);
    toolbar.appendChild(zoomRange);
    toolbar.appendChild(zoomReset);
    toolbar.appendChild(imageFitWidth);
    toolbar.appendChild(imageFit);
    toolbar.appendChild(imageRotate);
    if (window.__OSC_PDF_DEGRADED__ === true) toolbar.appendChild(retryStandard);
    on(zoomOut, 'click', function () {
      imageZoom = Math.max(0.5, Math.round((imageZoom - 0.1) * 10) / 10);
      applyImageZoom();
    });
    on(zoomIn, 'click', function () {
      imageZoom = Math.min(3, Math.round((imageZoom + 0.1) * 10) / 10);
      applyImageZoom();
    });
    on(zoomReset, 'click', function () {
      imageZoom = 1;
      stage.scrollLeft = 0;
      stage.scrollTop = 0;
      applyImageZoom();
    });
    on(imageFit, 'click', function () {
      imageZoom = 1;
      stage.scrollLeft = 0;
      stage.scrollTop = 0;
      applyImageZoom();
    });
    on(imageFitWidth, 'click', function () {
      imageZoom = 1;
      stage.scrollLeft = 0;
      stage.scrollTop = 0;
      applyImageZoom();
    });
    on(imageRotate, 'click', function () {
      imageRotation = (imageRotation + 90) % 360;
      img.style.setProperty('transform', 'rotate(' + imageRotation + 'deg)', 'important');
      applyImageZoom();
    });
    on(retryStandard, 'click', function () {
      try { console.log('[pdf] retry standard mode'); } catch (retryLogError) { /* 忽略 */ }
      var retryCapability = probePdfCapability(true);
      PDFJS_UNAVAILABLE = false;
      if (retryCapability.ok) {
        window.__OSC_PDF_FORCE_IMAGE__ = false;
        sessionSet(PDF_MODE_KEY, 'standard');
      }
      refreshPreviewSurface();
    });
    on(zoomRange, 'input', function () {
      imageZoom = Math.max(0.5, Math.min(3, Number(zoomRange.value) || 1));
      applyImageZoom();
    });
    on(stage, 'touchstart', function (event) {
      if (event.touches && event.touches.length === 2) {
        pinchStart = Math.abs(event.touches[0].clientX - event.touches[1].clientX) +
          Math.abs(event.touches[0].clientY - event.touches[1].clientY);
        pinchBase = imageZoom;
        stage.style.setProperty('height', Math.max(200, window.innerHeight - stage.getBoundingClientRect().top - 16) + 'px', 'important');
        stage.style.setProperty('overflow-y', 'auto', 'important');
        stage.style.setProperty('overflow-x', 'auto', 'important');
        setMobileZoomLock(true);
        pinchAnchorX = (event.touches[0].clientX + event.touches[1].clientX) / 2 - stage.getBoundingClientRect().left;
        pinchAnchorY = (event.touches[0].clientY + event.touches[1].clientY) / 2 - stage.getBoundingClientRect().top;
        pinchScreenX = pinchAnchorX;
        pinchScreenY = pinchAnchorY;
        var oldW = img.getBoundingClientRect().width || 1;
        var oldH = img.getBoundingClientRect().height || 1;
        pinchContentX = (stage.scrollLeft + pinchAnchorX) / oldW;
        pinchContentY = (stage.scrollTop + pinchAnchorY) / oldH;
      } else if (event.touches && event.touches.length === 1 && imageZoom > 1.01) {
        panStartX = event.touches[0].clientX;
        panStartY = event.touches[0].clientY;
        panStartScrollLeft = stage.scrollLeft;
        panStartScrollTop = stage.scrollTop;
      }
    });
    on(stage, 'touchmove', function (event) {
      var distance;
      if (event.touches && event.touches.length === 2 && pinchStart > 0) {
        distance = Math.abs(event.touches[0].clientX - event.touches[1].clientX) +
          Math.abs(event.touches[0].clientY - event.touches[1].clientY);
        imageZoom = Math.max(0.5, Math.min(3, pinchBase * distance / pinchStart));
        img.style.webkitTransformOrigin = pinchAnchorX + 'px ' + pinchAnchorY + 'px';
        img.style.transformOrigin = pinchAnchorX + 'px ' + pinchAnchorY + 'px';
        img.style.webkitTransform = 'scale(' + (imageZoom / pinchBase) + ')';
        img.style.transform = 'scale(' + (imageZoom / pinchBase) + ')';
        if (event.preventDefault) event.preventDefault();
      }
    });
    on(stage, 'touchend', function () {
      if (pinchStart > 0) {
        var finalWidth;
        var finalHeight;
        var baseWidth = Math.max(120, stage.clientWidth - 2);
        finalWidth = Math.round(baseWidth * imageZoom);
        img.style.setProperty('width', finalWidth + 'px', 'important');
        img.style.setProperty('max-width', 'none', 'important');
        img.style.setProperty('height', 'auto', 'important');
        finalHeight = img.naturalWidth ? finalWidth * img.naturalHeight / img.naturalWidth : finalWidth;
        stage.scrollLeft = pinchContentX * finalWidth - pinchScreenX;
        stage.scrollTop = pinchContentY * finalHeight - pinchScreenY;
        stage.scrollLeft = Math.max(0, Math.min(stage.scrollWidth - stage.clientWidth, stage.scrollLeft));
        stage.scrollTop = Math.max(0, Math.min(stage.scrollHeight - stage.clientHeight, stage.scrollTop));
        img.style.webkitTransform = '';
        img.style.transform = '';
        setText(zoomPercent, Math.round(imageZoom * 100) + '%');
        zoomRange.value = String(imageZoom);
        window.__OSC_PREVIEW_ZOOM__ = imageZoom;
        if (imageZoom <= 1.01) {
          updateImageStageHeight();
          setMobileZoomLock(false);
        }
      }
      pinchStart = 0;
    });
    on(stage, 'wheel', function (event) {
      if (!event.ctrlKey && !event.metaKey) return;
      if (event.preventDefault) event.preventDefault();
      imageZoom = Math.max(0.5, Math.min(3, imageZoom + (event.deltaY < 0 ? 0.1 : -0.1)));
      applyImageZoom(event.clientX - stage.getBoundingClientRect().left, event.clientY - stage.getBoundingClientRect().top);
    });
    stage.appendChild(img);
    box.appendChild(toolbar);
    if (window.__OSC_PDF_CAPABILITY__ && !window.__OSC_PDF_CAPABILITY__.ok) {
      box.appendChild(el('div', 'preview-capability-hint', '当前浏览器不支持标准渲染，已切换图片模式'));
    }
    box.appendChild(stage);
    window.setTimeout(function () { loadPage(current, false); }, 0);
    return box;
  }

    function mountPdfBlob(source, wrap, loader, downloadUrl) {
    if (byId('action-dialog')) removeClass(byId('action-dialog'), 'is-image-preview');
    var stage = el('div', 'preview-pdf-stage');
    var canvas = el('canvas', 'preview-pdf-canvas');
    var toolbar = el('div', 'preview-pdf-toolbar');
    var prev = el('button', 'btn btn-ghost', '上一页');
    var next = el('button', 'btn btn-ghost', '下一页');
    var pageInput = el('input', 'preview-pdf-page');
    var pageTotal = el('span', 'preview-pdf-total', '共 0 页');
    var fitButton = el('button', 'btn btn-primary', '适应宽度');
    var originalButton = el('button', 'btn btn-ghost', '适应屏幕');
    var zoomOut = el('button', 'btn btn-ghost', '−');
    var zoomIn = el('button', 'btn btn-ghost', '＋');
    var rotateButton = el('button', 'btn btn-ghost', '旋转');
    var zoomPercent = el('span', 'preview-pdf-percent', '100%');
    var zoomRange = el('input', 'preview-pdf-zoom-range');
    var pageLabel = el('span', 'preview-pdf-label', '第');
    var pageSuffix = el('span', 'preview-pdf-label', '页');
    var moreButton = el('button', 'btn btn-ghost preview-pdf-more', '⋯');
    var extra = el('div', 'preview-pdf-extra');
    var doc = null;
    var current = parseInt(sessionGet(PDF_PAGE_KEY) || '1', 10) || 1;
    var mode = 'fit';
    var zoomScale = 1;
    var rotation = 0;
    var pendingZoomCenter = null;
    var zoomRenderTimer = null;
    var rendering = false;
    var context = canvas.getContext ? canvas.getContext('2d') : null;
    var filePager = wrap.querySelector('.preview-pager');

    if (filePager) {
      filePager.style.display = 'none';
    }

    prev.type = 'button';
    next.type = 'button';
    prev.className = 'btn btn-ghost preview-pdf-prev';
    next.className = 'btn btn-ghost preview-pdf-next';
    fitButton.type = 'button';
    originalButton.type = 'button';
    zoomOut.type = 'button';
    zoomIn.type = 'button';
    rotateButton.type = 'button';
    zoomRange.type = 'range';
    zoomRange.min = '0.5';
    zoomRange.max = '5';
    zoomRange.step = '0.01';
    zoomRange.value = '1';
    zoomRange.setAttribute('aria-label', '缩放比例');
    pageInput.type = 'number';
    pageInput.min = '1';
    pageInput.value = '1';
    pageInput.setAttribute('aria-label', 'PDF 页码');
    setText(prev, '‹');
    setText(next, '›');
    moreButton.type = 'button';
    moreButton.setAttribute('aria-label', '缩放与旋转工具');
    var mountModeLabel = el('span', 'preview-mode-label', '标准模式');
    var mountFitWidth = el('button', 'btn btn-ghost', '适应宽度');
    var mountReset = el('button', 'btn btn-ghost', '1:1');
    mountFitWidth.type = 'button';
    on(mountFitWidth, 'click', function () {
      mode = 'fit';
      zoomScale = 1;
      renderPage();
    });
    mountReset.type = 'button';
    on(mountReset, 'click', function () {
      zoomScale = 1;
      setPdfZoom(1, stage.clientWidth / 2, stage.clientHeight / 2, true);
    });
    toolbar.appendChild(mountModeLabel);
    on(mountModeLabel, 'click', function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
      var opened = byId('preview-mode-menu');
      if (opened && opened.__anchor === mountModeLabel) {
        closePreviewModeMenu();
        return;
      }
      showPreviewModeMenu(mountModeLabel, 'standard', function (mode) {
        if (mode !== 'image') return;
        window.__OSC_PDF_FORCE_IMAGE__ = true;
        sessionSet(PDF_MODE_KEY, 'image');
        sessionSet(PDF_PAGE_KEY, String(current || 1));
        refreshPreviewSurface();
      }, false);
    });
    toolbar.appendChild(prev);
    toolbar.appendChild(pageInput);
    toolbar.appendChild(pageTotal);
    toolbar.appendChild(next);
    toolbar.appendChild(zoomOut);
    toolbar.appendChild(zoomPercent);
    toolbar.appendChild(zoomIn);
    toolbar.appendChild(zoomRange);
    toolbar.appendChild(mountFitWidth);
    toolbar.appendChild(originalButton);
    toolbar.appendChild(mountReset);
    toolbar.appendChild(rotateButton);
    stage.appendChild(canvas);
    wrap.appendChild(stage);
    wrap.appendChild(toolbar);
    toolbar.id = 'preview-pdf-toolbar';
    on(toolbar, 'click', function (event) {
      showPreviewPager();
      if (event && event.stopPropagation) event.stopPropagation();
    });
    on(moreButton, 'click', function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
      if (hasClass(extra, 'is-open')) removeClass(extra, 'is-open');
      else addClass(extra, 'is-open');
      showPreviewPager();
    });
    on(extra, 'click', function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
    });
    on(stage, 'scroll', showPreviewPager);
    on(stage, 'touchmove', showPreviewPager);

    var imageMode = false;
    function failToImage(reason) {
      var item = previewState && previewState.items ? previewState.items[previewState.index] : null;
      PDFJS_UNAVAILABLE = true;
      window.__OSC_PDF_DEGRADED__ = true;
      if (imageMode) return;
      imageMode = true;
      sessionSet(PDF_MODE_KEY, 'image');
      sessionSet(PDF_PAGE_KEY, String(current || 1));
      loader.finish();
      clear(wrap);
      wrap.appendChild(createImagePdfPreview(item ? item.full : downloadUrl, downloadUrl, current || 1, loader));
    }

    function fail(message) {
      failToImage(message || 'PDF 解析失败');
    }

    function updateToolbar() {
      var total = doc ? doc.numPages : 0;
      pageInput.value = String(current);
      pageInput.max = String(total || 1);
      pageTotal.innerHTML = ' / ' + String(total || 0) + ' 页';
      prev.disabled = !doc || current <= 1;
      next.disabled = !doc || current >= total;
    }

    function applyZoomScroll() {
      if (!pendingZoomCenter) return;
      stage.scrollLeft = pendingZoomCenter.rx * canvas.clientWidth - pendingZoomCenter.x;
      stage.scrollTop = pendingZoomCenter.ry * canvas.clientHeight - pendingZoomCenter.y;
      pendingZoomCenter = null;
    }

    function scheduleZoomRender(immediate) {
      if (zoomRenderTimer) window.clearTimeout(zoomRenderTimer);
      if (immediate) {
        renderPage();
        return;
      }
      zoomRenderTimer = window.setTimeout(function () {
        zoomRenderTimer = null;
        renderPage();
      }, 90);
    }

    var setPdfZoom = function (value, cx, cy, immediate) {
      var width = canvas.clientWidth || 1;
      var height = canvas.clientHeight || 1;
      value = Math.max(0.5, Math.min(5, value));
      if (typeof cx !== 'number') cx = stage.clientWidth / 2;
      if (typeof cy !== 'number') cy = stage.clientHeight / 2;
      pendingZoomCenter = {
        x: cx,
        y: cy,
        rx: (stage.scrollLeft + cx) / width,
        ry: (stage.scrollTop + cy) / height
      };
      zoomScale = value;
      zoomPercent.innerHTML = Math.round(zoomScale * 100) + '%';
      zoomRange.value = String(zoomScale);
      showPreviewPager();
      scheduleZoomRender(immediate === true);
    };

    function renderPage() {
      var requested = current;
      var seq;
      var startTime;
      var stageTimer = null;
      var renderTimer = null;
      var quickDone = false;
      var lowEnd = (function () {
        var ua = navigator.userAgent || '';
        var androidMatch = /Android\s+([\d.]+)/.exec(ua);
        var chromeMatch = /Chrome\/(\d+)/.exec(ua);
        var androidMajor = androidMatch ? parseFloat(androidMatch[1]) : 0;
        var chromeMajor = chromeMatch ? parseInt(chromeMatch[1], 10) : 0;
        return (androidMajor >= 5 && androidMajor < 6) || (chromeMajor > 0 && chromeMajor < 45);
      })();
      if (!doc || rendering || !context) return;
      rendering = true;
      seq = (window.__OSC_PDF_RENDER_SEQ__ || 0) + 1;
      window.__OSC_PDF_RENDER_SEQ__ = seq;
      startTime = new Date().getTime();

      function schedule(fn, delay) {
        if (window.requestAnimationFrame && !delay) {
          window.requestAnimationFrame(fn);
          return;
        }
        window.setTimeout(fn, delay || 0);
      }

      function clearTimers() {
        if (stageTimer) {
          window.clearInterval(stageTimer);
          stageTimer = null;
        }
        if (renderTimer) {
          window.clearTimeout(renderTimer);
          renderTimer = null;
        }
      }

      function stageText() {
        var elapsed = Math.floor((new Date().getTime() - startTime) / 1000);
        loader.setText('正在渲染第 ' + requested + ' 页…' + (elapsed > 0 ? ' ' + elapsed + ' 秒' : ''));
        loader.setHint('文档已转换完成，正在绘制页面…');
      }

      function pageFail(message) {
        if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
        clearTimers();
        rendering = false;
        failToImage(message || '页面绘制失败');
      }

      stageText();
      stageTimer = window.setInterval(stageText, 1000);
      renderTimer = window.setTimeout(function () {
        if (quickDone || window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
        clearTimers();
        pageFail('渲染超时（20 秒）：请下载查看。');
      }, 20000);

      doc.getPage(requested).then(function (page) {
        var base;
        var dpr;
        var target;
        var cssWidth;
        var cssScale;
        var cssHeight;
        var finalCanvasWidth;
        var finalCanvasHeight;
        var quickWidth;
        var finalViewport;
        var quickViewport;
        var fullscreen;

        if (window.__OSC_PDF_RENDER_SEQ__ !== seq || !previewState || !previewSurfaceVisible()) {
          clearTimers();
          rendering = false;
          return;
        }
        base = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
        stage.style.setProperty('width', '100%', 'important');
        stage.style.setProperty('max-width', 'none', 'important');
        fullscreen = hasClass(byId('action-dialog'), 'is-preview-fullscreen');
        dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
        target = Math.min(1600, Math.max(180, (stage.clientWidth || 320) - (fullscreen ? 0 : 16)));
        if (lowEnd) {
          dpr = 1;
          target = Math.min(900, target);
        }
        if (mode === 'fit') {
          if (fullscreen && window.innerWidth <= window.innerHeight) {
            cssScale = Math.max(0.2, stage.clientHeight / base.height) * zoomScale;
            cssWidth = base.width * cssScale;
          } else {
            cssWidth = target * zoomScale;
            cssScale = cssWidth / base.width;
          }
          removeClass(stage, 'is-original');
        } else if (mode === 'width') {
          cssWidth = target * zoomScale;
          cssScale = cssWidth / base.width;
          removeClass(stage, 'is-original');
        } else {
          cssWidth = base.width * zoomScale;
          cssScale = zoomScale;
          addClass(stage, 'is-original');
        }
        cssHeight = base.height * cssScale;
        finalCanvasWidth = Math.max(1, Math.ceil(cssWidth * dpr));
        finalCanvasHeight = Math.max(1, Math.ceil(cssHeight * dpr));
        finalViewport = page.getViewport({ scale: cssScale * dpr, rotation: (page.rotate + rotation) % 360 });
        quickWidth = Math.max(1, Math.min(finalCanvasWidth, 600));
        canvas.style.width = Math.ceil(cssWidth) + 'px';
        canvas.style.height = Math.ceil(cssHeight) + 'px';
        stage.style.setProperty('height', Math.ceil(cssHeight) + 4 + 'px', 'important');
        stage.style.setProperty('max-height', 'none', 'important');
        stage.style.setProperty('min-height', '0', 'important');
        canvas.style.display = 'none';
        quickViewport = page.getViewport({
          scale: cssScale * (quickWidth / Math.max(1, cssWidth)),
          rotation: (page.rotate + rotation) % 360
        });

        schedule(function () {
          if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
          canvas.width = Math.ceil(quickViewport.width);
          canvas.height = Math.ceil(quickViewport.height);
          page.render({ canvasContext: context, viewport: quickViewport }).promise.then(function () {
            if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
            quickDone = true;
            clearTimers();
            loader.finish();
            canvas.style.display = 'block';
            applyZoomScroll();
            removeClass(canvas, 'is-page-in');
            canvas.offsetWidth;
            addClass(canvas, 'is-page-in');
            updateToolbar();
            rendering = false;
            if (finalCanvasWidth <= quickWidth + 8) return;
            schedule(function () {
              var hiCanvas;
              var hiContext;
              if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
              hiCanvas = document.createElement('canvas');
              hiCanvas.width = finalCanvasWidth;
              hiCanvas.height = finalCanvasHeight;
              hiContext = hiCanvas.getContext ? hiCanvas.getContext('2d') : null;
              if (!hiContext) return;
              page.render({ canvasContext: hiContext, viewport: finalViewport }).promise.then(function () {
                if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
                canvas.width = finalCanvasWidth;
                canvas.height = finalCanvasHeight;
                context.drawImage(hiCanvas, 0, 0);
                applyZoomScroll();
                updateToolbar();
              }, function () { /* 保留快速首图 */ });
            }, 40);
          }, function () {
            pageFail('页面绘制失败。');
          });
        }, 0);
      }, function () {
        pageFail('无法读取 PDF 页面。');
      });
    }

    function goto(number) {
      var total = doc ? doc.numPages : 1;
      number = parseInt(number, 10);
      if (isNaN(number)) number = 1;
      if (number < 1) number = 1;
      if (number > total) number = total;
      current = number;
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
      updateToolbar();
      showPreviewPager();
      renderPage();
    }

    on(prev, 'click', function () { goto(current - 1); });
    on(next, 'click', function () { goto(current + 1); });
    on(pageInput, 'change', function () { goto(pageInput.value); });
    on(pageInput, 'keydown', function (event) {
      if (event && event.keyCode === 13) {
        if (event.preventDefault) event.preventDefault();
        goto(pageInput.value);
      }
    });
    on(zoomOut, 'click', function () { setPdfZoom(zoomScale - 0.1); });
    on(zoomIn, 'click', function () { setPdfZoom(zoomScale + 0.1); });
    on(zoomRange, 'input', function () {
      setPdfZoom(parseFloat(zoomRange.value, 10));
    });
    on(stage, 'wheel', function (event) {
      var rect;
      var cx;
      var cy;
      if (!event.ctrlKey && !event.metaKey) return;
      if (event.preventDefault) event.preventDefault();
      rect = stage.getBoundingClientRect();
      cx = event.clientX - rect.left;
      cy = event.clientY - rect.top;
      setPdfZoom(zoomScale * Math.exp(-event.deltaY * 0.002), cx, cy);
    });
    on(rotateButton, 'click', function () {
      if (hasClass(byId('action-dialog'), 'is-preview-fullscreen')) {
        togglePreviewScreenRotation();
        return;
      }
      rotation = (rotation + 90) % 360;
      showPreviewPager();
      renderPage();
    });
    on(document, 'osc-preview-orientation', function () {
      rotation = (rotation + 90) % 360;
      renderPage();
    });
    on(document, 'osc-preview-fill', function () {
      mode = 'fit';
      zoomScale = 1;
      pendingZoomCenter = null;
      zoomPercent.innerHTML = '100%';
      zoomRange.value = '1';
      fitButton.className = 'btn btn-primary';
      originalButton.className = 'btn btn-ghost';
      renderPage();
    });
    on(fitButton, 'click', function () {
      mode = 'width';
      zoomScale = 1;
      pendingZoomCenter = null;
      zoomPercent.innerHTML = '100%';
      zoomRange.value = '1';
      fitButton.className = 'btn btn-primary';
      originalButton.className = 'btn btn-ghost';
      showPreviewPager();
      renderPage();
    });
    on(originalButton, 'click', function () {
      mode = 'fit';
      zoomScale = 1;
      pendingZoomCenter = null;
      zoomPercent.innerHTML = '100%';
      zoomRange.value = '1';
      fitButton.className = 'btn btn-ghost';
      originalButton.className = 'btn btn-primary';
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
      showPreviewPager();
      renderPage();
    });

    (function bindPdfTouch() {
      var touchStartX = 0;
      var touchStartY = 0;
      var pinchStart = 0;
      var pinchZoom = 1;
      var pinchCenterX = 0;
      var pinchCenterY = 0;
      var touchStartScrollLeft = 0;
      var touchStartScrollTop = 0;
      var touchDragging = false;
      var touchMoved = false;
      on(stage, 'touchstart', function (event) {
        var rect;
        if (event.touches && event.touches.length === 2) {
          pinchStart = Math.abs(event.touches[0].clientX - event.touches[1].clientX) +
            Math.abs(event.touches[0].clientY - event.touches[1].clientY);
          pinchZoom = zoomScale;
          rect = stage.getBoundingClientRect();
          pinchCenterX = ((event.touches[0].clientX + event.touches[1].clientX) / 2) - rect.left;
          pinchCenterY = ((event.touches[0].clientY + event.touches[1].clientY) / 2) - rect.top;
          canvas.style.transformOrigin = (stage.scrollLeft + pinchCenterX) + 'px ' +
            (stage.scrollTop + pinchCenterY) + 'px';
          return;
        }
        if (event.touches && event.touches.length === 1) {
          touchStartX = event.touches[0].clientX;
          touchStartY = event.touches[0].clientY;
          touchStartScrollLeft = stage.scrollLeft;
          touchStartScrollTop = stage.scrollTop;
          touchDragging = zoomScale > 1.01 || stage.scrollWidth - stage.clientWidth > 2;
          touchMoved = false;
        }
      });
      on(stage, 'touchmove', function (event) {
        var distance;
        var ratio;
        if (event.touches && event.touches.length === 2 && pinchStart > 0) {
          distance = Math.abs(event.touches[0].clientX - event.touches[1].clientX) +
            Math.abs(event.touches[0].clientY - event.touches[1].clientY);
          zoomScale = Math.max(0.5, Math.min(5, pinchZoom * distance / pinchStart));
          ratio = zoomScale / pinchZoom;
          canvas.style.transform = 'scale(' + ratio + ')';
          zoomPercent.innerHTML = Math.round(zoomScale * 100) + '%';
          zoomRange.value = String(zoomScale);
          showPreviewPager();
          if (event.preventDefault) event.preventDefault();
          return;
        }
        if (touchDragging && event.touches && event.touches.length === 1) {
          touchMoved = true;
          stage.scrollLeft = touchStartScrollLeft - (event.touches[0].clientX - touchStartX);
          stage.scrollTop = touchStartScrollTop - (event.touches[0].clientY - touchStartY);
          if (event.preventDefault) event.preventDefault();
        }
      });
      on(stage, 'touchend', function (event) {
        var touch;
        var dx;
        var dy;
        if (pinchStart > 0) {
          pinchStart = 0;
          canvas.style.transform = '';
          setPdfZoom(zoomScale, pinchCenterX, pinchCenterY, true);
          return;
        }
        if (touchDragging) {
          touchDragging = false;
          return;
        }
        if (!event.changedTouches || !event.changedTouches.length) return;
        touch = event.changedTouches[0];
        dx = touch.clientX - touchStartX;
        dy = touch.clientY - touchStartY;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
          if (zoomScale > 1.01 || stage.scrollWidth - stage.clientWidth > 2) {
            return;
          }
          goto(current + (dx < 0 ? 1 : -1));
        }
      });
      // 鼠标按住拖动平移
      var mouseDrag = null;
      on(stage, 'mousedown', function (event) {
        if (!event || event.button) return;
        if (!(zoomScale > 1.01 || stage.scrollWidth - stage.clientWidth > 2)) return;
        mouseDrag = {
          x: event.clientX,
          y: event.clientY,
          left: stage.scrollLeft,
          top: stage.scrollTop
        };
        if (event.preventDefault) event.preventDefault();
      });
      on(stage, 'mousemove', function (event) {
        if (!mouseDrag || !event) return;
        stage.scrollLeft = mouseDrag.left - (event.clientX - mouseDrag.x);
        stage.scrollTop = mouseDrag.top - (event.clientY - mouseDrag.y);
        if (event.preventDefault) event.preventDefault();
      });
      on(stage, 'mouseup', function () { mouseDrag = null; });
      on(stage, 'mouseleave', function () { mouseDrag = null; });
    })();

    if (!window.pdfjsLib || !context) {
      fail('当前内核未加载 PDF 渲染组件，请下载后查看。');
      return;
    }
    var orientationTimer = null;
    function fitForOrientation() {
      if (orientationTimer) window.clearTimeout(orientationTimer);
      orientationTimer = window.setTimeout(function () {
        orientationTimer = null;
        if (!doc) return;
        var landscape = window.innerWidth > window.innerHeight;
        mode = landscape ? 'width' : 'fit';
        zoomScale = 1;
        zoomPercent.innerHTML = '100%';
        zoomRange.value = '1';
        fitButton.className = landscape ? 'btn btn-primary' : 'btn btn-ghost';
        originalButton.className = landscape ? 'btn btn-ghost' : 'btn btn-primary';
        renderPage();
      }, 200);
    }
    bindPreviewEvent(window, 'resize', fitForOrientation);
    bindPreviewEvent(window, 'orientationchange', fitForOrientation);
    bindPreviewEvent(window, 'resize', function () {
      if (doc) renderPage();
    });
    if (window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl();
    } else {
      window.pdfjsLib.disableWorker = true;
      window.pdfjsLib.disableStream = true;
      window.pdfjsLib.workerSrc = '';
    }
    var pdfLoadTimer = window.setTimeout(function () {
      if (doc) return;
      loader.finish();
      fail('PDF 解析超时（10 秒），请下载查看。');
    }, 10000);
    var pdfTask = window.pdfjsLib.getDocument(
      typeof source === 'string'
        ? { url: source, disableWorker: true, disableStream: true }
        : { data: new Uint8Array(source), disableWorker: true, disableStream: true }
    );
    var pdfTaskPromise = pdfTask.promise || pdfTask;
    pdfTaskPromise.then(function (pdf) {
      if (pdfLoadTimer) {
        window.clearTimeout(pdfLoadTimer);
        pdfLoadTimer = null;
      }
      if (!previewState || !previewSurfaceVisible()) return;
      doc = pdf;
      current = 1;
      loader.setText('正在渲染第 1 页…');
      loader.setHint('文档共 ' + String(pdf.numPages || 0) + ' 页，正在绘制…');
      updateToolbar();
      renderPage();
    }, function (error) {
      if (pdfLoadTimer) {
        window.clearTimeout(pdfLoadTimer);
        pdfLoadTimer = null;
      }
      fail('PDF 解析失败：' + pdfFriendlyError(error && error.message ? error.message : '文件损坏或格式不支持'));
    });
  }

  var previewUiTimer = null;
  var previewPagerTimer = null;

  function clearPreviewPagerTimer() {
    if (previewPagerTimer) {
      window.clearTimeout(previewPagerTimer);
      previewPagerTimer = null;
    }
  }

  function hidePreviewPager() {
    var pager = byId('preview-pdf-toolbar');
    var extra = document.querySelector('.preview-pdf-extra');
    var dialog = byId('action-dialog');
    if (!dialog || !hasClass(dialog, 'is-preview-fullscreen')) {
      return;
    }
    clearPreviewPagerTimer();
    if (pager) removeClass(pager, 'is-visible');
    if (extra) removeClass(extra, 'is-open');
  }

  function syncPreviewExtraOrientation() {
    var extra = document.querySelector('.preview-pdf-extra');
    var dialog = byId('action-dialog');
    var width = viewportWidth();
    var height = viewportHeight();
    if (!extra || (width <= 240 && height <= 240)) {
      return;
    }
    if (byId('file-preview')) {
      removeClass(extra, 'is-open');
      return;
    }
    if (dialog && hasClass(dialog, 'is-preview-fullscreen')) {
      addClass(extra, 'is-open');
      return;
    }
    if (width > height) {
      addClass(extra, 'is-open');
    } else {
      removeClass(extra, 'is-open');
    }
  }

  function showPreviewPager() {
    var pager = byId('preview-pdf-toolbar');
    var dialog = byId('action-dialog');
    clearPreviewPagerTimer();
    if (!pager) return;
    addClass(pager, 'is-visible');
    if (dialog && hasClass(dialog, 'is-preview-fullscreen') &&
        !(document.querySelector('.preview-pdf-extra') && hasClass(document.querySelector('.preview-pdf-extra'), 'is-open'))) {
      previewPagerTimer = window.setTimeout(function () {
        removeClass(pager, 'is-visible');
      }, 1500);
    }
  }

  function clearPreviewUiTimer() {
    if (previewUiTimer) {
      window.clearTimeout(previewUiTimer);
      previewUiTimer = null;
    }
  }

  function showPreviewUi() {
    var dialog = byId('action-dialog');
    var pager = byId('preview-pdf-toolbar');
    var extra = document.querySelector('.preview-pdf-extra');
    if (!dialog) return;
    removeClass(dialog, 'fs-ui-hidden');
    addClass(dialog, 'fs-tools-visible');
    if (pager) addClass(pager, 'is-visible');
    clearPreviewUiTimer();
    if (hasClass(dialog, 'is-preview-fullscreen')) {
      previewUiTimer = window.setTimeout(function () {
        addClass(dialog, 'fs-ui-hidden');
        removeClass(dialog, 'fs-tools-visible');
        if (pager) removeClass(pager, 'is-visible');
      }, 1500);
    }
  }

  function setPreviewFullscreen(on) {
    var dialog = byId('action-dialog');
    var doc = document;
    if (!dialog) return;
    clearPreviewUiTimer();
    if (on) {
      addClass(dialog, 'is-preview-fullscreen');
      removeClass(dialog, 'is-screen-rotated');
      removeClass(dialog, 'fs-ui-hidden');
      addClass(dialog, 'fs-tools-visible');
      syncPreviewExtraOrientation();
      var pagerOnEnter = byId('preview-pdf-toolbar');
      if (pagerOnEnter) addClass(pagerOnEnter, 'is-visible');
      previewUiTimer = null;
      if (dialog.requestFullscreen) {
        try { dialog.requestFullscreen(); } catch (fullError) { /* 回退：CSS */ }
      } else if (dialog.webkitRequestFullscreen) {
        try { dialog.webkitRequestFullscreen(); } catch (webkitError) { /* 回退：CSS */ }
      }
      try {
        var fillEvent = document.createEvent('Event');
        fillEvent.initEvent('osc-preview-fill', true, true);
        document.dispatchEvent(fillEvent);
      } catch (fillError) { /* 忽略 */ }
    } else {
      removeClass(dialog, 'is-preview-fullscreen');
      removeClass(dialog, 'is-screen-rotated');
      if (window.screen && window.screen.orientation && window.screen.orientation.unlock) {
        try { window.screen.orientation.unlock(); } catch (unlockError) { /* 忽略 */ }
      }
      syncPreviewExtraOrientation();
      removeClass(dialog, 'fs-ui-hidden');
      removeClass(dialog, 'fs-tools-visible');
      if (doc.fullscreenElement && doc.exitFullscreen) {
        try { doc.exitFullscreen(); } catch (exitError) { /* 忽略 */ }
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        try { doc.webkitExitFullscreen(); } catch (webkitExitError) { /* 忽略 */ }
      }
    }
    updatePreviewFullscreenLabel();
    window.setTimeout(function () {
      try {
        var resizeEvent = document.createEvent('Event');
        resizeEvent.initEvent('resize', true, true);
        window.dispatchEvent(resizeEvent);
      } catch (resizeError) {
        /* 老内核忽略 */
      }
    }, 80);
  }

  function updatePreviewFullscreenLabel() {
    var button = byId('preview-full-btn');
    var dialog = byId('action-dialog');
    var active = hasClass(dialog, 'is-preview-fullscreen');
    if (button) {
      setText(button, active ? '退出全屏' : '全屏');
      button.setAttribute('aria-label', active ? '退出全屏' : '全屏预览');
    }
  }

  function togglePreviewFullscreen() {
    var dialog = byId('action-dialog');
    var active = hasClass(dialog, 'is-preview-fullscreen');
    setPreviewFullscreen(!active);
  }

  function previewFullscreenPage(delta) {
    var prev = document.querySelector('.preview-pdf-prev');
    var next = document.querySelector('.preview-pdf-next');
    if (prev && next) {
      (delta < 0 ? prev : next).click();
      return;
    }
    stepPreview(delta);
  }

  function togglePreviewScreenRotation() {
    var dialog = byId('action-dialog');
    var orientation;
    var target;
    if (!dialog || !hasClass(dialog, 'is-preview-fullscreen')) return;
    orientation = window.screen && window.screen.orientation;
    if (orientation && typeof orientation.lock === 'function') {
      target = String(orientation.type || '').indexOf('landscape') >= 0 ? 'portrait' : 'landscape';
      try {
        orientation.lock(target).catch(function () {
          addClass(dialog, 'is-screen-rotated');
        });
        return;
      } catch (orientationError) {
        /* 回退到容器旋转 */
      }
    }
    if (hasClass(dialog, 'is-screen-rotated')) {
      removeClass(dialog, 'is-screen-rotated');
    } else {
      addClass(dialog, 'is-screen-rotated');
    }
  }

  function rotatePreviewContent() {
    var event;
    try {
      event = document.createEvent('Event');
      event.initEvent('osc-preview-orientation', true, true);
      document.dispatchEvent(event);
    } catch (rotateError) {
      /* 忽略 */
    }
  }

  function archiveNodeEntry(node) {
    return {
      name: node.name,
      size: node.size,
      is_dir: node.is_dir,
      modified: node.modified,
      type: node.type || 0,
      sign: node.sign || ''
    };
  }

  function mountArchiveFilePreview(container, node, innerPath, rawUrl, loader) {
    var kind = iconFor(node.name).kind;
    var view = el('div', 'archive-file-preview');
    var head = el('div', 'archive-file-head');
    var title = el('span', 'archive-file-title', node.name);
    var download = el('a', 'btn btn-ghost', '下载该文件');
    var media;
    var pre;
    download.href = rawUrl;
    download.setAttribute('download', '');
    head.appendChild(title);
    head.appendChild(download);
    view.appendChild(head);
    container.appendChild(view);
    if (!rawUrl) {
      loader.finish();
      view.appendChild(previewFailure('包内文件无法读取', '接口未返回该文件的 raw_url。', ''));
      return view;
    }
    if (kind === 'image') {
      media = el('img', 'archive-file-image');
      media.src = rawUrl;
      media.onload = function () { loader.finish(); };
      media.onerror = function () {
        loader.finish();
        view.appendChild(previewFailure('图片无法预览', '图片加载失败。', rawUrl));
      };
      view.appendChild(media);
    } else if (kind === 'video') {
      media = el('video', 'archive-file-media');
      media.controls = true;
      media.preload = 'metadata';
      media.src = rawUrl;
      media.onloadeddata = function () { loader.finish(); };
      view.appendChild(media);
    } else if (kind === 'audio') {
      media = el('audio', 'archive-file-media');
      media.controls = true;
      media.preload = 'metadata';
      media.src = rawUrl;
      media.onloadeddata = function () { loader.finish(); };
      view.appendChild(media);
    } else if (kind === 'pdf') {
      ensurePdfJs(function (ok, detail) {
        if (!ok) {
          loader.finish();
          view.appendChild(previewFailure('PDF 预览不可用', detail || 'PDF.js 加载失败或超时，请下载查看。', rawUrl));
          return;
        }
        mountPdfBlob(rawUrl, view, loader, rawUrl);
      });
    } else if (kind === 'text' || kind === 'code') {
      pre = el('pre', 'preview-text', '正在读取文件…');
      view.appendChild(pre);
      requestTextLimited(rawUrl, state.token, PREVIEW_TEXT_LIMIT, function (result) {
        loader.finish();
        if (!result.ok) {
          pre.style.display = 'none';
          view.appendChild(previewFailure('文件无法预览', result.message, rawUrl));
          return;
        }
        if (/\.(md|markdown|mdown)$/i.test(node.name)) {
          pre.className = 'md-body preview-markdown';
          pre.innerHTML = renderMarkdown(result.text);
          highlightMarkdownBlocks(pre);
        } else {
          setText(pre, result.text);
        }
      });
    } else {
      loader.finish();
      view.appendChild(previewFailure('该文件类型暂不支持内嵌预览', '请下载该文件后查看。', rawUrl));
    }
    return view;
  }

  function renderArchivePreview(wrap, entry, full, downloadUrl, loader) {
    var root = el('div', 'archive-preview');
    var head = el('div', 'archive-head');
    var info = el('div', 'archive-info');
    var tree = el('div', 'archive-tree');
    var passBox = el('div', 'archive-pass is-hidden');
    var passInput = el('input', 'form-input archive-pass-input');
    var passButton = el('button', 'btn btn-primary', '解锁');
    var error = el('div', 'archive-error is-hidden');
    var archivePass = '';
    var meta = null;
    var loaded = {};
    var total = 0;
    var fileView = null;
    var loadingMeta = false;

    passInput.type = 'password';
    passInput.placeholder = '压缩包密码';
    passButton.type = 'button';
    passBox.appendChild(el('div', 'archive-pass-title', '该压缩包已加密'));
    passBox.appendChild(passInput);
    passBox.appendChild(passButton);
    root.appendChild(head);
    root.appendChild(passBox);
    root.appendChild(error);
    root.appendChild(tree);
    wrap.appendChild(root);
    loader.finish();

    function showError(message) {
      setText(error, message || '读取压缩包失败。');
      removeClass(error, 'is-hidden');
    }

    function hideError() {
      addClass(error, 'is-hidden');
    }

    function showPass(message) {
      removeClass(passBox, 'is-hidden');
      if (message) showError(message);
      passInput.value = '';
      try { passInput.focus(); } catch (focusError) { /* 忽略 */ }
    }

    function updateHead(data) {
      var extension = String(entry.name).split('.').pop().toUpperCase();
      var encrypted = !!(data && (data.encrypted === true || data.encrypted === 'true'));
      setText(info, extension + ' · ' + String(total) + ' 个条目，' + (encrypted ? '已加密' : '未加密'));
      if (encrypted) addClass(info, 'archive-encrypted');
    }

    function countNodes(nodes) {
      var count = 0;
      var i;
      for (i = 0; i < (nodes || []).length; i++) {
        count += 1;
        if (nodes[i].children && nodes[i].children.length) {
          count += countNodes(nodes[i].children);
        }
      }
      return count;
    }

    function archivePath(parent, name) {
      if (parent === '/' || parent === '') return '/' + name;
      return parent.replace(/\/+$/, '') + '/' + name;
    }

    function fileRaw(node, innerPath) {
      var raw = node.raw_url || node.rawUrl || '';
      var sign = '';
      var separator;
      if (raw) return sameOriginUrl(raw) || raw;
      raw = meta && (meta.raw_url || meta.rawUrl) ? (meta.raw_url || meta.rawUrl) : '';
      if (!raw) return '';
      raw = sameOriginUrl(raw) || raw;
      sign = meta && meta.sign ? String(meta.sign) : '';
      separator = raw.indexOf('?') >= 0 ? '&' : '?';
      return raw + separator +
        (sign ? 'sign=' + encodeURIComponent(sign) + '&' : '') +
        'inner=' + encodeURIComponent(innerPath) +
        '&pass=' + encodeURIComponent(archivePass);
    }

    function openArchiveFile(node, innerPath) {
      var raw = fileRaw(node, innerPath);
      var back;
      var loaderNode;
      if (fileView) {
        tree.style.display = 'block';
        if (fileView.parentNode) fileView.parentNode.removeChild(fileView);
        fileView = null;
      }
      tree.style.display = 'none';
      fileView = el('div', 'archive-file-view');
      back = el('button', 'btn btn-ghost archive-back', '返回压缩包');
      back.type = 'button';
      on(back, 'click', function () {
        if (fileView && fileView.parentNode) fileView.parentNode.removeChild(fileView);
        fileView = null;
        tree.style.display = 'block';
      });
      fileView.appendChild(back);
      loaderNode = previewLoader('正在读取包内文件…');
      fileView.appendChild(loaderNode.node);
      mountArchiveFilePreview(fileView, node, innerPath, raw, loaderNode);
      root.appendChild(fileView);
    }

    function renderNodes(container, nodes, parent) {
      var i;
      var node;
      var row;
      var name;
      var chevron;
      var children;
      for (i = 0; i < (nodes || []).length; i++) {
        node = nodes[i];
        row = el('div', 'archive-node' + (node.is_dir ? ' is-dir' : ''));
        chevron = el('span', 'archive-node-icon', node.is_dir ? '›' : '');
        name = el('span', 'archive-node-name', node.name);
        row.appendChild(chevron);
        row.appendChild(name);
        row.appendChild(el('span', 'archive-node-size', node.is_dir ? '' : formatSize(node.size)));
        container.appendChild(row);
        if (node.is_dir) {
          children = el('div', 'archive-children is-hidden');
          container.appendChild(children);
          (function (dirNode, dirChildren, dirPath) {
            on(row, 'click', function () {
              var nextPath = archivePath(dirPath, dirNode.name);
              if (!hasClass(dirChildren, 'is-hidden')) {
                addClass(dirChildren, 'is-hidden');
                return;
              }
              removeClass(dirChildren, 'is-hidden');
              if (loaded[nextPath]) return;
              loaded[nextPath] = true;
              dirChildren.appendChild(el('div', 'archive-loading', '加载中…'));
              requestJson('POST', '/api/fs/archive/list', {
                path: full,
                inner_path: nextPath,
                archive_pass: archivePass,
                page: 1,
                per_page: 500
              }, state.token, function (result) {
                clear(dirChildren);
                if (result.code === 202) {
                  showPass('密码错误，请重试');
                  return;
                }
                if (!result.ok) {
                  dirChildren.appendChild(previewFailure('目录读取失败', result.message, ''));
                  return;
                }
                renderNodes(dirChildren, result.data.content || [], nextPath);
              });
            });
          })(node, children, parent);
        } else {
          (function (fileNode, fileParent) {
            on(row, 'click', function () {
              openArchiveFile(fileNode, archivePath(fileParent, fileNode.name));
            });
          })(node, parent);
        }
      }
    }

    function loadMeta() {
      if (loadingMeta) return;
      loadingMeta = true;
      requestJson('POST', '/api/fs/archive/meta', {
        path: full,
        archive_pass: archivePass,
        password: '',
        refresh: false
      }, state.token, function (result) {
        loadingMeta = false;
        if (result.code === 202) {
          showPass(archivePass ? '密码错误，请重试' : '');
          return;
        }
        if (!result.ok) {
          showError('读取压缩包失败：' + result.message);
          return;
        }
        meta = result.data || {};
        if (meta.encrypted === true || meta.encrypted === 'true') {
          showPass(archivePass ? '密码错误，请重试' : '');
          return;
        }
        addClass(passBox, 'is-hidden');
        hideError();
        total = countNodes(meta.content);
        updateHead(meta);
        clear(tree);
        if (!meta.content || !meta.content.length) {
          tree.appendChild(el('div', 'archive-empty', '压缩包为空'));
          return;
        }
        renderNodes(tree, meta.content || [], '/');
      });
    }

    head.appendChild(el('span', 'archive-title', entry.name));
    info.appendChild(el('span', 'archive-format', '压缩格式'));
    head.appendChild(info);
    on(passButton, 'click', function () {
      archivePass = passInput.value;
      hideError();
      loadMeta();
    });
    on(passInput, 'keydown', function (event) {
      if (event && event.keyCode === 13) {
        archivePass = passInput.value;
        hideError();
        loadMeta();
      }
    });
    loadMeta();
    return root;
  }

  function previewBody(entry, full, rawUrl, downloadUrl, thumbUrl) {
    closePreviewModeMenu();
    var info = { kind: previewKind(entry.name) };
    var kind = info.kind;
    if (IS_ANDROID) {
      window.__OSC_PDF_FORCE_IMAGE__ = false;
      sessionSet(PDF_MODE_KEY, 'standard');
    }
    var isMediaPreview = kind === 'video' || kind === 'audio';
    if (byId('action-dialog')) {
      if (isMediaPreview) addClass(byId('action-dialog'), 'is-media-preview');
      else removeClass(byId('action-dialog'), 'is-media-preview');
    }
    var tier = previewTier();
    var wrap = el('div', 'preview-body');
    var stage = el('div', 'preview-stage');
    var topbar = el('div', 'preview-topbar');
    var actions = el('div', 'preview-actions');
    var bottom = el('div', 'preview-bottom');
    var openLink = el('a', 'btn btn-ghost', '新窗口打开');
    var downloadTop = el('a', 'btn btn-primary', '下载');
    var original = el('button', 'btn btn-ghost', '原始尺寸');
    var filename = el('span', 'preview-filename', entry.name);
    var fullButton = el('button', 'btn btn-ghost preview-full-btn', '全屏');
    var media;
    var frame;
    var markdown;
    var limited;
    var notice;
    var zoom = 1;
    var zoomLabel;
    var image;
    var imageOriginal = false;
    var imageTriedRaw = false;
    var filePagerNode = null;
    var officeUrl;
    var loader = previewLoader('正在加载预览…');

    original.type = 'button';
    fullButton.type = 'button';
    fullButton.id = 'preview-full-btn';
    on(fullButton, 'click', function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
      togglePreviewFullscreen();
    });
    downloadTop.href = downloadUrl;
    downloadTop.setAttribute('download', '');
    topbar.appendChild(filename);
    topbar.appendChild(downloadTop);
    if (kind !== 'video' && kind !== 'audio') {
      topbar.appendChild(original);
      topbar.appendChild(fullButton);
    }
    wrap.appendChild(topbar);
    var fsControls = el('div', 'preview-fullscreen-controls');
    var fsExit = el('button', 'preview-fs-exit', '退出全屏');
    fsExit.type = 'button';
    on(fsExit, 'click', function () { setPreviewFullscreen(false); });
    bindPreviewEvent(byId('action-dialog'), 'click', function (event) {
      var target = event ? event.target : null;
      var fullscreen = hasClass(byId('action-dialog'), 'is-preview-fullscreen');
      var extra = document.querySelector('.preview-pdf-extra');
      if (fullscreen) {
        if (extra) addClass(extra, 'is-open');
        showPreviewUi();
        showPreviewPager();
        return;
      }
      if (extra && hasClass(extra, 'is-open')) {
        removeClass(extra, 'is-open');
        return;
      }
      showPreviewUi();
      if (fullscreen) {
        showPreviewPager();
        return;
      }
      while (target) {
        if (target.id === 'preview-pdf-toolbar') return;
        target = target.parentNode;
      }
      hidePreviewPager();
    });
    bindPreviewEvent(byId('action-dialog'), 'touchstart', showPreviewUi);
    on(stage, 'wheel', function () { showPreviewPager(); });
    (function bindPreviewGestures() {
      var touchStartX = 0;
      var touchStartY = 0;
      var lastTapTime = 0;
      var lastTapX = 0;
      var lastTapY = 0;
      var dialog = byId('action-dialog');

      function inContent(target) {
        while (target) {
          if (target === stage) return true;
          if (target.className && String(target.className).indexOf('preview-pdf-stage') >= 0) return true;
          target = target.parentNode;
        }
        return false;
      }

      bindPreviewEvent(dialog, 'touchstart', function (event) {
        if (event.touches && event.touches.length === 1) {
          touchStartX = event.touches[0].clientX;
          touchStartY = event.touches[0].clientY;
        }
      });
      bindPreviewEvent(dialog, 'touchmove', function (event) {
        var dx;
        var dy;
        if (event.touches && event.touches.length > 1) {
          if (event.preventDefault) event.preventDefault();
          return;
        }
        if (!event.touches || !event.touches.length) return;
        dx = event.touches[0].clientX - touchStartX;
        dy = event.touches[0].clientY - touchStartY;
        if (Math.abs(dx) > Math.abs(dy) + 4) {
          if (event.preventDefault) event.preventDefault();
        } else if (hasClass(dialog, 'is-preview-fullscreen') && !inContent(event.target)) {
          if (event.preventDefault) event.preventDefault();
        }
      });
      bindPreviewEvent(dialog, 'touchend', function (event) {
        var touch;
        var now = (new Date()).getTime();
        var x;
        var y;
        if (event.touches && event.touches.length) return;
        if (!inContent(event.target)) return;
        touch = event.changedTouches && event.changedTouches[0];
        if (!touch) return;
        x = touch.clientX;
        y = touch.clientY;
        if (lastTapTime && now - lastTapTime < 300 &&
            Math.abs(x - lastTapX) < 30 && Math.abs(y - lastTapY) < 30) {
          if (event.preventDefault) event.preventDefault();
          lastTapTime = 0;
        } else {
          lastTapTime = now;
          lastTapX = x;
          lastTapY = y;
        }
      });
    })();
    fsControls.appendChild(fsExit);
    wrap.appendChild(fsControls);
    if (!isMediaPreview) {
      wrap.appendChild(loader.node);
    }
    if (kind !== 'video' && kind !== 'audio') {
      filePagerNode = previewPager();
      wrap.appendChild(filePagerNode);
    }

    if (IS_IE9 && (
      info.kind === 'pdf' || info.kind === 'doc' || info.kind === 'sheet' ||
      info.kind === 'slides' || info.kind === 'archive' || info.kind === 'html' ||
      /\.(html?|xhtml)$/i.test(entry.name || '')
    )) {
      wrap.appendChild(previewFailure('IE9 不支持该预览', '请下载文件后查看。', downloadUrl));
      return wrap;
    }

    if (byId('action-dialog')) removeClass(byId('action-dialog'), 'is-image-preview');
    if (info.kind === 'image' && byId('action-dialog')) {
      addClass(byId('action-dialog'), 'is-image-preview');
    }

    if (info.kind === 'image') {
      image = el('img', 'preview-image');
      image.alt = entry.name;
      if ('loading' in image) image.loading = 'lazy';
      image.src = thumbUrl || rawUrl;
      var imageClip = el('div', 'preview-image-clip');
      var imageBaseW = 0;
      var imageBaseH = 0;
      var imageDownsampled = false;
      var imageOrientation = 'portrait';
      image.onload = function () {
        var large = image.naturalWidth > 4000 || image.naturalHeight > 4000 ||
          LOW_MEMORY ||
          Number(entry.size || 0) > 8 * 1024 * 1024;
        if (!imageDownsampled && large && window.HTMLCanvasElement) {
          imageDownsampled = true;
          var targetW = Math.max(320, Math.min(image.naturalWidth, (stage.clientWidth || 600) * 2));
          var targetH = Math.max(1, Math.round(targetW * image.naturalHeight / image.naturalWidth));
          var down = document.createElement('canvas');
          down.width = targetW;
          down.height = targetH;
          var downOk = false;
          try {
            down.getContext('2d').drawImage(image, 0, 0, targetW, targetH);
            image.src = down.toDataURL('image/jpeg', 0.82);
            downOk = true;
          } catch (downError) {
            downOk = false;
          }
          down.width = 0;
          down.height = 0;
          if (downOk) return;
          imageDownsampled = false;
        }
        zoom = 1;
        imageOrientation = image.naturalWidth > image.naturalHeight ? 'landscape' : 'portrait';
        try {
          console.log('[image] orientation', imageOrientation, image.naturalWidth + 'x' + image.naturalHeight);
        } catch (orientationLogError) { /* 忽略 */ }
        image.style.webkitTransform = '';
        image.style.transform = '';
        image.style.webkitTransformOrigin = '0 0';
        image.style.transformOrigin = '0 0';
        var stageStyle = window.getComputedStyle ? window.getComputedStyle(stage) : null;
        var stagePadX = stageStyle ? (parseFloat(stageStyle.paddingLeft || 0) + parseFloat(stageStyle.paddingRight || 0)) : 12;
        var hostBox = byId('file-preview');
        var stageWidth = Math.max(1, (hostBox ? hostBox.clientWidth - 12 : stage.clientWidth - stagePadX));
        var zoomBox = wrap.querySelector('.preview-zoom');
        var boxHeight = Math.max(160, (hostBox ? hostBox.clientHeight : window.innerHeight - stage.getBoundingClientRect().top - 16) -
          (zoomBox ? zoomBox.offsetHeight + 8 : 0) - 12);
        var imageRatio = image.naturalWidth ? image.naturalHeight / image.naturalWidth : 1;
        var imageScale;
        if (imageRatio > 3 || isMobilePreview()) {
          imageScale = stageWidth / Math.max(1, image.naturalWidth);
        } else {
          imageScale = Math.min(stageWidth / Math.max(1, image.naturalWidth), boxHeight / Math.max(1, image.naturalHeight));
          imageScale = Math.max(imageScale, (hostBox ? hostBox.clientWidth * 0.45 : stageWidth * 0.45) / Math.max(1, image.naturalWidth));
        }
        imageBaseW = Math.max(1, Math.round(image.naturalWidth * imageScale));
        imageBaseH = Math.max(1, Math.round(image.naturalHeight * imageScale));
        image.style.webkitTransform = '';
        image.style.transform = '';
        image.style.setProperty('width', imageBaseW + 'px', 'important');
        image.style.setProperty('height', imageBaseH + 'px', 'important');
        imageClip.style.width = imageBaseW + 'px';
        imageClip.style.height = imageBaseH + 'px';
        stage.scrollTop = 0;
        stage.scrollLeft = 0;
        if (zoomLabel) {
          setText(zoomLabel, '100%');
          zoomRange.value = '1';
        }
        updateImageStageHeight();
        loader.finish();
      };
      image.onerror = function () {
        if (!imageTriedRaw) {
          imageTriedRaw = true;
          image.src = rawUrl;
          return;
        }
        loader.finish();
        clear(stage);
        stage.appendChild(previewFailure('该图片无法预览', '图片加载失败或格式不受支持。', downloadUrl));
      };
      stage.appendChild(imageClip);
      imageClip.appendChild(image);
      zoomLabel = el('span', 'preview-zoom-label', '100%');
      var zoomBar = el('div', 'preview-zoom');
      var zoomOut = el('button', 'preview-zoom-btn', '−');
      var zoomReset = el('button', 'preview-zoom-btn', '1:1');
      var zoomIn = el('button', 'preview-zoom-btn', '＋');
      var zoomRange = el('input', 'preview-zoom-range');
      zoomOut.type = 'button';
      zoomReset.type = 'button';
      zoomIn.type = 'button';
      zoomRange.type = 'range';
      zoomRange.min = '0.5';
      zoomRange.max = '5';
      zoomRange.step = '0.01';
      zoomRange.value = '1';
      zoomRange.setAttribute('aria-label', '缩放比例');
      zoomOut.setAttribute('aria-label', '缩小图片');
      zoomIn.setAttribute('aria-label', '放大图片');
      zoomReset.setAttribute('aria-label', '重置图片缩放');
      var clampImageScroll = function () {
        var maxX = stage.scrollWidth - stage.clientWidth;
        var maxY = stage.scrollHeight - stage.clientHeight;
        if (maxX <= 0) stage.scrollLeft = 0;
        else stage.scrollLeft = Math.max(0, Math.min(maxX, stage.scrollLeft));
        if (maxY <= 0) stage.scrollTop = 0;
        else stage.scrollTop = Math.max(0, Math.min(maxY, stage.scrollTop));
      };

      var applyZoom = function () {
        var clipW = Math.round(imageBaseW * zoom);
        var clipH = Math.round(imageBaseH * zoom);
        image.style.webkitTransform = '';
        image.style.transform = '';
        image.style.setProperty('width', clipW + 'px', 'important');
        image.style.setProperty('height', clipH + 'px', 'important');
        if (imageBaseW) {
          var stageStyle = window.getComputedStyle ? window.getComputedStyle(stage) : null;
          var padX = stageStyle ? (parseFloat(stageStyle.paddingLeft || 0) + parseFloat(stageStyle.paddingRight || 0)) : 12;
          var innerW = Math.max(1, stage.clientWidth - padX);
          imageClip.style.width = clipW + 'px';
          imageClip.style.height = clipH + 'px';
          if (zoom <= 1) {
            var gap = Math.max(0, Math.round((innerW - clipW) / 2));
            imageClip.style.setProperty('margin-left', gap + 'px', 'important');
            imageClip.style.setProperty('margin-right', gap + 'px', 'important');
          } else {
            imageClip.style.setProperty('margin-left', '0px', 'important');
            imageClip.style.setProperty('margin-right', '0px', 'important');
          }
        }
        setText(zoomLabel, Math.round(zoom * 100) + '%');
        zoomRange.value = String(zoom);
        if (typeof updateImageStageHeight === 'function') updateImageStageHeight();
      };
      var imageTouch = null;
      var imageDrag = null;
      var imageTapTime = 0;
      var imageTapX = 0;
      var imageTapY = 0;

      var distanceOf = function (touches) {
        var dx = touches[0].clientX - touches[1].clientX;
        var dy = touches[0].clientY - touches[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
      };

      var midpointOf = function (touches) {
        return {
          x: (touches[0].clientX + touches[1].clientX) / 2,
          y: (touches[0].clientY + touches[1].clientY) / 2
        };
      };

      var setImageZoom = function (value, anchorX, anchorY) {
        var oldZoom = zoom;
        var rect = image.getBoundingClientRect();
        var baseX = 0;
        var baseY = 0;
        var stageRect = stage.getBoundingClientRect();
        if (typeof anchorX !== 'number') anchorX = stageRect.left + stage.clientWidth / 2;
        if (typeof anchorY !== 'number') anchorY = stageRect.top + stage.clientHeight / 2;
        baseX = (anchorX - rect.left) / (oldZoom || 1);
        baseY = (anchorY - rect.top) / (oldZoom || 1);
        zoom = Math.max(0.5, Math.min(5, value));
        applyZoom();
        if (zoom !== oldZoom) {
          rect = image.getBoundingClientRect();
          stage.scrollLeft += rect.left + baseX * zoom - anchorX;
          stage.scrollTop += rect.top + baseY * zoom - anchorY;
          clampImageScroll();
        }
      };

      var updateImageStageHeight = function () {
        if (!stage.parentNode) return;
        var hostBox = byId('file-preview');
        var zoomBox = wrap.querySelector('.preview-zoom');
        var hostW = hostBox ? Math.max(160, hostBox.clientWidth - 2) : Math.max(160, stage.clientWidth);
        var hostH = Math.max(160, (hostBox ? hostBox.clientHeight : window.innerHeight - stage.getBoundingClientRect().top - 16) -
          (zoomBox ? zoomBox.offsetHeight + 8 : 0) - 20);
        var style = window.getComputedStyle ? window.getComputedStyle(stage) : null;
        var padY = style ? parseFloat(style.paddingTop || 0) : 6;
        var clipH = parseFloat(imageClip.style.height) || imageBaseH || 1;
        var clipW = parseFloat(imageClip.style.width) || imageBaseW || 1;
        var longImage = imageBaseW && imageBaseH / imageBaseW > 3;
        var fill = zoom > 1.01;
        var frameW;
        var frameH;
        if (isMobilePreview()) {
          setMobileZoomLock(zoom > 1.01);
          frameW = hostW;
          if (zoom > 1.01) {
            frameH = Math.max(200, window.innerHeight - stage.getBoundingClientRect().top - 16);
            stage.style.setProperty('overflow-y', 'auto', 'important');
          } else {
            frameH = Math.ceil(clipH) + 4;
            stage.style.setProperty('overflow', 'auto', 'important');
          }
        } else {
          frameW = Math.ceil(clipW) + 12;
          frameH = Math.ceil(clipH) + 4;
          stage.style.setProperty('overflow', 'auto', 'important');
        }
        stage.style.setProperty('width', frameW + 'px', 'important');
        stage.style.setProperty('height', frameH + 'px', 'important');
        stage.style.setProperty('max-width', frameW + 'px', 'important');
        stage.style.setProperty('max-height', frameH + 'px', 'important');
        if (fill) {
          imageClip.style.setProperty('margin-left', '0px', 'important');
          imageClip.style.setProperty('margin-right', '0px', 'important');
        } else {
          var horizontalGap = Math.max(0, Math.round((frameW - clipW) / 2));
          imageClip.style.setProperty('margin-left', horizontalGap + 'px', 'important');
          imageClip.style.setProperty('margin-right', horizontalGap + 'px', 'important');
        }
        var verticalGap = clipH < frameH - padY * 2 ? Math.round((frameH - clipH) / 2) : padY;
        stage.style.setProperty('padding-top', verticalGap + 'px', 'important');
        stage.style.setProperty('padding-bottom', verticalGap + 'px', 'important');
      };

      var relayoutTimer = null;
      var relayoutImage = function () {
        if (!stage.parentNode || !imageBaseW) return;
        var style = window.getComputedStyle ? window.getComputedStyle(stage) : null;
        var padX = style ? (parseFloat(style.paddingLeft || 0) + parseFloat(style.paddingRight || 0)) : 12;
        var hostBox = byId('file-preview');
        var nextW = Math.max(1, hostBox ? hostBox.clientWidth - 12 : stage.clientWidth - padX);
        var zoomBox = wrap.querySelector('.preview-zoom');
        var boxHeight = Math.max(160, (hostBox ? hostBox.clientHeight : window.innerHeight - stage.getBoundingClientRect().top - 16) -
          (zoomBox ? zoomBox.offsetHeight + 8 : 0) - 12);
        var ratio = image.naturalWidth ? image.naturalHeight / image.naturalWidth : 1;
        var scale = (ratio > 3 || isMobilePreview()) ? nextW / Math.max(1, image.naturalWidth) :
          Math.max(
            Math.min(nextW / Math.max(1, image.naturalWidth), boxHeight / Math.max(1, image.naturalHeight)),
            (hostBox ? hostBox.clientWidth * 0.45 : nextW * 0.45) / Math.max(1, image.naturalWidth)
          );
        imageBaseW = Math.max(1, Math.round(image.naturalWidth * scale));
        imageBaseH = Math.max(1, Math.round(image.naturalHeight * scale));
        image.style.setProperty('width', imageBaseW + 'px', 'important');
        image.style.setProperty('height', imageBaseH + 'px', 'important');
        applyZoom();
        updateImageStageHeight();
        stage.scrollLeft = 0;
        stage.scrollTop = 0;
        clampImageScroll();
      };
      var scheduleImageRelayout = function () {
        if (relayoutTimer) window.clearTimeout(relayoutTimer);
        relayoutTimer = window.setTimeout(function () {
          relayoutTimer = null;
          relayoutImage();
        }, 200);
      };
      bindPreviewEvent(window, 'resize', scheduleImageRelayout);
      bindPreviewEvent(window, 'orientationchange', scheduleImageRelayout);

      on(stage, 'touchstart', function (event) {
        var touches = event && event.touches;
        var rect;
        if (!touches || !touches.length) return;
        if (touches.length === 2) {
          rect = image.getBoundingClientRect();
          var mid = midpointOf(touches);
          imageTouch = {
            distance: distanceOf(touches),
            zoom: zoom,
            anchorX: mid.x,
            anchorY: mid.y
          };
          imageDrag = null;
          if (event.preventDefault) event.preventDefault();
        } else if (touches.length === 1 && zoom > 1) {
          imageDrag = {
            x: touches[0].clientX,
            y: touches[0].clientY,
            left: stage.scrollLeft,
            top: stage.scrollTop
          };
        }
      }, false);

      on(stage, 'touchmove', function (event) {
        var touches = event && event.touches;
        var rect;
        if (!touches || !touches.length) return;
        if (imageTouch && touches.length === 2) {
          var ratio = distanceOf(touches) / (imageTouch.distance || 1);
          rect = image.getBoundingClientRect();
          setImageZoom(imageTouch.zoom * ratio, imageTouch.anchorX, imageTouch.anchorY);
          if (event.preventDefault) event.preventDefault();
          return;
        }
        if (imageDrag && touches.length === 1 && zoom > 1) {
          stage.scrollLeft = imageDrag.left - (touches[0].clientX - imageDrag.x);
          stage.scrollTop = imageDrag.top - (touches[0].clientY - imageDrag.y);
          clampImageScroll();
          if (event.preventDefault) event.preventDefault();
        }
      }, false);

      on(stage, 'touchend', function (event) {
        var touch = event && event.changedTouches && event.changedTouches[0];
        var now = (new Date()).getTime();
        if (imageTouch || imageDrag) {
          imageTouch = null;
          imageDrag = null;
          if (touch) {
            imageTapTime = 0;
            imageTapX = touch.clientX;
            imageTapY = touch.clientY;
          }
          return;
        }
        if (!touch) return;
        if (imageTapTime && now - imageTapTime < 300 &&
            Math.abs(touch.clientX - imageTapX) < 30 &&
            Math.abs(touch.clientY - imageTapY) < 30) {
          setImageZoom(zoom === 1 ? 2 : 1, touch.clientX, touch.clientY);
          imageTapTime = 0;
          if (event.preventDefault) event.preventDefault();
        } else {
          imageTapTime = now;
          imageTapX = touch.clientX;
          imageTapY = touch.clientY;
        }
      }, false);

      on(stage, 'wheel', function (event) {
        if (!event || !event.ctrlKey) return;
        if (event.preventDefault) event.preventDefault();
        setImageZoom(zoom * (event.deltaY < 0 ? 1.1 : 0.9), event.clientX, event.clientY);
        showPreviewPager();
      }, false);

      on(zoomOut, 'click', function () { setImageZoom(zoom - 0.1); });
      on(zoomIn, 'click', function () { setImageZoom(zoom + 0.1); });
      on(zoomReset, 'click', function () { setImageZoom(1); });
      on(zoomRange, 'input', function () {
        var value = parseFloat(zoomRange.value, 10);
        if (isNaN(value)) return;
        setImageZoom(value);
      });
      zoomBar.appendChild(zoomOut);
      zoomBar.appendChild(zoomLabel);
      zoomBar.appendChild(zoomIn);
      zoomBar.appendChild(zoomRange);
      zoomBar.appendChild(zoomReset);
      if (filePagerNode) {
        wrap.appendChild(filePagerNode);
      }
      wrap.appendChild(zoomBar);
      wrap.appendChild(stage);
      on(original, 'click', function () {
        imageOriginal = !imageOriginal;
        if (imageOriginal) {
          addClass(image, 'is-original');
          setText(original, '适应窗口');
        } else {
          removeClass(image, 'is-original');
          setText(original, '原始尺寸');
        }
      });
    } else if (info.kind === 'video') {
      media = el('video', 'preview-media');
      media.controls = true;
      media.preload = 'metadata';
      media.setAttribute('playsinline', 'playsinline');
      media.setAttribute('webkit-playsinline', 'webkit-playsinline');
      media.src = downloadUrl;
      media.onloadedmetadata = function () {
        loader.finish();
      };
      media.onerror = function () {
        try {
          window.__OSC_LAST_VIDEO_ERROR__ = {
            reason: 'error',
            code: media.error ? media.error.code : 0,
            message: media.error && media.error.message ? media.error.message : ''
          };
          console.log('[video] error', window.__OSC_LAST_VIDEO_ERROR__);
        } catch (videoLogError) { /* 忽略 */ }
        loader.finish();
      };
      media.onstalled = function () {
        try { console.log('[video] stalled', media.error ? media.error.code : 0); } catch (stalledError) { /* 忽略 */ }
      };
      var videoStage = el('div', 'preview-video-stage');
      videoStage.appendChild(media);
      stage.appendChild(videoStage);
      wrap.appendChild(stage);
    } else if (info.kind === 'audio') {
      media = el('audio', 'preview-media');
      media.controls = true;
      media.preload = 'metadata';
      media.src = rawUrl;
      media.onloadeddata = function () { loader.finish(); };
      media.onerror = function () {
        loader.finish();
        stage.appendChild(previewFailure('该音频无法预览', '浏览器无法播放该音频格式。', downloadUrl));
      };
      stage.appendChild(media);
      wrap.appendChild(stage);
    } else if (info.kind === 'pdf') {
      removeClass(original, 'is-hidden');
      if (window.__OSC_PDF_FORCE_IMAGE__ !== true) {
        var pdfCapability = probePdfCapability(false);
        if (!pdfCapability.ok) {
          window.__OSC_PDF_FORCE_IMAGE__ = true;
          window.__OSC_PDF_DEGRADED__ = true;
          clear(wrap);
          wrap.appendChild(createImagePdfPreview(full, downloadUrl, parseInt(sessionGet(PDF_PAGE_KEY) || '1', 10) || 1, loader));
          loader.finish();
          return wrap;
        }
      }
      if (window.__OSC_PDF_FORCE_IMAGE__ === true) {
        clear(wrap);
        wrap.appendChild(createImagePdfPreview(full, downloadUrl, parseInt(sessionGet(PDF_PAGE_KEY) || '1', 10) || 1, loader));
        loader.finish();
        return wrap;
      }
      if (!window.HTMLCanvasElement) {
        clear(wrap);
        wrap.appendChild(createImagePdfPreview(full, downloadUrl, 1, loader));
        loader.finish();
      } else if (!window.pdfjsLib) {
        loader.setText('正在准备预览组件…');
        loader.setHint('首次加载 pdf.js，组件较大，请稍候…');
        ensurePdfJs(function (ok, detail) {
          if (!previewState || !previewSurfaceVisible()) return;
          if (ok) {
            if (byId('file-preview') && state.route && state.route.type === 'file') {
              renderFilePage(state.route.path);
              return;
            }
            renderPreview();
            return;
          }
          sessionSet(PDF_MODE_KEY, 'image');
          sessionSet(PDF_PAGE_KEY, '1');
          PDFJS_UNAVAILABLE = true;
          window.__OSC_PDF_FORCE_IMAGE__ = true;
          window.__OSC_PDF_DEGRADED__ = true;
          clear(wrap);
          wrap.appendChild(createImagePdfPreview(full, downloadUrl, 1, loader));
          loader.finish();
        });
        return wrap;
      } else if (!window.pdfjsLib.GlobalWorkerOptions) {
        loader.setText('正在获取文件…');
        loader.setHint('正在下载 PDF 文件，随后用 1.10 主线程解析…');
        requestBinary(downloadUrl, state.token, function (result) {
          if (!result.ok) {
            loader.finish();
            wrap.appendChild(previewFailure('PDF 预览不可用', result.message || '文件读取失败。', downloadUrl));
            return;
          }
          if (!previewState || !previewSurfaceVisible()) return;
          mountPdfBlob(result.buffer, wrap, loader, downloadUrl);
        });
        return wrap;
      } else {
        (function () {
          var pdfDoc = null;
          var pdfPage = parseInt(sessionGet(PDF_PAGE_KEY) || '1', 10) || 1;
          var pdfMode = isMobilePreview() ? (sessionGet(PDF_FIT_KEY) || 'fit') : 'width';
          var pdfZoom = Number(window.__OSC_PREVIEW_ZOOM__ || 1) || 1;
          var pdfRotation = 0;
          var pendingPdfCenter = null;
          var pdfZoomTimer = null;
          if (byId('action-dialog')) removeClass(byId('action-dialog'), 'is-image-preview');
          var pdfStage = el('div', 'preview-pdf-stage');
          var canvas = el('canvas', 'preview-pdf-canvas');
          var toolbar = el('div', 'preview-pdf-toolbar');
          var prev = el('button', 'btn btn-ghost', '上一页');
          var next = el('button', 'btn btn-ghost', '下一页');
          var pageInput = el('input', 'preview-pdf-page');
          var pageTotal = el('span', 'preview-pdf-total', '共 0 页');
          var fitButton = el('button', 'btn btn-ghost', '适应宽度');
          var originalButton = el('button', 'btn btn-ghost', '适应屏幕');
          var zoomOut = el('button', 'btn btn-ghost', '−');
          var zoomIn = el('button', 'btn btn-ghost', '＋');
          var rotateButton = el('button', 'btn btn-ghost', '旋转');
                var zoomPercent = el('span', 'preview-pdf-percent', '100%');
          var zoomRange = el('input', 'preview-pdf-zoom-range');
          var pageLabel = el('span', 'preview-pdf-label', '第');
          var pageSuffix = el('span', 'preview-pdf-label', '页');
          var moreButton = el('button', 'btn btn-ghost preview-pdf-more', '⋯');
          var extra = el('div', 'preview-pdf-extra');
          var rendering = false;
          var rangeTask = null;
          var rangeTimer = null;
          var rangeAborted = false;
          var pdfStarted = false;
          var currentPdfLength = 0;
          var pdfUrl = downloadUrl;
          var filePager = wrap.querySelector('.preview-pager');
          var context = canvas.getContext ? canvas.getContext('2d') : null;
          var pdfFallbackTimer = window.setTimeout(function () {
            if (pdfDoc || !previewState || !previewSurfaceVisible()) return;
            clear(wrap);
            wrap.appendChild(createImagePdfPreview(full, downloadUrl, 1, loader));
            loader.finish();
          }, 10000);

          loader.setText('正在获取文件…');
          loader.setHint('正在读取 PDF 文件…');

          if (filePager) {
            filePager.style.display = 'none';
          }

          prev.type = 'button';
          next.type = 'button';
          prev.className = 'btn btn-ghost preview-pdf-prev';
          next.className = 'btn btn-ghost preview-pdf-next';
          fitButton.type = 'button';
          originalButton.type = 'button';
          zoomOut.type = 'button';
          zoomIn.type = 'button';
          rotateButton.type = 'button';
                zoomRange.type = 'range';
          zoomRange.min = '0.5';
          zoomRange.max = '5';
          zoomRange.step = '0.01';
          zoomRange.value = '1';
          zoomRange.setAttribute('aria-label', '缩放比例');
          pageInput.type = 'number';
          pageInput.min = '1';
          pageInput.value = '1';
          pageInput.setAttribute('aria-label', 'PDF 页码');
          fitButton.className = pdfMode === 'width' ? 'btn btn-primary' : 'btn btn-ghost';
          originalButton.className = pdfMode === 'fit' ? 'btn btn-primary' : 'btn btn-ghost';
          setText(prev, '‹');
          setText(next, '›');
          moreButton.type = 'button';
          moreButton.setAttribute('aria-label', '缩放与旋转工具');
          var modeLabel = el('span', 'preview-mode-label', '标准模式');
          toolbar.appendChild(modeLabel);
          on(modeLabel, 'click', function (event) {
            if (event && event.stopPropagation) event.stopPropagation();
            var opened = byId('preview-mode-menu');
            if (opened && opened.__anchor === modeLabel) {
              closePreviewModeMenu();
              return;
            }
            showPreviewModeMenu(modeLabel, 'standard', function (mode) {
              if (mode === 'standard') return;
              sessionSet(PDF_MODE_KEY, 'image');
              window.__OSC_PDF_FORCE_IMAGE__ = true;
              sessionSet(PDF_PAGE_KEY, String(pdfPage || 1));
              refreshPreviewSurface();
            }, false);
          });
          toolbar.appendChild(prev);
          toolbar.appendChild(pageInput);
          toolbar.appendChild(pageTotal);
          toolbar.appendChild(next);
          toolbar.appendChild(zoomOut);
          toolbar.appendChild(zoomPercent);
          toolbar.appendChild(zoomIn);
          toolbar.appendChild(zoomRange);
          toolbar.appendChild(fitButton);
          toolbar.appendChild(originalButton);
          toolbar.appendChild(rotateButton);
          var resetZoom = el('button', 'btn btn-ghost', '1:1');
          toolbar.appendChild(resetZoom);
          resetZoom.onclick = function () {
            setPdfZoom(1, null, null, true);
          };
          pdfStage.appendChild(canvas);
          wrap.appendChild(toolbar);
          wrap.appendChild(pdfStage);
          toolbar.id = 'preview-pdf-toolbar';
          on(toolbar, 'click', function (event) {
            showPreviewPager();
            if (event && event.stopPropagation) event.stopPropagation();
          });
          on(moreButton, 'click', function (event) {
            if (event && event.stopPropagation) event.stopPropagation();
            if (hasClass(extra, 'is-open')) {
              removeClass(extra, 'is-open');
            } else {
              var hostRect = byId('file-preview') ? byId('file-preview').getBoundingClientRect() : null;
              extra.style.setProperty('position', 'fixed', 'important');
              extra.style.setProperty('top', ((hostRect ? hostRect.top : 8) + 8) + 'px', 'important');
              extra.style.setProperty('right', '8px', 'important');
              extra.style.setProperty('left', 'auto', 'important');
              extra.style.setProperty('bottom', 'auto', 'important');
              extra.style.setProperty('transform', 'none', 'important');
              addClass(extra, 'is-open');
            }
            showPreviewPager();
          });
          on(extra, 'click', function (event) {
            if (event && event.stopPropagation) event.stopPropagation();
          });
          bindPreviewEvent(document, 'mousedown', function (event) {
            var target = eventTarget(event);
            if (!hasClass(extra, 'is-open')) return;
            if (target === moreButton || findAncestorByClass(target, 'preview-pdf-extra')) return;
            removeClass(extra, 'is-open');
          });
          bindPreviewEvent(document, 'touchstart', function (event) {
            var target = eventTarget(event);
            if (!hasClass(extra, 'is-open')) return;
            if (target === moreButton || findAncestorByClass(target, 'preview-pdf-extra')) return;
            removeClass(extra, 'is-open');
          });
          on(original, 'click', function () {
            pdfMode = 'original';
            pdfZoom = 1;
            pendingPdfCenter = null;
            zoomPercent.innerHTML = '100%';
            zoomRange.value = '1';
            fitButton.className = 'btn btn-ghost';
            originalButton.className = 'btn btn-primary';
            showPreviewPager();
            renderPdfPage();
          });
          on(pdfStage, 'scroll', showPreviewPager);
          on(pdfStage, 'touchmove', showPreviewPager);

          var imageMode = false;
          var failToImage = function (reason) {
            PDFJS_UNAVAILABLE = true;
            if (imageMode) return;
            imageMode = true;
            if (pdfFallbackTimer) {
              window.clearTimeout(pdfFallbackTimer);
              pdfFallbackTimer = null;
            }
            try {
              console.log('[image-preview] failToImage', reason || '');
            } catch (logError) { /* 忽略 */ }
            sessionSet(PDF_MODE_KEY, 'image');
            window.__OSC_PDF_FORCE_IMAGE__ = true;
            sessionSet(PDF_PAGE_KEY, String(pdfPage || 1));
            loader.finish();
            clear(wrap);
            wrap.appendChild(createImagePdfPreview(full, downloadUrl, pdfPage || 1, loader));
          };

          var pdfFailure = function (message) {
            failToImage(message || 'PDF 解析失败');
          };

          var updatePdfToolbar = function () {
            var total = pdfDoc ? pdfDoc.numPages : 0;
            pageInput.value = String(pdfPage);
            pageInput.max = String(total || 1);
            pageTotal.innerHTML = ' / ' + String(total || 0) + ' 页';
            prev.disabled = !pdfDoc || pdfPage <= 1;
            next.disabled = !pdfDoc || pdfPage >= total;
          };

          var applyPdfZoomScroll = function () {
            if (!pendingPdfCenter) return;
            pdfStage.scrollLeft = pendingPdfCenter.rx * canvas.clientWidth - pendingPdfCenter.x;
            pdfStage.scrollTop = pendingPdfCenter.ry * canvas.clientHeight - pendingPdfCenter.y;
            pendingPdfCenter = null;
          };

          var setPdfZoom = function (value, cx, cy, immediate) {
            var width = canvas.clientWidth || 1;
            var height = canvas.clientHeight || 1;
            value = Math.max(0.5, Math.min(5, value));
            if (typeof cx !== 'number') cx = pdfStage.clientWidth / 2;
            if (typeof cy !== 'number') cy = pdfStage.clientHeight / 2;
            pendingPdfCenter = {
              x: cx,
              y: cy,
              rx: (pdfStage.scrollLeft + cx) / width,
              ry: (pdfStage.scrollTop + cy) / height
            };
            pdfZoom = value;
            window.__OSC_PREVIEW_ZOOM__ = pdfZoom;
            zoomPercent.innerHTML = Math.round(pdfZoom * 100) + '%';
            zoomRange.value = String(pdfZoom);
            showPreviewPager();
            if (pdfZoomTimer) window.clearTimeout(pdfZoomTimer);
            if (immediate) {
              renderPdfPage();
              return;
            }
            pdfZoomTimer = window.setTimeout(function () {
              pdfZoomTimer = null;
              renderPdfPage();
            }, 90);
          };

          var renderPdfPage = function () {
            var requested;
            var seq;
            var startTime;
            var stageTimer = null;
            var renderTimer = null;
            var quickDone = false;
            var lowEnd = (function () {
              var ua = navigator.userAgent || '';
              var androidMatch = /Android\s+([\d.]+)/.exec(ua);
              var chromeMatch = /Chrome\/(\d+)/.exec(ua);
              var androidMajor = androidMatch ? parseFloat(androidMatch[1]) : 0;
              var chromeMajor = chromeMatch ? parseInt(chromeMatch[1], 10) : 0;
              return (androidMajor >= 5 && androidMajor < 6) || (chromeMajor > 0 && chromeMajor < 45);
            })();

            if (!pdfDoc || rendering || !context) return;
            rendering = true;
            requested = pdfPage;
            seq = (window.__OSC_PDF_RENDER_SEQ__ || 0) + 1;
            window.__OSC_PDF_RENDER_SEQ__ = seq;
            startTime = new Date().getTime();

            function schedule(fn, delay) {
              if (window.requestAnimationFrame && !delay) {
                window.requestAnimationFrame(fn);
                return;
              }
              window.setTimeout(fn, delay || 0);
            }

            function clearTimers() {
              if (stageTimer) {
                window.clearInterval(stageTimer);
                stageTimer = null;
              }
              if (renderTimer) {
                window.clearTimeout(renderTimer);
                renderTimer = null;
              }
            }

            function stageText() {
              var elapsed = Math.floor((new Date().getTime() - startTime) / 1000);
              loader.setText('正在渲染第 ' + requested + ' 页…' + (elapsed > 0 ? ' ' + elapsed + ' 秒' : ''));
              loader.setHint(lowEnd ? '低端设备使用较低分辨率，先出图再优化清晰度…' : '正在绘制 PDF 页面，请稍候…');
            }

            function pageFailure(message) {
              if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
              clearTimers();
              rendering = false;
              var failedSnapshot = pdfStage.querySelector('.preview-pdf-snapshot');
              if (failedSnapshot) {
                pdfStage.removeChild(failedSnapshot);
                canvas.style.visibility = 'visible';
                canvas.style.transform = '';
              }
              failToImage(message || '页面绘制失败');
            }

            stageText();
            stageTimer = window.setInterval(stageText, 1000);
            renderTimer = window.setTimeout(function () {
              if (quickDone || window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
              clearTimers();
              rendering = false;
              loader.finish();
              pdfFailure('渲染超时（20 秒）：第 ' + requested + ' 页未能完成，请下载查看。');
            }, 20000);

            pdfDoc.getPage(requested).then(function (page) {
              var base;
              var dpr;
              var target;
              var cssScale;
              var cssWidth;
              var cssHeight;
              var finalCanvasWidth;
              var finalCanvasHeight;
              var quickWidth;
              var finalViewport;
              var quickViewport;
              var fullscreen;

              if (window.__OSC_PDF_RENDER_SEQ__ !== seq || !previewState || !previewSurfaceVisible()) {
                clearTimers();
                rendering = false;
                return;
              }
              base = page.getViewport({ scale: 1, rotation: (page.rotate + pdfRotation) % 360 });
              fullscreen = hasClass(byId('action-dialog'), 'is-preview-fullscreen');
              var inlineHost = byId('file-preview');
              var inlineViewportW = 0;
              var inlineViewportH = 0;
              if (inlineHost) {
                var toolbarH = toolbar && toolbar.offsetHeight ? toolbar.offsetHeight : 44;
                inlineViewportW = Math.max(120, inlineHost.clientWidth - 2);
                inlineViewportH = Math.max(120, inlineHost.clientHeight - toolbarH - 20);
                pdfStage.style.setProperty('min-height', '0px', 'important');
              }
              dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
              target = Math.min(1280, Math.max(180, inlineHost ? inlineViewportW - 2 : ((pdfStage.clientWidth || 320) - (fullscreen ? 0 : 16))));
              if (lowEnd) {
                dpr = 1;
                target = Math.min(900, target);
              }
              if (pdfMode === 'fit') {
                if (fullscreen && window.innerWidth <= window.innerHeight) {
                  cssScale = Math.max(0.2, pdfStage.clientHeight / base.height) * pdfZoom;
                  cssWidth = base.width * cssScale;
                } else if (inlineHost) {
                  if (!isMobilePreview() && pdfMode === 'fit') {
                    cssScale = Math.min(target / base.width,
                      Math.max(200, window.innerHeight * 0.86) / base.height) * pdfZoom;
                  } else {
                    cssScale = (target / base.width) * pdfZoom;
                  }
                  cssWidth = base.width * cssScale;
                } else {
                  cssScale = target / base.width;
                  cssScale = cssScale * pdfZoom;
                  cssWidth = base.width * cssScale;
                }
                removeClass(pdfStage, 'is-original');
              } else if (pdfMode === 'width') {
                cssWidth = target * pdfZoom;
                cssScale = cssWidth / base.width;
                removeClass(pdfStage, 'is-original');
              } else {
                cssWidth = base.width * pdfZoom;
                cssScale = pdfZoom;
                addClass(pdfStage, 'is-original');
              }
              cssHeight = base.height * cssScale;
              if (inlineHost) {
                if (isMobilePreview()) setMobileZoomLock(pdfZoom > 1.01);
                var frameW;
                var frameH;
                if (isMobilePreview()) {
                  if (pdfZoom > 1.01) {
                    frameW = Math.min(Math.ceil(cssWidth) + 12, inlineViewportW);
                    frameH = Math.max(200, window.innerHeight - pdfStage.getBoundingClientRect().top - 16);
                    pdfStage.style.setProperty('overflow-y', 'auto', 'important');
                  } else {
                    frameW = Math.min(Math.ceil(cssWidth) + 12, inlineViewportW);
                    frameH = Math.ceil(cssHeight) + 4;
                    pdfStage.style.setProperty('overflow', 'auto', 'important');
                  }
                } else {
                  frameW = Math.min(Math.ceil(cssWidth) + 12, inlineViewportW);
                  frameH = Math.ceil(cssHeight) + 4;
                  pdfStage.style.setProperty('overflow', 'auto', 'important');
                }
                pdfStage.style.setProperty('width', frameW + 'px', 'important');
                pdfStage.style.setProperty('height', frameH + 'px', 'important');
                pdfStage.style.setProperty('max-width', frameW + 'px', 'important');
                pdfStage.style.setProperty('max-height', frameH + 'px', 'important');
              }
              finalCanvasWidth = Math.max(1, Math.ceil(cssWidth * dpr));
              finalCanvasHeight = Math.max(1, Math.ceil(cssHeight * dpr));
              finalViewport = page.getViewport({ scale: cssScale * dpr, rotation: (page.rotate + pdfRotation) % 360 });
              quickWidth = Math.max(1, Math.min(finalCanvasWidth, lowEnd ? 600 : 600));

              canvas.style.width = Math.ceil(cssWidth) + 'px';
              canvas.style.height = Math.ceil(cssHeight) + 'px';

              quickViewport = page.getViewport({
                scale: cssScale * (quickWidth / Math.max(1, cssWidth)),
                rotation: (page.rotate + pdfRotation) % 360
              });

              schedule(function () {
                if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
                canvas.width = Math.ceil(quickViewport.width);
                canvas.height = Math.ceil(quickViewport.height);
                applyPdfZoomScroll();
                page.render({ canvasContext: context, viewport: quickViewport }).promise.then(function () {
                  if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
                  quickDone = true;
                  clearTimers();
                  loader.finish();
                  clear(pdfStage);
                  canvas.style.visibility = 'visible';
                  canvas.style.transform = '';
                  pdfStage.appendChild(canvas);
                  applyPdfZoomScroll();
                  removeClass(canvas, 'is-page-in');
                  canvas.offsetWidth;
                  addClass(canvas, 'is-page-in');
                  updatePdfToolbar();
                  rendering = false;
                  if (finalCanvasWidth <= quickWidth + 8) {
                    return;
                  }
                  schedule(function () {
                    var hiCanvas;
                    var hiContext;
                    if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
                    hiCanvas = document.createElement('canvas');
                    hiCanvas.width = finalCanvasWidth;
                    hiCanvas.height = finalCanvasHeight;
                    hiContext = hiCanvas.getContext ? hiCanvas.getContext('2d') : null;
                    if (!hiContext) {
                      rendering = false;
                      return;
                    }
                    page.render({ canvasContext: hiContext, viewport: finalViewport }).promise.then(function () {
                      if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
                      canvas.width = finalCanvasWidth;
                      canvas.height = finalCanvasHeight;
                      context.drawImage(hiCanvas, 0, 0);
                      applyPdfZoomScroll();
                      updatePdfToolbar();
                      rendering = false;
                    }, function () {
                      rendering = false;
                    });
                  }, 40);
                }, function () {
                  if (window.__OSC_PDF_RENDER_SEQ__ !== seq) return;
                  pageFailure('页面绘制失败。');
                });
              }, 0);
            }, function () {
              pageFailure('无法读取 PDF 页面。');
            });
          };

          var gotoPdfPage = function (number) {
            var total = pdfDoc ? pdfDoc.numPages : 1;
            number = parseInt(number, 10);
            if (isNaN(number)) number = 1;
            if (number < 1) number = 1;
            if (number > total) number = total;
            pdfPage = number;
            removeClass(extra, 'is-open');
            pdfStage.scrollTop = 0;
            pdfStage.scrollLeft = 0;
            updatePdfToolbar();
            showPreviewPager();
            renderPdfPage();
          };

          on(prev, 'click', function () { gotoPdfPage(pdfPage - 1); });
          on(next, 'click', function () { gotoPdfPage(pdfPage + 1); });
          on(pageInput, 'change', function () { gotoPdfPage(pageInput.value); });
          on(pageInput, 'keydown', function (event) {
            if (event && event.keyCode === 13) {
              if (event.preventDefault) event.preventDefault();
              gotoPdfPage(pageInput.value);
            }
          });
          on(zoomOut, 'click', function () { setPdfZoom(pdfZoom - 0.1); });
          on(zoomIn, 'click', function () { setPdfZoom(pdfZoom + 0.1); });
          on(zoomRange, 'input', function () {
            setPdfZoom(parseFloat(zoomRange.value, 10), undefined, undefined, true);
          });
          on(pdfStage, 'wheel', function (event) {
            var rect;
            var cx;
            var cy;
            if (!event.ctrlKey && !event.metaKey) return;
            if (event.preventDefault) event.preventDefault();
            rect = pdfStage.getBoundingClientRect();
            cx = event.clientX - rect.left;
            cy = event.clientY - rect.top;
            setPdfZoom(pdfZoom * Math.exp(-event.deltaY * 0.002), cx, cy);
          });
          on(rotateButton, 'click', function () {
            if (hasClass(byId('action-dialog'), 'is-preview-fullscreen')) {
              togglePreviewScreenRotation();
              return;
            }
            pdfRotation = (pdfRotation + 90) % 360;
            showPreviewPager();
            renderPdfPage();
          });
                on(document, 'osc-preview-orientation', function () {
            pdfRotation = (pdfRotation + 90) % 360;
            renderPdfPage();
          });
          on(document, 'osc-preview-fill', function () {
            pdfMode = 'fit';
            pdfZoom = 1;
            pendingPdfCenter = null;
            zoomPercent.innerHTML = '100%';
            zoomRange.value = '1';
            fitButton.className = 'btn btn-primary';
            originalButton.className = 'btn btn-ghost';
            renderPdfPage();
          });
          on(fitButton, 'click', function () {
            pdfMode = 'width';
            sessionSet(PDF_FIT_KEY, 'width');
            pdfZoom = 1;
            pendingPdfCenter = null;
            zoomPercent.innerHTML = '100%';
            zoomRange.value = '1';
            fitButton.className = 'btn btn-primary';
            originalButton.className = 'btn btn-ghost';
            showPreviewPager();
            renderPdfPage();
          });
          on(originalButton, 'click', function () {
            pdfMode = 'fit';
            sessionSet(PDF_FIT_KEY, 'fit');
            pdfZoom = 1;
            pendingPdfCenter = null;
            zoomPercent.innerHTML = '100%';
            zoomRange.value = '1';
            fitButton.className = 'btn btn-ghost';
            originalButton.className = 'btn btn-primary';
            pdfStage.scrollTop = 0;
            pdfStage.scrollLeft = 0;
            showPreviewPager();
            renderPdfPage();
          });

          (function bindPdfTouch() {
            var touchStartX = 0;
            var touchStartY = 0;
            var pinchStart = 0;
            var pinchZoom = 1;
            var pinchCenterX = 0;
            var pinchCenterY = 0;
            var touchStartScrollLeft = 0;
            var touchStartScrollTop = 0;
            var touchDragging = false;
            on(pdfStage, 'touchstart', function (event) {
              var rect;
              if (event.touches && event.touches.length === 2) {
                pinchStart = Math.abs(event.touches[0].clientX - event.touches[1].clientX) +
                  Math.abs(event.touches[0].clientY - event.touches[1].clientY);
                pinchZoom = pdfZoom;
                pdfStage.style.setProperty('height', Math.max(200, window.innerHeight - pdfStage.getBoundingClientRect().top - 16) + 'px', 'important');
                pdfStage.style.setProperty('overflow-y', 'auto', 'important');
                pdfStage.style.setProperty('overflow-x', 'auto', 'important');
                setMobileZoomLock(true);
                rect = pdfStage.getBoundingClientRect();
                pinchCenterX = ((event.touches[0].clientX + event.touches[1].clientX) / 2) - rect.left;
                pinchCenterY = ((event.touches[0].clientY + event.touches[1].clientY) / 2) - rect.top;
                canvas.style.transformOrigin = (pdfStage.scrollLeft + pinchCenterX) + 'px ' +
                  (pdfStage.scrollTop + pinchCenterY) + 'px';
                return;
              }
              if (event.touches && event.touches.length === 1) {
                touchStartX = event.touches[0].clientX;
                touchStartY = event.touches[0].clientY;
                touchStartScrollLeft = pdfStage.scrollLeft;
                touchStartScrollTop = pdfStage.scrollTop;
                touchDragging = pdfZoom > 1.01 || pdfStage.scrollWidth - pdfStage.clientWidth > 2;
              }
            });
            on(pdfStage, 'touchmove', function (event) {
              var distance;
              var ratio;
              if (event.touches && event.touches.length === 2 && pinchStart > 0) {
                distance = Math.abs(event.touches[0].clientX - event.touches[1].clientX) +
                  Math.abs(event.touches[0].clientY - event.touches[1].clientY);
                pdfZoom = Math.max(0.5, Math.min(5, pinchZoom * distance / pinchStart));
                ratio = pdfZoom / pinchZoom;
                canvas.style.transform = 'scale(' + ratio + ')';
                zoomPercent.innerHTML = Math.round(pdfZoom * 100) + '%';
                zoomRange.value = String(pdfZoom);
                showPreviewPager();
                if (event.preventDefault) event.preventDefault();
                return;
              }
              if (touchDragging && event.touches && event.touches.length === 1) {
                pdfStage.scrollLeft = touchStartScrollLeft - (event.touches[0].clientX - touchStartX);
                pdfStage.scrollTop = touchStartScrollTop - (event.touches[0].clientY - touchStartY);
                if (event.preventDefault) event.preventDefault();
              }
            });
            on(pdfStage, 'touchend', function (event) {
              var touch;
              var dx;
              var dy;
              if (pinchStart > 0) {
                var snapshot = null;
                var snapContext = null;
                pinchStart = 0;
                // 保留当前位图，按手势倍率拉伸，覆盖重绘期间的空档
                try {
                  snapshot = document.createElement('canvas');
                  snapshot.width = canvas.width;
                  snapshot.height = canvas.height;
                  snapContext = snapshot.getContext ? snapshot.getContext('2d') : null;
                  if (snapContext) snapContext.drawImage(canvas, 0, 0);
                  snapshot.className = 'preview-pdf-canvas preview-pdf-snapshot';
                  snapshot.style.cssText = canvas.style.cssText;
                  snapshot.style.visibility = 'visible';
                  snapshot.style.pointerEvents = 'none';
                  pdfStage.appendChild(snapshot);
                  canvas.style.visibility = 'hidden';
                } catch (snapshotError) { /* 保留旧图 */ }
                setPdfZoom(pdfZoom, pinchCenterX, pinchCenterY, true);
                return;
              }
              if (touchDragging) {
                touchDragging = false;
                return;
              }
              if (!event.changedTouches || !event.changedTouches.length) return;
              touch = event.changedTouches[0];
              dx = touch.clientX - touchStartX;
              dy = touch.clientY - touchStartY;
              if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
                if (pdfZoom > 1.01 || pdfStage.scrollWidth - pdfStage.clientWidth > 2) {
                  return;
                }
                gotoPdfPage(pdfPage + (dx < 0 ? 1 : -1));
              }
            });
            var mouseDrag = null;
            on(pdfStage, 'mousedown', function (event) {
              if (!event || event.button) return;
              if (!(pdfZoom > 1.01 || pdfStage.scrollWidth - pdfStage.clientWidth > 2)) return;
              mouseDrag = { x: event.clientX, y: event.clientY, left: pdfStage.scrollLeft, top: pdfStage.scrollTop };
              if (event.preventDefault) event.preventDefault();
            });
            on(pdfStage, 'mousemove', function (event) {
              if (!mouseDrag || !event) return;
              pdfStage.scrollLeft = mouseDrag.left - (event.clientX - mouseDrag.x);
              pdfStage.scrollTop = mouseDrag.top - (event.clientY - mouseDrag.y);
              if (event.preventDefault) event.preventDefault();
            });
            on(pdfStage, 'mouseup', function () { mouseDrag = null; });
            on(pdfStage, 'mouseleave', function () { mouseDrag = null; });
          })();

          var loadFullPdf = function (length) {
            if (pdfStarted) return;
            pdfStarted = true;
            loader.setText('正在获取文件…');
            loader.setHint('正在下载完整 PDF 文件…');
            if (rangeTimer) {
              window.clearTimeout(rangeTimer);
              rangeTimer = null;
            }
            if (length > 90 * 1024 * 1024) {
              pdfFailure('PDF 过大，分段解析失败，请下载后查看。');
              return;
            }
            requestBinary(pdfUrl, state.token, function (result) {
              if (!result.ok) {
                pdfFailure(result.message);
                return;
              }
              usePdfDocument(window.pdfjsLib.getDocument({ data: new Uint8Array(result.buffer) }), false);
            });
          };

          var loadUnknownPdf = function () {
            if (pdfStarted) return;
            pdfStarted = true;
            loader.setText('正在获取文件…');
            loader.setHint('正在读取 PDF 文件…');
            usePdfDocument(window.pdfjsLib.getDocument({
              url: pdfUrl,
              httpHeaders: state.token ? { Authorization: state.token } : null,
              rangeChunkSize: 65536,
              disableAutoFetch: true,
              disableStream: true
            }), false);
          };

          var usePdfDocument = function (task, fromRange) {
            var taskPromise = task.promise || task;
            taskPromise.then(function (doc) {
              if (!previewState || !previewSurfaceVisible()) return;
              pdfStarted = true;
              if (pdfFallbackTimer) {
                window.clearTimeout(pdfFallbackTimer);
                pdfFallbackTimer = null;
              }
              if (rangeTimer) {
                window.clearTimeout(rangeTimer);
                rangeTimer = null;
              }
              pdfDoc = doc;
              pdfPage = Math.max(1, Math.min(pdfPage || 1, doc.numPages || 1));
              loader.setText('正在渲染…');
              loader.setHint('正在绘制 PDF 页面…');
              updatePdfToolbar();
              renderPdfPage();
            }, function (error) {
              if (fromRange && !rangeAborted) {
                rangeAborted = true;
                if (rangeTask && rangeTask.destroy) {
                  try { rangeTask.destroy(); } catch (destroyError) { /* 忽略 */ }
                }
                loadFullPdf(currentPdfLength);
                return;
              }
              if (rangeAborted) return;
              var pdfErrorText = error && error.message ? error.message : '文件损坏或格式不支持';
              if (!PDFJS_WORKER_FALLBACK_TRIED && /worker|fake worker|importScripts/i.test(pdfErrorText)) {
                PDFJS_WORKER_FALLBACK_TRIED = true;
                try {
                  window.pdfjsLib.disableWorker = true;
                  window.pdfjsLib.workerSrc = '';
                } catch (workerError) { /* 忽略 */ }
                refreshPreviewSurface();
                return;
              }
              pdfFailure('PDF 解析失败：' + pdfFriendlyError(pdfErrorText));
            });
          };

          if (window.pdfjsLib.GlobalWorkerOptions) {
            var pdfWorkerUrlValue = pdfWorkerUrl();
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrlValue;
            probePdfWorker(pdfWorkerUrlValue);
          } else {
            window.pdfjsLib.workerSrc = pdfWorkerUrl();
            window.pdfjsLib.disableWorker = true;
          }
          bindPreviewEvent(window, 'resize', function () {
            if (pdfDoc) renderPdfPage();
          });
          window.__OSC_PDF_RANGES__ = [];

          requestContentLength(pdfUrl, state.token, function (lengthResult) {
            var pdfLength;
            if (!lengthResult.ok) {
              loadUnknownPdf();
              return;
            }
            pdfLength = lengthResult.length;
            currentPdfLength = pdfLength;
            if (pdfLength <= 20 * 1024 * 1024) {
              requestBinary(pdfUrl, state.token, function (result) {
                if (!result.ok) {
                  pdfFailure(result.message);
                  return;
                }
                usePdfDocument(window.pdfjsLib.getDocument({ data: new Uint8Array(result.buffer) }), false);
              });
            } else {
              requestBinaryRange(pdfUrl, state.token, 0, Math.min(65535, pdfLength - 1), function (headResult) {
                var transport;
                if (!headResult.ok || headResult.status !== 206 || !window.pdfjsLib.PDFDataRangeTransport) {
                  loadFullPdf(pdfLength);
                  return;
                }
                transport = new window.pdfjsLib.PDFDataRangeTransport(pdfLength, new Uint8Array(headResult.buffer));
                transport.requestDataRange = function (begin, end) {
                  if (rangeAborted) return;
                  if (window.__OSC_PDF_RANGES__) {
                    window.__OSC_PDF_RANGES__.push([begin, end]);
                  }
                  requestBinaryRange(pdfUrl, state.token, begin, end - 1, function (rangeResult) {
                    if (rangeAborted) return;
                    if (!rangeResult.ok || (rangeResult.status !== 206 && begin !== 0)) {
                      rangeAborted = true;
                      loadFullPdf(pdfLength);
                      return;
                    }
                    transport.onDataRange(begin, new Uint8Array(rangeResult.buffer));
                  });
                };
                rangeTask = window.pdfjsLib.getDocument({
                  range: transport,
                  disableAutoFetch: true,
                  disableStream: true
                });
                rangeTimer = window.setTimeout(function () {
                  if (pdfStarted || pdfDoc) return;
                  rangeAborted = true;
                  if (rangeTask && rangeTask.destroy) {
                    try { rangeTask.destroy(); } catch (destroyError) { /* 忽略 */ }
                  }
                  loadFullPdf(pdfLength);
                }, 6000);
                usePdfDocument(rangeTask, true);
              });
            }
          });
        })();
      }
    } else if (info.kind === 'archive') {
      wrap.appendChild(renderArchivePreview(wrap, entry, full, downloadUrl, loader));
    } else if (info.kind === 'doc' || info.kind === 'sheet' || info.kind === 'slides') {
      if (IS_ANDROID) {
        wrap.appendChild(androidPreviewFailure(
          '移动端不支持 Office 在线预览',
          '请下载后用 WPS / Office 打开，或点“用其他应用打开”。',
          downloadUrl, full, entry.name));
        loader.finish();
        return wrap;
      }
      /* Office 转换 */
      if (window.__OSC_PDF_FORCE_IMAGE__ === true) {
        clear(wrap);
        wrap.appendChild(createImagePdfPreview(full, downloadUrl, parseInt(sessionGet(PDF_PAGE_KEY) || '1', 10) || 1, loader));
        loader.finish();
        return wrap;
      }
      officeUrl = officeViewerUrl(downloadUrl);
      var mountOfficeStandard = function (buffer) {
        mountPdfBlob(buffer, wrap, loader, downloadUrl);
        try { console.log('[office] standard mount'); } catch (officeStandardLogError) { /* 忽略 */ }
      };
      (function () {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', '/api/preview/convert?path=' + encodeURIComponent(full), true);
        xhr.responseType = 'blob';
        xhr.timeout = 120000;
        loader.setText('服务端正在转换文档，首次较慢（约 20~30 秒）…');
        loader.setHint('转换期间不会下载 PDF，请耐心等待，进度条为不确定进度。');
        if (state.token) {
          xhr.setRequestHeader('Authorization', state.token);
        }
        xhr.onreadystatechange = function () {
          var objectUrl;
          var frameLocal;
          var reader;
          if (xhr.readyState !== 4) return;
          try { console.log('[office] convert status', xhr.status); } catch (officeLogError) { /* 忽略 */ }
          if (!previewState || !previewSurfaceVisible()) return;
          if (xhr.status === 0) {
            return;
          }
          if (xhr.status === 501) {
            loader.finish();
            wrap.appendChild(previewFailure('未启用文档转换', '未启用文档转换，请下载查看。', downloadUrl));
            return;
          }
          if (xhr.status === 200 && xhr.response && window.FileReader) {
            reader = new FileReader();
            reader.onload = function () {
              var bytes = new Uint8Array(reader.result);
              if (bytes.length > 3 && bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70) {
                loader.setText('文档转换完成，正在准备渲染…');
                loader.setHint('正在加载 PDF 组件并渲染第 1 页…');
                if (window.pdfjsLib) {
                  try { console.log('[office] mount existing pdfjs'); } catch (officeExistingLogError) { /* 忽略 */ }
                  mountOfficeStandard(reader.result);
                  return;
                }
                ensurePdfJs(function (ok, detail) {
                  if (!ok) {
                    window.__OSC_PDF_DEGRADED__ = true;
                    clear(wrap);
                    wrap.appendChild(createImagePdfPreview(full, downloadUrl, 1, loader));
                    loader.finish();
                    return;
                  }
                  mountOfficeStandard(reader.result);
                });
              } else {
                loader.finish();
                wrap.appendChild(previewFailure(
                  'Office 文件无法在线预览',
                  '服务端转换结果不是有效 PDF，请下载后查看。',
                  downloadUrl
                ));
              }
            };
            reader.onerror = function () {
              loader.finish();
              wrap.appendChild(previewFailure('Office 文件无法在线预览', '读取转换结果失败。', downloadUrl));
            };
            reader.readAsArrayBuffer(xhr.response);
            return;
          }
          loader.finish();
          if (officeUrl) {
            frame = el('iframe', 'preview-frame preview-office');
            frame.src = officeUrl;
            frame.title = entry.name;
            stage.appendChild(frame);
            wrap.appendChild(stage);
            wrap.appendChild(el('p', 'preview-hint', 'Office 在线预览由 Microsoft 提供；需公网可访问该直链。'));
            return;
          }
          wrap.appendChild(previewFailure(
            'Office 文件无法在线预览',
            '服务端转换失败，请下载后查看。',
            downloadUrl
          ));
        };
        xhr.ontimeout = function () {
          if (!previewState || !previewSurfaceVisible()) return;
          loader.finish();
          wrap.appendChild(previewFailure('文档转换超时', '文档转换超过 120 秒，请下载查看。', downloadUrl));
        };
        xhr.onerror = function () {
          if (!previewState || !previewSurfaceVisible()) return;
          loader.finish();
          wrap.appendChild(previewFailure('文档转换失败', '网络中断，请下载查看。', downloadUrl));
        };
        xhr.send(null);
      })();
    } else if (info.kind === 'text') {
      markdown = /\.(md|markdown|mdown)$/i.test(String(entry.name));
      limited = el('pre', markdown ? 'preview-text preview-text-source' : 'preview-text', '正在读取文本…');
      var markdownToggle = null;
      var markdownRaw = '';
      var markdownShowingSource = false;
      if (markdown) {
        markdownToggle = el('button', 'btn btn-ghost preview-markdown-toggle', '查看源码');
        markdownToggle.type = 'button';
        wrap.appendChild(markdownToggle);
        on(markdownToggle, 'click', function () {
          markdownShowingSource = !markdownShowingSource;
          if (markdownShowingSource) {
            limited.className = 'preview-text preview-text-source';
            setText(limited, markdownRaw);
            setText(markdownToggle, '查看渲染');
          } else {
            limited.className = 'md-body preview-markdown';
            limited.innerHTML = renderMarkdown(markdownRaw);
            highlightMarkdownBlocks(limited);
            setText(markdownToggle, '查看源码');
          }
        });
      }
      wrap.appendChild(limited);
      requestTextLimited(rawUrl, state.token, PREVIEW_TEXT_LIMIT, function (result) {
        if (!previewState || !previewSurfaceVisible()) return;
        loader.finish();
        if (!result.ok) {
          limited.style.display = 'none';
          wrap.appendChild(previewFailure('该文件无法预览', result.message, downloadUrl));
          return;
        }
        markdownRaw = result.text;
        if (markdown) {
          limited.className = 'md-body preview-markdown';
          limited.innerHTML = renderMarkdown(result.text);
          highlightMarkdownBlocks(limited);
        } else {
          setText(limited, result.text);
          highlightSourceElement(limited, result.text, entry.name);
        }
        if (result.truncated) {
          notice = el('p', 'preview-hint', '文件较大，仅显示 200KB；完整内容请下载查看。');
          wrap.insertBefore(notice, actions);
        }
      });
    } else if (info.kind === 'html') {
      if (IS_ANDROID) {
        wrap.appendChild(androidPreviewFailure(
          '移动端不支持 HTML 在线预览',
          '请下载后查看。', downloadUrl, full, entry.name));
        loader.finish();
        return wrap;
      }
      frame = el('iframe', 'preview-frame preview-html-frame');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      frame.title = item.entry.name;
      frame.src = rawUrl;
      stage.appendChild(frame);
      wrap.appendChild(stage);
      wrap.appendChild(el('p', 'preview-hint', 'HTML 在隔离沙箱中运行，无法读取本站登录状态；脚本或样式可能显示异常，可下载后在新窗口打开。'));
    } else if (info.kind === 'code') {
      limited = el('pre', 'preview-text', '正在读取代码…');
      wrap.appendChild(limited);
      requestTextLimited(rawUrl, state.token, PREVIEW_TEXT_LIMIT, function (result) {
        if (!previewState || !previewSurfaceVisible()) return;
        loader.finish();
        if (!result.ok) {
          limited.style.display = 'none';
          wrap.appendChild(previewFailure('该代码文件无法预览', result.message, downloadUrl));
          return;
        }
        setText(limited, result.text);
        highlightSourceElement(limited, result.text, entry.name);
        if (result.truncated) {
          wrap.insertBefore(el('p', 'preview-hint', '文件较大，仅显示 200KB；完整内容请下载查看。'), actions);
        }
      });
    } else {
      loader.finish();
      var infoBox = el('div', 'preview-fileinfo');
      infoBox.appendChild(previewInfoRow('文件夹', entry.name));
      infoBox.appendChild(previewInfoRow('大小', formatSize(entry.size)));
      infoBox.appendChild(previewInfoRow('修改时间', formatModified(entry.modified)));
      infoBox.appendChild(previewInfoRow('路径', full));
      infoBox.appendChild(el('p', 'preview-hint', '该类型暂不支持内嵌预览，可下载后打开。'));
      wrap.appendChild(infoBox);
    }

    openLink.href = rawUrl || downloadUrl;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    on(openLink, 'click', function (event) {
      if (event && event.preventDefault) event.preventDefault();
      window.open(openLink.href, '_blank', 'noopener,noreferrer');
    });
    if (!isMediaPreview) {
      wrap.appendChild(actions);
      bottom.appendChild(el('span', 'preview-bottom-name', entry.name));
      bottom.appendChild(el('span', 'preview-bottom-size', formatSize(entry.size)));
      wrap.appendChild(bottom);
    }
    if (info.kind !== 'image' && info.kind !== 'pdf' &&
        info.kind !== 'doc' && info.kind !== 'sheet' && info.kind !== 'slides') {
      on(original, 'click', function () {
        window.open(rawUrl || downloadUrl, '_blank', 'noopener,noreferrer');
      });
    }
    return wrap;
  }

  function renderPreview() {
    var item;
    var body;
    var modal;
    var tier;
    var loading;
    if (!previewState || !previewState.items.length) {
      return;
    }
    item = previewState.items[previewState.index];
    tier = previewTier();
    previewState.tier = tier;
    loading = previewLoader('正在加载文件…');
    if (iconFor(item.entry.name).kind === 'pdf' ||
        iconFor(item.entry.name).kind === 'doc' ||
        iconFor(item.entry.name).kind === 'sheet' ||
        iconFor(item.entry.name).kind === 'slides') {
      loading.setText('正在准备预览组件…');
      loading.setHint('首次打开需要加载 PDF 组件，请稍候…');
    }
    modal = openModal({
      title: item.entry.name,
      body: loading.node,
      hideConfirm: true,
      wide: true,
      preview: true
    });
    removeClass(byId('action-dialog'), 'preview-tier-720');
    removeClass(byId('action-dialog'), 'preview-tier-360');
    addClass(byId('action-dialog'), 'preview-dialog');
    addClass(byId('action-dialog'), 'preview-tier-' + String(tier));
    addClass(byId('action-modal'), 'preview-modal');
    requestJson('POST', '/api/fs/get', { path: item.full, password: '' }, state.token, function (result) {
      var data;
      var rawUrl;
      var thumbUrl;
      var download;
      var size;
      if (!previewState || previewState.items[previewState.index] !== item) return;
      loading.finish();
      if (!result.ok) {
        download = buildDownloadUrl(item.full, item.entry.sign);
        modal.setBody(previewFailure('该文件无法预览', result.message, download));
        return;
      }
      data = result.data || {};
      rawUrl = sameOriginUrl(data.raw_url || '');
      download = buildDownloadUrl(item.full, data.sign || item.entry.sign);
      if (!rawUrl) rawUrl = download;
      thumbUrl = sameOriginUrl(data.thumb || '');
      if (thumbUrl) {
        thumbUrl = thumbUrl + (thumbUrl.indexOf('?') >= 0 ? '&' : '?') + 'size=1280';
      }
      body = previewBody(item.entry, item.full, rawUrl, download, thumbUrl);
      modal.setBody(body);
      syncPreviewExtraOrientation();
      showPreviewPager();
    });
  }

  function stepPreview(delta) {
    var next;
    if (!previewState) return;
    next = previewState.index + delta;
    if (next < 0 || next >= previewState.items.length) return;
    openPreview(previewState.items[next].entry, previewState.items[next].full, previewState.items[next].dir);
  }

  function previewKindSupported(kind) {
    return kind === 'image' || kind === 'video' || kind === 'audio' ||
      kind === 'pdf' || kind === 'doc' || kind === 'sheet' ||
      kind === 'slides' || kind === 'text' || kind === 'code' ||
      kind === 'archive' || kind === 'html';
  }

  function startDirectDownload(full, entry) {
    var url = buildDownloadUrl(full, entry && entry.sign ? entry.sign : '');
    toast('该类型不支持预览，已开始下载');
    try {
      window.location.href = url;
    } catch (downloadError) {
      window.open(url, '_blank');
    }
  }

  function openPreview(entry, full, dir) {
    var kind = previewKind(entry && entry.name ? entry.name : '');
    if (!previewKindSupported(kind)) {
      if (byId('action-modal')) closeModal();
      startDirectDownload(full, entry);
      return;
    }
    var items = currentItems();
    var files = [];
    var i;
    var index = -1;
    for (i = 0; i < items.length; i++) {
      if (!items[i].isDir) files.push(items[i]);
    }
    for (i = 0; i < files.length; i++) {
      if (files[i].full === full) index = i;
    }
    if (index < 0) {
      files = [{ entry: entry, full: full, dir: dir }];
      index = 0;
    }
    previewState = { items: files, index: index };
    renderPreview();
  }

  /* ---------- 搜索 ---------- */

  function openSearch() {
    var form = makeForm([
      { name: 'keywords', label: '关键词', type: 'string', placeholder: '文件名关键词', full: true },
      {
        name: 'scope',
        label: '搜索范围',
        type: 'select',
        options: [
          { value: '0', label: '全部' },
          { value: '1', label: '只看文件夹' },
          { value: '2', label: '只看文件' }
        ],
        value: '0'
      }
    ], { keywords: '', scope: '0' });
    openModal({
      title: '搜索 /' + (lastSegment(state.path) || '根目录'),
      body: form.element,
      confirmText: '开始搜索',
      onConfirm: function (api) {
        var values = form.read();
        if (!trimText(values.keywords)) {
          api.setError('请输入关键词。');
          return;
        }
        api.setBusy(true, '搜索中…');
        requestJson('POST', '/api/fs/search', {
          parent: state.path,
          keywords: trimText(values.keywords),
          scope: Number(values.scope || 0),
          page: 1,
          per_page: 100,
          password: ''
        }, state.token, function (result) {
          api.setBusy(false, '开始搜索');
          if (!result.ok) {
            api.setError(result.message);
            return;
          }
          state.search = {
            keywords: trimText(values.keywords),
            results: (result.data && result.data.content) || [],
            total: (result.data && result.data.total) || 0
          };
          if (legacyPagingEnabled()) {
            state.legacyPage = 1;
          }
          showSearchBanner('搜索“' + state.search.keywords + '” · ' + state.search.total + ' 项结果');
          closeModal();
          renderCurrentList();
          window.scrollTo(0, 0);
        });
      }
    });
  }

  /* ---------- 文件操作 ---------- */

  function requireSelected(count) {
    var names = selectedNames();
    if (names.length < count) {
      toast('请先选择文件或文件夹', true);
      return null;
    }
    return names;
  }

  function openMkdir() {
    if (!canWrite(8)) {
      if (!state.write) {
        toast('当前目录没有写入权限', true);
      } else if (!state.token) {
        showAuthPrompt('需要登录才能上传');
      } else {
        toast('当前账号没有写入权限', true);
      }
      return;
    }
    if (!state.write) {
      toast('当前目录没有写入权限', true);
      return;
    }
    formModal('新建文件夹', [
      { name: 'name', label: '文件夹名称', type: 'string', full: true, placeholder: '例如：2026 资料' }
    ], { name: '' }, function (values, api) {
      var name = trimText(values.name);
      if (!name || name.indexOf('/') !== -1) {
        api.setError('名称不能为空且不能包含 /。');
        return;
      }
      api.setBusy(true, '创建中…');
      requestJson('POST', '/api/fs/mkdir', { path: joinPath(state.path, name) }, state.token, function (result) {
        api.setBusy(false, '保存');
        if (!result.ok) {
          api.setError(writeFailureMessage(result));
          return;
        }
        closeModal();
        toast('文件夹已创建');
        refreshCurrent();
      });
    });
  }

  function openRename() {
    if (!canWrite(16)) {
      if (!state.write) {
        toast('当前目录没有写入权限', true);
      } else if (!state.token) {
        showAuthPrompt('需要登录才能重命名');
      } else {
        toast('当前账号没有重命名权限', true);
      }
      return;
    }
    var names = requireSelected(1);
    var entry;
    if (!names) {
      return;
    }
    entry = getSelectedEntries()[0];
    formModal('重命名', [
      { name: 'name', label: '新名称', type: 'string', full: true, value: entry.name }
    ], { name: entry.name }, function (values, api) {
      var newName = trimText(values.name);
      if (!newName || newName.indexOf('/') !== -1) {
        api.setError('名称不能为空且不能包含 /。');
        return;
      }
      api.setBusy(true, '保存中…');
      requestJson('POST', '/api/fs/rename', {
        path: joinPath(state.path, entry.name),
        name: newName,
        overwrite: false
      }, state.token, function (result) {
        api.setBusy(false, '保存');
        if (!result.ok) {
          api.setError(writeFailureMessage(result));
          return;
        }
        closeModal();
        toast('重命名成功');
        refreshCurrent();
      });
    });
  }

  function openMoveCopy(mode) {
    var bit = mode === 'copy' ? 64 : 32;
    var names;
    var sourceDir;
    var selectedPath;
    var body;
    var crumbBar;
    var tree;
    var manual;
    var manualInput;
    var selectedLabel;
    var goPath;
    var renderCrumbs;
    var makeFolderRow;
    var loadTree;
    if (!canWrite(bit)) {
      if (!state.write) {
        toast('当前目录没有写入权限', true);
      } else if (!state.token) {
        showAuthPrompt('需要登录才能执行该操作');
      } else {
        toast('当前账号没有该操作权限', true);
      }
      return;
    }
    names = requireSelected(1);
    if (!names) {
      return;
    }
    sourceDir = normalizePath(state.path);
    selectedPath = sourceDir;
    body = el('div', 'mv-picker');
    crumbBar = el('div', 'mv-crumbs');
    tree = el('div', 'mv-tree');
    manual = el('details', 'mv-manual');
    manualInput = el('input', 'field mv-manual-input');
    manualInput.type = 'text';
    manualInput.value = sourceDir;
    manual.appendChild(el('summary', '', '手动输入路径'));
    manual.appendChild(manualInput);

    renderCrumbs = function () {
      var parts = pathParts(selectedPath);
      var i;
      var button;
      clear(crumbBar);
      button = el('button', 'mv-crumb', '根目录');
      button.type = 'button';
      on(button, 'click', function () { goPath('/'); });
      crumbBar.appendChild(button);
      for (i = 0; i < parts.length; i++) {
        crumbBar.appendChild(el('span', 'mv-crumb-sep', '/'));
        button = el('button', 'mv-crumb' + (i === parts.length - 1 ? ' current' : ''), parts[i].name);
        button.type = 'button';
        (function (target, isLast) {
          on(button, 'click', function () { goPath(target); });
        })(parts[i].path, i === parts.length - 1);
        crumbBar.appendChild(button);
      }
      if (selectedLabel) setText(selectedLabel, selectedPath === '/' ? '根目录' : selectedPath);
    };

    makeFolderRow = function (name, path, current) {
      var wrap = el('div', 'mv-node');
      var head = el('div', 'mv-row' + (current ? ' current' : ''));
      var arrow = el('button', 'mv-arrow', '▸');
      var label = el('button', 'mv-label');
      var children = el('div', 'mv-children is-hidden');
      var loaded = false;
      var open = false;
      arrow.type = 'button';
      label.type = 'button';
      label.appendChild(el('span', 'mv-folder-ico', '📁'));
      label.appendChild(el('span', 'mv-folder-name', name));
      on(arrow, 'click', function (event) {
        preventDefault(event);
        if (!loaded) {
          loaded = true;
          loadTree(path, children);
        }
        open = !open;
        if (open) removeClass(children, 'is-hidden');
        else addClass(children, 'is-hidden');
        removeClass(arrow, 'open');
        removeClass(arrow, 'closed');
        addClass(arrow, open ? 'open' : 'closed');
      });
      on(label, 'click', function (event) {
        preventDefault(event);
        goPath(path);
      });
      head.appendChild(arrow);
      head.appendChild(label);
      wrap.appendChild(head);
      wrap.appendChild(children);
      return wrap;
    };

    loadTree = function (path, container) {
      var loading = el('div', 'mv-loading', '加载中…');
      clear(container);
      container.appendChild(loading);
      requestJson('POST', '/api/fs/list', {
        path: normalizePath(path),
        password: '',
        page: 1,
        per_page: 0,
        refresh: false
      }, state.token, function (result) {
        var data;
        var content;
        var i;
        var entry;
        var child;
        if (!container.parentNode) return;
        clear(container);
        if (!result.ok) {
          container.appendChild(el('div', 'mv-empty', '目录读取失败：' + (result.message || '未知错误')));
          return;
        }
        data = result.data || {};
        content = isArray(data.content) ? data.content : [];
        for (i = 0; i < content.length; i++) {
          entry = content[i];
          if (!entry || !(entry.is_dir === true || entry.is_dir === 'true')) continue;
          child = joinPath(path, entry.name);
          container.appendChild(makeFolderRow(entry.name, child, false));
        }
        if (!container.children.length) {
          container.appendChild(el('div', 'mv-empty', '无子目录'));
        }
      });
    };

    goPath = function (path) {
      var normalized = normalizePath(path || '/');
      selectedPath = normalized;
      manualInput.value = normalized;
      renderCrumbs();
      clear(tree);
      selectedLabel = el('div', 'mv-current-path', normalized === '/' ? '根目录' : normalized);
      tree.appendChild(selectedLabel);
      var childBox = el('div', 'mv-root-children');
      tree.appendChild(childBox);
      loadTree(normalized, childBox);
    };

    body.appendChild(crumbBar);
    body.appendChild(tree);
    if (canWrite(8)) {
      var mkdirRow = el('div', 'mv-new-row');
      var mkdirBtn = el('button', 'btn btn-ghost', '＋ 新建文件夹');
      mkdirBtn.type = 'button';
      on(mkdirBtn, 'click', function () {
        var name = window.prompt('新建文件夹名称');
        if (!name) return;
        name = trimText(name);
        if (!name || name.indexOf('/') !== -1) {
          toast('名称不能为空且不能包含 /。', true);
          return;
        }
        requestJson('POST', '/api/fs/mkdir', { path: joinPath(selectedPath, name) }, state.token, function (result) {
          if (!result.ok) {
            toast(writeFailureMessage(result), true);
            return;
          }
          toast('文件夹已创建');
          goPath(selectedPath);
        });
      });
      mkdirRow.appendChild(mkdirBtn);
      body.appendChild(mkdirRow);
    }
    body.appendChild(manual);
    goPath(sourceDir);

    openModal({
      title: mode === 'copy' ? '复制到…' : '移动到…',
      body: body,
      wide: true,
      confirmText: mode === 'copy' ? '开始复制' : '开始移动',
      onConfirm: function (api) {
        var dest = selectedPath;
        if (manual.open) {
          dest = normalizePath(trimText(manualInput.value));
        }
        if (!dest) {
          api.setError('请选择目标目录。');
          return;
        }
        if (dest === sourceDir) {
          api.setError('目标目录与源目录相同，请选择其他目录。');
          return;
        }
        api.setBusy(true, mode === 'copy' ? '复制中…' : '移动中…');
        requestJson('POST', mode === 'copy' ? '/api/fs/copy' : '/api/fs/move', {
          src_dir: sourceDir,
          dst_dir: dest,
          names: names,
          overwrite: false,
          skip_existing: false,
          merge: false,
          follow_seed: false
        }, state.token, function (result) {
          api.setBusy(false, mode === 'copy' ? '开始复制' : '开始移动');
          if (!result.ok) {
            api.setError(writeFailureMessage(result));
            return;
          }
          closeModal();
          toast(mode === 'copy' ? '复制任务已提交' : '移动成功');
          refreshCurrent();
        });
      }
    });
  }

  function openDelete() {
    if (!canWrite(128)) {
      if (!state.write) {
        toast('当前目录没有写入权限', true);
      } else if (!state.token) {
        showAuthPrompt('需要登录才能删除');
      } else {
        toast('当前账号没有删除权限', true);
      }
      return;
    }
    var names = requireSelected(1);
    if (!names) {
      return;
    }
    confirmAction('删除确认', '确定删除以下 ' + names.length + ' 项吗？此操作不可撤销。\n\n' + names.join('\n'), function (api) {
      api.setBusy(true, '删除中…');
      requestJson('POST', '/api/fs/remove', {
        dir: state.path,
        names: names,
        follow_seed: false
      }, state.token, function (result) {
        api.setBusy(false, '确认删除');
        if (!result.ok) {
          api.setError(writeFailureMessage(result));
          return;
        }
        closeModal();
        toast('删除成功');
        refreshCurrent();
      });
    }, true);
  }

  /* ---------- 上传 ---------- */

  function progressBody(titleText) {
    var wrap = el('div');
    var pathLine = el('p', '', titleText);
    var track = el('div', 'progress-track');
    var bar = el('div', 'progress-bar');
    var text = el('span', 'progress-text', '准备中…');
    track.appendChild(bar);
    wrap.appendChild(pathLine);
    wrap.appendChild(el('div', 'progress-wrap')).appendChild(track);
    wrap.appendChild(text);
    return { element: wrap, bar: bar, text: text };
  }

  /** 大文件走 /api/fs/multipart/*：4MB 分片。 */
  function uploadMultipart(file, targetPath, overwrite, onProgress, onDone) {
    var finished = false, uploadId = '', chunkSize = 4 * 1024 * 1024, totalChunks = 0, chunkIndex = 0, uploaded = 0;
    function finish(result) { if (finished) return; finished = true; onDone(result); }
    function fail(message) { finish({ ok: false, message: message || '上传中断，服务可能已重启。' }); }
    function headers(xhr) {
      xhr.setRequestHeader('File-Path', encodeURIComponent(targetPath));
      xhr.setRequestHeader('Overwrite', overwrite ? 'true' : 'false');
      xhr.setRequestHeader('Last-Modified', String(file.lastModified || new Date().getTime()));
      if (state.token) xhr.setRequestHeader('Authorization', state.token);
    }
    function complete() {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/fs/multipart/complete', true);
      xhr.setRequestHeader('X-Upload-Id', uploadId);
      if (state.token) xhr.setRequestHeader('Authorization', state.token);
      xhr.timeout = 180000;
      xhr.onload = function () {
        var parsed = null; try { parsed = JSON.parse(xhr.responseText || '{}'); } catch (e) { }
        if (parsed && Number(parsed.code) === 200) finish({ ok: true, data: parsed.data });
        else fail((parsed && parsed.message) || '上传完成失败。');
      };
      xhr.onerror = function () { fail('上传中断，服务可能已重启，请刷新页面重试。'); };
      xhr.ontimeout = function () { fail('上传超时，服务可能已重启。'); };
      xhr.send(null);
    }
    function sendChunk(attempt) {
      if (chunkIndex >= totalChunks) { complete(); return; }
      var start = chunkIndex * chunkSize, end = Math.min(file.size, start + chunkSize), blob = file.slice(start, end);
      var xhr = new XMLHttpRequest();
      xhr.open('PUT', '/api/fs/multipart/chunk', true);
      xhr.setRequestHeader('X-Upload-Id', uploadId);
      xhr.setRequestHeader('X-Chunk-Index', String(chunkIndex));
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      if (state.token) xhr.setRequestHeader('Authorization', state.token);
      xhr.timeout = 180000;
      xhr.onload = function () {
        var parsed = null; try { parsed = JSON.parse(xhr.responseText || '{}'); } catch (e) { }
        var code = parsed ? Number(parsed.code) : 0;
        if (code === 200) {
          uploaded += (end - start);
          if (onProgress) onProgress(uploaded, file.size);
          chunkIndex++; sendChunk(0); return;
        }
        if ((code === 429 || code === 409) && attempt < 6) { window.setTimeout(function () { sendChunk(attempt + 1); }, 400); return; }
        fail((parsed && parsed.message) || '分片上传失败。');
      };
      xhr.onerror = function () { if (attempt < 2) { window.setTimeout(function () { sendChunk(attempt + 1); }, 500); return; } fail('上传中断，服务可能已重启，请刷新页面重试。'); };
      xhr.ontimeout = function () { fail('上传超时，服务可能已重启。'); };
      xhr.send(blob);
    }
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/fs/multipart/init', true);
      headers(xhr);
      xhr.setRequestHeader('X-File-Size', String(file.size));
      xhr.setRequestHeader('X-Chunk-Size', String(chunkSize));
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.timeout = 30000;
      xhr.onload = function () {
        var parsed = null; try { parsed = JSON.parse(xhr.responseText || '{}'); } catch (e) { }
        if (!parsed || Number(parsed.code) !== 200 || !parsed.data || !parsed.data.upload_id) { fail((parsed && parsed.message) || '无法初始化分片上传。'); return; }
        uploadId = parsed.data.upload_id;
        chunkSize = Number(parsed.data.chunk_size) || chunkSize;
        totalChunks = Number(parsed.data.total_chunks) || Math.ceil(file.size / chunkSize);
        if (onProgress) onProgress(0, file.size);
        sendChunk(0);
      };
      xhr.onerror = function () { fail('上传中断，服务可能已重启，请刷新页面重试。'); };
      xhr.ontimeout = function () { fail('初始化上传超时。'); };
      xhr.send(null);
    } catch (e) { fail('无法发起上传：' + e.message); }
  }

  function uploadSingle(file, targetPath, method, overwrite, onProgress, onDone) {
    var xhr = new XMLHttpRequest();
    var form;
    var finished = false;
    var useForm = method === 'form' || (method === 'auto' && file.size < 8 * 1024 * 1024);

    function finish(result) {
      if (finished) {
        return;
      }
      finished = true;
      onDone(result);
    }

    if (file.size >= 64 * 1024 * 1024) {
      uploadMultipart(file, targetPath, overwrite, onProgress, finish);
      return;
    }

    try {
      xhr.open('PUT', useForm ? '/api/fs/form' : '/api/fs/put', true);
      xhr.setRequestHeader('File-Path', encodeURIComponent(targetPath));
      xhr.setRequestHeader('As-Task', 'false');
      xhr.setRequestHeader('Last-Modified', String(file.lastModified || new Date().getTime()));
      xhr.setRequestHeader('Password', '');
      xhr.setRequestHeader('Overwrite', overwrite ? 'true' : 'false');
      if (state.token) {
        xhr.setRequestHeader('Authorization', state.token);
      }
      if (!useForm) {
        xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      }
    } catch (error) {
      finish({ ok: false, message: '无法发起上传：' + error.message });
      return;
    }

    if (xhr.upload) {
      xhr.upload.onprogress = function (event) {
        if (event.lengthComputable && onProgress) {
          onProgress(event.loaded, event.total);
        }
      };
    }

    xhr.onreadystatechange = function () {
      var parsed = null;
      if (xhr.readyState !== 4) {
        return;
      }
      if (xhr.status === 0) {
        finish({ ok: false, message: '上传失败：网络连接中断。' });
        return;
      }
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch (error) {
        parsed = null;
      }
      if (!parsed) {
        finish({ ok: false, message: '上传失败：服务器返回无法解析的数据。' });
        return;
      }
      if (Number(parsed.code) !== 200) {
        finish({ ok: false, message: parsed.message || '上传失败。', code: Number(parsed.code) || xhr.status });
        return;
      }
      finish({ ok: true, data: parsed.data });
    };

    xhr.onerror = function () {
      finish({ ok: false, message: '上传失败：网络错误。' });
    };

    try {
      if (useForm) {
        form = new FormData();
        form.append('file', file);
        xhr.send(form);
      } else {
        xhr.send(file);
      }
    } catch (error) {
      finish({ ok: false, message: '上传失败：' + error.message });
    }
  }

  function uploadFiles(files, targetPath, method, overwrite, ui, done) {
    var index = 0;
    var total = files.length;

    function next() {
      var file;
      if (index >= total) {
        done(null);
        return;
      }
      file = files[index];
      setText(ui.text, '正在上传 ' + (index + 1) + '/' + total + '：' + file.name);
      setText(ui.bar, '');
      ui.bar.style.width = '0%';
      uploadSingle(file, joinPath(targetPath, file.name), method, overwrite, function (loaded, totalBytes) {
        var percent = totalBytes ? Math.round(loaded / totalBytes * 100) : 0;
        ui.bar.style.width = percent + '%';
        setText(ui.text, '正在上传 ' + (index + 1) + '/' + total + '：' + file.name + ' · ' + percent + '%');
      }, function (result) {
        if (!result.ok) {
          done(result);
          return;
        }
        index = index + 1;
        next();
      });
    }
    next();
  }

  function openUpload(presetFiles) {
    if (IS_IE9) {
      toast('IE9 不支持上传，请使用现代浏览器', true);
      return;
    }
    if (!canWrite(8)) {
      if (!state.write) {
        toast('当前目录没有写入权限', true);
      } else if (!state.token) {
        showAuthPrompt('需要登录才能上传');
      } else {
        toast('当前账号没有上传权限', true);
      }
      return;
    }
    if (!state.write) {
      toast('当前目录没有写入权限', true);
      return;
    }
    var files = presetFiles || null;
    var body = el('div');
    var fileInput = el('input', 'form-input');
    var modeSelect = el('select', 'form-select');
    var overwrite = el('input');
    var info = el('p', 'form-help', '目标目录：' + state.path);
    var progress = progressBody('等待选择文件…');
    var modeWrap = el('div', 'form-item full');
    var fileWrap = el('div', 'form-item full');
    var checkWrap = el('label', 'form-check');
    var mode;
    var option;

    fileInput.type = 'file';
    fileInput.multiple = true;
    fileWrap.appendChild(fileLabel('选择文件'));
    fileWrap.appendChild(fileInput);
    fileWrap.appendChild(el('span', 'form-help', '支持多选；拖拽文件到页面也可上传。'));
    option = el('option', '', '自动（小于 8MB 表单，其余流式）');
    option.value = 'auto';
    modeSelect.appendChild(option);
    option = el('option', '', '表单上传 /api/fs/form');
    option.value = 'form';
    modeSelect.appendChild(option);
    option = el('option', '', '流式上传 /api/fs/put');
    option.value = 'put';
    modeSelect.appendChild(option);
    modeWrap.appendChild(fileLabel('上传方式'));
    modeWrap.appendChild(modeSelect);
    body.appendChild(fileWrap);
    body.appendChild(modeWrap);
    overwrite.type = 'checkbox';
    checkWrap.appendChild(overwrite);
    checkWrap.appendChild(document.createTextNode('覆盖同名文件'));
    body.appendChild(checkWrap);
    body.appendChild(info);
    body.appendChild(progress.element);
    addClass(progress.element, 'is-hidden');

    openModal({
      title: '上传到 ' + state.path,
      body: body,
      confirmText: '开始上传',
      onConfirm: function (api) {
        var list;
        var selectedFiles = [];
        var i;
        if (files && files.length) {
          list = files;
        } else {
          list = fileInput.files;
        }
        if (!list || !list.length) {
          api.setError('请选择要上传的文件。');
          return;
        }
        for (i = 0; i < list.length; i++) {
          selectedFiles.push(list[i]);
        }
        mode = modeSelect.value;
        removeClass(progress.element, 'is-hidden');
        api.setBusy(true, '上传中…');
        uploadFiles(selectedFiles, state.path, mode, overwrite.checked, progress, function (result) {
          if (result) {
            api.setBusy(false, '重新上传');
            if (result.code === 401) {
              closeModal();
              handleSessionExpired();
              return;
            }
            if (result.code === 403) {
              closeModal();
              showError('该目录不允许写入');
              return;
            }
            api.setError(writeFailureMessage(result));
            return;
          }
          closeModal();
          toast('上传完成');
          refreshCurrent();
        });
      }
    });
  }

  function fileLabel(text) {
    return el('label', 'form-label', text);
  }

  function fileWrapper(input) {
    var wrap = el('div');
    wrap.appendChild(fileLabel('选择文件'));
    wrap.appendChild(input);
    wrap.appendChild(el('span', 'form-help', '支持多选；拖拽文件到页面也可上传。'));
    return wrap;
  }

  /* ---------- 打包下载 ---------- */

  function collectFiles(items, prefix, callback) {
    var results = [];
    var index = 0;

    function next() {
      var item;
      if (index >= items.length) {
        callback(null, results);
        return;
      }
      item = items[index];
      index = index + 1;
      if (!item.isDir) {
        results.push({ full: item.full, name: prefix + item.entry.name, sign: item.entry.sign, size: Number(item.entry.size || 0) });
        next();
        return;
      }
      requestJson('POST', '/api/fs/list', {
        path: item.full,
        password: '',
        page: 1,
        per_page: 0,
        refresh: false
      }, state.token, function (result) {
        var content;
        var children;
        var i;
        if (!result.ok) {
          callback(result.message || '读取目录失败');
          return;
        }
        content = (result.data && result.data.content) || [];
        children = [];
        for (i = 0; i < content.length; i++) {
          children.push(itemForEntry(content[i], item.full));
        }
        collectFiles(children, prefix + item.entry.name + '/', function (err, nested) {
          var j;
          if (err) {
            callback(err);
            return;
          }
          for (j = 0; j < nested.length; j++) {
            results.push(nested[j]);
          }
          next();
        });
      });
    }
    next();
  }

  function startPackageDownload() {
    var selected = getSelectedEntries();
    var items;
    var prefix;
    var totalSize = 0;
    var i;
    var progress = progressBody('正在整理文件列表…');
    var modal = openModal({
      title: '打包下载',
      body: progress.element,
      hideConfirm: true
    });

    if (selected.length) {
      items = [];
      for (i = 0; i < selected.length; i++) {
        items.push(itemForEntry(selected[i], state.path));
      }
      prefix = '';
    } else {
      items = [itemForEntry({ name: lastSegment(state.path) || 'OpenStarCloud', is_dir: true, size: 0, modified: '' }, state.path)];
      items[0].full = state.path;
      items[0].isDir = true;
      prefix = '';
    }

    if (items.length === 1 && !items[0].isDir) {
      closeModal();
      window.open(downloadUrlFor(items[0]), '_blank');
      return;
    }

    collectFiles(items, prefix, function (err, files) {
      var index = 0;
      var zipFiles = [];
      if (err) {
        modal.setBody(el('div', 'empty-state', '打包失败：' + err));
        return;
      }
      if (!files.length) {
        modal.setBody(el('div', 'empty-state', '没有可打包的文件。'));
        return;
      }
      for (i = 0; i < files.length; i++) {
        totalSize += files[i].size;
      }
      if (totalSize > 300 * 1024 * 1024) {
        modal.setBody(el('div', 'empty-state', '文件总大小超过 300 MB，浏览器打包可能导致内存不足。'));
        return;
      }
      setText(progress.text, '共 ' + files.length + ' 个文件，准备下载…');

      function fetchNext() {
        var file;
        if (index >= files.length) {
          var blob = createZipBlob(zipFiles);
          var name = (lastSegment(state.path) || 'OpenStarCloud') + '.zip';
          if (!blob) {
            modal.setBody(el('div', 'empty-state', '当前浏览器不支持生成 ZIP。'));
            return;
          }
          downloadBlob(blob, name);
          closeModal();
          toast('打包完成，开始下载');
          return;
        }
        file = files[index];
        setText(progress.text, '正在下载 ' + (index + 1) + '/' + files.length + '：' + file.name);
        requestBinary(buildDownloadUrl(file.full, file.sign), state.token, function (result) {
          if (!result.ok) {
            modal.setBody(el('div', 'empty-state', '打包失败：' + file.name + '，' + result.message));
            return;
          }
          zipFiles.push({ name: file.name, data: new Uint8Array(result.buffer) });
          index = index + 1;
          progress.bar.style.width = Math.round(index / files.length * 100) + '%';
          fetchNext();
        });
      }
      fetchNext();
    });
  }

  function downloadBlob(blob, name) {
    var url = window.URL.createObjectURL(blob);
    var link = el('a');
    link.href = url;
    link.download = name;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(function () {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      window.URL.revokeObjectURL(url);
    }, 30000);
  }

  /* ---------- 分享 ---------- */

  function randomPassword() {
    var chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var text = '';
    var i;
    for (i = 0; i < 6; i++) {
      text += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return text;
  }

  function buildShareLink(id) {
    var pathname = window.location.pathname || '/';
    pathname = pathname.replace(/index\.html$/i, '');
    if (pathname.charAt(pathname.length - 1) !== '/') {
      pathname += '/';
    }
    return window.location.origin + pathname + '#/s/' + encodeURIComponent(id);
  }

  function isoOrNull(value) {
    var text = trimText(value);
    var date;
    if (!text) {
      return null;
    }
    date = new Date(text.replace(' ', 'T'));
    if (isNaN(date.getTime())) {
      return text;
    }
    return date.toISOString();
  }

  function openShareDialog(presetPaths) {
    if (!hasPermission(16384)) {
      if (!state.user) {
        showAuthPrompt('请先登录后再创建分享。');
      } else {
        toast('当前账号没有创建分享权限', true);
      }
      return;
    }
    var selected = getSelectedEntries();
    var paths = presetPaths || [];
    var i;
    if (!paths.length) {
      for (i = 0; i < selected.length; i++) {
        paths.push(joinPath(state.path, selected[i].name));
      }
    }
    if (!paths.length) {
      paths = [state.path];
    }
    formModal('创建分享', [
      { name: 'files', label: '分享路径（每行一个）', type: 'text', full: true, value: paths.join('\n') },
      { name: 'id', label: '自定义分享 ID（可空）', type: 'string', value: '' },
      { name: 'pwd', label: '访问密码（可空）', type: 'string', value: '' },
      { name: 'expires', label: '过期时间（可空，如 2026-12-31 23:59:59）', type: 'string', value: '' },
      { name: 'max_accessed', label: '最大访问次数（0 为不限）', type: 'number', value: 0 },
      { name: 'remark', label: '备注', type: 'string', full: true, value: '' },
      { name: 'readme', label: '分享公告', type: 'text', full: true, value: '' }
    ], { files: paths.join('\n'), id: '', pwd: '', expires: '', max_accessed: 0, remark: '', readme: '' }, function (values, api) {
      var files = [];
      var lines = String(values.files || '').split('\n');
      var j;
      for (j = 0; j < lines.length; j++) {
        if (trimText(lines[j])) {
          files.push(normalizePath(trimText(lines[j])));
        }
      }
      if (!files.length) {
        api.setError('至少需要一个分享路径。');
        return;
      }
      api.setBusy(true, '创建中…');
      requestJson('POST', '/api/share/create', {
        id: trimText(values.id) || undefined,
        files: files,
        expires: isoOrNull(values.expires),
        pwd: values.pwd || '',
        max_accessed: Number(values.max_accessed || 0),
        order_by: '',
        order_direction: '',
        extract_folder: '',
        remark: values.remark || '',
        readme: values.readme || '',
        header: '',
        disabled: false
      }, state.token, function (result) {
        var data;
        var link;
        api.setBusy(false, '创建分享');
        if (!result.ok) {
          api.setError(result.message);
          return;
        }
        data = result.data || {};
        link = buildShareLink(data.id || trimText(values.id));
        closeModal();
        var body = el('div');
        body.appendChild(el('p', '', '分享已创建，链接如下：'));
        body.appendChild(el('div', 'share-link-box', link));
        var copy = el('button', 'btn btn-primary', '复制链接');
        on(copy, 'click', function () {
          copyText(link);
        });
        var open = el('a', 'btn btn-ghost', '打开分享');
        open.href = '#/s/' + encodeURIComponent(data.id || values.id);
        var actions = el('div', 'preview-actions');
        actions.appendChild(copy);
        actions.appendChild(document.createTextNode(' '));
        actions.appendChild(open);
        body.appendChild(actions);
        openModal({ title: '分享创建成功', body: body, hideConfirm: true });
      });
    }, { wide: true });
  }

  function renderShare(id) {
    var panel = byId('share-panel');
    var body = el('div', 'loading-state', '正在加载分享…');
    clear(panel);
    panel.appendChild(body);
    requestJson('GET', '/api/share/get?id=' + encodeURIComponent(id), null, state.token, function (result) {
      var data;
      var i;
      if (!result.ok) {
        clear(panel);
        panel.appendChild(el('h2', 'share-heading', '分享不可用'));
        panel.appendChild(el('p', 'share-sub', result.message));
        return;
      }
      data = result.data || {};
      clear(panel);
      panel.appendChild(el('h2', 'share-heading', data.remark || 'OpenStarCloud 分享'));
      panel.appendChild(el('p', 'share-sub', '分享 ID：' + data.id + ' · 访问 ' + (data.accessed || 0) + ' 次' + (data.expires ? ' · 到期 ' + data.expires : '')));
      if (data.readme) {
        var shareReadme = el('div', 'md-body');
        shareReadme.innerHTML = renderMarkdown(data.readme);
        panel.appendChild(shareReadme);
      }
      var files = el('div', 'share-files');
      for (i = 0; i < (data.files || []).length; i++) {
        var row = el('div', 'share-file', data.files[i]);
        files.appendChild(row);
      }
      panel.appendChild(files);
      panel.appendChild(el('p', 'form-help', '分享文件下载请使用 OpenList 的 /sd/ 链接；当前轻前端展示分享元信息。'));
      var back = el('button', 'btn btn-ghost', '返回文件浏览');
      on(back, 'click', function () {
        navigateFiles('/');
      });
      panel.appendChild(back);
    });
  }

  /* ---------- 主题/错误等界面事件 ---------- */

  function openAbout() {
    var origin = '';
    if (window.location && window.location.protocol && window.location.host) {
      origin = window.location.protocol + '//' + window.location.host;
    }
    setText(byId('about-version'), APP_VERSION);
    setText(byId('about-version-card'), APP_VERSION);
    setText(byId('about-build'), APP_BUILD_TIME);
    setText(byId('about-site'), state.siteTitle || PROJECT_NAME);
    if (byId('about-backend')) {
      setText(byId('about-backend'), '同源 API');
    }
    addClass(byId('about-modal'), 'show');
    addClass(document.body, 'modal-open');
    byId('about-modal').setAttribute('aria-hidden', 'false');
    lockPageScroll();
  }

  function closeAbout() {
    if (!hasClass(byId('about-modal'), 'show')) return;
    removeClass(byId('about-modal'), 'show');
    removeClass(document.body, 'modal-open');
    byId('about-modal').setAttribute('aria-hidden', 'true');
    unlockPageScroll();
  }

  function sanitizeCustomHtml(html) {
    var box = document.createElement('div');
    var scripts;
    var nodes;
    var i;
    var j;
    var attr;
    box.innerHTML = String(html || '');
    scripts = box.querySelectorAll('script, iframe, object, embed');
    for (i = scripts.length - 1; i >= 0; i--) {
      if (scripts[i].parentNode) scripts[i].parentNode.removeChild(scripts[i]);
    }
    nodes = box.querySelectorAll('*');
    for (i = 0; i < nodes.length; i++) {
      for (j = nodes[i].attributes.length - 1; j >= 0; j--) {
        attr = nodes[i].attributes[j];
        if (/^on/i.test(attr.name) || (/^(href|src)$/i.test(attr.name) && /^\s*javascript:/i.test(attr.value))) {
          nodes[i].removeAttribute(attr.name);
        }
      }
    }
    return box.innerHTML;
  }

  function customContentKey(which) {
    return 'osc_custom_' + which + '_' + (location.host || 'site');
  }

  function renderCustomSiteContent(headerHtml, footerHtml) {
    var header = byId('custom-site-header');
    var footer = byId('custom-site-footer');
    if (header) header.innerHTML = headerHtml ? sanitizeCustomHtml(headerHtml) : '';
    if (footer) footer.innerHTML = footerHtml ? sanitizeCustomHtml(footerHtml) : '';
  }

  function applyCustomSiteContent() {
    requestJson('GET', '/api/site-custom-content', null, state.token, function (result) {
      var data = result && result.ok && result.data ? result.data : {};
      window.__OSC_CUSTOM_CONTENT__ = {
        header: data.header || '',
        footer: data.footer || ''
      };
      renderCustomSiteContent(window.__OSC_CUSTOM_CONTENT__.header, window.__OSC_CUSTOM_CONTENT__.footer);
    });
  }

  function bindEvents() {
    /* 卡片右上角的退出登录：静态 DOM 里就有，登录态下显示 */
    if (byId('admin-logout-head') && !byId('admin-logout-head').__oscLogoutBound) {
      byId('admin-logout-head').__oscLogoutBound = true;
      on(byId('admin-logout-head'), 'click', logout);
    }
    on(byId('brand-home'), 'click', function (event) {
      preventDefault(event);
      navigateFiles('/');
    });
    on(byId('nav-files'), 'click', function () {
      navigateFiles(state.path);
    });
    on(byId('theme-btn'), 'click', function () {
      setTheme(hasClass(document.documentElement, 'theme-light') ? 'dark' : 'light');
    });
    on(document, 'fullscreenchange', function () {
      var active = !!(document.fullscreenElement || document.webkitFullscreenElement);
      var dialog = byId('action-dialog');
      if (!active && dialog) {
        removeClass(dialog, 'is-preview-fullscreen');
        removeClass(dialog, 'fs-ui-hidden');
        try {
          var exitFill = document.createEvent('Event');
          exitFill.initEvent('osc-preview-fill', true, true);
          document.dispatchEvent(exitFill);
        } catch (exitFillError) { /* 忽略 */ }
      }
      updatePreviewFullscreenLabel();
    });
    on(document, 'webkitfullscreenchange', function () {
      var active = !!(document.fullscreenElement || document.webkitFullscreenElement);
      var dialog = byId('action-dialog');
      if (!active && dialog) {
        removeClass(dialog, 'is-preview-fullscreen');
        removeClass(dialog, 'fs-ui-hidden');
        try {
          var exitFill = document.createEvent('Event');
          exitFill.initEvent('osc-preview-fill', true, true);
          document.dispatchEvent(exitFill);
        } catch (exitFillError) { /* 忽略 */ }
      }
      updatePreviewFullscreenLabel();
    });
    on(byId('context-btn'), 'click', function () {
      if (!state.token) {
        return;
      }
      if (state.route && state.route.type === 'admin') {
        navigateFiles('/');
      } else {
        navigateAdmin(state.user && state.user.role === 2 ? state.adminPage : 'profile');
      }
    });
    on(byId('compat-btn'), 'click', function () {
      window.location.href = window.COMPAT_ENTRY || '/compat/entry.html';
    });
    on(byId('login-btn'), 'click', function () {
      if (state.token) {
        navigateAdmin(state.user && state.user.role === 2 ? state.adminPage : 'profile');
      } else {
        openLogin();
      }
    });
    on(byId('announcement-min'), 'click', minimizeAnnouncement);
    on(byId('announcement-close'), 'click', closeAnnouncement);
    on(byId('announcement-mini'), 'click', function (event) {
      if (state.announcementDragMoved) {
        preventDefault(event);
        state.announcementDragMoved = false;
        return;
      }
      expandAnnouncement(true);
    });
    on(byId('announcement-card'), 'mouseenter', clearAnnouncementTimer);
    on(byId('announcement-card'), 'mouseleave', scheduleAnnouncementCollapse);
    on(byId('announcement-card'), 'transitionend', function (event) {
      if (state.announcementAnimating &&
          (event.propertyName === 'opacity' || event.propertyName === 'transform')) {
        finishAnnouncementCollapse();
      }
    });
    on(byId('login-form'), 'submit', handleLogin);
    on(byId('login-close'), 'click', closeLogin);
    on(byId('guest-btn'), 'click', closeLogin);
    on(byId('about-btn'), 'click', openAbout);
    on(byId('header-toggle'), 'click', toggleHeaderPanel);
    on(byId('about-github'), 'click', function (event) {
      preventDefault(event);
      toast('GitHub 地址待补充');
    });
    on(byId('about-compat'), 'click', function () {
      window.location.href = window.COMPAT_ENTRY || '/compat/entry.html';
    });
    on(byId('about-close'), 'click', closeAbout);
    on(byId('about-ok'), 'click', closeAbout);
    on(byId('error-close'), 'click', hideError);
    on(byId('error-action'), 'click', function () {
      openLogin();
    });
    on(byId('back-btn'), 'click', function () {
      navigateFiles(parentPath(state.path));
    });
    on(byId('refresh-btn'), 'click', function () {
      loadList(state.path, true);
    });
    on(byId('btn-download'), 'click', startPackageDownload);
    on(byId('tiny-refresh'), 'click', function () {
      loadList(state.path, true);
    });
    on(byId('search-btn'), 'click', openSearch);
    on(byId('search-clear'), 'click', function () {
      state.search = null;
      if (legacyPagingEnabled()) {
        state.legacyPage = 1;
      }
      hideSearchBanner();
      renderCurrentList();
    });
    on(byId('select-clear'), 'click', clearSelection);
    on(byId('select-exit'), 'click', function () { setSelectMode(false); });
    on(byId('sel-download'), 'click', function () { if (byId('btn-download')) byId('btn-download').click(); });
    on(byId('sel-move'), 'click', function () { if (byId('btn-move')) byId('btn-move').click(); });
    on(byId('sel-copy'), 'click', function () { if (byId('btn-copy')) byId('btn-copy').click(); });
    on(byId('sel-delete'), 'click', function () { if (byId('btn-delete')) byId('btn-delete').click(); });
    on(byId('fab-toggle'), 'click', toggleFab);
    on(byId('fab-overlay'), 'click', closeFab);
    on(byId('readme-toggle'), 'click', function () {
      setReadmeOpen(!state.readmeOpen, true);
    });
    on(byId('select-all'), 'change', function () {
      var items = currentItems();
      var i;
      state.selected = {};
      if (byId('select-all').checked) {
        for (i = 0; i < items.length; i++) {
          state.selected[selectionKey(items[i].entry.name)] = true;
        }
      }
      renderCurrentList();
    });
    on(byId('sort-select'), 'change', function () {
      state.sortBy = byId('sort-select').value;
      syncSortControls();
      renderCurrentList();
    });
    on(byId('sort-order'), 'change', function () {
      state.sortDesc = byId('sort-order').value === 'desc';
      syncSortControls();
      renderCurrentList();
    });
    on(byId('sort-legacy'), 'change', function () {
      var parts = String(byId('sort-legacy').value || 'name_asc').split('_');
      state.sortBy = parts[0] || 'name';
      state.sortDesc = parts[1] === 'desc';
      syncSortControls();
      renderCurrentList();
    });
    on(byId('filter-input'), 'keyup', function () {
      state.filter = byId('filter-input').value;
      if (legacyPagingEnabled()) {
        state.legacyPage = 1;
      }
      renderCurrentList();
    });
    on(byId('view-toggle'), 'click', function () {
      state.view = state.view === 'grid' ? 'list' : 'grid';
      storageSet(VIEW_KEY, state.view);
      updateViewButtonLabel();
      renderCurrentList();
    });
    on(byId('action-close'), 'click', closeModal);
    on(byId('action-cancel'), 'click', closeModal);
    on(byId('action-modal'), 'click', function (event) {
      if (eventTarget(event) === byId('action-modal')) {
        closeModal();
      }
    });
    on(byId('login-modal'), 'click', function (event) {
      if (eventTarget(event) === byId('login-modal')) {
        closeLogin();
      }
    });
    on(byId('about-modal'), 'click', function (event) {
      if (eventTarget(event) === byId('about-modal')) {
        closeAbout();
      }
    });
    on(document, 'keydown', function (event) {
      var key = event ? (event.keyCode || event.which) : 0;
      if (key === 27) {
        if (hasClass(byId('action-dialog'), 'is-preview-fullscreen')) {
          preventDefault(event);
          setPreviewFullscreen(false);
          return;
        }
        closeLogin();
        closeModal();
        closeFab();
        closeAbout();
      } else if (previewState && hasClass(byId('action-modal'), 'show') && (key === 37 || key === 39)) {
        preventDefault(event);
        showPreviewPager();
        previewFullscreenPage(key === 37 ? -1 : 1);
      }
    });

    on(byId('drop-overlay'), 'click', function () {
      dragDepth = 0;
      addClass(byId('drop-overlay'), 'is-hidden');
    });
    on(byId('browser-view'), 'dragenter', function (event) {
      preventDefault(event);
      dragDepth = dragDepth + 1;
      if (canWrite(8)) {
        removeClass(byId('drop-overlay'), 'is-hidden');
      }
    });
    on(byId('browser-view'), 'dragover', function (event) {
      preventDefault(event);
    });
    on(byId('browser-view'), 'dragleave', function (event) {
      preventDefault(event);
      dragDepth = dragDepth - 1;
      if (dragDepth <= 0) {
        dragDepth = 0;
        addClass(byId('drop-overlay'), 'is-hidden');
      }
    });
    on(byId('browser-view'), 'drop', function (event) {
      var files;
      preventDefault(event);
      dragDepth = 0;
      addClass(byId('drop-overlay'), 'is-hidden');
      if (!canWrite(8)) {
        if (!state.write) {
          toast('当前账号没有上传权限', true);
        } else if (!state.token) {
          showAuthPrompt('需要登录才能上传');
        } else {
          toast('当前账号没有上传权限', true);
        }
        return;
      }
      files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length) {
        openUpload(files);
      }
    });
  }

  /* ---------- 初始化 ---------- */

  function viewportWidth() {
    return window.innerWidth ||
      (document.documentElement && document.documentElement.clientWidth) ||
      (document.body && document.body.clientWidth) ||
      0;
  }

  function viewportHeight() {
    return window.innerHeight ||
      (document.documentElement && document.documentElement.clientHeight) ||
      (document.body && document.body.clientHeight) ||
      0;
  }

  function isOldAndroidBrowser() {
    var ua = navigator.userAgent || '';
    var chromeMatch = /Chrome\/(\d+)/.exec(ua);
    var androidMatch = /Android\s+([\d.]+)/.exec(ua);
    var chromeMajor = chromeMatch ? Number(chromeMatch[1]) : 0;
    var androidMajor = androidMatch ? parseInt(androidMatch[1], 10) : 0;
    return androidMajor > 0 && (chromeMajor === 0 || chromeMajor < 41);
  }

  function isLegacyUI() {
    var ua = navigator.userAgent || '';
    var chromeMatch = /Chrome\/(\d+)/.exec(ua);
    var androidMatch = /Android\s+([\d.]+)/.exec(ua);
    var chromeMajor = chromeMatch ? Number(chromeMatch[1]) : 0;
    var androidMajor = androidMatch ? parseInt(androidMatch[1], 10) : 0;
    return (viewportWidth() > 0 && viewportWidth() < 480) ||
      (chromeMajor > 0 && chromeMajor < 45) ||
      (androidMajor > 0 && androidMajor < 5) ||
      !!window.__OSC_CSS_LEGACY__;
  }

  function themeButtonLabel(light) {
    return light ? '日间' : '夜间';
  }

  function updateThemeButton() {
    var light = hasClass(document.documentElement, 'theme-light');
    setText(byId('theme-text'), themeButtonLabel(light));
    setToolbarIcon('theme-icon', light ? 'sun' : 'moon');
    if (hasClass(document.documentElement, 'layout-watch')) {
      fitWatchTopbarLabels();
    }
  }

  function updateViewButtonLabel() {
    var grid = state.view === 'grid';
    setText(byId('view-text'), grid ? '列表' : '网格');
    setToolbarIcon('view-icon', grid ? 'list' : 'grid');
    if (byId('view-toggle')) {
      byId('view-toggle').setAttribute('title', grid ? '切换列表' : '切换网格');
      byId('view-toggle').setAttribute('aria-label', grid ? '切换列表' : '切换网格');
    }
  }

  function syncSortControls() {
    var value = state.sortBy + '_' + (state.sortDesc ? 'desc' : 'asc');
    if (byId('sort-select')) {
      byId('sort-select').value = state.sortBy;
    }
    if (byId('sort-order')) {
      byId('sort-order').value = state.sortDesc ? 'desc' : 'asc';
    }
    if (byId('sort-legacy')) {
      byId('sort-legacy').value = value;
    }
  }

  function applyLegacyUI() {
    var legacy = isLegacyUI();
    if (legacy) {
      addClass(document.documentElement, 'legacy-ui');
    } else {
      removeClass(document.documentElement, 'legacy-ui');
    }
    updateThemeButton();
    updateViewButtonLabel();
    syncSortControls();
    buildWriteActions();
  }

  function fitWatchTopbarLabel(button, fullText, shortText) {
    var txt;
    var maxWidth;
    var safeStyle;
    var size;
    var guard = 0;
    if (!button) {
      return;
    }
    txt = button.querySelector('.txt');
    if (!txt) {
      return;
    }
    txt.textContent = fullText;
    button.setAttribute('title', fullText);
    button.setAttribute('aria-label', fullText);
    txt.style.fontSize = '';
    maxWidth = button.clientWidth - 20;
    safeStyle = window.getComputedStyle ? window.getComputedStyle(button) : null;
    if (safeStyle) {
      maxWidth = button.clientWidth -
        (parseFloat(safeStyle.paddingLeft) || 0) -
        (parseFloat(safeStyle.paddingRight) || 0);
    }
    size = hasClass(document.documentElement, 'layout-tiny') ? 11 : 12;
    while (size > 10 && txt.scrollWidth > maxWidth && guard < 8) {
      size = size - 1;
      txt.style.fontSize = size + 'px';
      guard = guard + 1;
    }
    if (txt.scrollWidth > maxWidth && shortText) {
      txt.textContent = shortText;
      txt.style.fontSize = '';
      button.setAttribute('title', fullText);
      button.setAttribute('aria-label', fullText);
    }
  }

  function fitWatchTopbarLabels() {
    if (!hasClass(document.documentElement, 'layout-watch')) {
      return;
    }
    fitWatchTopbarLabel(byId('theme-btn'), hasClass(document.documentElement, 'theme-light') ? '日间' : '夜间', hasClass(document.documentElement, 'theme-light') ? '日' : '夜');
    fitWatchTopbarLabel(byId('compat-btn'), '兼容模式', '兼容');
  }

  function resetWatchTopbarLabels() {
    var theme = byId('theme-btn');
    var compat = byId('compat-btn');
    var light = hasClass(document.documentElement, 'theme-light');
    if (theme) {
      setText(byId('theme-text'), light ? '日间' : '夜间');
      theme.querySelector('.txt').style.fontSize = '';
      theme.setAttribute('title', '切换明暗主题');
      theme.setAttribute('aria-label', '切换明暗主题');
    }
    if (compat) {
      setText(byId('compat-btn').querySelector('.txt'), '兼容模式');
      compat.querySelector('.txt').style.fontSize = '';
      compat.setAttribute('title', '兼容模式');
      compat.setAttribute('aria-label', '兼容模式');
    }
  }

  function syncWatchBrandWidth() {
    var brand = byId('brand-home');
    var inner = document.querySelector('.topbar-inner');
    var actions = document.querySelector('.top-actions');
    var available;
    if (!brand || !inner || !actions) {
      return;
    }
    if (!hasClass(document.documentElement, 'layout-watch')) {
      brand.style.maxWidth = '';
      return;
    }
    available = inner.clientWidth - actions.getBoundingClientRect().width - 16;
    if (available < 80) {
      available = 80;
    }
    brand.style.maxWidth = available + 'px';
  }

  function syncIconButtonAria() {
    var nodes = document.querySelectorAll('.icon-text-btn');
    var i;
    var button;
    var text;
    var label;
    for (i = 0; i < nodes.length; i++) {
      button = nodes[i];
      text = button.querySelector('.txt');
      label = text ? trimText(text.textContent) : '';
      if (label) {
        button.setAttribute('title', label);
        button.setAttribute('aria-label', label);
      }
    }
  }

  function applyResponsiveLayout() {
    var width = viewportWidth();
    var height = viewportHeight();
    var mobile = width > 0 && width < 720;
    var tiny = width > 0 && width < 360;
    var watch = width > 0 && width < 420;
    if (watch) {
      addClass(document.documentElement, 'layout-watch');
    } else {
      removeClass(document.documentElement, 'layout-watch');
    }
    if (width >= 1024) {
      addClass(document.documentElement, 'layout-desktop');
    } else {
      removeClass(document.documentElement, 'layout-desktop');
    }
    if (width >= 720 && width < 1024) {
      addClass(document.documentElement, 'layout-tablet');
    } else {
      removeClass(document.documentElement, 'layout-tablet');
    }
    if (mobile) {
      addClass(document.documentElement, 'layout-mobile');
    } else {
      removeClass(document.documentElement, 'layout-mobile');
    }
    if (tiny) {
      addClass(document.documentElement, 'layout-tiny');
      addClass(document.documentElement, 'narrow-icon');
    } else {
      removeClass(document.documentElement, 'layout-tiny');
      removeClass(document.documentElement, 'narrow-icon');
    }
    if (mobile && height > 0 && height < 420) {
      addClass(document.documentElement, 'layout-short');
    } else {
      removeClass(document.documentElement, 'layout-short');
    }
    syncWatchBrandWidth();
    if (hasClass(document.documentElement, 'layout-watch')) {
      fitWatchTopbarLabels();
    } else {
      resetWatchTopbarLabels();
    }
    clampAnnouncementPosition();
    syncIconButtonAria();
    applyLegacyUI();
  }

  function applyCapabilities() {
    if (!caps.flex) {
      addClass(document.documentElement, 'no-flex');
    }
    if (!caps.localStorage) {
      state.memoryOnly = true;
    }
    if (!caps.svg) {
      addClass(document.documentElement, 'no-svg');
      addClass(document.body, 'no-svg');
    }
    if (!caps.backdrop) {
      addClass(document.body, 'no-blur');
    }
    if (!caps.xhr || !caps.json || !caps.events) {
      state.fatal = true;
      showError('当前浏览器版本过旧：缺少 XMLHttpRequest、JSON 或事件能力。');
      renderEmpty('⚠️', '浏览器版本不受支持', '请升级系统 WebView，或使用现代浏览器。');
    }
  }

  function init() {
    var savedView;
    var resizeTimer = null;
    var compatLink;
    caps = detectCapabilities();
    if (IS_IE9) {
      addClass(document.documentElement, 'ie9');
      addClass(document.documentElement, 'no-flex');
    }
    applyCapabilities();
    if (isOldAndroidBrowser()) {
      addClass(document.documentElement, 'android-legacy');
    }
    initTheme();
    setToolbarIcon('refresh-icon', 'refresh');
    setToolbarIcon('tiny-refresh-icon', 'refresh');
    setToolbarIcon('download-icon', 'download');
    setToolbarIcon('search-icon', 'search');
    setToolbarIcon('compat-icon', 'compat');
    defaultFavicon = byId('favicon') ? byId('favicon').getAttribute('href') : '';
    state.token = storageGet(TOKEN_KEY) || sessionGet(TOKEN_KEY);
    state.readmeOpen = sessionGet(README_STATE_KEY) !== '1';
    state.headerCollapsed = sessionGet(HEADER_STATE_KEY) === '1';
    state.announcementClosed = sessionGet(ANN_CLOSED_KEY) === '1';
    state.announcementCollapsed = false;
    state.announcementNoAuto = false;
    savedView = storageGet(VIEW_KEY);
    state.view = savedView === 'grid' ? 'grid' : 'list';
    updateViewButtonLabel();
    syncSortControls();
    compatLink = byId('compat-link');
    if (compatLink) {
      compatLink.href = window.COMPAT_ENTRY || '/compat/entry.html';
    }
    applyResponsiveLayout();
    bindEvents();
    bindContextMenu();
    bindSearchUI();
    bindLegacyDownloads();
    applyCustomSiteContent();
    restoreAnnouncementPosition();
    bindAnnouncementDrag();
    cacheShellNodes();
    updateAuthUI();
    window.onresize = function () {
      if (resizeTimer) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(function () {
        applyResponsiveLayout();
        syncPreviewExtraOrientation();
      }, 100);
    };
    applyDocumentTitle();
    if (state.fatal) {
      return;
    }
    on(window, 'hashchange', route);
    if (state.token) {
      loadMe(function (user, result) {
        if (!user && state.route.type === 'admin') {
          navigateFiles('/', true);
          if (!(result && (result.code === 401 || result.code === 403))) {
            showAuthPrompt('请登录后继续。');
          }
          return;
        }
        if (state.route.type === 'admin') {
          renderAdmin(state.adminPage);
        }
      });
    }
    loadSettings();
    initRoute();
  }

  window.OSC = {
    project: PROJECT_NAME,
    version: APP_VERSION,
    buildTime: APP_BUILD_TIME,
    state: state,
    caps: function () { return caps; },
    api: function (method, path, payload, callback) {
      requestJson(method, path, payload, state.token, function (result) {
        if (!result.ok && result.code === 401) {
          handleSessionExpired();
        } else if (!result.ok && result.code === 403) {
          showAuthPrompt('当前账号没有访问权限。');
        }
        if (typeof callback === 'function') {
          callback(result);
        }
      });
    },
    rawRequest: requestJson,
    escapeHtml: escapeHtml,
    renderMarkdown: renderMarkdown,
    createFileIcon: createFileIcon,
    formatSize: formatSize,
    formatModified: formatModified,
    detectCapabilities: detectCapabilities,
    byId: byId,
    el: el,
    setText: setText,
    clear: clear,
    addClass: addClass,
    removeClass: removeClass,
    hasClass: hasClass,
    on: on,
    toast: toast,
    showError: showError,
    hideError: hideError,
    openModal: openModal,
    closeModal: closeModal,
    confirmAction: confirmAction,
    makeForm: makeForm,
    applyCustomSiteContent: applyCustomSiteContent,
    customContentKey: customContentKey,
    formModal: formModal,
    navigateFiles: navigateFiles,
    navigateAdmin: navigateAdmin,
    navigateShare: navigateShare,
    loadList: loadList,
    refreshCurrent: refreshCurrent,
    loadSettings: loadSettings,
    reloadSettings: loadSettings,
    updateAuthUI: updateAuthUI,
    loadMe: loadMe,
    openLogin: openLogin,
    logout: logout,
    getToken: function () { return state.token; },
    getUser: function () { return state.user; },
    isAdmin: function () { return !!(state.user && state.user.role === 2); },
    copyText: copyText,
    encodePath: encodePath,
    joinPath: joinPath,
    normalizePath: normalizePath,
    buildDownloadUrl: buildDownloadUrl,
    openPreview: openPreview,
    openShareDialog: openShareDialog,
    startPackageDownload: startPackageDownload,
    uploadFiles: uploadFiles,
    randomPassword: randomPassword,
    buildShareLink: buildShareLink,
    compatEntry: window.COMPAT_ENTRY || '/compat/entry.html'
  };

  if (!window.__OSC_UNSUPPORTED__) {
    // [OpenStarCloud] 首启安装向导：未初始化时由 setup.js 暂存 init，向导完成后再执行
    if (typeof window.__OSC_DEFER_INIT__ === 'function') {
      window.__OSC_DEFER_INIT__(init);
    } else {
      init();
    }
  }
})();

if (typeof window !== 'undefined') {
  window.OpenStarCloud = window.OpenStarCloud || {};
  window.OpenStarCloud.version = APP_VERSION;
  window.OpenStarCloud.buildTime = APP_BUILD_TIME;
  window.OpenStarCloud.detectCapabilities = detectCapabilities;
  window.OpenStarCloud.escapeHtml = escapeHtml;
  window.OpenStarCloud.formatSize = formatSize;
  window.OpenStarCloud.requestJson = requestJson;
  window.OpenStarCloud.createZipBlob = createZipBlob;
}
