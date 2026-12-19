/* OpenStarCloud - compat.js
 *
 * 本文件职责: 游客只读浏览 + 下载
 *   站点名 / 当前路径 / 文件表格 / 目录进入 / 返回上一级 / 文件下载
 *   没有登录、没有会话凭证、没有管理入口, 也不读写任何浏览器存储
 *
 * 兼容档位: ES3 (ECMAScript 3) 子集 + DOM 0 事件 + table 布局
 * 目标环境: IE5.5 / IE5 / IE6 之类老旧 JScript, 以及 Android 2.x 起的旧 WebKit
 * 只允许: var / function / if / for / while / switch / try / catch / new
 *         字符串拼接 / 正则字面量 / 数组字面量 / 对象字面量
 * 不使用: JSON 内建、ES5 数组遍历方法、Object 的静态方法、
 *         Function 的 bind、字符串的 trim、Date 的毫秒时间戳内建
 * 网络层: 优先 new XMLHttpRequest(), 失败时退回 ActiveXObject("Microsoft.XMLHTTP")
 * 事件层: 只用 DOM 0 的 el.onclick = fn / form.onsubmit = fn
 *
 * 页面用法:
 *   <script>var OSC_MODE = 'compat';</script>   最简版
 *   <script>var OSC_MODE = 'index';</script>    电脑版（三列）
 *   <script>var OSC_MODE = 'mobile';</script>   手机版（两列, 整行可点）
 *   <script src="compat.js"></script>
 *   entry.html 只做 UA 跳转: 命中手机 UA 去 mobile.html, 带 pc=1 一律去 pc.html
 * 可选覆盖:
 *   var OSC_CONFIG = { apiBase: '/openlist', perPage: 0 };
 */

var OSC = (function () {

  var mode = 'compat';
  try {
    if (window.OSC_MODE === 'index') {
      mode = 'index';
    } else if (window.OSC_MODE === 'mobile') {
      mode = 'mobile';
    }
  } catch (eMode) {
    mode = 'compat';
  }

  /* 配色常量: 全部十六进制实色, 没有渐变也没有透明度 */
  var HOVER_BG = '#eaf1f9';
  var ROW_LINE = '#e6ebf0';
  var GROUP_LINE = '#b9c6d4';
  var MOBILE_ROW_H = '32px';

  var cfg = {
    apiBase: '',
    perPage: 0,
    timeout: 25000,
    brand: 'OpenStarCloud',
    version: '1.0.0'
  };

  var userCfg = null;
  try {
    userCfg = window.OSC_CONFIG;
  } catch (eCfg) {
    userCfg = null;
  }
  if (userCfg && typeof userCfg === 'object') {
    if (typeof userCfg.apiBase === 'string') {
      cfg.apiBase = userCfg.apiBase;
    }
    if (typeof userCfg.perPage === 'number') {
      cfg.perPage = userCfg.perPage;
    }
  }

  var state = {
    root: '/',
    path: '/',
    total: 0,
    items: [],
    readme: '',
    filterText: '',
    transport: '',
    siteTitle: '',
    booted: false
  };

  /* ================= 基础工具 ================= */

  function byId(id) {
    return document.getElementById(id);
  }

  /* 设备判断: 只用 UA 正则, 与 entry.html 保持同一套规则 */
  function isMobileUA() {
    var ua = '';
    try {
      ua = String(navigator.userAgent);
    } catch (e1) {
      ua = '';
    }
    return /(Android|iPhone|iPad|iPod|Windows Phone|Midp|Symbian)/i.test(ua);
  }

  /* 只在地址栏里找 pc=1, 不碰浏览器存储也不碰 cookie */
  function queryPc() {
    var q = '';
    try {
      q = String(location.search ? location.search : '');
    } catch (e1) {
      q = '';
    }
    if (q.charAt(0) === '?') {
      q = q.substring(1);
    }
    if (q === '') {
      return false;
    }
    var parts = q.split('&');
    var i;
    for (i = 0; i < parts.length; i++) {
      if (parts[i] === 'pc=1') {
        return true;
      }
    }
    return false;
  }

  function goPage(url) {
    try {
      location.replace(url);
    } catch (e1) {
      location.href = url;
    }
  }

  function isArr(v) {
    if (v === null || typeof v !== 'object') {
      return false;
    }
    try {
      return Object.prototype.toString.call(v) === '[object Array]';
    } catch (e) {
      return false;
    }
  }

  /* 手写子串查找, 不依赖任何 ES5 方法 */
  function strIndex(hay, needle, from) {
    var h = String(hay);
    var n = String(needle);
    var start = from ? from : 0;
    var hn = h.length;
    var nn = n.length;
    var i;
    var j;
    if (nn === 0) {
      return 0;
    }
    for (i = start; i <= hn - nn; i++) {
      j = 0;
      while (j < nn && h.charAt(i + j) === n.charAt(j)) {
        j++;
      }
      if (j === nn) {
        return i;
      }
    }
    return -1;
  }

  function strHas(hay, needle) {
    return strIndex(hay, needle, 0) >= 0;
  }

  function lower(s) {
    return String(s).toLowerCase();
  }

  function hex2(n) {
    var t = Number(n).toString(16);
    if (t.length < 2) {
      t = '0' + t;
    }
    return t;
  }

  function hexVal(c) {
    var code = String(c).charCodeAt(0);
    if (code >= 48 && code <= 57) {
      return code - 48;
    }
    if (code >= 65 && code <= 70) {
      return code - 55;
    }
    if (code >= 97 && code <= 102) {
      return code - 87;
    }
    return -1;
  }

  function escapeHtml(v) {
    if (v === null || typeof v === 'undefined') {
      return '';
    }
    var s = String(v);
    s = s.replace(/&/g, '&amp;');
    s = s.replace(/</g, '&lt;');
    s = s.replace(/>/g, '&gt;');
    s = s.replace(/"/g, '&quot;');
    s = s.replace(/'/g, '&#39;');
    return s;
  }

  /* ---- 百分号编码: 自带实现, 不依赖 encodeURIComponent, 以兼容 IE5 ---- */

  function isPlainByte(code) {
    if (code >= 48 && code <= 57) {
      return true;
    }
    if (code >= 65 && code <= 90) {
      return true;
    }
    if (code >= 97 && code <= 122) {
      return true;
    }
    if (code === 45 || code === 46 || code === 95 || code === 126) {
      return true;
    }
    return false;
  }

  function pctByte(b) {
    return '%' + hex2(b & 255);
  }

  function utf8Pct(cp) {
    if (cp < 128) {
      return pctByte(cp);
    }
    if (cp < 2048) {
      return pctByte(192 | (cp >> 6)) + pctByte(128 | (cp & 63));
    }
    if (cp < 65536) {
      return pctByte(224 | (cp >> 12)) + pctByte(128 | ((cp >> 6) & 63)) + pctByte(128 | (cp & 63));
    }
    return pctByte(240 | (cp >> 18)) + pctByte(128 | ((cp >> 12) & 63)) +
      pctByte(128 | ((cp >> 6) & 63)) + pctByte(128 | (cp & 63));
  }

  function uriEncode(v) {
    var s = String(v);
    var out = '';
    var i = 0;
    var len = s.length;
    var code;
    var cp;
    var next;
    while (i < len) {
      code = s.charCodeAt(i);
      if (code < 128 && isPlainByte(code)) {
        out = out + s.charAt(i);
        i++;
        continue;
      }
      cp = code;
      if (code >= 55296 && code <= 56319 && i + 1 < len) {
        next = s.charCodeAt(i + 1);
        if (next >= 56320 && next <= 57343) {
          cp = 65536 + (code - 55296) * 1024 + (next - 56320);
          i++;
        }
      }
      i++;
      out = out + utf8Pct(cp);
    }
    return out;
  }

  function cpToStr(cp) {
    if (cp < 65536) {
      return String.fromCharCode(cp);
    }
    var v = cp - 65536;
    return String.fromCharCode(55296 + (v >> 10)) + String.fromCharCode(56320 + (v & 1023));
  }

  function uriDecode(v) {
    var s = String(v);
    var out = '';
    var i = 0;
    var len = s.length;
    var ch;
    var b1;
    var b2;
    var b;
    var need;
    var k;
    var cp;
    var x1;
    var x2;
    while (i < len) {
      ch = s.charAt(i);
      if (ch === '%' && i + 2 < len) {
        b1 = hexVal(s.charAt(i + 1));
        b2 = hexVal(s.charAt(i + 2));
        if (b1 >= 0 && b2 >= 0) {
          b = b1 * 16 + b2;
          i += 3;
          if (b < 128) {
            cp = b;
            need = 0;
          } else if (b >= 240) {
            cp = b & 7;
            need = 3;
          } else if (b >= 224) {
            cp = b & 15;
            need = 2;
          } else if (b >= 192) {
            cp = b & 31;
            need = 1;
          } else {
            cp = b;
            need = 0;
          }
          for (k = 0; k < need; k++) {
            if (i + 2 < len && s.charAt(i) === '%') {
              x1 = hexVal(s.charAt(i + 1));
              x2 = hexVal(s.charAt(i + 2));
              if (x1 >= 0 && x2 >= 0) {
                cp = cp * 64 + (x1 * 16 + x2 - 128);
                i += 3;
              } else {
                break;
              }
            } else {
              break;
            }
          }
          out = out + cpToStr(cp);
          continue;
        }
      }
      out = out + ch;
      i++;
    }
    return out;
  }

  /* ---- 路径 ---- */

  function normPath(p) {
    var path = (p === null || typeof p === 'undefined') ? '' : String(p);
    if (path === '') {
      return '/';
    }
    path = path.replace(/\/+/g, '/');
    while (path.length > 1 && path.charAt(path.length - 1) === '/') {
      path = path.substring(0, path.length - 1);
    }
    if (path.charAt(0) !== '/') {
      path = '/' + path;
    }
    return path;
  }

  function joinPath(dir, name) {
    if (dir === '/') {
      return '/' + name;
    }
    return dir + '/' + name;
  }

  function parentPath(p) {
    var i;
    var s = String(p);
    for (i = s.length - 1; i >= 0; i--) {
      if (s.charAt(i) === '/') {
        if (i === 0) {
          return '/';
        }
        return s.substring(0, i);
      }
    }
    return '/';
  }

  function encodePath(p) {
    var parts = String(p).split('/');
    var out = '';
    var i;
    var seg;
    for (i = 0; i < parts.length; i++) {
      seg = parts[i];
      if (seg !== '') {
        out = out + '/' + uriEncode(seg);
      }
    }
    if (out === '') {
      return '/';
    }
    return out;
  }

  function buildDownloadUrl(p, sign) {
    var url = '/d' + encodePath(p);
    if (sign !== null && typeof sign !== 'undefined' && String(sign) !== '') {
      url = url + '?sign=' + uriEncode(String(sign));
    }
    return url;
  }

  /* ---- 数字与时间 ---- */

  function decimalText(v, digits) {
    var p = 1;
    var i;
    for (i = 0; i < digits; i++) {
      p = p * 10;
    }
    var n = Math.round(v * p) / p;
    var s = String(n);
    if (digits <= 0) {
      return s;
    }
    var dot = strIndex(s, '.', 0);
    if (dot < 0) {
      s = s + '.';
      dot = s.length - 1;
    }
    for (i = s.length - dot - 1; i < digits; i++) {
      s = s + '0';
    }
    return s;
  }

  function formatSize(n) {
    var v = Number(n);
    if (!isFinite(v) || v < 0) {
      return '-';
    }
    if (v === 0) {
      return '0 B';
    }
    var units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    var i = 0;
    while (v >= 1024 && i < units.length - 1) {
      v = v / 1024;
      i++;
    }
    var digits = 0;
    if (v < 10) {
      digits = 2;
    } else if (v < 100) {
      digits = 1;
    }
    return decimalText(v, digits) + ' ' + units[i];
  }

  function formatModified(t) {
    if (t === null || typeof t === 'undefined' || t === '') {
      return '';
    }
    var s = String(t);
    if (s.length >= 16 && s.charAt(4) === '-' && s.charAt(7) === '-') {
      return s.substring(0, 10) + ' ' + s.substring(11, 16);
    }
    return s;
  }

  /* ================= 手写 JSON ================= */

  function parseJSON(text) {
    var s = String(text);
    var i = 0;
    var len = s.length;

    if (len > 0 && s.charCodeAt(0) === 65279) {
      i = 1;
    }

    function fail(msg) {
      throw new Error('JSON 解析失败: ' + msg + ' @' + i);
    }

    function skipSpace() {
      var c;
      while (i < len) {
        c = s.charAt(i);
        if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
          i++;
        } else {
          break;
        }
      }
    }

    function readValue() {
      skipSpace();
      if (i >= len) {
        fail('内容意外结束');
      }
      var c = s.charAt(i);
      if (c === '{') {
        return readObject();
      }
      if (c === '[') {
        return readArray();
      }
      if (c === '"') {
        return readString();
      }
      if (c === 't') {
        wantWord('true');
        return true;
      }
      if (c === 'f') {
        wantWord('false');
        return false;
      }
      if (c === 'n') {
        wantWord('null');
        return null;
      }
      return readNumber();
    }

    function wantWord(word) {
      if (s.substring(i, i + word.length) !== word) {
        fail('缺少 ' + word);
      }
      i += word.length;
    }

    function readObject() {
      var obj = {};
      var key;
      var c;
      i++;
      skipSpace();
      if (s.charAt(i) === '}') {
        i++;
        return obj;
      }
      while (true) {
        skipSpace();
        if (s.charAt(i) !== '"') {
          fail('对象的键必须是字符串');
        }
        key = readString();
        skipSpace();
        if (s.charAt(i) !== ':') {
          fail('缺少冒号');
        }
        i++;
        obj[key] = readValue();
        skipSpace();
        c = s.charAt(i);
        if (c === ',') {
          i++;
          continue;
        }
        if (c === '}') {
          i++;
          return obj;
        }
        fail('对象没有闭合');
      }
    }

    function readArray() {
      var arr = [];
      var c;
      i++;
      skipSpace();
      if (s.charAt(i) === ']') {
        i++;
        return arr;
      }
      while (true) {
        arr[arr.length] = readValue();
        skipSpace();
        c = s.charAt(i);
        if (c === ',') {
          i++;
          continue;
        }
        if (c === ']') {
          i++;
          return arr;
        }
        fail('数组没有闭合');
      }
    }

    function readString() {
      var out = '';
      var c;
      var e;
      var hex;
      i++;
      while (i < len) {
        c = s.charAt(i);
        if (c === '"') {
          i++;
          return out;
        }
        if (c === '\\') {
          i++;
          e = s.charAt(i);
          if (e === '"') {
            out = out + '"';
            i++;
          } else if (e === '\\') {
            out = out + '\\';
            i++;
          } else if (e === '/') {
            out = out + '/';
            i++;
          } else if (e === 'b') {
            out = out + '\b';
            i++;
          } else if (e === 'f') {
            out = out + '\f';
            i++;
          } else if (e === 'n') {
            out = out + '\n';
            i++;
          } else if (e === 'r') {
            out = out + '\r';
            i++;
          } else if (e === 't') {
            out = out + '\t';
            i++;
          } else if (e === 'u') {
            hex = s.substring(i + 1, i + 5);
            if (hex.length !== 4 || !/^[0-9a-fA-F]{4}$/.test(hex)) {
              fail('unicode 转义非法');
            }
            out = out + String.fromCharCode(parseInt(hex, 16));
            i += 5;
          } else {
            fail('未知的转义字符');
          }
        } else if (c === '\n' || c === '\r') {
          fail('字符串里出现裸换行');
        } else {
          out = out + c;
          i++;
        }
      }
      fail('字符串没有闭合');
    }

    function readNumber() {
      var start = i;
      var c;
      while (i < len) {
        c = s.charAt(i);
        if ((c >= '0' && c <= '9') || c === '-' || c === '+' || c === '.' || c === 'e' || c === 'E') {
          i++;
        } else {
          break;
        }
      }
      if (i === start) {
        fail('期望一个值');
      }
      var raw = s.substring(start, i);
      var n = Number(raw);
      if (isNaN(n)) {
        fail('数字格式错误');
      }
      return n;
    }

    var value = readValue();
    skipSpace();
    if (i < len) {
      fail('结尾有多余字符');
    }
    return value;
  }

  function jsonQuote(s) {
    var text = String(s);
    var out = '"';
    var i;
    var c;
    var code;
    for (i = 0; i < text.length; i++) {
      c = text.charAt(i);
      code = text.charCodeAt(i);
      if (c === '"') {
        out = out + '\\"';
      } else if (c === '\\') {
        out = out + '\\\\';
      } else if (c === '\n') {
        out = out + '\\n';
      } else if (c === '\r') {
        out = out + '\\r';
      } else if (c === '\t') {
        out = out + '\\t';
      } else if (c === '\b') {
        out = out + '\\b';
      } else if (c === '\f') {
        out = out + '\\f';
      } else if (code < 32) {
        out = out + '\\u' + hex2(code >> 8) + hex2(code & 255);
      } else {
        out = out + c;
      }
    }
    return out + '"';
  }

  function toJSONString(v) {
    if (v === null || typeof v === 'undefined') {
      return 'null';
    }
    var t = typeof v;
    if (t === 'string') {
      return jsonQuote(v);
    }
    if (t === 'number') {
      if (!isFinite(v)) {
        return 'null';
      }
      return String(v);
    }
    if (t === 'boolean') {
      return v ? 'true' : 'false';
    }
    if (t !== 'object') {
      return 'null';
    }
    var out = '';
    var k;
    var i;
    if (isArr(v)) {
      for (i = 0; i < v.length; i++) {
        if (i > 0) {
          out = out + ',';
        }
        out = out + toJSONString(v[i]);
      }
      return '[' + out + ']';
    }
    for (k in v) {
      if (v[k] === null || typeof v[k] === 'undefined' || typeof v[k] === 'function') {
        continue;
      }
      if (out !== '') {
        out = out + ',';
      }
      out = out + jsonQuote(k) + ':' + toJSONString(v[k]);
    }
    return '{' + out + '}';
  }

  /* ================= 网络层: 双通道 ================= */

  /* 通道 1: 原生 XMLHttpRequest (IE7 起 / 现代浏览器 / Android WebKit)
   * 通道 2: ActiveXObject, 首选 Microsoft.XMLHTTP (IE5.5 / IE6 自带 MSXML)
   * 通道 3: 更晚的 MSXML 版本号, 仅在上一个不存在时尝试 */
  function makeChannel() {
    var xhr = null;
    try {
      xhr = new XMLHttpRequest();
      if (xhr) {
        return { xhr: xhr, kind: 'XMLHttpRequest' };
      }
    } catch (e1) {
      xhr = null;
    }
    try {
      xhr = new ActiveXObject("Microsoft.XMLHTTP");
      if (xhr) {
        return { xhr: xhr, kind: 'ActiveX Microsoft.XMLHTTP' };
      }
    } catch (e2) {
      xhr = null;
    }
    try {
      xhr = new ActiveXObject("Msxml2.XMLHTTP");
      if (xhr) {
        return { xhr: xhr, kind: 'ActiveX Msxml2.XMLHTTP' };
      }
    } catch (e3) {
      xhr = null;
    }
    try {
      xhr = new ActiveXObject("Msxml2.XMLHTTP.3.0");
      if (xhr) {
        return { xhr: xhr, kind: 'ActiveX Msxml2.XMLHTTP.3.0' };
      }
    } catch (e4) {
      xhr = null;
    }
    return null;
  }

  /* opt: { method, url, body, sync, done }
   * sync 为 true 时同步发送, 但仍然通过 done 回调返回结果 */
  function httpRequest(opt) {
    var ch = makeChannel();
    if (!ch) {
      opt.done({ error: 'no_xhr' });
      return;
    }
    var xhr = ch.xhr;
    var done = opt.done;
    var live = (opt.sync === true) ? false : true;
    var finished = false;
    var timer = null;

    function finish(res) {
      if (finished) {
        return;
      }
      finished = true;
      if (timer) {
        try {
          clearTimeout(timer);
        } catch (e0) {
          timer = null;
        }
        timer = null;
      }
      res.transport = ch.kind;
      done(res);
    }

    function readNow() {
      var status = 0;
      var text = '';
      try {
        status = Number(xhr.status);
      } catch (e1) {
        status = 0;
      }
      try {
        text = xhr.responseText;
      } catch (e2) {
        text = '';
      }
      if (!status) {
        finish({ error: 'network', text: text });
        return;
      }
      finish({ status: status, text: text });
    }

    try {
      xhr.open(opt.method, opt.url, live);
    } catch (e3) {
      finish({ error: 'open_failed' });
      return;
    }

    var body = (typeof opt.body === 'string') ? opt.body : null;
    if (body !== null) {
      try {
        xhr.setRequestHeader('Content-Type', 'application/json');
      } catch (e4) {
        /* 某些老实现不允许设置该头 */
      }
    }

    if (live) {
      xhr.onreadystatechange = function () {
        var rs = 0;
        try {
          rs = Number(xhr.readyState);
        } catch (e6) {
          rs = 0;
        }
        if (rs !== 4) {
          return;
        }
        readNow();
      };
      timer = setTimeout(function () {
        timer = null;
        finish({ error: 'timeout' });
        try {
          xhr.abort();
        } catch (e7) {
          /* 忽略 */
        }
      }, cfg.timeout);
      try {
        xhr.send(body);
      } catch (e8) {
        finish({ error: 'send_failed' });
      }
    } else {
      try {
        xhr.send(body);
      } catch (e9) {
        finish({ error: 'send_failed' });
        return;
      }
      readNow();
    }
  }

  function api(method, path, body, cb) {
    var url = cfg.apiBase + path;
    if (method === 'GET') {
      url = url + (strHas(url, '?') ? '&' : '?') + '_t=' + new Date().getTime();
    }
    httpRequest({
      method: method,
      url: url,
      body: body,
      done: function (res) {
        state.transport = res.transport ? String(res.transport) : state.transport;
        if (res.error) {
          cb({ ok: false, error: res.error, status: res.status });
          return;
        }
        var data = null;
        try {
          data = parseJSON(res.text);
        } catch (e) {
          data = null;
        }
        if (data === null || typeof data !== 'object') {
          cb({ ok: false, error: 'bad_json', status: res.status });
          return;
        }
        if (data.code === 200 || data.code === '200') {
          cb({ ok: true, data: data.data, status: res.status });
          return;
        }
        cb({
          ok: false,
          error: 'api',
          code: data.code,
          message: data.message,
          status: res.status
        });
      }
    });
  }

  function errText(r) {
    if (r.error === 'timeout') {
      return '请求超时';
    }
    if (r.error === 'network') {
      return '网络不可用, 或被同源策略拦截';
    }
    if (r.error === 'no_xhr') {
      return '浏览器既没有 XMLHttpRequest 也没有 Microsoft.XMLHTTP';
    }
    if (r.error === 'open_failed') {
      return '请求无法建立';
    }
    if (r.error === 'send_failed') {
      return '请求无法发出';
    }
    if (r.error === 'bad_json') {
      return '返回内容不是 JSON (HTTP ' + r.status + ')';
    }
    if (r.message) {
      return String(r.message);
    }
    if (r.code) {
      return '接口错误 ' + r.code;
    }
    return '未知错误';
  }

  /* ================= 视图 ================= */

  function showError(text) {
    var box = byId('msg');
    if (!box) {
      return;
    }
    if (!text) {
      box.innerHTML = '';
      box.style.display = 'none';
      return;
    }
    box.innerHTML = escapeHtml(text);
    box.style.display = '';
  }

  function setStatus(text) {
    var box = byId('status');
    if (!box) {
      return;
    }
    if (!text) {
      box.innerHTML = '';
      box.style.display = 'none';
      return;
    }
    box.innerHTML = escapeHtml(text);
    box.style.display = '';
  }

  function renderCrumb() {
    var box = byId('crumb');
    if (!box) {
      return;
    }
    if (mode === 'compat' || mode === 'mobile') {
      box.innerHTML = '当前: ' + escapeHtml(state.path);
      return;
    }
    var parts = state.path.split('/');
    var html = '当前: <a href="#">根目录</a>';
    var acc = '';
    var i;
    var seg;
    for (i = 0; i < parts.length; i++) {
      seg = parts[i];
      if (!seg) {
        continue;
      }
      acc = acc + '/' + seg;
      html = html + ' / <a href="#' + escapeHtml(encodePath(acc)) + '">' +
        escapeHtml(seg) + '</a>';
    }
    box.innerHTML = html;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function addRow(tbody) {
    var tr = null;
    try {
      if (tbody.insertRow && tbody.rows) {
        tr = tbody.insertRow(tbody.rows.length);
      }
    } catch (e1) {
      tr = null;
    }
    if (!tr) {
      tr = document.createElement('tr');
      tbody.appendChild(tr);
    }
    return tr;
  }

  function addCell(tr) {
    var td = null;
    try {
      if (tr.insertCell && tr.cells) {
        td = tr.insertCell(tr.cells.length);
      }
    } catch (e1) {
      td = null;
    }
    if (!td) {
      td = document.createElement('td');
      tr.appendChild(td);
    }
    return td;
  }

  /* 单元格样式: 兼容版全部走内联样式, 标准版走 CSS 类 */
  function paintCell(td, cls, align, isNum) {
    if (cls) {
      td.className = cls;
    }
    if (align) {
      td.style.textAlign = align;
    }
    if (mode === 'compat') {
      td.style.padding = isNum ? '0 8px' : '0';
      td.style.borderBottom = '1px solid #e6ebf0';
      if (isNum) {
        td.style.color = '#5a6b7c';
        td.style.fontSize = '12px';
        td.style.whiteSpace = 'nowrap';
      }
    }
  }

  /* 手机版只有两列, 其余三列 */
  function colCount() {
    return (mode === 'mobile') ? 2 : 3;
  }

  function setRowHeight(tr, h) {
    tr.style.height = h;
    var cells = tr.cells;
    var i;
    if (cells) {
      for (i = 0; i < cells.length; i++) {
        cells[i].style.height = h;
      }
    }
  }

  /* 每 5 行一条更深的组间分隔, 直接写单元格下边框 */
  function markGroup(tr) {
    var cells = tr.cells;
    var i;
    if (!cells) {
      return;
    }
    for (i = 0; i < cells.length; i++) {
      cells[i].style.borderBottom = '1px solid ' + GROUP_LINE;
    }
  }

  /* 手机版整行可点: 目录行直接进目录, 不用点中文字 */
  function bindRowNav(tr, hash) {
    tr.onclick = function () {
      try {
        location.hash = hash;
      } catch (e1) {
        location.href = hash;
      }
      return false;
    };
  }

  /* 行的底色与悬停高亮: 只用 DOM 0 的 onmouseover / onmouseout, 不用伪类 */
  function paintRow(tr, baseColor, alt) {
    var base = (mode === 'compat') ? baseColor : '';
    if (mode === 'compat') {
      tr.style.backgroundColor = base;
    } else {
      tr.className = alt ? 'row alt' : 'row';
    }
    tr.onmouseover = function () {
      this.style.backgroundColor = HOVER_BG;
    };
    tr.onmouseout = function () {
      this.style.backgroundColor = base;
    };
  }

  function msgRow(tbody, text) {
    var tr = addRow(tbody);
    var td = addCell(tr);
    td.colSpan = colCount();
    td.className = 'empty';
    td.style.textAlign = 'center';
    if (mode === 'compat' || mode === 'mobile') {
      td.style.padding = '16px 8px';
      td.style.color = '#5a6b7c';
      td.style.fontSize = '13px';
    }
    td.innerHTML = escapeHtml(text);
  }

  function nameCell(td, label, href, isDir, blank) {
    var a = document.createElement('a');
    a.href = href;
    if (blank) {
      a.target = '_blank';
    }
    if (mode === 'index') {
      a.className = isDir ? 'lnk dir' : 'lnk file';
    } else {
      a.style.display = 'block';
      a.style.padding = '6px 8px';
      a.style.textDecoration = 'none';
      a.style.fontSize = '13px';
      if (isDir) {
        a.style.color = '#1b2b3a';
        a.style.fontWeight = 'bold';
      } else {
        a.style.color = '#3a4a58';
      }
    }
    try {
      a.appendChild(document.createTextNode(label));
    } catch (e1) {
      a.innerHTML = escapeHtml(label);
    }
    td.appendChild(a);
  }

  function renderTable() {
    var tbody = byId('fileBody');
    if (!tbody) {
      return;
    }
    clearNode(tbody);
    var cols = colCount();
    var c;

    if (state.path !== '/') {
      var upRow = addRow(tbody);
      var upName = addCell(upRow);
      paintCell(upName, 'c-name', 'left', false);
      nameCell(upName, '.. 上级目录', '#' + encodePath(parentPath(state.path)), true, false);
      for (c = 1; c < cols; c++) {
        paintCell(addCell(upRow), c === 1 ? 'c-size' : 'c-time', 'right', true);
      }
      paintRow(upRow, '#eef1f5', false);
      if (mode === 'mobile') {
        setRowHeight(upRow, MOBILE_ROW_H);
        bindRowNav(upRow, '#' + encodePath(parentPath(state.path)));
      }
    }

    var items = state.items;
    var filter = state.filterText ? lower(state.filterText) : '';
    var shown = 0;
    var i;
    var it;
    var name;
    var isDir;
    var row;
    var tdName;
    var tdSize = null;
    var tdTime = null;
    var alt;
    var dirHash;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (!it || typeof it !== 'object') {
        continue;
      }
      name = (it.name === null || typeof it.name === 'undefined') ? '' : String(it.name);
      if (filter !== '' && strIndex(lower(name), filter, 0) < 0) {
        continue;
      }
      isDir = (it.is_dir === true || it.type === 1 || it.type === '1');
      alt = (shown % 2 === 1);
      row = addRow(tbody);
      tdName = addCell(row);
      paintCell(tdName, 'c-name', 'left', false);
      tdSize = null;
      tdTime = null;
      if (cols > 1) {
        tdSize = addCell(row);
        paintCell(tdSize, 'c-size', 'right', true);
      }
      if (cols > 2) {
        tdTime = addCell(row);
        paintCell(tdTime, 'c-time', 'right', true);
      }
      paintRow(row, alt ? '#f7f9fb' : '#ffffff', alt);
      if (isDir) {
        dirHash = '#' + encodePath(joinPath(state.path, name));
        nameCell(tdName, name + '/', dirHash, true, false);
        if (tdSize) {
          tdSize.innerHTML = '&lt;DIR&gt;';
        }
        if (mode === 'mobile') {
          bindRowNav(row, dirHash);
        }
      } else {
        nameCell(tdName, name, buildDownloadUrl(joinPath(state.path, name), it.sign), false, true);
        if (tdSize) {
          tdSize.innerHTML = escapeHtml(formatSize(it.size));
        }
      }
      if (tdTime) {
        tdTime.innerHTML = escapeHtml(formatModified(it.modified));
      }
      if (mode === 'mobile') {
        setRowHeight(row, MOBILE_ROW_H);
      }
      if (shown % 5 === 4) {
        markGroup(row);
      }
      shown++;
    }

    if (shown === 0) {
      msgRow(tbody, filter !== '' ? '没有匹配的条目' : '此目录为空');
    }
  }

  function renderPager() {
    var box = byId('pager');
    if (!box) {
      return;
    }
    var html = '共 ' + state.total + ' 项';
    if (state.items.length > 0 && state.items.length < state.total) {
      html = html + ', 已显示 ' + state.items.length + ' 条';
    }
    box.innerHTML = html;
  }

  function renderReadme() {
    var box = byId('readme');
    if (!box) {
      return;
    }
    var text = byId('readmeText');
    if (!state.readme) {
      if (text) {
        text.innerHTML = '';
      }
      box.style.display = 'none';
      return;
    }
    if (text) {
      text.innerHTML = escapeHtml(state.readme);
    }
    box.style.display = '';
  }

  function renderFoot() {
    var way = byId('transportNote');
    if (way) {
      way.innerHTML = '传输通道: ' + (state.transport ? escapeHtml(state.transport) : '未使用');
    }
    var stat = byId('footStat');
    if (stat) {
      stat.innerHTML = '共 ' + state.total + ' 项 · 当前: ' + escapeHtml(state.path);
    }
    var ver = byId('aboutVersion');
    if (ver) {
      ver.innerHTML = 'v' + escapeHtml(cfg.version);
    }
    var site = byId('aboutSite');
    if (site) {
      site.innerHTML = state.siteTitle ? escapeHtml(state.siteTitle) : 'OpenList';
    }
  }

  /* 关于区块: 只做 display 切换, 不用动画也不用 DOM 2 事件 */
  function toggleAbout() {
    var box = byId('aboutBox');
    if (!box) {
      return false;
    }
    if (box.style.display === 'none') {
      box.style.display = '';
    } else {
      box.style.display = 'none';
    }
    return false;
  }

  function renderAll() {
    renderCrumb();
    renderTable();
    renderReadme();
    renderPager();
    renderFoot();
  }

  /* ================= 业务动作 ================= */

  function loadSettings() {
    api('GET', '/api/public/settings', null, function (r) {
      if (!r.ok || !r.data) {
        return;
      }
      var title = r.data.site_title ? String(r.data.site_title) : '';
      if (!title) {
        return;
      }
      state.siteTitle = title;
      var box = byId('siteName');
      if (box) {
        box.innerHTML = escapeHtml(title);
      }
      var aboutSite = byId('aboutSite');
      if (aboutSite) {
        aboutSite.innerHTML = escapeHtml(title);
      }
      try {
        document.title = title + ' - ' + cfg.brand;
      } catch (e) {
        /* 忽略 */
      }
    });
  }

  function loadList(path, isRefresh) {
    var p = normPath(path);
    state.path = p;
    state.filterText = '';
    var search = byId('searchBox');
    if (search) {
      search.value = '';
    }
    showError('');
    setStatus('正在加载 ' + p);
    renderCrumb();
    var body = toJSONString({
      path: p,
      password: '',
      page: 1,
      per_page: cfg.perPage,
      refresh: isRefresh ? true : false
    });
    api('POST', '/api/fs/list', body, function (r) {
      if (!r.ok) {
        setStatus('');
        var reason = errText(r);
        if (r.status === 401 || r.status === 403 || r.code === 401 || r.code === 403) {
          reason = '该目录需要登录, 本版只做游客浏览';
        }
        showError('加载失败: ' + reason);
        var tbody = byId('fileBody');
        if (tbody) {
          clearNode(tbody);
          msgRow(tbody, '加载失败, 请稍后重试');
        }
        renderPager();
        renderFoot();
        return;
      }
      var d = r.data;
      if (!d || typeof d !== 'object') {
        d = {};
      }
      state.items = (isArr(d.content)) ? d.content : [];
      state.total = (typeof d.total === 'number') ? d.total : state.items.length;
      state.readme = d.readme ? String(d.readme) : '';
      setStatus('');
      showError('');
      renderAll();
    });
  }

  function refresh() {
    loadList(state.path, true);
    return false;
  }

  function setFilter(value) {
    state.filterText = value ? String(value) : '';
    renderTable();
    renderPager();
    return false;
  }

  /* ================= 路由与启动 ================= */

  function hashPath() {
    var h = '';
    try {
      h = location.hash ? String(location.hash) : '';
    } catch (e1) {
      h = '';
    }
    if (h.charAt(0) === '#') {
      h = h.substring(1);
    }
    if (h === '') {
      return state.root;
    }
    try {
      h = uriDecode(h);
    } catch (e2) {
      /* 保持原样 */
    }
    return normPath(h);
  }

  function watchHash() {
    var last = '';
    try {
      last = String(location.hash ? location.hash : '');
    } catch (e1) {
      last = '';
    }
    var tick = function () {
      setTimeout(function () {
        var now = '';
        try {
          now = String(location.hash ? location.hash : '');
        } catch (e2) {
          now = '';
        }
        if (now !== last) {
          last = now;
          var p = hashPath();
          if (p !== state.path) {
            loadList(p, false);
          }
        }
        tick();
      }, 300);
    };
    tick();
  }

  function bindEvents() {
    var el = byId('btnRefresh');
    if (el) {
      el.onclick = function () {
        return refresh();
      };
    }
    el = byId('searchBox');
    if (el) {
      el.onkeyup = function () {
        var v = '';
        try {
          v = this.value;
        } catch (e1) {
          v = '';
        }
        return setFilter(v);
      };
    }
  }

  function start() {
    if (state.booted) {
      return;
    }
    if (!byId('fileTable')) {
      return;
    }
    /* 电脑版遇到手机 UA 自动转到手机版; 地址栏带 pc=1 时强制留在电脑版 */
    if (mode === 'index' && isMobileUA() && !queryPc()) {
      goPage('mobile.html');
      return;
    }
    state.booted = true;
    state.path = hashPath();
    bindEvents();
    renderAll();
    loadSettings();
    watchHash();
    loadList(state.path, false);
  }

  start();
  window.onload = function () {
    start();
  };

  return {
    refresh: refresh,
    setFilter: setFilter,
    toggleAbout: toggleAbout,
    go: function (p) {
      loadList(p, false);
      return false;
    },
    state: state,
    cfg: cfg,
    parseJSON: parseJSON,
    toJSONString: toJSONString
  };
})();
