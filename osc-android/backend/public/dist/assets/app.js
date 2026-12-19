'use strict';

/*
 * OpenStarCloud - OpenList 轻量前端
 * 目标内核：Chromium 37 / Android 5 WebView
 * 语法：ES5；网络：XMLHttpRequest + 回调；无框架、无构建、无外部 CDN。
 */

var PROJECT_NAME = 'OpenStarCloud';
var APP_VERSION = '1.0.11';
var APP_BUILD_TIME = '2026-12-02';

function detectCapabilities() {
  var caps = {
    flex: false,
    flexWrap: false,
    localStorage: false,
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
    var match = /[.,;:!?，。；：！？\)\]】]+$/.exec(url);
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

    if (/^\s*```/.test(line)) {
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
      out.push('<pre><code>' + escapeHtml(codeLines.join('\n')) + '</code></pre>');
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
  return out.join('');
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

function requestJson(method, url, payload, token, onDone) {
  var finished = false;
  var xhr = null;
  var hasPayload = typeof payload !== 'undefined' && payload !== null;

  function finish(result) {
    if (finished) {
      return;
    }
    finished = true;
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

/* ---------- 纯 ES5 ZIP（store，无压缩） ---------- */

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
    user: null,
    siteTitle: PROJECT_NAME,
    settings: {},
    path: '/',
    entries: [],
    readme: '',
    header: '',
    readmeOpen: true,
    write: false,
    total: 0,
    loading: false,
    listSeq: 0,
    loaded: false,
    view: 'list',
    sortBy: 'name',
    sortDesc: false,
    filter: '',
    selected: {},
    search: null,
    route: { type: 'files', path: '/' },
    adminPage: 'storage',
    announcement: '',
    announcementClosed: false,
    announcementCollapsed: false,
    announcementAnimating: false,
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

  function persistToken(token) {
    state.token = token;
    if (!storageSet(TOKEN_KEY, token)) {
      state.memoryOnly = true;
    }
  }

  function forgetToken() {
    state.token = '';
    state.user = null;
    storageRemove(TOKEN_KEY);
  }

  function showError(message) {
    setText(byId('error-text'), message || '发生未知错误。');
    addClass(byId('error-box'), 'show');
    addClass(byId('error-action'), 'is-hidden');
  }

  function showAuthPrompt() {
    setText(byId('error-text'), '需要登录才能执行该操作');
    addClass(byId('error-box'), 'show');
    removeClass(byId('error-action'), 'is-hidden');
  }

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
    if (!state.token) {
      return;
    }
    if (hasPermission(8)) {
      addWriteButton(slot, 'btn-upload', '上传', '', function () {
        openUpload(null);
      }, 'upload');
      addWriteButton(slot, 'btn-mkdir', '新建', '', openMkdir, 'mkdir');
    }
    if (hasPermission(16384)) {
      addWriteButton(slot, 'btn-share', '分享', '', function () {
        openShareDialog();
      }, 'share');
    }
    if (hasPermission(16) || hasPermission(32) || hasPermission(64) || hasPermission(128)) {
      slot.appendChild(el('span', 'action-divider'));
    }
    if (hasPermission(16)) {
      addWriteButton(slot, 'btn-rename', '重命名', '', openRename, 'rename');
    }
    if (hasPermission(32)) {
      addWriteButton(slot, 'btn-move', '移动', '', function () {
        openMoveCopy('move');
      }, 'move');
    }
    if (hasPermission(64)) {
      addWriteButton(slot, 'btn-copy', '复制', '', function () {
        openMoveCopy('copy');
      }, 'copy');
    }
    if (hasPermission(128)) {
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

  function iconFor(name) {
    var ext = getExtension(name);
    var images = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'heic', 'heif', 'avif'];
    var videos = ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'm4v', 'ts', 'rmvb'];
    var audios = ['mp3', 'flac', 'wav', 'aac', 'ogg', 'm4a', 'wma', 'ape'];
    var archives = ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'tgz'];
    var texts = ['txt', 'md', 'log', 'ini', 'conf'];
    var officeDocs = ['doc', 'docx', 'rtf', 'odt'];
    var sheets = ['xls', 'xlsx', 'csv', 'ods'];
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
    if (entry && typeof entry.thumb === 'string' && trimText(entry.thumb)) {
      source = markdownSafeUrl(entry.thumb);
      if (source) {
        image = document.createElement('img');
        image.className = 'file-thumb';
        image.alt = '';
        image.onload = function () {
          addClass(icon, 'thumb-loaded');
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
    setTheme(saved === 'light' ? 'light' : 'dark');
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

  function scheduleAnnouncementCollapse() {
    clearAnnouncementTimer();
    if (state.announcementClosed || state.announcementCollapsed ||
        state.announcementAnimating || !trimText(state.announcement)) {
      return;
    }
    state.announcementTimer = window.setTimeout(collapseAnnouncement, 3000);
  }

  function expandAnnouncement() {
    if (state.announcementClosed || !trimText(state.announcement)) {
      return;
    }
    clearAnnouncementAnimTimer();
    state.announcementAnimating = false;
    state.announcementCollapsed = false;
    removeClass(byId('announcement-card'), 'is-collapsing');
    addClass(byId('announcement-card'), 'is-open');
    removeClass(byId('announcement-mini'), 'is-open');
    byId('announcement-card').setAttribute('aria-hidden', 'false');
    scheduleAnnouncementCollapse();
  }

  function closeAnnouncement() {
    state.announcementClosed = true;
    state.announcementCollapsed = false;
    clearAnnouncementTimer();
    clearAnnouncementAnimTimer();
    hideAnnouncement();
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
          addClass(byId('announcement-mini'), 'is-open');
        } else {
          expandAnnouncement();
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
        /* 回退到 location.hash */
      }
    }
    window.location.hash = hash;
  }

  function navigateFiles(path, replace) {
    navigateHash('#' + encodePath(normalizePath(path)), replace === true);
  }

  function navigateAdmin(page, replace) {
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
    addClass(browser, 'is-hidden');
    addClass(admin, 'is-hidden');
    addClass(share, 'is-hidden');
    if (name === 'browser') {
      removeClass(browser, 'is-hidden');
      removeClass(document.documentElement, 'admin-mode');
    } else if (name === 'admin') {
      removeClass(admin, 'is-hidden');
      addClass(document.documentElement, 'admin-mode');
    } else if (name === 'share') {
      removeClass(share, 'is-hidden');
      removeClass(document.documentElement, 'admin-mode');
    }
    removeClass(byId('nav-files'), 'active');
    removeClass(byId('nav-admin-label'), 'active');
    if (name === 'browser') {
      addClass(byId('nav-files'), 'active');
    } else if (name === 'admin') {
      addClass(byId('nav-admin-label'), 'active');
    }
  }

  function route() {
    var hash = currentHash().replace(/^#/, '');
    var segments;
    var page;
    var path;
    var shareId;

    if (hash.indexOf('/admin') === 0) {
      if (!state.token && !state.user) {
        state.route = { type: 'files', path: '/' };
        showView('browser');
        navigateFiles('/', true);
        return;
      }
      segments = hash.split('/');
      page = segments[2] || 'storage';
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

    path = decodeHashPath(hash);
    state.route = { type: 'files', path: path };
    showView('browser');
    if (path !== state.path || !state.loaded) {
      loadList(path, false);
    } else {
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

  function updateAuthUI() {
    var loginButton = byId('login-btn');
    var pill = byId('mode-pill');
    var isAdmin = !!(state.user && state.user.role === 2);

    if (state.token) {
      setText(loginButton, '管理');
      setText(pill, state.memoryOnly ? '临时登录' : '已登录');
      addClass(pill, 'mode-on');
    } else {
      setText(loginButton, '登录');
      setText(pill, state.memoryOnly ? '临时模式' : '游客模式');
      removeClass(pill, 'mode-on');
    }

    if (state.user) {
      setText(adminUserNode, state.user.username + (isAdmin ? ' · 管理员' : ''));
    } else {
      setText(adminUserNode, state.token ? '正在获取用户…' : '未登录');
    }

    if (adminViewNode) {
      if (state.token || state.user) {
        if (!adminViewNode.parentNode && adminViewParent) {
          adminViewParent.insertBefore(adminViewNode, byId('share-view'));
        }
      } else {
        if (adminViewNode.parentNode) {
          adminViewNode.parentNode.removeChild(adminViewNode);
        }
        clear(adminContentNode);
        clear(adminMenuNode);
      }
    }

    buildWriteActions();
    updateSelectionUI();
  }

  function loadMe(callback) {
    if (!state.token) {
      state.user = null;
      updateAuthUI();
      if (callback) {
        callback(null);
      }
      return;
    }
    requestJson('GET', '/api/me', null, state.token, function (result) {
      if (result.ok) {
        state.user = result.data || null;
      } else if (result.code === 401 || result.code === 403) {
        forgetToken();
      }
      updateAuthUI();
      if (callback) {
        callback(state.user);
      }
    });
  }

  function openLogin() {
    var modal = byId('login-modal');
    hideError();
    addClass(modal, 'show');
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
    removeClass(byId('login-modal'), 'show');
    byId('login-modal').setAttribute('aria-hidden', 'true');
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

      persistToken(token);
      byId('login-password').value = '';
      hideError();
      closeLogin();
      loadMe(function () {
        navigateFiles(state.path);
      });
    });
  }

  function logout() {
    requestJson('GET', '/api/auth/logout', null, state.token, function () {
      /* 无论服务端是否成功，本地都退出 */
    });
    forgetToken();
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

  function closeModal() {
    removeClass(byId('action-modal'), 'show');
    byId('action-modal').setAttribute('aria-hidden', 'true');
    clear(byId('action-body'));
    setText(byId('action-error'), '');
    removeClass(byId('action-error'), 'show');
    modalApi = null;
  }

  function openModal(options) {
    var opts = options || {};
    var modal = byId('action-modal');
    var body = byId('action-body');
    var confirm = byId('action-confirm');
    var cancel = byId('action-cancel');
    var footer = byId('action-footer');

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
          item.appendChild(checkbox);
          item.appendChild(document.createTextNode(' ' + (field.checkLabel || '启用')));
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
        root.appendChild(item);
        readers[readers.length - 1].name = field.name;
      })(fields[i]);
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
    var canWrite = state.write && !isSearch;
    var text = count ? ('已选择 ' + count + ' 项') : '未选择文件';
    var renameButton = byId('btn-rename');
    var moveButton = byId('btn-move');
    var copyButton = byId('btn-copy');
    var deleteButton = byId('btn-delete');
    var uploadButton = byId('btn-upload');
    var mkdirButton = byId('btn-mkdir');
    var shareButton = byId('btn-share');

    setText(byId('selection-info'), text);
    if (count > 0) {
      removeClass(byId('selection-bar'), 'is-hidden');
    } else {
      addClass(byId('selection-bar'), 'is-hidden');
    }
    if (renameButton) {
      renameButton.disabled = !canWrite || count !== 1;
    }
    if (moveButton) {
      moveButton.disabled = !canWrite || count < 1;
    }
    if (copyButton) {
      copyButton.disabled = !canWrite || count < 1;
    }
    if (deleteButton) {
      deleteButton.disabled = !canWrite || count < 1;
    }
    if (uploadButton) {
      uploadButton.disabled = !state.write;
    }
    if (mkdirButton) {
      mkdirButton.disabled = !state.write;
    }
    if (shareButton) {
      shareButton.disabled = count < 1 && !state.entries.length;
    }

    byId('select-all').checked = false;
    byId('select-all').disabled = isSearch || !state.entries.length;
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

  function downloadUrlFor(item) {
    return buildDownloadUrl(item.full, item.entry.sign);
  }

  function handleEntryClick(event, item) {
    var node;
    var row;
    if (event && (event.ctrlKey || event.metaKey || event.shiftKey)) {
      return;
    }
    preventDefault(event);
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
      openPreview(item.entry, item.full, item.dir);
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
    var countText;

    clear(list);
    removeClass(list, 'file-grid');
    addClass(byId('list-head'), 'is-hidden');

    if (!items.length) {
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
      for (i = 0; i < items.length; i++) {
        fragment.appendChild(createGridCard(items[i]));
      }
    } else {
      removeClass(byId('list-head'), 'is-hidden');
      for (i = 0; i < items.length; i++) {
        fragment.appendChild(createListRow(items[i]));
      }
    }
    list.appendChild(fragment);
    countText = state.search ? (state.search.total + ' 项结果') : ('共 ' + state.entries.length + ' 项');
    setText(byId('item-count'), countText);
    renderHeader();
    renderReadme();
    updateSelectionUI();
  }

  function setReadmeOpen(open) {
    state.readmeOpen = open === true;
    if (state.readmeOpen) {
      removeClass(byId('readme-panel'), 'collapsed');
      setText(byId('readme-toggle-icon'), '−');
      byId('readme-toggle').setAttribute('aria-expanded', 'true');
    } else {
      addClass(byId('readme-panel'), 'collapsed');
      setText(byId('readme-toggle-icon'), '＋');
      byId('readme-toggle').setAttribute('aria-expanded', 'false');
    }
  }

  function renderHeader() {
    var panel = byId('header-panel');
    var body = byId('header-body');
    if (!state.header || !trimText(state.header)) {
      if (body) {
        body.innerHTML = '';
      }
      addClass(panel, 'is-hidden');
      return;
    }
    body.innerHTML = renderMarkdown(state.header);
    removeClass(panel, 'is-hidden');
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

  function loadList(path, refresh) {
    var normalized = normalizePath(path);
    var seq;

    state.path = normalized;
    state.listSeq = state.listSeq + 1;
    seq = state.listSeq;
    state.loading = true;
    state.loaded = false;
    state.selected = {};
    state.search = null;
    state.filter = '';
    state.readme = '';
    state.header = '';
    state.readmeOpen = true;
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
    }, state.token, function (result) {
      var data;
      var content;
      if (seq !== state.listSeq) {
        return;
      }
      state.loading = false;
      if (!result.ok) {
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
      state.total = Number(data.total || state.entries.length);
      state.loaded = true;
      hideError();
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
    state.entries = [];
    state.readme = '';
    state.header = '';
    state.write = false;
    renderReadme();
    renderHeader();
    renderListError(message);
    setText(byId('item-count'), '');
    if (code === 401) {
      if (state.token) {
        forgetToken();
        updateAuthUI();
      }
      showAuthPrompt();
    } else if (code === 403) {
      showAuthPrompt();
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
    loadList(state.path, false);
  }

  /* ---------- 预览 ---------- */

  function previewBody(entry, full, rawUrl, downloadUrl) {
    var info = iconFor(entry.name);
    // iconFor 返回 kind（旧版返回 category），这里兼容两种字段
    var kind = kind || info.kind;
    var wrap = el('div');
    var meta = el('div', 'preview-meta', formatSize(entry.size) + ' · ' + formatModified(entry.modified) + ' · ' + full);
    var actions = el('div', 'preview-actions');
    var openLink = el('a', 'btn btn-ghost', '新窗口打开');
    var downLink = el('a', 'btn btn-primary', '下载');
    var media;
    var frame;

    wrap.appendChild(meta);

    if (kind === 'image') {
      media = el('img', 'preview-media');
      media.src = rawUrl;
      media.alt = entry.name;
      wrap.appendChild(media);
    } else if (kind === 'video') {
      media = el('video', 'preview-media');
      media.controls = true;
      media.preload = 'metadata';
      media.src = rawUrl;
      wrap.appendChild(media);
    } else if (kind === 'audio') {
      media = el('audio', 'preview-media');
      media.controls = true;
      media.preload = 'metadata';
      media.src = rawUrl;
      wrap.appendChild(media);
    } else if (kind === 'pdf') {
      frame = el('iframe', 'preview-frame');
      frame.src = rawUrl;
      frame.title = entry.name;
      wrap.appendChild(frame);
      wrap.appendChild(el('p', 'form-help', '若浏览器没有内嵌 PDF 阅读器，请使用“新窗口打开”或下载。'));
    } else if (isOfficeFile(entry.name)) {
      wrap.appendChild(officePreview(entry, full));
    } else if (kind === 'text') {
      media = el('pre', 'preview-text', '正在读取文本…');
      wrap.appendChild(media);
      requestText(rawUrl, state.token, function (result) {
        setText(media, result.ok ? result.text : result.message);
      });
    } else {
      wrap.appendChild(el('div', 'empty-state', '该文件类型暂不支持内嵌预览，可下载后打开。'));
    }

    openLink.href = rawUrl;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    downLink.href = downloadUrl;
    downLink.setAttribute('download', '');
    actions.appendChild(openLink);
    actions.appendChild(document.createTextNode(' '));
    actions.appendChild(downLink);
    wrap.appendChild(actions);
    return wrap;
  }

  /* ---------- Office 服务端转 PDF 预览 ---------- */

  var OFFICE_EXTS = { doc: 1, docx: 1, xls: 1, xlsx: 1, ppt: 1, pptx: 1, odt: 1 };
  var previewObjectUrl = '';

  function isOfficeFile(name) {
    var match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
    return !!(match && OFFICE_EXTS[match[1].toLowerCase()]);
  }

  function releasePreviewUrl() {
    if (previewObjectUrl) {
      try {
        URL.revokeObjectURL(previewObjectUrl);
      } catch (error) {
        /* 忽略 */
      }
      previewObjectUrl = '';
    }
  }

  /* 优先调用 /api/preview/convert 拿 PDF；501 表示没装 LibreOffice，回退到下载 */
  function officePreview(entry, full) {
    var box = el('div', 'preview-office');
    var hint = el('p', 'form-help', '正在服务端转换预览…');
    var frame = null;
    var xhr;
    box.appendChild(hint);

    function fail(message) {
      setText(hint, message || '转换失败，请下载后查看');
    }

    function readErrorText(blob, fallback) {
      var reader;
      if (!blob || typeof FileReader !== 'function') {
        fail(fallback);
        return;
      }
      reader = new FileReader();
      reader.onload = function () {
        var message = '';
        try {
          message = (JSON.parse(reader.result) || {}).message || '';
        } catch (error) {
          message = '';
        }
        fail(message || fallback);
      };
      reader.readAsText(blob);
    }

    xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/preview/convert?path=' + encodeURIComponent(full), true);
    xhr.responseType = 'blob';
    if (state.token) {
      xhr.setRequestHeader('Authorization', state.token);
    }
    xhr.onreadystatechange = function () {
      var objectUrl;
      if (xhr.readyState !== 4) {
        return;
      }
      if (xhr.status === 200) {
        releasePreviewUrl();
        objectUrl = '';
        try {
          objectUrl = URL.createObjectURL(xhr.response);
        } catch (error) {
          objectUrl = '';
        }
        if (!objectUrl) {
          fail('浏览器不支持内嵌 PDF，请下载后查看');
          return;
        }
        previewObjectUrl = objectUrl;
        frame = el('iframe', 'preview-frame');
        frame.src = objectUrl;
        frame.title = entry.name;
        box.insertBefore(frame, box.firstChild);
        setText(hint, '服务端已转换为 PDF 预览；排版可能与原文件略有差异。');
        return;
      }
      if (xhr.status === 501) {
        fail('未安装 LibreOffice，已回退到下载');
        return;
      }
      if (xhr.status === 401) {
        fail('请先登录后再预览 Office 文档');
        return;
      }
      if (xhr.status === 504) {
        fail('转换超时（60 秒），请下载后查看');
        return;
      }
      readErrorText(xhr.response, '转换失败，请下载后查看');
    };
    xhr.send(null);
    return box;
  }

  function openPreview(entry, full, dir) {
    releasePreviewUrl();
    var modal = openModal({
      title: entry.name,
      body: el('div', 'loading-state', '正在解析文件直链…'),
      hideConfirm: true,
      wide: true
    });
    requestJson('POST', '/api/fs/get', { path: full, password: '' }, state.token, function (result) {
      var data;
      var rawUrl;
      var download;
      if (!result.ok) {
        modal.setBody(el('div', 'empty-state', '预览失败：' + result.message));
        return;
      }
      data = result.data || {};
      rawUrl = sameOriginUrl(data.raw_url || '');
      download = buildDownloadUrl(full, data.sign || entry.sign);
      if (!rawUrl) {
        rawUrl = download;
      }
      modal.setBody(previewBody(entry, full, rawUrl, download));
    });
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
    if (!hasPermission(8)) {
      if (!state.user) {
        showAuthPrompt();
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
          api.setError(result.message);
          return;
        }
        closeModal();
        toast('文件夹已创建');
        refreshCurrent();
      });
    });
  }

  function openRename() {
    if (!hasPermission(16)) {
      if (!state.user) {
        showAuthPrompt();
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
          api.setError(result.message);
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
    if (!hasPermission(bit)) {
      if (!state.user) {
        showAuthPrompt();
      } else {
        toast('当前账号没有该操作权限', true);
      }
      return;
    }
    var names = requireSelected(1);
    if (!names) {
      return;
    }
    formModal(mode === 'copy' ? '复制到…' : '移动到…', [
      { name: 'dest', label: '目标目录', type: 'string', full: true, value: state.path },
      { name: 'overwrite', label: '覆盖同名文件', type: 'bool', value: false }
    ], { dest: state.path, overwrite: false }, function (values, api) {
      var dest = normalizePath(trimText(values.dest));
      if (!dest) {
        api.setError('请输入目标目录。');
        return;
      }
      api.setBusy(true, mode === 'copy' ? '复制中…' : '移动中…');
      requestJson('POST', mode === 'copy' ? '/api/fs/copy' : '/api/fs/move', {
        src_dir: state.path,
        dst_dir: dest,
        names: names,
        overwrite: values.overwrite === true,
        skip_existing: false,
        merge: false,
        follow_seed: false
      }, state.token, function (result) {
        api.setBusy(false, '确定');
        if (!result.ok) {
          api.setError(result.message);
          return;
        }
        closeModal();
        toast(mode === 'copy' ? '复制任务已提交' : '移动成功');
        refreshCurrent();
      });
    });
  }

  function openDelete() {
    if (!hasPermission(128)) {
      if (!state.user) {
        showAuthPrompt();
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
          api.setError(result.message);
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
        finish({ ok: false, message: parsed.message || '上传失败。', code: Number(parsed.code) });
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
    if (!hasPermission(8)) {
      if (!state.user) {
        showAuthPrompt();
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
            api.setError(result.message);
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
        showAuthPrompt();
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
      setText(byId('about-backend'), origin ? ('同源 API · ' + origin) : '同源 /api');
    }
    addClass(byId('about-modal'), 'show');
    byId('about-modal').setAttribute('aria-hidden', 'false');
  }

  function bindEvents() {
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
    on(byId('compat-btn'), 'click', function () {
      window.location.href = window.COMPAT_ENTRY || '/assets/compat/entry.html';
    });
    on(byId('login-btn'), 'click', function () {
      if (state.token) {
        navigateAdmin(state.user && state.user.role === 2 ? state.adminPage : 'profile');
      } else {
        openLogin();
      }
    });
    on(byId('admin-logout-top'), 'click', logout);
    on(byId('announcement-close'), 'click', closeAnnouncement);
    on(byId('announcement-mini'), 'click', expandAnnouncement);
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
    on(byId('about-github'), 'click', function (event) {
      preventDefault(event);
      toast('GitHub 地址待补充');
    });
    on(byId('about-compat'), 'click', function () {
      window.location.href = window.COMPAT_ENTRY || '/assets/compat/entry.html';
    });
    on(byId('about-close'), 'click', function () {
      removeClass(byId('about-modal'), 'show');
      byId('about-modal').setAttribute('aria-hidden', 'true');
    });
    on(byId('about-ok'), 'click', function () {
      removeClass(byId('about-modal'), 'show');
      byId('about-modal').setAttribute('aria-hidden', 'true');
    });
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
      hideSearchBanner();
      renderCurrentList();
    });
    on(byId('select-clear'), 'click', clearSelection);
    on(byId('readme-toggle'), 'click', function () {
      setReadmeOpen(!state.readmeOpen);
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
      renderCurrentList();
    });
    on(byId('view-toggle'), 'click', function () {
      state.view = state.view === 'grid' ? 'list' : 'grid';
      storageSet(VIEW_KEY, state.view);
      updateViewButtonLabel();
      renderCurrentList();
    });
    on(byId('more-toggle'), 'click', function () {
      setMoreOpen(!hasClass(byId('actionbar'), 'more-open'));
    });
    on(byId('tiny-more'), 'click', function () {
      if (hasClass(document.documentElement, 'layout-watch') ||
          hasClass(document.documentElement, 'layout-tiny')) {
        openWatchMenu();
      } else {
        setMoreOpen(!hasClass(byId('actionbar'), 'more-open'));
      }
    });
    on(byId('watch-menu-close'), 'click', closeWatchMenu);
    on(byId('watch-menu'), 'click', function (event) {
      if (eventTarget(event) === byId('watch-menu')) {
        closeWatchMenu();
      }
    });
    on(byId('watch-files'), 'click', function () { runWatchAction('files'); });
    on(byId('watch-admin'), 'click', function () { runWatchAction('admin'); });
    on(byId('watch-compat'), 'click', function () { runWatchAction('compat'); });
    on(byId('watch-about'), 'click', function () { runWatchAction('about'); });
    on(byId('watch-actions'), 'click', function () { runWatchAction('actions'); });
    on(byId('watch-logout'), 'click', function () { runWatchAction('logout'); });
    on(byId('actionbar'), 'click', function (event) {
      var target = eventTarget(event);
      if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
        setMoreOpen(false);
      }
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
        removeClass(byId('about-modal'), 'show');
        byId('about-modal').setAttribute('aria-hidden', 'true');
      }
    });
    on(document, 'keydown', function (event) {
      var key = event ? (event.keyCode || event.which) : 0;
      if (key === 27) {
        closeLogin();
        closeModal();
        closeWatchMenu();
        removeClass(byId('about-modal'), 'show');
        byId('about-modal').setAttribute('aria-hidden', 'true');
      }
    });

    on(byId('drop-overlay'), 'click', function () {
      dragDepth = 0;
      addClass(byId('drop-overlay'), 'is-hidden');
    });
    on(byId('browser-view'), 'dragenter', function (event) {
      preventDefault(event);
      dragDepth = dragDepth + 1;
      if (state.write && hasPermission(8)) {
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
      if (!hasPermission(8)) {
        if (!state.user) {
          showAuthPrompt();
        } else {
          toast('当前账号没有上传权限', true);
        }
        return;
      }
      if (!state.write) {
        toast('当前目录没有写入权限', true);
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
    fitWatchTopbarLabel(byId('tiny-more'), '更多', '更多');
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

  function updateWatchMenu() {
    var admin = !!(state.user && state.user.role === 2);
    var topbarCompat = byId('compat-btn') &&
      window.getComputedStyle(byId('compat-btn')).display !== 'none';
    if (byId('watch-admin')) {
      if (admin) {
        removeClass(byId('watch-admin'), 'is-hidden');
      } else {
        addClass(byId('watch-admin'), 'is-hidden');
      }
    }
    if (byId('watch-compat')) {
      if (topbarCompat) {
        addClass(byId('watch-compat'), 'is-hidden');
      } else {
        removeClass(byId('watch-compat'), 'is-hidden');
      }
    }
    if (byId('watch-logout')) {
      if (admin) {
        removeClass(byId('watch-logout'), 'is-hidden');
      } else {
        addClass(byId('watch-logout'), 'is-hidden');
      }
    }
  }

  function openWatchMenu() {
    updateWatchMenu();
    addClass(byId('watch-menu'), 'show');
    byId('watch-menu').setAttribute('aria-hidden', 'false');
    byId('tiny-more').setAttribute('aria-expanded', 'true');
    addClass(document.body, 'watch-menu-open');
  }

  function closeWatchMenu() {
    removeClass(byId('watch-menu'), 'show');
    byId('watch-menu').setAttribute('aria-hidden', 'true');
    if (byId('tiny-more')) {
      byId('tiny-more').setAttribute('aria-expanded', 'false');
    }
    removeClass(document.body, 'watch-menu-open');
  }

  function runWatchAction(action) {
    closeWatchMenu();
    if (action === 'files') {
      window.location.hash = '#/';
    } else if (action === 'admin') {
      window.location.hash = '#/admin';
    } else if (action === 'compat') {
      window.location.href = window.COMPAT_ENTRY || '/assets/compat/entry.html';
    } else if (action === 'about') {
      openAbout();
    } else if (action === 'actions') {
      setMoreOpen(true);
    } else if (action === 'logout') {
      byId('admin-logout-top').click();
    }
  }

  function setMoreOpen(open) {
    var bar = byId('actionbar');
    var toggle = byId('more-toggle');
    if (open && hasClass(document.documentElement, 'layout-mobile')) {
      addClass(bar, 'more-open');
      if (toggle) {
        toggle.setAttribute('aria-expanded', 'true');
        setText(toggle, '收起');
      }
    } else {
      removeClass(bar, 'more-open');
      if (toggle) {
        toggle.setAttribute('aria-expanded', 'false');
        setText(toggle, '更多');
      }
    }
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
      closeWatchMenu();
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
      setMoreOpen(false);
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
    fitWatchTopbarLabels();
    if (byId('watch-menu') && hasClass(byId('watch-menu'), 'show')) {
      updateWatchMenu();
    }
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
    applyCapabilities();
    initTheme();
    setToolbarIcon('refresh-icon', 'refresh');
    setToolbarIcon('tiny-refresh-icon', 'refresh');
    setToolbarIcon('download-icon', 'download');
    setToolbarIcon('search-icon', 'search');
    setToolbarIcon('compat-icon', 'compat');
    defaultFavicon = byId('favicon') ? byId('favicon').getAttribute('href') : '';
    state.token = storageGet(TOKEN_KEY);
    savedView = storageGet(VIEW_KEY);
    state.view = savedView === 'grid' ? 'grid' : 'list';
    updateViewButtonLabel();
    syncSortControls();
    compatLink = byId('compat-link');
    if (compatLink) {
      compatLink.href = window.COMPAT_ENTRY || '/assets/compat/entry.html';
    }
    applyResponsiveLayout();
    bindEvents();
    cacheShellNodes();
    updateAuthUI();
    window.onresize = function () {
      if (resizeTimer) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(applyResponsiveLayout, 100);
    };
    applyDocumentTitle();
    if (state.fatal) {
      return;
    }
    on(window, 'hashchange', route);
    if (state.token) {
      loadMe(function () {
        if (!state.user && state.route.type === 'admin') {
          navigateFiles('/', true);
          showAuthPrompt();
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
    state: state,
    caps: function () { return caps; },
    api: function (method, path, payload, callback) {
      requestJson(method, path, payload, state.token, function (result) {
        if (!result.ok && (result.code === 401 || result.code === 403)) {
          showAuthPrompt();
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
    compatEntry: window.COMPAT_ENTRY || '/assets/compat/entry.html'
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
  window.OpenStarCloud.detectCapabilities = detectCapabilities;
  window.OpenStarCloud.escapeHtml = escapeHtml;
  window.OpenStarCloud.formatSize = formatSize;
  window.OpenStarCloud.requestJson = requestJson;
  window.OpenStarCloud.createZipBlob = createZipBlob;
}
