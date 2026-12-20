/* OpenStarCloud - compat.js
 *
 * 本文件职责: 游客只读浏览 + 下载
 *   站点名 / 当前路径 / 文件表格 / 目录进入 / 返回上一级 / 文件下载
 *   没有登录、没有会话凭证、没有管理入口, 也不读写任何浏览器存储
 *
 * 兼容档位: ES3 (ECMAScript 3) 子集 + DOM 0 事件 + table 布局
 * 目标环境: IE5.5 / IE5 / IE6 之类老旧 JScript, 以及 Android 2.x 起的旧 WebKit
 * 只允许: var / function / if / for / while / switch / new
 *         字符串拼接 / 正则字面量 / 数组字面量 / 对象字面量
 * 不用 try/catch 做流程控制, 一律用前置判断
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
 *   entry.html 只做 UA 跳转: 命中手机 UA 去 mobile.html, 带 pc=1 一律去 index.html
 * 可选覆盖:
 *   var OSC_CONFIG = { apiBase: '/openlist', perPage: 0 };
 */

/* 统一版本号: 全文件只有这一处写死, 关于区块/标题/缓存参数都读它 */
var OSC_VERSION = '1.1.36';

window.OSC = (function () {

  /* 出错定位: 每个关键步骤先 mark(), window.onerror 会把 lastStep 打出来.
   * onerror 尽量早挂, 连收尾阶段出错也能捕获; errorShown 防止自激递归 */
  var lastStep = 'init';
  var errorShown = false;

  function onFatalError(msg, url, line) {
    if (errorShown) {
      return true;
    }
    errorShown = true;
    var bar = byId('msg');
    if (bar) {
      bar.innerHTML = escapeHtml('脚本出错 [' + lastStep + ']: ' + msg + ' (行 ' + line + ')') +
        ' <a href="../../" style="color:#8a2b2b;">返回标准版</a>';
      setStyle(bar, 'display', '');
    }
    var out = byId('stageOut');
    if (out) {
      out.innerHTML = '阶段 ' + stage + ' | 出错: ' + escapeHtml(msg) + ' | lastStep: ' + escapeHtml(lastStep);
    }
    return true;
  }
  window.onerror = onFatalError;

  var mode = 'compat';
  if (window.OSC_MODE === 'index') {
    mode = 'index';
  } else if (window.OSC_MODE === 'mobile') {
    mode = 'mobile';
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
    version: OSC_VERSION,
    textImgBase: '/api/text/img',
    textImgColor: '#333333',
    textImgBg: '#ffffff'
  };

  var userCfg = window.OSC_CONFIG ? window.OSC_CONFIG : null;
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
    header: '',
    filterText: '',
    transport: '',
    siteTitle: '',
    announcement: '',
    announceOpen: true,
    noteOpen: { hdr: true, rdm: true },
    hashError: '',
    lastClick: '',
    trace: [],
    statusText: '',
    booted: false,
    role: 0,
    permission: 0,
    permWrite: false,
    dirWrite: false,
    dirBypass: false,
    meOk: false,
    userName: ''
  };

  var markBoxChecked = false;
  var markBox = null;

  function mark(step) {
    lastStep = step;
    /* stageOut 只查一次, 避免每建一行都做一次 DOM 查询 */
    if (!markBoxChecked) {
      markBox = byId('stageOut');
      markBoxChecked = true;
    }
    if (markBox) {
      markBox.innerHTML = '阶段 ' + stage + ' | lastStep: ' + escapeHtml(step);
    }
  }

  /* 分阶段验证: 1 只请求 / 2 渲染表格不渲染说明 / 3 全量(默认) */
  var stage = 3;

  /* init 分步开关: 1 建骨架 / 2 绑事件 / 3 读 hash / 4 发请求 / 5 渲染表格 / 6 渲染说明 */
  var initStep = 6;
  /* ?noinit=1: 只定义函数, 不初始化 */
  var noInit = false;
  /* 低占用模式: IE5/MSIE 5.x 自动开, ?low=1 强制开, ?low=0 强制关 */
  var lowMode = false;
  var lowOpen = { ann: true, hdr: true, rdm: true, about: false, foot: false };
  /* 崩溃二分开关: 每次只关一项, 用来定位 IE5 到底死在哪 */
  var noHash = false;
  var noAjax = false;
  var noRemove = false;
  var noCrumb = false;
  var noMd = false;
  /* ?nostatus=1: 不刷新 pager/footStat/status 文本; ?notdattr=1: 不设 td.align / 行 bgColor */
  var noStatus = false;
  var noTdAttr = false;
  /* 图片文字模式(非中文系统): 声明必须在 initStage() 之前 */
  var imgTextMode = false;
  /* 调试状态行默认隐藏: 页脚"调试"链接切换, ?debug=1 直接打开 */
  var debugOn = false;
  var ajaxCache = {};

  function parseFlag(name) {
    var q = location.search ? String(location.search) : '';
    var parts;
    var i;
    var eq;
    if (q.charAt(0) === '?') {
      q = q.substring(1);
    }
    if (q === '') {
      return '';
    }
    parts = q.split('&');
    for (i = 0; i < parts.length; i++) {
      eq = parts[i].split('=');
      if (eq[0] === name) {
        return eq.length > 1 ? eq[1] : '1';
      }
    }
    return '';
  }

  /* IE5 的 GDI/句柄很紧, UA 命中 MSIE 5.x 就切低占用模式 */
  function detectLowMode() {
    var ua = '';
    var q = parseFlag('low');
    if (q === '0') {
      return false;
    }
    if (q === '1') {
      return true;
    }
    if (window.OSC_LOW) {
      return true;
    }
    if (navigator && navigator.userAgent) {
      ua = String(navigator.userAgent);
    }
    if (strIndex(ua, 'MSIE 5.', 0) >= 0) {
      return true;
    }
    if (strIndex(ua, 'MSIE 5,', 0) >= 0) {
      return true;
    }
    return false;
  }

  function initStage() {
    var q;
    var parts;
    var i;
    var s = window.OSC_STAGE;
    if (typeof s === 'number' && s >= 1 && s <= 3) {
      stage = s;
    } else if (typeof s === 'string' && s !== '') {
      s = parseInt(s, 10);
      if (s >= 1 && s <= 3) {
        stage = s;
      }
    }
    q = location.search ? String(location.search) : '';
    if (q.charAt(0) === '?') {
      q = q.substring(1);
    }
    if (q !== '') {
      parts = q.split('&');
      for (i = 0; i < parts.length; i++) {
        if (parts[i].substring(0, 6) === 'stage=') {
          s = parseInt(parts[i].substring(6), 10);
          if (s >= 1 && s <= 3) {
            stage = s;
          }
        }
      }
    }
    s = parseInt(parseFlag('init'), 10);
    if (s >= 1 && s <= 6) {
      initStep = s;
    }
    if (parseFlag('noinit') === '1') {
      noInit = true;
    }
    lowMode = detectLowMode();
    noHash = (parseFlag('nohash') === '1');
    noAjax = (parseFlag('noajax') === '1');
    noRemove = (parseFlag('noremove') === '1');
    noCrumb = (parseFlag('nocrumb') === '1');
    noMd = (parseFlag('nomd') === '1');
    noStatus = (parseFlag('nostatus') === '1');
    noTdAttr = (parseFlag('notdattr') === '1');
    debugOn = (parseFlag('debug') === '1');
    /* 默认文字; 只有显式 ?text=1 才进图片文字模式(Windows 95 起有中文字库) */
    imgTextMode = (parseFlag('text') === '1');
  }
  initStage();

  function showStageInfo(text) {
    var box = byId('stageOut');
    if (box) {
      box.innerHTML = '阶段 ' + stage + ' | ' + escapeHtml(text) + ' | lastStep: ' + escapeHtml(lastStep);
    }
  }

  /* 状态行: 阶段页写 #stageOut, 普通页写 #status, 两者都带 lastStep */
  function stageLine(text) {
    var out = byId('stageOut');
    var st;
    if (noStatus) {
      return;
    }
    state.statusText = String(text);
    if (!debugOn && !out) {
      return;
    }
    if (out) {
      out.innerHTML = '阶段 ' + stage + ' | ' + escapeHtml(text) + ' | lastStep: ' + escapeHtml(lastStep);
      return;
    }
    st = byId('status');
    if (st) {
      st.innerHTML = escapeHtml(text) + ' | lastStep: ' + escapeHtml(lastStep);
      setStyle(st, 'display', '');
    }
  }

  /* 流程日志: 最近 6 步串起来显示, 点击后能看到 start -> request -> done */
  function trace(text) {
    var i;
    var s = String(text);
    if (state.trace.length >= (lowMode ? 2 : 6)) {
      for (i = 1; i < state.trace.length; i++) {
        state.trace[i - 1] = state.trace[i];
      }
      state.trace.length = state.trace.length - 1;
    }
    state.trace[state.trace.length] = s;
    var out = '';
    var j;
    for (j = 0; j < state.trace.length; j++) {
      if (j > 0) {
        out = out + ' -> ';
      }
      out = out + state.trace[j];
    }
    stageLine(out);
  }

  /* ================= 基础工具 ================= */

  /* IE5 的 style 对象对不认识的属性赋值会直接抛错(例如 cursor -> "无法得到 cursor 属性"),
   * 所以只允许白名单里的属性, 其它一律跳过, 连读都不读 el.style[prop] */
  var STYLE_OK = {
    color: 1,
    backgroundColor: 1,
    display: 1,
    fontSize: 1,
    fontWeight: 1,
    textAlign: 1,
    width: 1,
    height: 1,
    border: 1,
    borderBottom: 1,
    borderTop: 1,
    borderLeft: 1,
    borderRight: 1,
    whiteSpace: 1,
    visibility: 1,
    position: 1,
    left: 1,
    top: 1,
    zIndex: 1,
    overflow: 1,
    padding: 1,
    paddingTop: 1,
    paddingRight: 1,
    paddingBottom: 1,
    paddingLeft: 1,
    textDecoration: 1,
    verticalAlign: 1,
    margin: 1
  };

  function setStyle(el, prop, val) {
    var t = typeof prop === 'string' ? prop : '';
    if (!el || !el.style || t === '' || STYLE_OK[t] !== 1) {
      mark('setStyle skip ' + t);
      return false;
    }
    el.style[t] = val;
    return true;
  }

  /* innerHTML 只在内容变化时写; 老 IE 反复重写同一段 HTML 很伤 */
  /* 调试状态行/通道信息: 只在 debugOn 时显示, 不影响 lastStep 记录 */
  function applyDebug() {
    var st = byId('status');
    var way = byId('transportNote');
    var ci = byId('channelInfo');
    var close = byId('debugClose');
    if (st) {
      if (debugOn && state.statusText !== '') {
        setHtml(st, escapeHtml(state.statusText) + ' | lastStep: ' + escapeHtml(lastStep));
      }
      setStyle(st, 'display', debugOn ? '' : 'none');
    }
    if (way) {
      setStyle(way, 'display', debugOn ? '' : 'none');
    }
    if (ci) {
      setStyle(ci, 'display', debugOn ? '' : 'none');
    }
    if (close) {
      setStyle(close, 'display', debugOn ? '' : 'none');
    }
  }

  /* 生成带/不带 debug=1 的当前页地址: 保留其它参数与 hash */
  function buildUrl(withDebug) {
    var s = location.search ? String(location.search) : '';
    var parts;
    var out = '';
    var i;
    var p;
    var hasDebug = false;
    if (s.charAt(0) === '?') {
      s = s.substring(1);
    }
    parts = (s === '') ? [] : s.split('&');
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      if (p === '') {
        continue;
      }
      if (p.substring(0, 6) === 'debug=') {
        hasDebug = true;
        continue;
      }
      out = out + (out === '' ? '' : '&') + p;
    }
    if (withDebug && !hasDebug) {
      out = out + (out === '' ? '' : '&') + 'debug=1';
    }
    return location.pathname + (out === '' ? '' : '?' + out) +
      (location.hash ? String(location.hash) : '');
  }

  function onDebugOpenClick() {
    return debugLink();
  }

  /* 普通模式: 在关于区"返回标准版"左边插一个「调试」按钮 */
  function ensureDebugLink() {
    var box = byId('aboutBox');
    var as;
    var i;
    var a;
    var sep;
    if (!box) {
      return;
    }
    if (byId('debugOpen')) {
      return;
    }
    as = box.getElementsByTagName('a');
    for (i = 0; i < as.length; i++) {
      if (as[i].getAttribute('href') === '../../') {
        a = document.createElement('a');
        a.id = 'debugOpen';
        a.href = '#';
        a.onclick = onDebugOpenClick;
        a.appendChild(document.createTextNode('调试'));
        if (mode === 'index') {
          a.className = 'dbg';
        } else {
          setStyle(a, 'color', '#1f5f9e');
        }
        sep = document.createTextNode(' | ');
        box.insertBefore(sep, as[i]);
        box.insertBefore(a, sep);
        return;
      }
    }
  }

  function debugLink() {
    location.href = buildUrl(true);
    return false;
  }

  function closeDebug() {
    location.href = buildUrl(false);
    return false;
  }

  function setHtml(el, html) {
    if (!el) {
      return false;
    }
    if (el.oscHtml !== html) {
      el.innerHTML = html;
      el.oscHtml = html;
      return true;
    }
    return false;
  }

  /* IE5.0 没有根元素快捷属性(IE5.5 才加), 统一走 body, 再退到 <html> 标签 */
  function rootEl() {
    var htmls;
    if (document.body) {
      return document.body;
    }
    htmls = document.getElementsByTagName('html');
    if (htmls && htmls.length > 0) {
      return htmls[0];
    }
    return null;
  }

  function byId(id) {
    return document.getElementById(id);
  }

  /* ---- 登录凭证: 存 cookie; IE5 没有浏览器本地存储 ---- */
  var TOKEN_COOKIE = 'osc_token';

  function readCookie(name) {
    var raw = document.cookie ? String(document.cookie) : '';
    var parts = raw.split(';');
    var i;
    var one;
    var eq;
    for (i = 0; i < parts.length; i++) {
      one = parts[i];
      while (one.length > 0 && one.charAt(0) === ' ') {
        one = one.substring(1);
      }
      eq = strIndex(one, '=', 0);
      if (eq > 0 && one.substring(0, eq) === name) {
        return one.substring(eq + 1);
      }
    }
    return '';
  }

  function writeCookie(name, value, days) {
    var exp = '';
    var d;
    if (days && days !== 0) {
      d = new Date();
      d.setTime(d.getTime() + days * 24 * 60 * 60 * 1000);
      exp = '; expires=' + d.toGMTString();
    }
    document.cookie = name + '=' + value + exp + '; path=/';
  }

  function getLangPref() {
    var c = readCookie('osc_lang');
    if (c === 'zh' || c === 'en') {
      return c;
    }
    var l = '';
    if (navigator.userLanguage) {
      l = String(navigator.userLanguage);
    } else if (navigator.language) {
      l = String(navigator.language);
    } else if (navigator.browserLanguage) {
      l = String(navigator.browserLanguage);
    }
    if (l === '') {
      return 'zh';
    }
    return (l.substring(0, 2).toLowerCase() === 'zh') ? 'zh' : 'en';
  }

  function setLangPref(lang) {
    writeCookie('osc_lang', (lang === 'en') ? 'en' : 'zh', 365);
    location.reload();
    return false;
  }


  /* ================= 前台英文词表 / 页脚语言 =================
   * 用 document.cookie + getElementsByTagName + 文本节点替换;
   * 不用 data-* 选择器, 不用网络请求或本地存储 API. */
  var I18N_EXACT = {
    '标准版': 'Standard',
    '刷新': 'Refresh',
    '手机版': 'Mobile',
    '搜索': 'Search',
    '名称': 'Name',
    '大小': 'Size',
    '时间': 'Time',
    '操作': 'Actions',
    '返回标准版': 'Back to standard',
    '搜索文件': 'Search files',
    '关于本页': 'About this page',
    '关于': 'About',
    'OpenStarCloud 预览': 'OpenStarCloud Preview',
    'OpenStarCloud 电脑版': 'OpenStarCloud Desktop',
    '登录': 'Sign in',
    '管理': 'Admin',
    '退出': 'Sign out',
    '当前:': 'Current:',
    '正在加载': 'Loading',
    '正在初始化': 'Initializing',
    '站点说明': 'Site notes',
    '展开': 'Expand',
    '收起': 'Collapse',
    '[展开]': '[Expand]',
    '[收起]': '[Collapse]',
    '兼容模式 · 文件浏览 / 下载 / 搜索': 'Compatibility mode · Browse / download / search',
    '兼容基线: Windows 95 / IE5.0 及以上': 'Baseline: Windows 95 / IE5.0+',
    '站点:': 'Site:',
    '站点: ': 'Site: ',
    '兼容模式 · 只读浏览 · ES3': 'Compatibility mode · Read-only browsing · ES3',
    '传输通道: 未使用': 'Transport: unused',
    '传输通道: ': 'Transport: ',
    '登录后可写': 'Sign in to write',
    '通道: 检测中': 'Channel: detecting',
    '通道: 未探测': 'Channel: not detected',
    '通道: ': 'Channel: ',
    '关闭调试': 'Close debug',
    '本页面需要启用 JavaScript 才能浏览文件。': 'JavaScript is required to browse files.',
    '下载': 'Download',
    '用其他应用打开': 'Open with another app',
    '返回列表': 'Back to list',
    '上一页': 'Previous',
    '下一页': 'Next',
    '下载原文件': 'Download original',
    '下载文件': 'Download file',
    '下载 PDF': 'Download PDF',
    'PDF 预览': 'PDF preview',
    'Office 预览': 'Office preview',
    '图片预览': 'Image preview',
    '纯文本预览': 'Text preview',
    'PDF 转换预览': 'PDF conversion preview',
    '正在读取文本…': 'Reading text…',
    '直接下载': 'Download directly',
    '无法在线预览': 'Cannot preview online',
    '无法在线转换': 'Cannot convert online',
    '文件不存在或已被移动': 'File or folder not found',
    '没有可用的下载地址 (缺少 path 参数)。': 'No download URL (missing path parameter).',
    '不支持在线预览': 'Preview not supported',
    '该类型不支持在线预览。': 'This file type cannot be previewed.',
    '新建文件夹': 'New folder',
    '上传': 'Upload',
    '重命名': 'Rename',
    '删除': 'Delete',
    '复制': 'Copy',
    '移动': 'Move',
    '改': 'Edit',
    '删': 'Del',
    '复': 'Copy',
    '移': 'Move',
    '已重命名为: ': 'Renamed to: ',
    '新建文件夹名称:': 'New folder name:',
    '当前: 根目录': 'Current: root',
    '根目录': 'root',
    '正在加载…': 'Loading…',
    '加载失败': 'Load failed',
    '操作失败': 'Operation failed',
    '调试': 'Debug',
    '长按/右键文件(夹)即可下载，单次不超过1000文件': 'Press and hold / right-click files to download; up to 1000 files at a time',
    '使用前请仔细阅读并同意《十一中资料公益项目使用协议》、《链接2使用协议》': 'Read and accept the project terms and Link 2 terms before use.',
    '©2024-2026 十一中资料公益项目': '©2024-2026 Shiyizhong Public Project',
    'OpenStarCloud 电脑版 - table 布局 / 无框架 / ES3 / Win95+IE5.0 起': 'OpenStarCloud desktop - table layout / no framework / ES3 / Win95+IE5.0+'
  };
  var I18N_PREFIX = [
    ['PDF 预览 · ', 'PDF preview · '],
    ['Office 预览 · ', 'Office preview · '],
    ['图片预览 · ', 'Image preview · '],
    ['纯文本预览 · ', 'Text preview · '],
    ['PDF 转换预览 · ', 'PDF conversion preview · '],
    ['不支持在线预览 · ', 'Preview not supported · '],
    ['文件路径: ', 'File path: '],
    ['请求路径: ', 'Request path: '],
    ['文件是否存在: ', 'File exists: '],
    ['接口返回: ', 'API: '],
    ['页面接口: ', 'Page API: '],
    ['转换接口: ', 'Convert API: '],
    ['传输通道: ', 'Transport: '],
    ['通道: ', 'Channel: '],
    ['站点: ', 'Site: ']
  ];
  var I18N_SKIP_IDS = {
    siteName: true,
    aboutSite: true,
    readmeText: true,
    siteHeaderText: true,
    announceOne: true,
    announceFull: true
  };

  function i18nText(text) {
    var t = (text === null || typeof text === 'undefined') ? '' : String(text);
    var i;
    if (I18N_EXACT[t]) {
      return I18N_EXACT[t];
    }
    for (i = 0; i < I18N_PREFIX.length; i++) {
      if (t.substring(0, I18N_PREFIX[i][0].length) === I18N_PREFIX[i][0]) {
        t = I18N_PREFIX[i][1] + t.substring(I18N_PREFIX[i][0].length);
        break;
      }
    }
    if (t.substring(0, 2) === '共 ') {
      t = t.replace(/^共 ([0-9]+) 项 · 当前: /, '$1 items · Current: ');
      t = t.replace(/^共 ([0-9]+) 项$/, '$1 items');
      t = t.replace(/^共 ([0-9]+) 项 · /, '$1 items · ');
    }
    t = t.replace(/^第 ([0-9]+) 页$/, 'Page $1');
    t = t.replace(/第 ([0-9]+) 页/g, 'Page $1');
    t = t.replace(/^第 ([0-9]+) 页加载失败，正在检查文件…$/, 'Page $1 failed to load; checking file…');
    t = t.replace(/^([0-9]+) 项$/, '$1 items');
    t = t.replace(/ ([0-9]+) 字符$/, ' $1 chars');
    t = t.replace(/^文本读取失败，正在检查文件…$/, 'Failed to read text; checking file…');
    t = t.replace(/^图片加载失败，正在检查文件…$/, 'Failed to load image; checking file…');
    t = t.replace(/^已切换为服务端 PDF 转换预览；若无法显示，请 $/, 'Switched to server-side PDF preview; if it does not display, ');
    t = t.split('本页面需要启用 JavaScript 才能浏览文件。').join('JavaScript is required to browse files.');
    t = t.split('open形式: ').join('open form: ');
    t = t.split('请求头: ').join('headers: ');
    t = t.split('3参数').join('3 args');
    t = t.split('2参数').join('2 args');
    t = t.split('已发送').join('sent');
    t = t.split('未发送').join('not sent');
    return t;
  }

  function i18nClassSkip(el) {
    var c = el && el.className ? String(el.className) : '';
    return (c === 'no-i18n') || (c.substring(0, 7) === 'no-i18n ') ||
      (c.substring(c.length - 7) === ' no-i18n') || strHas(c, ' no-i18n ');
  }

  function i18nSkip(el) {
    var tag;
    if (!el) {
      return false;
    }
    tag = el.tagName ? String(el.tagName).toUpperCase() : '';
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') {
      return true;
    }
    if (el.id && I18N_SKIP_IDS[el.id]) {
      return true;
    }
    return i18nClassSkip(el);
  }

  function i18nNode(node) {
    var i;
    var child;
    var txt;
    var t;
    var e;
    for (i = 0; i < node.childNodes.length; i++) {
      child = node.childNodes[i];
      if (child.nodeType === 3) {
        txt = child.nodeValue;
        t = (txt === null) ? '' : String(txt);
        if (t.replace(/^\s+|\s+$/g, '') !== '') {
          e = i18nText(t.replace(/^\s+|\s+$/g, ''));
          if (e !== t.replace(/^\s+|\s+$/g, '')) {
            child.nodeValue = t.replace(t.replace(/^\s+|\s+$/g, ''), e);
          }
        }
      } else if (child.nodeType === 1 && !i18nSkip(child)) {
        if (child.getAttribute('title')) {
          var at = child.getAttribute('title');
          var ae = i18nText(at);
          if (ae !== at) {
            child.setAttribute('title', ae);
          }
        }
        i18nNode(child);
      }
    }
  }

  function applyI18n() {
    if (getLangPref() !== 'en') {
      return;
    }
    i18nNode(document.body);
    var inputs = document.getElementsByTagName('input');
    var i;
    var v;
    var e;
    for (i = 0; i < inputs.length; i++) {
      v = inputs[i].value;
      if (v) {
        e = i18nText(String(v));
        if (e !== v) {
          inputs[i].value = e;
        }
      }
      if (inputs[i].getAttribute('placeholder')) {
        v = inputs[i].getAttribute('placeholder');
        e = i18nText(v);
        if (e !== v) {
          inputs[i].setAttribute('placeholder', e);
        }
      }
    }
  }

  function bindEvent(el, name, fn) {
    if (!el) {
      return;
    }
    if (el.attachEvent) {
      el.attachEvent('on' + name, fn);
    } else {
      el['on' + name] = fn;
    }
  }

  function getToken() {
    return readCookie(TOKEN_COOKIE);
  }

  function setToken(t) {
    var v = (t === null || typeof t === 'undefined') ? '' : String(t);
    writeCookie(TOKEN_COOKIE, v, 7);
  }

  function clearToken() {
    writeCookie(TOKEN_COOKIE, '', -1);
  }

  /* ---- 写权限 ----
   * 登录用户看 /api/me 的 permission 位(写=8) 或 role=2;
   * 目录级再看 /api/fs/list 的 data.write. 游客(5376)没有 8 位, 一律只读. */
  function applyMeData(d) {
    if (d) {
      state.role = Number(d.role) || 0;
      state.permission = Number(d.permission) || 0;
      state.userName = d.username ? String(d.username) : '';
      state.meOk = true;
    } else {
      state.role = 0;
      state.permission = 0;
      state.userName = '';
      state.meOk = false;
    }
    state.permWrite = ((state.permission & 8) === 8);
    applyWriteVisibility();
    applyAuthBar();
  }

  function loadMe() {
    api('GET', '/api/me', null, function (r) {
      var d = (r.ok && r.data) ? r.data : null;
      if (d) {
        applyMeData(d);
        return;
      }
      /* token 失效时先清掉, 再以游客身份取一次 permission;
       * 只有两次都拿不到 /api/me 才允许退回 data.write */
      if (getToken() !== '') {
        clearToken();
        api('GET', '/api/me', null, function (r2) {
          applyMeData((r2.ok && r2.data) ? r2.data : null);
        });
        return;
      }
      applyMeData(null);
    });
  }

  /* 写操作判断顺序:
   *   1) 全局 permission 含 bit3(8) -> 可写;
   *   2) 当前目录有写授权: data.write 且 write_content_bypass -> 可写
   *      (后端对 guest 的 data.write 在未授权目录也是 true, 只有
   *       write_content_bypass 能区分元信息“允许写入”的目录);
   *   3) /api/me 拿不到时才退回 data.write. */
  function canWrite() {
    if ((state.permission & 8) === 8) {
      return true;
    }
    if (!state.meOk) {
      return state.dirWrite === true;
    }
    return (state.dirWrite === true && state.dirBypass === true);
  }

  /* 管理入口: role=2, 或 permission 覆盖管理相关位(write/rename/move/copy/delete). */
  function isAdmin() {
    /* 管理入口只看 admin 角色; 写/重命名/删除等权限位不等于管理员 */
    return (state.role === 2);
  }

  function logoutClick() {
    clearToken();
    state.role = 0;
    state.permission = 0;
    state.permWrite = false;
    state.userName = '';
    loadMe();
    refresh();
    return false;
  }

  /* 底部与“关于”同一行的登录态入口: 游客=登录; 管理员=管理+退出; 普通用户=退出 */
  function styleAuthLink(a) {
    a.className = 'btn';
    a.style.color = '#dce9f7';
    a.style.backgroundColor = '#3d5470';
    a.style.border = '1px solid #5b7591';
    a.style.padding = '2px 8px';
    a.style.marginRight = '8px';
    a.style.textDecoration = 'none';
  }

  function applyAuthBar() {
    var bar = byId('authBar');
    var a;
    var loggedIn = (getToken() !== '');
    if (!bar) {
      return;
    }
    clearNode(bar);
    if (!loggedIn) {
      a = document.createElement('a');
      styleAuthLink(a);
      a.href = 'admin.html';
      a.appendChild(document.createTextNode('登录'));
      bar.appendChild(a);
      applyI18n();
      return;
    }
    if (isAdmin()) {
      a = document.createElement('a');
      styleAuthLink(a);
      a.href = 'admin.html';
      a.appendChild(document.createTextNode('管理'));
      bar.appendChild(a);
    }
    a = document.createElement('a');
    styleAuthLink(a);
    a.href = '#';
    a.onclick = logoutClick;
    a.appendChild(document.createTextNode('退出'));
    bar.appendChild(a);
    applyI18n();
  }

  function onWindowFocus() {
    loadMe();
  }

  /* 工具条写入口全部动态生成: 没权限时 DOM 里不会出现这些文字 */
  function applyWriteVisibility() {
    var bar = byId('oscWriteBar');
    var a;
    if (!bar) {
      return;
    }
    clearNode(bar);
    if (!canWrite()) {
      applyI18n();
      return;
    }
    a = document.createElement('a');
    a.href = '#';
    a.onclick = fsMkdir;
    a.appendChild(document.createTextNode('新建文件夹'));
    bar.appendChild(a);
    bar.appendChild(document.createTextNode(' | '));
    a = document.createElement('a');
    a.href = '#';
    a.onclick = gotoUpload;
    a.appendChild(document.createTextNode('上传'));
    bar.appendChild(a);
    bar.appendChild(document.createTextNode(' | '));
    applyI18n();
  }

  /* 设备判断: 只用 UA 正则, 与 entry.html 保持同一套规则 */
  function isMobileUA() {
    var ua = navigator.userAgent ? String(navigator.userAgent) : '';
    return /(Android|iPhone|iPad|iPod|Windows Phone|Midp|Symbian)/i.test(ua);
  }

  /* 只在地址栏里找 pc=1, 不碰浏览器存储也不碰 cookie */
  function queryPc() {
    var q = location.search ? String(location.search) : '';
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
    location.replace(url);
  }

  /* ES3 没有数组判断内建; 判空只用 typeof 和 length */
  function isArr(v) {
    if (v === null || typeof v !== 'object') {
      return false;
    }
    if (typeof v.length !== 'number') {
      return false;
    }
    return true;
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

  /* 只折叠 ASCII 大小写, 不依赖 toLowerCase */
  function lower(s) {
    var t = String(s);
    var out = '';
    var i;
    var c;
    for (i = 0; i < t.length; i++) {
      c = t.charCodeAt(i);
      if (c >= 65 && c <= 90) {
        c = c + 32;
      }
      out = out + String.fromCharCode(c);
    }
    return out;
  }

  function hex2(n) {
    var t = parseInt(n, 10).toString(16);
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

  /* ---- UTF-8 百分号编解码: 自己实现, 不用浏览器内建编码函数 ----
   * 输出一律大写 %XX; 解码失败返回 null, 由调用方回退到根目录 */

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

  function hex2u(n) {
    var t = hex2(n);
    var out = '';
    var i;
    var c;
    for (i = 0; i < t.length; i++) {
      c = t.charCodeAt(i);
      if (c >= 97 && c <= 102) {
        c = c - 32;
      }
      out = out + String.fromCharCode(c);
    }
    return out;
  }

  function pctByte(b) {
    return '%' + hex2u(b & 255);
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

  /* 逐字符 charCodeAt, 按 UTF-8 规则拆字节, 再拼 %XX */
  function utf8Encode(v) {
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

  /* %XX -> 字节 -> 按 UTF-8 合并成码点; 任何非法序列都返回 null */
  function utf8Decode(v) {
    var s = String(v);
    var out = '';
    var i = 0;
    var len = s.length;
    var ch;
    var b;
    var b1;
    var b2;
    var need;
    var k;
    var cp;
    var x1;
    var x2;
    while (i < len) {
      ch = s.charAt(i);
      if (ch !== '%') {
        out = out + ch;
        i++;
        continue;
      }
      if (i + 2 >= len) {
        return null;
      }
      b1 = hexVal(s.charAt(i + 1));
      b2 = hexVal(s.charAt(i + 2));
      if (b1 < 0 || b2 < 0) {
        return null;
      }
      b = b1 * 16 + b2;
      i += 3;
      if (b < 128) {
        cp = b;
        need = 0;
      } else if (b >= 240 && b <= 247) {
        cp = b & 7;
        need = 3;
      } else if (b >= 224 && b <= 239) {
        cp = b & 15;
        need = 2;
      } else if (b >= 192 && b <= 223) {
        cp = b & 31;
        need = 1;
      } else {
        return null;
      }
      for (k = 0; k < need; k++) {
        if (i + 2 >= len || s.charAt(i) !== '%') {
          return null;
        }
        x1 = hexVal(s.charAt(i + 1));
        x2 = hexVal(s.charAt(i + 2));
        if (x1 < 0 || x2 < 0) {
          return null;
        }
        b = x1 * 16 + x2;
        if (b < 128 || b > 191) {
          return null;
        }
        cp = cp * 64 + (b - 128);
        i += 3;
      }
      out = out + cpToStr(cp);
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
        out = out + '/' + utf8Encode(seg);
      }
    }
    if (out === '') {
      return '/';
    }
    return out;
  }

  /* ---- 预览: 类型判定 + 地址拼装(全部自己实现, 不用浏览器内建编码函数) ---- */

  var PREVIEW_IMG = { jpg: 1, jpeg: 1, png: 1, gif: 1, bmp: 1, webp: 1 };
  var PREVIEW_TXT = { txt: 1, log: 1, md: 1, json: 1, xml: 1, csv: 1 };
  var PREVIEW_PDF = { pdf: 1 };
  var PREVIEW_OFF = { doc: 1, docx: 1, xls: 1, xlsx: 1, ppt: 1, pptx: 1, odt: 1 };

  function extOf(name) {
    var s = String(name);
    var i;
    var dot = -1;
    for (i = s.length - 1; i >= 0; i--) {
      if (s.charAt(i) === '.') {
        dot = i;
        break;
      }
      if (s.charAt(i) === '/') {
        break;
      }
    }
    if (dot < 0) {
      return '';
    }
    return lower(s.substring(dot + 1));
  }

  /* ---- 图片文字模式: 非中文系统没有中文字库, 把中文渲染成 PNG ---- */

  var imgTextKeys = [];
  var imgTextSrcs = [];

  /* 只有 IE 系的 browserLanguage / systemLanguage 算数; 读不到按中文处理 */
  function isChineseSystem() {
    var lang = '';
    if (navigator.browserLanguage) {
      lang = String(navigator.browserLanguage);
    } else if (navigator.systemLanguage) {
      lang = String(navigator.systemLanguage);
    }
    if (lang === '') {
      return true;
    }
    return lower(lang.substring(0, 2)) === 'zh';
  }

  /* 同一文本 + 同字号只拼一次地址(数组当缓存, 不依赖对象 map) */
  function textImgSrc(text, size) {
    var key = String(size) + '\n' + String(text);
    var i;
    var url;
    for (i = 0; i < imgTextKeys.length; i++) {
      if (imgTextKeys[i] === key) {
        return imgTextSrcs[i];
      }
    }
    url = cfg.textImgBase + '?t=' + utf8Encode(text) +
      '&h=' + size + '&c=' + utf8Encode(cfg.textImgColor) + '&b=' + utf8Encode(cfg.textImgBg);
    imgTextKeys[imgTextKeys.length] = key;
    imgTextSrcs[imgTextSrcs.length] = url;
    return url;
  }

  /* 接口失败时回退原文, 不留空白 */
  function textImgFail() {
    var t = this.oscText ? String(this.oscText) : '';
    var p = this.parentNode;
    if (!p) {
      return;
    }
    if (p.removeChild) {
      p.removeChild(this);
    }
    p.appendChild(document.createTextNode(t));
  }

  function appendTextImg(parent, text, size) {
    var img;
    if (!parent) {
      return null;
    }
    img = document.createElement('img');
    img.oscText = String(text);
    img.src = textImgSrc(text, size);
    img.setAttribute('height', String(size));
    img.alt = '';
    img.border = '0';
    setStyle(img, 'verticalAlign', 'middle');
    img.onerror = textImgFail;
    parent.appendChild(img);
    return img;
  }

  /* 表格列标题: 名称 / 大小 / 时间 换成图片文字 */
  function applyTextImgHeaders() {
    var tbl = byId('fileTable');
    var ths;
    var i;
    var txt;
    if (!imgTextMode || !tbl) {
      return;
    }
    ths = tbl.getElementsByTagName('th');
    for (i = 0; i < ths.length; i++) {
      txt = ths[i].innerText ? String(ths[i].innerText) : '';
      if (txt === '') {
        continue;
      }
      clearNode(ths[i]);
      if (!appendTextImg(ths[i], txt, 12)) {
        ths[i].appendChild(document.createTextNode(txt));
      }
    }
  }

  function previewKind(name) {
    var e = extOf(name);
    if (PREVIEW_IMG[e]) {
      return 'image';
    }
    if (PREVIEW_TXT[e]) {
      return 'text';
    }
    if (PREVIEW_PDF[e]) {
      return 'pdf';
    }
    if (PREVIEW_OFF[e]) {
      return 'office';
    }
    return '';
  }

  /* 预览页地址: preview.html?path=..&type=..&sign=.. */
  function buildPreviewUrl(p, sign, kind) {
    var url = 'preview.html?path=' + utf8Encode(p) + '&type=' + utf8Encode(kind);
    if (sign !== null && typeof sign !== 'undefined' && String(sign) !== '') {
      url = url + '&sign=' + utf8Encode(String(sign));
    }
    return url;
  }

  /* 取纯文本(给预览页用): 复用同一套双通道 + 同步请求 */
  function fetchText(url, cb) {
    var headers = [];
    var tk = getToken();
    if (tk !== '') {
      headers[0] = { n: 'Authorization', v: tk };
    }
    httpRequest({
      method: 'GET',
      url: url,
      body: null,
      headers: headers,
      done: function (res) {
        if (!res || res.error) {
          cb(null, res && res.error ? res.error : 'error');
          return;
        }
        cb((res.text === null || typeof res.text === 'undefined') ? '' : String(res.text), '');
      }
    });
  }

  /* 预览诊断: 返回 HTTP 状态 + 响应文本; head=true 用于只看状态(如 convert PDF) */
  function probeUrl(url, cb, head) {
    var headers = [];
    var tk = getToken();
    if (tk !== '') {
      headers[0] = { n: 'Authorization', v: tk };
    }
    httpRequest({
      method: head ? 'HEAD' : 'GET',
      url: url,
      body: null,
      headers: headers,
      done: function (res) {
        if (!res || res.error) {
          cb(0, '', res && res.error ? res.error : 'error');
          return;
        }
        cb(res.status, (res.text === null || typeof res.text === 'undefined') ? '' : String(res.text), '');
      }
    });
  }

  function buildDownloadUrl(p, sign) {
    var url = '/d' + encodePath(p);
    if (sign !== null && typeof sign !== 'undefined' && String(sign) !== '') {
      url = url + '?sign=' + utf8Encode(String(sign));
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
    var v = (typeof n === 'number') ? n : parseInt(n, 10);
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

  var parseError = '';

  /* JSON 解析: 先单遍切词, 再用显式栈组装, 全程无递归 */
  function parseJSON(text) {
    var s = String(text);
    var len = s.length;
    var i = (len > 0 && s.charCodeAt(0) === 65279) ? 1 : 0;
    var toks = [];
    var stack = [];
    var idx = 0;
    var state = 'value';
    var root = null;
    var pendingKey = null;
    var haveRoot = false;
    var ch;
    var start;
    var out;
    var closed;
    var e;
    var hex;
    var raw;
    var num;
    var tk;
    var frame;
    var container;
    var nx;

    parseError = '';

    /* 1) 切词 */
    while (i < len) {
      ch = s.charAt(i);
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        i++;
        continue;
      }
      if (ch === '{' || ch === '}' || ch === '[' || ch === ']' || ch === ':' || ch === ',') {
        toks[toks.length] = { k: 'p', v: ch };
        i++;
        continue;
      }
      if (ch === '"') {
        i++;
        out = '';
        closed = false;
        while (i < len) {
          ch = s.charAt(i);
          if (ch === '"') {
            i++;
            closed = true;
            break;
          }
          if (ch === '\\') {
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
                parseError = 'unicode 转义非法';
                return null;
              }
              out = out + String.fromCharCode(parseInt(hex, 16));
              i += 5;
            } else {
              parseError = '未知的转义字符';
              return null;
            }
          } else if (ch === '\n' || ch === '\r') {
            parseError = '字符串里出现裸换行';
            return null;
          } else {
            out = out + ch;
            i++;
          }
        }
        if (!closed) {
          parseError = '字符串没有闭合';
          return null;
        }
        toks[toks.length] = { k: 'str', v: out };
        continue;
      }
      if (s.substring(i, i + 4) === 'true') {
        toks[toks.length] = { k: 'lit', v: true };
        i += 4;
        continue;
      }
      if (s.substring(i, i + 5) === 'false') {
        toks[toks.length] = { k: 'lit', v: false };
        i += 5;
        continue;
      }
      if (s.substring(i, i + 4) === 'null') {
        toks[toks.length] = { k: 'lit', v: null };
        i += 4;
        continue;
      }
      start = i;
      while (i < len) {
        ch = s.charAt(i);
        if ((ch >= '0' && ch <= '9') || ch === '-' || ch === '+' || ch === '.' || ch === 'e' || ch === 'E') {
          i++;
        } else {
          break;
        }
      }
      if (i === start) {
        parseError = '无法识别的字符: ' + ch;
        return null;
      }
      raw = s.substring(start, i);
      num = parseFloat(raw);
      if (isNaN(num)) {
        parseError = '数字格式错误: ' + raw;
        return null;
      }
      toks[toks.length] = { k: 'num', v: num };
    }

    /* 2) 显式栈组装 */
    function attach(frame, val) {
      if (frame.obj) {
        frame.c[pendingKey] = val;
      } else {
        frame.c[frame.c.length] = val;
      }
    }

    while (true) {
      if (state === 'value') {
        if (idx >= toks.length) {
          parseError = '内容意外结束';
          return null;
        }
        tk = toks[idx];
        if (tk.k === 'p' && (tk.v === '{' || tk.v === '[')) {
          container = (tk.v === '{') ? {} : [];
          if (stack.length === 0) {
            root = container;
            haveRoot = true;
          } else {
            attach(stack[stack.length - 1], container);
          }
          stack[stack.length] = { c: container, obj: (tk.v === '{') };
          idx++;
          if (idx < toks.length) {
            nx = toks[idx];
            if ((tk.v === '{' && nx.k === 'p' && nx.v === '}') ||
                (tk.v === '[' && nx.k === 'p' && nx.v === ']')) {
              idx++;
              stack.length = stack.length - 1;
              state = 'after';
              continue;
            }
          }
          state = (tk.v === '{') ? 'key' : 'value';
          continue;
        }
        if (tk.k === 'p') {
          parseError = '不该出现的符号: ' + tk.v;
          return null;
        }
        if (stack.length === 0) {
          root = tk.v;
          haveRoot = true;
        } else {
          attach(stack[stack.length - 1], tk.v);
        }
        idx++;
        state = 'after';
        continue;
      }
      if (state === 'key') {
        if (idx >= toks.length) {
          parseError = '对象缺少键';
          return null;
        }
        tk = toks[idx];
        if (tk.k !== 'str') {
          parseError = '对象的键必须是字符串';
          return null;
        }
        pendingKey = tk.v;
        idx++;
        if (idx >= toks.length || toks[idx].k !== 'p' || toks[idx].v !== ':') {
          parseError = '缺少冒号';
          return null;
        }
        idx++;
        state = 'value';
        continue;
      }
      if (stack.length === 0) {
        break;
      }
      if (idx >= toks.length) {
        break;
      }
      tk = toks[idx];
      frame = stack[stack.length - 1];
      if (tk.k === 'p' && tk.v === ',') {
        idx++;
        state = frame.obj ? 'key' : 'value';
        continue;
      }
      if (tk.k === 'p' && (tk.v === '}' || tk.v === ']')) {
        idx++;
        stack.length = stack.length - 1;
        continue;
      }
      parseError = '缺少逗号或结束符';
      return null;
    }

    if (stack.length !== 0) {
      parseError = '容器没有闭合';
      return null;
    }
    if (idx < toks.length) {
      parseError = '结尾有多余内容';
      return null;
    }
    if (!haveRoot) {
      parseError = '空内容';
      return null;
    }
    return root;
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

  /* ================= 网络层: 双通道 + 同步请求 ================= */

  /* 网络层: 同步请求 + 通道探测
   *  1) 原生 XMLHttpRequest (IE7+ / 现代浏览器 / Android WebKit)
   *  2) ActiveXObject, 依次试 Microsoft.XMLHTTP -> MSXML2.XMLHTTP ->
   *     MSXML2.XMLHTTP.3.0 -> MSXML2.XMLHTTP.6.0
   * IE5.0 的 JScript 靠事件回推状态不稳, 统一用第三参数 false 的同步请求:
   * send() 返回后直接读 status / responseText, 再走渲染.
   * 注意: 只有 createChannel / openXhr / sendHeaders / send 四处探测允许 try/catch ——
   * ActiveX 的"缺 ProgID / 没 open 方法"只能靠尝试观测, 其余流程一律前置判断. */

  var channelInfo = { progId: '', open: '', send: '', form: '', header: '' };

  var CHANNEL_IDS = ['Microsoft.XMLHTTP', 'MSXML2.XMLHTTP', 'MSXML2.XMLHTTP.3.0', 'MSXML2.XMLHTTP.6.0'];

  /* 建对象本身失败就换下一个 progID; 不对 typeof 做 gate */
  function createChannel(id) {
    var xhr = null;
    try {
      xhr = new ActiveXObject(id);
    } catch (e1) {
      mark('创建 ' + id + ' 失败: ' + e1.message);
      return null;
    }
    return xhr;
  }

  /* open 参数形态降级: 3 参数 -> 5 参数 -> 2 参数 + async=false
   * IE5 的 COM 方法 typeof 可能是 unknown, 所以不按 typeof 验收, 直接试着调 */
  function openXhr(xhr, method, url) {
    try {
      xhr.open(method, url, false);
      return '3参数';
    } catch (e1) {
      mark('open 3参数失败: ' + e1.message);
    }
    try {
      xhr.open(method, url, false, '', '');
      return '5参数';
    } catch (e2) {
      mark('open 5参数失败: ' + e2.message);
    }
    try {
      xhr.open(method, url);
      xhr.async = false;
      return '2参数+async';
    } catch (e3) {
      mark('open 2参数失败: ' + e3.message);
    }
    return '';
  }

  /* 老 IE 的 MSXML 对象常常没有 setRequestHeader, typeof 也许是 unknown,
   * 一律跳过, body 照发 */
  function sendHeaders(xhr, body, extra) {
    var t = typeof xhr.setRequestHeader;
    var i;
    /* IE5 的 ActiveX 方法 typeof 是 "unknown"，但 setRequestHeader 实际可用；
       不能因为不是 function 就跳过，否则 Authorization 永远发不出去。 */
    if (t !== 'function' && t !== 'unknown') {
      mark('setRequestHeader 不可用(typeof ' + t + '), 跳过');
      return '已跳过(typeof ' + t + ')';
    }
    try {
      if (body !== null) {
        xhr.setRequestHeader('Content-Type', 'application/json');
      }
      if (extra) {
        for (i = 0; i < extra.length; i++) {
          xhr.setRequestHeader(extra[i].n, extra[i].v);
        }
      }
      return '已发送';
    } catch (e1) {
      mark('setRequestHeader 调用失败: ' + e1.message);
      return '已跳过(调用失败)';
    }
  }

  /* opt: { method, url, body, done } —— 始终同步, 返回后立刻回调
   * 通道顺序: 原生 XMLHttpRequest -> ActiveX 的 4 个 progID,
   * 每个候选都用 open 实测, 失败就换下一个, 失败原因进 lastStep */
  function httpRequest(opt) {
    mark('httpRequest: 选通道');
    var body = (typeof opt.body === 'string') ? opt.body : null;
    var xhr = null;
    var form = '';
    var i;
    var status;
    var text;
    var res;

    if (typeof XMLHttpRequest !== 'undefined') {
      mark('试 XMLHttpRequest');
      xhr = new XMLHttpRequest();
      channelInfo.progId = 'XMLHttpRequest';
      channelInfo.open = typeof xhr.open;
      channelInfo.send = typeof xhr.send;
      form = openXhr(xhr, opt.method, opt.url);
      if (form === '') {
        mark('XMLHttpRequest 的 open 全失败, 改试 ActiveX');
        xhr = null;
      } else {
        channelInfo.form = form;
      }
    }

    if (!xhr && typeof ActiveXObject !== 'undefined') {
      for (i = 0; i < CHANNEL_IDS.length; i++) {
        mark('试 ' + CHANNEL_IDS[i]);
        xhr = createChannel(CHANNEL_IDS[i]);
        if (!xhr) {
          continue;
        }
        channelInfo.progId = CHANNEL_IDS[i];
        channelInfo.open = typeof xhr.open;
        channelInfo.send = typeof xhr.send;
        form = openXhr(xhr, opt.method, opt.url);
        if (form === '') {
          mark(CHANNEL_IDS[i] + ' 三种 open 都失败, 换下一个 progID');
          xhr = null;
          continue;
        }
        channelInfo.form = form;
        break;
      }
    }

    if (!xhr) {
      if (!channelInfo.progId) {
        channelInfo.progId = '(无可用通道)';
      }
      opt.done({ error: 'no_xhr', step: lastStep, prog: channelInfo.progId });
      return;
    }

    channelInfo.header = sendHeaders(xhr, body, opt.headers);

    mark('xhr.send(' + opt.method + ') ' + opt.url + ' progID=' + channelInfo.progId);
    try {
      xhr.send(body);
    } catch (e2) {
      mark('send 失败: ' + e2.message);
      opt.done({ error: 'send_failed', step: lastStep, prog: channelInfo.progId });
      return;
    }

    mark('xhr 读 status/responseText: ' + opt.url);
    status = xhr.status;
    text = xhr.responseText;
    res = { status: status, text: text, transport: channelInfo.progId, step: lastStep };
    if (!status) {
      res.error = 'network';
    }
    opt.done(res);
    /* 老 IE 的 COM 对象要尽快断引用, 否则同步请求反复 new 会累积 */
    xhr = null;
    text = null;
    body = null;
  }

  function api(method, path, body, cb) {
    var url = cfg.apiBase + path;
    var headers = [];
    var tk = getToken();
    /* 登录接口本身不带旧 token, 其余请求统一从 cookie 取 */
    if (tk !== '' && !strHas(path, '/api/auth/login')) {
      headers[0] = { n: 'Authorization', v: tk };
    }
    /* 同步请求会被浏览器缓存, GET/POST 统一加时间戳 */
    url = url + (strHas(url, '?') ? '&' : '?') + '_t=' + new Date().getTime();
    mark('api: ' + method + ' ' + url);
    httpRequest({
      method: method,
      url: url,
      body: body,
      headers: headers,
      done: function (res) {
        state.transport = res.transport ? String(res.transport) : state.transport;
        if (res.error) {
          cb({ ok: false, error: res.error, status: res.status, step: res.step });
          return;
        }
        mark('api: parseJSON ' + method + ' ' + url);
        var data = parseJSON(res.text);
        if (data === null || typeof data !== 'object') {
          cb({ ok: false, error: 'bad_json', status: res.status, step: res.step });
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

  function getUiLang() {
    var c = readCookie('osc_lang');
    if (c === 'zh' || c === 'en') {
      return c;
    }
    var l = '';
    if (navigator.userLanguage) {
      l = String(navigator.userLanguage);
    } else if (navigator.language) {
      l = String(navigator.language);
    } else if (navigator.browserLanguage) {
      l = String(navigator.browserLanguage);
    }
    if (l === '') {
      return 'zh';
    }
    return (l.substring(0, 2).toLowerCase() === 'zh') ? 'zh' : 'en';
  }

  function localizeMessage(v) {
    var s = (v === null || typeof v === 'undefined') ? '' : String(v);
    var l = lower(s);
    var en = (getUiLang() === 'en');
    if (strHas(l, 'object not found') || strHas(l, 'failed to get obj')) {
      return en ? 'File or folder not found' : '文件或目录不存在';
    }
    if (strHas(l, 'permission denied')) {
      return en ? 'No permission' : '没有权限';
    }
    if (strHas(l, 'unauthorized') || strHas(l, 'invalid token') ||
        strHas(l, 'token is expired') || strHas(l, 'token expired')) {
      return en ? 'Login expired, please sign in again' : '登录已过期，请重新登录';
    }
    return s;
  }

  function errText(r) {
    var base;
    if (r.error === 'timeout') {
      base = '请求超时';
    } else if (r.error === 'network') {
      base = '网络不可用, 或被同源策略拦截';
    } else if (r.error === 'no_xhr') {
      base = '浏览器既没有 XMLHttpRequest 也没有 Microsoft.XMLHTTP';
    } else if (r.error === 'open_failed') {
      base = '请求无法建立';
    } else if (r.error === 'send_failed') {
      base = '请求无法发出';
    } else if (r.error === 'bad_json') {
      base = '返回内容不是 JSON (HTTP ' + r.status + ')';
    } else if (r.message) {
      base = String(r.message);
    } else if (r.code) {
      base = '接口错误 ' + r.code;
    } else {
      base = '未知错误';
    }
    if (r.status === 401 || r.code === 401) {
      base = (getUiLang() === 'en') ? 'Login expired, please sign in again' : '登录已过期，请重新登录';
    } else if (r.status === 403 || r.code === 403) {
      base = (getUiLang() === 'en') ? 'No permission' : '没有权限';
    } else {
      base = localizeMessage(base);
    }
    if (r.step) {
      base = base + ' [step: ' + r.step + ']';
    }
    return base;
  }

  /* ================= 视图 ================= */

  /* ================= 极简 Markdown =================
   * 顺序: 先 escapeHtml, 再做行内替换, 最后拼 HTML.
   * 只用字符串方法 + 简单正则 + replace 回调, 不回溯不抛异常.
   * 链接只放行 http:// https:// 和站内 / , 其它协议降级成纯文本 */

  var MD_CODE = "font-family:'Courier New',Courier,monospace;background-color:#eef1f5;padding:0 2px;";
  var MD_H1 = 'font-size:16px;font-weight:bold;margin:8px 0 4px;color:#1b2b3a;';
  var MD_H2 = 'font-size:14px;font-weight:bold;margin:8px 0 4px;color:#1b2b3a;';
  var MD_H3 = 'font-size:13px;font-weight:bold;margin:6px 0 3px;color:#1b2b3a;';
  var MD_P = 'margin:6px 0;';
  var MD_UL = 'margin:6px 0;padding-left:20px;';
  var MD_OL = 'margin:6px 0;padding-left:22px;';
  var MD_QUOTE = 'margin:6px 0;padding-left:8px;border-left:3px solid #b9c6d4;color:#44576a;';
  var MD_LINK = 'color:#1f5f9e;';

  var mdStore = [];

  function mdStash(html) {
    mdStore[mdStore.length] = html;
    return '\x03' + (mdStore.length - 1) + '\x03';
  }

  /* 倒序还原占位符: 用字符串拼接, 不用 replace 回调 */
  function mdPutBack(text) {
    var i;
    var mark2;
    var p;
    var s = String(text);
    for (i = mdStore.length - 1; i >= 0; i--) {
      mark2 = '\x03' + i + '\x03';
      p = strIndex(s, mark2, 0);
      if (p >= 0) {
        s = s.substring(0, p) + mdStore[i] + s.substring(p + mark2.length);
      }
    }
    return s;
  }

  function mdTrim(s) {
    var t = String(s);
    var a = 0;
    var b = t.length;
    var c;
    while (a < b) {
      c = t.charAt(a);
      if (c === ' ' || c === '\t' || c === '\r') {
        a++;
      } else {
        break;
      }
    }
    while (b > a) {
      c = t.charAt(b - 1);
      if (c === ' ' || c === '\t' || c === '\r') {
        b--;
      } else {
        break;
      }
    }
    return t.substring(a, b);
  }

  /* 只放行 http:// https:// 和以单个 / 开头的站内链接; 其余一律 null */
  function safeLink(raw) {
    var u = String(raw);
    var l = lower(u);
    if (u === '') {
      return null;
    }
    if (u.substring(0, 2) === '//') {
      return null;
    }
    if (strHas(u, '\\')) {
      return null;
    }
    if (l.substring(0, 7) === 'http://') {
      return u;
    }
    if (l.substring(0, 8) === 'https://') {
      return u;
    }
    if (u.charAt(0) === '/') {
      return u;
    }
    return null;
  }

  function mdUrlHtml(url, label) {
    return '<a href="' + url + '" target="_blank" rel="noopener" style="' + MD_LINK + '">' + label + '</a>';
  }

  /* 行内代码: 手写扫描反引号 */
  function mdCodeSpans(t) {
    var delim = '\u0060';
    var out = '';
    var i = 0;
    var start;
    var end;
    while (i < t.length) {
      if (t.charAt(i) === delim) {
        start = i + 1;
        end = strIndex(t, delim, start);
        if (end < 0) {
          break;
        }
        out = out + mdStash('<code style="' + MD_CODE + '">' + t.substring(start, end) + '</code>');
        i = end + 1;
      } else {
        out = out + t.charAt(i);
        i++;
      }
    }
    return out + t.substring(i);
  }

  /* [文字](链接): 单遍扫描, 不用 replace 回调 */
  function mdLinks(t) {
    var out = '';
    var i = 0;
    var open;
    var close;
    var paren;
    var endParen;
    var label;
    var url;
    var safe;
    while (i < t.length) {
      open = strIndex(t, '[', i);
      if (open < 0) {
        return out + t.substring(i);
      }
      close = strIndex(t, ']', open + 1);
      if (close < 0) {
        return out + t.substring(i);
      }
      paren = strIndex(t, '(', close + 1);
      if (paren !== close + 1) {
        out = out + t.substring(i, open + 1);
        i = open + 1;
        continue;
      }
      endParen = strIndex(t, ')', paren + 1);
      if (endParen < 0) {
        out = out + t.substring(i, open + 1);
        i = open + 1;
        continue;
      }
      label = t.substring(open + 1, close);
      url = t.substring(paren + 1, endParen);
      out = out + t.substring(i, open);
      safe = safeLink(url);
      if (safe === null) {
        out = out + label;
      } else {
        out = out + mdStash(mdUrlHtml(safe, label));
      }
      i = endParen + 1;
    }
    return out;
  }

  /* 裸 URL 自动成链: 单遍扫描 */
  function mdAutoLinks(t) {
    var out = '';
    var i = 0;
    var p1;
    var p2;
    var start;
    var p;
    var url;
    var tail;
    var last;
    var safe;
    var c;
    while (i < t.length) {
      p1 = strIndex(t, 'http://', i);
      p2 = strIndex(t, 'https://', i);
      start = -1;
      if (p1 >= 0) {
        start = p1;
      }
      if (p2 >= 0 && (start < 0 || p2 < start)) {
        start = p2;
      }
      if (start < 0) {
        return out + t.substring(i);
      }
      out = out + t.substring(i, start);
      p = start;
      while (p < t.length) {
        c = t.charAt(p);
        if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
          break;
        }
        p++;
      }
      url = t.substring(start, p);
      tail = '';
      while (url.length > 0) {
        last = url.charAt(url.length - 1);
        if (last === '.' || last === ',' || last === ';' || last === ')' || last === ']') {
          tail = last + tail;
          url = url.substring(0, url.length - 1);
        } else {
          break;
        }
      }
      safe = safeLink(url);
      if (safe === null) {
        out = out + t.substring(start, p);
      } else {
        out = out + mdStash(mdUrlHtml(safe, url)) + tail;
      }
      i = p;
    }
    return out;
  }

  /* 加粗 / 斜体: 单遍扫描 */
  function mdEmphasis(t) {
    var out = '';
    var i = 0;
    var c;
    var p;
    while (i < t.length) {
      c = t.charAt(i);
      if (c === '*') {
        if (t.charAt(i + 1) === '*' && t.charAt(i + 2) === '*') {
          p = strIndex(t, '*' + '*' + '*', i + 3);
          if (p > i + 3) {
            out = out + '<b><i>' + t.substring(i + 3, p) + '</i></b>';
            i = p + 3;
            continue;
          }
        }
        if (t.charAt(i + 1) === '*') {
          p = strIndex(t, '*' + '*', i + 2);
          if (p > i + 2) {
            out = out + '<b>' + t.substring(i + 2, p) + '</b>';
            i = p + 2;
            continue;
          }
        } else {
          p = strIndex(t, '*', i + 1);
          if (p > i + 1) {
            out = out + '<i>' + t.substring(i + 1, p) + '</i>';
            i = p + 1;
            continue;
          }
        }
      }
      out = out + c;
      i++;
    }
    return out;
  }

  function mdInline(raw) {
    var t = escapeHtml(raw);
    if (t === '') {
      return '';
    }
    mdStore = [];
    t = mdCodeSpans(t);
    t = mdLinks(t);
    t = mdAutoLinks(t);
    t = mdEmphasis(t);
    return mdPutBack(t);
  }

  function mdHeadingLevel(t) {
    var n = 0;
    while (n < 3 && t.charAt(n) === '#') {
      n++;
    }
    if (n === 0) {
      return 0;
    }
    if (t.charAt(n) !== ' ') {
      return 0;
    }
    return n;
  }

  function mdIsHr(t) {
    var i;
    if (t.length < 3) {
      return false;
    }
    for (i = 0; i < t.length; i++) {
      if (t.charAt(i) !== '-') {
        return false;
      }
    }
    return true;
  }

  function mdOrdered(t) {
    var i = 0;
    var c;
    while (i < t.length) {
      c = t.charAt(i);
      if (c >= '0' && c <= '9') {
        i++;
      } else {
        break;
      }
    }
    if (i === 0) {
      return null;
    }
    if (t.charAt(i) !== '.') {
      return null;
    }
    if (t.charAt(i + 1) !== ' ') {
      return null;
    }
    return mdTrim(t.substring(i + 2));
  }

  function stripTagBlocks(html, tag) {
    /* IE5.0 的 JScript 不支持非贪婪量词 *?，碰到会直接抛“错误的数组项”，
       所以这里用 indexOf 手工剥除 <script> / <iframe> 块。 */
    var s = String(html || '');
    var low = s.toLowerCase();
    var open = '<' + tag;
    var close = '</' + tag;
    var i = low.indexOf(open);
    var j;
    var k;
    while (i >= 0) {
      j = low.indexOf(close, i);
      if (j < 0) {
        break;
      }
      k = low.indexOf('>', j);
      if (k < 0) {
        break;
      }
      s = s.substring(0, i) + s.substring(k + 1);
      low = s.toLowerCase();
      i = low.indexOf(open);
    }
    return s;
  }

  function sanitizeLegacyHtml(html) {
    return stripTagBlocks(stripTagBlocks(String(html || ''), 'script'), 'iframe')
      .replace(/\son[a-z0-9_-]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '');
  }

  function renderMarkdown(text) {
    if (!text) {
      return '';
    }
    var src = String(text);
    if (/^\s*</.test(src) || /<(h[1-6]|p|ul|ol|table|blockquote|pre|div|section|article)\b/i.test(src)) {
      return sanitizeLegacyHtml(src);
    }
    /* 超长说明不走 Markdown, 防止老 IE 在字符串拼接/正则上吃内存 */
    if (src.length > 15000) {
      return '<div style="' + MD_P + '">' + escapeHtml(src) + '</div>';
    }
    var lines = src.split('\n');
    var html = '';
    var para = [];
    var quote = [];
    var listType = '';
    var i;
    var line;
    var t;
    var level;
    var css;
    var item;

    function inlineJoin(arr) {
      var j;
      var out = '';
      for (j = 0; j < arr.length; j++) {
        if (j > 0) {
          out = out + '<br>';
        }
        out = out + mdInline(arr[j]);
      }
      return out;
    }

    function flushPara() {
      if (para.length === 0) {
        return;
      }
      html = html + '<div style="' + MD_P + '">' + inlineJoin(para) + '</div>';
      para = [];
    }

    function flushList() {
      if (listType === '') {
        return;
      }
      html = html + '</' + listType + '>';
      listType = '';
    }

    function flushQuote() {
      if (quote.length === 0) {
        return;
      }
      html = html + '<div style="' + MD_QUOTE + '">' + inlineJoin(quote) + '</div>';
      quote = [];
    }

    function flushAll() {
      flushPara();
      flushList();
      flushQuote();
    }

    for (i = 0; i < lines.length; i++) {
      line = lines[i];
      t = mdTrim(line);
      if (t === '') {
        flushAll();
        continue;
      }
      if (mdIsHr(t)) {
        flushAll();
        html = html + '<hr size="1" color="#c3cedb">';
        continue;
      }
      level = mdHeadingLevel(t);
      if (level > 0) {
        flushAll();
        if (level === 1) {
          css = MD_H1;
        } else if (level === 2) {
          css = MD_H2;
        } else {
          css = MD_H3;
        }
        html = html + '<div style="' + css + '">' + mdInline(mdTrim(t.substring(level))) + '</div>';
        continue;
      }
      if (t.charAt(0) === '>') {
        flushPara();
        flushList();
        quote[quote.length] = mdTrim(t.substring(1));
        continue;
      }
      if (t.substring(0, 2) === '- ') {
        flushPara();
        flushQuote();
        if (listType !== 'ul') {
          flushList();
          html = html + '<ul style="' + MD_UL + '">';
          listType = 'ul';
        }
        html = html + '<li>' + mdInline(mdTrim(t.substring(2))) + '</li>';
        continue;
      }
      item = mdOrdered(t);
      if (item !== null) {
        flushPara();
        flushQuote();
        if (listType !== 'ol') {
          flushList();
          html = html + '<ol style="' + MD_OL + '">';
          listType = 'ol';
        }
        html = html + '<li>' + mdInline(item) + '</li>';
        continue;
      }
      flushList();
      flushQuote();
      para[para.length] = t;
    }
    flushAll();
    if (html === '') {
      return escapeHtml(src);
    }
    return html;
  }

  function showError(text) {
    var box = byId('msg');
    var st;
    if (lowMode) {
      st = byId('status');
      if (st && !noStatus) {
        setHtml(st, text ? escapeHtml(text) : '');
        if (text) {
          setStyle(st, 'display', '');
        } else if (!debugOn) {
          setStyle(st, 'display', 'none');
        }
      }
      return;
    }
    if (!box) {
      return;
    }
    if (!text) {
      box.innerHTML = '';
      setStyle(box, 'display', 'none');
      return;
    }
    setHtml(box, escapeHtml(text));
    setStyle(box, 'display', '');
    applyI18n();
  }

  /* 通道彻底不可用时的明确提示, 带返回标准版链接 */
  function showFatal(msg) {
    var bar = byId('msg');
    var st;
    if (lowMode) {
      st = byId('status');
      if (st) {
        st.innerHTML = escapeHtml(msg) + ' <a href="../../">返回标准版</a>';
      }
      return;
    }
    if (!bar) {
      return;
    }
    bar.innerHTML = escapeHtml(msg) +
      ' <a href="../../" style="color:#8a2b2b;">返回标准版</a>';
    setStyle(bar, 'display', '');
  }

  function setStatus(text) {
    var box = byId('status');
    if (noStatus) {
      return;
    }
    if (!box) {
      return;
    }
    if (!text) {
      box.innerHTML = '';
      setStyle(box, 'display', 'none');
      return;
    }
    setHtml(box, escapeHtml(text));
    setStyle(box, 'display', '');
  }

  /* 面包屑节点复用: 文本节点用 nodeValue 更新, 锚点元素只建一次 */
  var crumbHead = null;
  var crumbSep = [];
  var crumbLink = [];

  function crumbPool(box, n) {
    var t;
    var a;
    while (crumbLink.length < n) {
      t = document.createTextNode(' / ');
      box.appendChild(t);
      crumbSep[crumbSep.length] = t;
      a = document.createElement('a');
      a.href = '#';
      a.onclick = crumbClick;
      a.appendChild(document.createTextNode(''));
      box.appendChild(a);
      crumbLink[crumbLink.length] = a;
    }
  }

  function renderCrumb() {
    var box = byId('crumb');
    var parts;
    var segs = [];
    var paths = [];
    var acc = '';
    var i;
    var a;
    if (!box) {
      return;
    }
    mark('renderCrumb ' + state.path);
    if (noCrumb) {
      trace('nocrumb: 跳过面包屑');
      return;
    }
    if (lowMode) {
      /* 低占用: 面包屑退化成纯文本, 不生成任何 <a> */
      parts = state.path.split('/');
      acc = '当前: 根目录';
      for (i = 0; i < parts.length; i++) {
        if (parts[i]) {
          acc = acc + ' / ' + parts[i];
        }
      }
      if (!box.firstChild || box.firstChild.nodeType !== 3) {
        clearNode(box);
        box.appendChild(document.createTextNode(''));
      }
      if (box.firstChild.nodeValue !== acc) {
        box.firstChild.nodeValue = acc;
      }
      return;
    }
    if (mode === 'compat' || mode === 'mobile') {
      if (crumbHead === null) {
        clearNode(box);
        crumbHead = document.createTextNode('');
        box.appendChild(crumbHead);
      }
      crumbHead.nodeValue = '当前: ' + state.path;
      return;
    }
    if (crumbHead === null) {
      clearNode(box);
      crumbHead = document.createTextNode('当前: ');
      box.appendChild(crumbHead);
    }
    parts = state.path.split('/');
    segs[segs.length] = '根目录';
    paths[paths.length] = '/';
    for (i = 0; i < parts.length; i++) {
      if (!parts[i]) {
        continue;
      }
      acc = acc + '/' + parts[i];
      segs[segs.length] = parts[i];
      paths[paths.length] = acc;
    }
    crumbPool(box, segs.length);
    for (i = 0; i < crumbLink.length; i++) {
      a = crumbLink[i];
      if (i < segs.length) {
        if (a.firstChild) {
          a.firstChild.nodeValue = segs[i];
        }
        a.oscHash = '#' + encodePath(paths[i]);
        a.href = a.oscHash;
        setStyle(a, 'display', '');
        crumbSep[i].nodeValue = (i === 0) ? '' : ' / ';
      } else {
        setStyle(a, 'display', 'none');
        crumbSep[i].nodeValue = '';
      }
    }
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  /* ?noremove=1: 不用 removeChild, 整块换一个新的 tbody, 用来对比哪种更稳 */
  function rebuildBody(tbody) {
    var table = tbody ? tbody.parentNode : null;
    var fresh;
    if (!table) {
      return tbody;
    }
    table.removeChild(tbody);
    fresh = document.createElement('tbody');
    fresh.id = 'fileBody';
    table.appendChild(fresh);
    return fresh;
  }

  /* 清行统一用 deleteRow(从最后一行往前), 与 stress3/stress4 的清空方式一致;
   * IE5 上 removeChild 处理表格行容易踩内核 bug, deleteRow 更稳。
   * tbody 不可用时回退到 table.deleteRow。 */
  function clearRows(tbody) {
    var table;
    if (!tbody) {
      return;
    }
    if (tbody.deleteRow) {
      while (tbody.rows && tbody.rows.length > 0) {
        tbody.deleteRow(tbody.rows.length - 1);
      }
      return;
    }
    table = tbody.parentNode;
    if (table && table.deleteRow) {
      while (table.rows && table.rows.length > 0) {
        table.deleteRow(table.rows.length - 1);
      }
    }
  }

  /* IE5.0 对 section 的行列插入方法不可靠, 一律 createElement + appendChild */
  function addRow(tbody) {
    mark('addRow: createElement(tr)');
    var tr = document.createElement('tr');
    tbody.appendChild(tr);
    return tr;
  }

  function addCell(tr) {
    var td = document.createElement('td');
    tr.appendChild(td);
    return td;
  }

  /* 单元格文本用文本节点, 不写 innerHTML */
  function cellText(td, text) {
    var t = (text === null || typeof text === 'undefined') ? '' : String(text);
    td.appendChild(document.createTextNode(t));
  }

  /* 单元格样式: 兼容版全部走内联样式, 标准版走 CSS 类 */
  function paintCell(td, cls, align, isNum) {
    if (lowMode) {
      /* 低占用: 不设样式类/样式, 对齐用 HTML 属性(可用 ?notdattr=1 关掉) */
      if (align && !noTdAttr) {
        td.align = align;
      }
      return;
    }
    if (cls) {
      td.className = cls;
    }
    if (align) {
      setStyle(td, 'textAlign', align);
    }
    if (mode === 'compat') {
      setStyle(td, 'padding', isNum ? '0 8px' : '0');
      setStyle(td, 'borderBottom', '1px solid #e6ebf0');
      if (isNum) {
        setStyle(td, 'color', '#5a6b7c');
        setStyle(td, 'fontSize', '12px');
        setStyle(td, 'whiteSpace', 'nowrap');
      }
    }
  }

  /* 手机版三列(名称/大小/操作), 其余四列(名称/大小/时间/操作) */
  function colCount() {
    return (mode === 'mobile') ? 3 : 4;
  }

  function setRowHeight(tr, h) {
    setStyle(tr, 'height', h);
    var cells = tr.cells;
    var i;
    if (cells) {
      for (i = 0; i < cells.length; i++) {
        setStyle(cells[i], 'height', h);
      }
    }
  }

  /* 每 5 行一条更深的组间分隔, 直接写单元格下边框 */
  function markGroup(tr) {
    var cells = tr.cells;
    var i;
    if (lowMode || !cells) {
      return;
    }
    for (i = 0; i < cells.length; i++) {
      setStyle(cells[i], 'borderBottom', '1px solid ' + GROUP_LINE);
    }
  }

  /* 手机版整行可点: 目录行直接进目录, 不用点中文字 */
  function rowClick(e) {
    var name = this.oscPath;
    var target;
    stopEvent(e);
    if (!name) {
      trace('bind_failed: 行没有 oscPath');
      return false;
    }
    trace('click-start row name=' + name + ' cur=' + state.path);
    target = joinPath(state.path, name);
    state.lastClick = 'row name=' + name + ' cur=' + state.path + ' target=' + target;
    trace('click-end row target=' + target);
    return goDir(target);
  }

  /* 文件行: 整行点击打开 /d/ 下载地址; 低占用模式没有 <a> 也能下 */
  function fileClick(e) {
    var url = this.oscUrl;
    var w;
    stopEvent(e);
    if (!url) {
      trace('bind_failed: 文件行没有 oscUrl');
      return false;
    }
    trace('click file ' + url);
    /* 预览页在同一标签打开(方便返回列表), 其它走下载 */
    if (strIndex(url, 'preview.html', 0) === 0) {
      location.href = url;
      return false;
    }
    w = window.open(url);
    if (!w) {
      location.href = url;
    }
    return false;
  }

  function bindFileNav(tr, url) {
    if (!tr) {
      stageLine('bind_failed: bindFileNav 没拿到 tr');
      return;
    }
    tr.oscUrl = url;
    tr.onclick = fileClick;
    /* 手型光标只走 CSS 类(.file), 不碰 style.cursor */
    if (mode === 'index') {
      tr.className = tr.className ? tr.className + ' file' : 'file';
    }
  }

  function bindRowNav(tr, name, action) {
    if (!tr) {
      stageLine('bind_failed: bindRowNav 没拿到 tr');
      return;
    }
    /* cursor 交给 CSS 类(.row.nav), IE5 的 style 对象没有这个属性 */
    if (!lowMode && mode === 'index') {
      tr.className = tr.className ? tr.className + ' nav' : 'nav';
    }
    if (action === 'up') {
      tr.onclick = upClick;
      return;
    }
    tr.oscPath = name;
    tr.onclick = rowClick;
  }

  /* 共享的悬停处理器: 不生成匿名闭包, IE5 上不会随行数累积函数对象 */
  function rowOver() {
    setStyle(this, 'backgroundColor', HOVER_BG);
  }

  function rowOut() {
    setStyle(this, 'backgroundColor', this.oscBase);
  }

  /* 行的底色与悬停高亮: 只用 DOM 0 的 onmouseover / onmouseout, 不用伪类 */
  function paintRow(tr, baseColor, alt) {
    var base = (mode === 'compat') ? baseColor : '';
    if (lowMode) {
      /* 低占用: 不绑 hover、不切样式类; 只有".. 上级目录"行上一点底色(可关) */
      if (baseColor && !noTdAttr) {
        tr.bgColor = baseColor;
      }
      return;
    }
    if (mode === 'compat') {
      setStyle(tr, 'backgroundColor', base);
    } else {
      tr.className = alt ? 'row alt' : 'row';
    }
    tr.oscBase = base;
    tr.onmouseover = rowOver;
    tr.onmouseout = rowOut;
  }

  function msgRow(tbody, text) {
    var tr = addRow(tbody);
    var td = addCell(tr);
    td.colSpan = colCount();
    if (lowMode) {
      td.align = 'center';
      cellText(td, text);
      return;
    }
    td.className = 'empty';
    setStyle(td, 'textAlign', 'center');
    if (mode === 'compat' || mode === 'mobile') {
      setStyle(td, 'padding', '16px 8px');
      setStyle(td, 'color', '#5a6b7c');
      setStyle(td, 'fontSize', '13px');
    }
    cellText(td, text);
  }

  function nameCell(td, label, href, isDir, blank, childName, action) {
    if (!td) {
      stageLine('bind_failed: nameCell 没拿到 td');
      return;
    }
    if (action !== 'up') {
      td.className = (td.className ? (td.className + ' ') : '') + 'no-i18n';
    }
    /* 低占用: 名称只放文本节点, 不建 <a>(省掉 javascript: URL 与链接对象), 整行点击照样能进 */
    if (lowMode) {
      if (imgTextMode) {
        appendTextImg(td, label, 13);
      } else {
        td.appendChild(document.createTextNode(label));
      }
      return;
    }
    var a = document.createElement('a');
    a.href = href;
    if (blank) {
      a.target = '_blank';
    }
    if (action === 'up') {
      /* 链接只阻止默认跳转, 具体动作交给整行的处理器, 避免双重触发 */
      a.href = 'javascript:void(0)';
      a.onclick = onRowLinkClick;
    } else if (isDir && childName) {
      a.href = 'javascript:void(0)';
      a.onclick = onRowLinkClick;
    } else if (!isDir) {
      /* 文件: 链接保留(键盘/右键可用), 默认跳转交给整行处理器, 避免双开 */
      a.onclick = onRowLinkClick;
    }
    if (lowMode) {
      /* 低占用: 链接不设样式, 纯文本节点 */
    } else if (mode === 'index') {
      a.className = isDir ? 'lnk dir' : 'lnk file';
    } else {
      setStyle(a, 'display', 'block');
      setStyle(a, 'padding', '6px 8px');
      setStyle(a, 'textDecoration', 'none');
      setStyle(a, 'fontSize', '13px');
      if (isDir) {
        setStyle(a, 'color', '#1b2b3a');
        setStyle(a, 'fontWeight', 'bold');
      } else {
        setStyle(a, 'color', '#3a4a58');
      }
    }
    if (imgTextMode) {
      appendTextImg(a, label, 13);
    } else {
      a.appendChild(document.createTextNode(label));
    }
    td.appendChild(a);
  }

  /* ================= 文件操作: 新建/重命名/删除/复制/移动/下载 =================
   * 接口全部沿用 ES5 版: /api/fs/mkdir /rename /remove /move /copy.
   * 输入只用 window.prompt / window.confirm (IE3+ 可用), 不用模态 DOM.
   * 下载走隐藏 iframe, 不用 download 属性, 也不用 blob / URL 对象. */

  function trimText(s) {
    var t = (s === null || typeof s === 'undefined') ? '' : String(s);
    var a = 0;
    var b = t.length;
    var c;
    while (a < b) {
      c = t.charCodeAt(a);
      if (c === 32 || c === 9 || c === 10 || c === 13) {
        a++;
      } else {
        break;
      }
    }
    while (b > a) {
      c = t.charCodeAt(b - 1);
      if (c === 32 || c === 9 || c === 10 || c === 13) {
        b--;
      } else {
        break;
      }
    }
    return t.substring(a, b);
  }

  function showOp(text) {
    var box = byId('opMsg');
    if (!box) {
      return;
    }
    setHtml(box, escapeHtml(text));
    setStyle(box, 'display', '');
  }

  function opFail(r) {
    if (r.status === 403 || r.status === 500 || r.code === 403 || r.code === 500) {
      showOp('没有写入权限，请登录管理员账号');
      return;
    }
    showOp('操作失败: ' + errText(r));
  }

  function opOk(text) {
    showOp(text);
    refresh();
  }

  /* 下载: 隐藏 iframe 承接 Content-Disposition, 页面不跳转 */
  function startDownload(full, sign) {
    var url = buildDownloadUrl(full, sign);
    var f;
    var w;
    /* IE5 对隐藏 iframe 的 attachment 不弹“文件下载”，会静默进缓存；
       低占用/老 IE 改成新窗口打开，才能正常保存到磁盘。 */
    if (lowMode) {
      w = window.open(url);
      if (!w) {
        location.href = url;
      }
      showOp('开始下载: ' + full);
      return false;
    }
    f = byId('oscDlFrame');
    if (!f) {
      f = document.createElement('iframe');
      f.id = 'oscDlFrame';
      f.name = 'oscDlFrame';
      setStyle(f, 'display', 'none');
      setStyle(f, 'width', '0');
      setStyle(f, 'height', '0');
      document.body.appendChild(f);
    }
    f.src = url;
    showOp('开始下载: ' + full);
    return false;
  }

  function fsMkdir() {
    var name;
    if (!canWrite()) {
      showOp('没有写入权限，请登录管理员账号');
      return false;
    }
    name = window.prompt('新建文件夹名称:', '新建文件夹');
    var p;
    if (name === null) {
      return false;
    }
    name = trimText(name);
    if (name === '') {
      window.alert('名称不能为空。');
      return false;
    }
    if (strHas(name, '/')) {
      window.alert('名称不能包含 / 。');
      return false;
    }
    p = joinPath(state.path, name);
    api('POST', '/api/fs/mkdir', toJSONString({ path: p }), function (r) {
      if (!r.ok) {
        opFail(r);
        return;
      }
      opOk('已创建文件夹: ' + p);
    });
    return false;
  }

  function fsRename(name) {
    var newName;
    if (!canWrite()) {
      showOp('没有写入权限，请登录管理员账号');
      return false;
    }
    newName = window.prompt('重命名 "' + name + '" 为:', name);
    var p;
    if (newName === null) {
      return false;
    }
    newName = trimText(newName);
    if (newName === '' || strHas(newName, '/')) {
      window.alert('名称不能为空且不能包含 / 。');
      return false;
    }
    if (newName === name) {
      return false;
    }
    p = joinPath(state.path, name);
    api('POST', '/api/fs/rename', toJSONString({
      path: p,
      name: newName,
      overwrite: false
    }), function (r) {
      if (!r.ok) {
        opFail(r);
        return;
      }
      opOk('已重命名为: ' + newName);
    });
    return false;
  }

  function fsDelete(name) {
    if (!canWrite()) {
      showOp('没有写入权限，请登录管理员账号');
      return false;
    }
    if (!window.confirm('确定删除 "' + name + '" 吗？此操作不可撤销。')) {
      return false;
    }
    api('POST', '/api/fs/remove', toJSONString({
      dir: state.path,
      names: [name],
      follow_seed: false
    }), function (r) {
      if (!r.ok) {
        opFail(r);
        return;
      }
      opOk('已删除: ' + name);
    });
    return false;
  }

  function fsCopyMove(name, isCopy) {
    var label = isCopy ? '复制' : '移动';
    var dst;
    if (!canWrite()) {
      showOp('没有写入权限，请登录管理员账号');
      return false;
    }
    dst = window.prompt(label + ' "' + name + '" 到目录 (完整路径):', state.path);
    var d;
    if (dst === null) {
      return false;
    }
    dst = trimText(dst);
    if (dst === '') {
      window.alert('目标目录不能为空。');
      return false;
    }
    d = normPath(dst);
    api('POST', isCopy ? '/api/fs/copy' : '/api/fs/move', toJSONString({
      src_dir: state.path,
      dst_dir: d,
      names: [name],
      overwrite: false,
      skip_existing: false,
      merge: false,
      follow_seed: false
    }), function (r) {
      var msg;
      if (!r.ok) {
        opFail(r);
        return;
      }
      msg = label + '成功: ' + name + ' -> ' + d;
      if (r.data && r.data.message) {
        msg = msg + ' (' + String(r.data.message) + ')';
      }
      opOk(msg);
    });
    return false;
  }

  function fsCopy(name) {
    return fsCopyMove(name, true);
  }

  function fsMove(name) {
    return fsCopyMove(name, false);
  }

  /* 行内操作链接: 共享一个处理器, 通过挂在元素上的字段区分动作, 不用闭包 */
  function actionClick(e) {
    var op = this.oscOp;
    var full = this.oscFull;
    var name = this.oscName;
    stopEvent(e);
    if (op === 'dl') {
      return startDownload(full, this.oscSign);
    }
    if (op === 'ren') {
      return fsRename(name);
    }
    if (op === 'del') {
      return fsDelete(name);
    }
    if (op === 'cp') {
      return fsCopyMove(name, true);
    }
    if (op === 'mv') {
      return fsCopyMove(name, false);
    }
    return false;
  }

  function opLink(td, op, label, full, name, sign) {
    var a = document.createElement('a');
    a.href = '#';
    a.oscOp = op;
    a.oscFull = full;
    a.oscName = name;
    a.oscSign = sign;
    a.onclick = actionClick;
    if (!lowMode) {
      setStyle(a, 'color', '#1f5f9e');
      setStyle(a, 'textDecoration', 'none');
      setStyle(a, 'fontSize', '12px');
      setStyle(a, 'whiteSpace', 'nowrap');
    }
    a.appendChild(document.createTextNode(label));
    td.appendChild(a);
  }

  function opSep(td) {
    td.appendChild(document.createTextNode((mode === 'mobile' || lowMode) ? ' ' : ' | '));
  }

  function opCell(td, it, full, isDir) {
    var name = (it.name === null || typeof it.name === 'undefined') ? '' : String(it.name);
    var brief = (mode === 'mobile' || lowMode);
    paintCell(td, 'c-ops', 'right', true);
    if (!canWrite()) {
      if (!isDir) {
        opLink(td, 'dl', brief ? '↓' : '下载', full, name, it.sign);
      }
      return;
    }
    if (!isDir) {
      opLink(td, 'dl', brief ? '↓' : '下载', full, name, it.sign);
      opSep(td);
    }
    opLink(td, 'ren', brief ? '改' : '重命名', full, name, it.sign);
    opSep(td);
    opLink(td, 'del', brief ? '删' : '删除', full, name, it.sign);
    opSep(td);
    opLink(td, 'cp', brief ? '复' : '复制', full, name, it.sign);
    opSep(td);
    opLink(td, 'mv', brief ? '移' : '移动', full, name, it.sign);
  }

  function gotoUpload() {
    if (!canWrite()) {
      showOp('没有写入权限，请登录管理员账号');
      return false;
    }
    location.href = 'upload.html?path=' + utf8Encode(state.path);
    return false;
  }

  function gotoSearch() {
    location.href = 'search.html?path=' + utf8Encode(state.path);
    return false;
  }

  function renderTable() {
    var tbody = byId('fileBody');
    if (!tbody) {
      return;
    }
    mark('renderTable: 清空 tbody');
    if (noRemove) {
      tbody = rebuildBody(tbody);
    } else {
      clearRows(tbody);
    }
    var cols = colCount();

    if (state.path !== '/') {
      var upRow = addRow(tbody);
      var upName = addCell(upRow);
      paintCell(upName, 'c-name', 'left', false);
      nameCell(upName, '.. 上级目录', '#', true, false, '', 'up');
      if (cols > 1) {
        paintCell(addCell(upRow), 'c-size', 'right', true);
      }
      if (mode !== 'mobile') {
        paintCell(addCell(upRow), 'c-time', 'right', true);
      }
      paintCell(addCell(upRow), 'c-ops', 'right', true);
      paintRow(upRow, '#eef1f5', false);
      if (mode === 'mobile') {
        setRowHeight(upRow, MOBILE_ROW_H);
      }
      bindRowNav(upRow, '', 'up');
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
    var tdOps;
    var fullPath;
    var alt;
    var dirHash;
    var fileUrl;
    var pvKind;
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
      if (mode !== 'mobile') {
        tdTime = addCell(row);
        paintCell(tdTime, 'c-time', 'right', true);
      }
      tdOps = addCell(row);
      fullPath = joinPath(state.path, name);
      paintRow(row, alt ? '#f7f9fb' : '#ffffff', alt);
      if (isDir) {
        dirHash = '#' + encodePath(fullPath);
        nameCell(tdName, name + '/', dirHash, true, false, name, 'dir');
        if (tdSize) {
          cellText(tdSize, '<DIR>');
        }
        bindRowNav(row, name);
      } else {
        fileUrl = buildDownloadUrl(fullPath, it.sign);
        pvKind = previewKind(name);
        if (pvKind !== '') {
          fileUrl = buildPreviewUrl(fullPath, it.sign, pvKind);
        }
        nameCell(tdName, name, fileUrl, false, true);
        bindFileNav(row, fileUrl);
        if (tdSize) {
          cellText(tdSize, formatSize(it.size));
        }
      }
      opCell(tdOps, it, fullPath, isDir);
      if (tdTime) {
        cellText(tdTime, formatModified(it.modified));
      }
      if (mode === 'mobile') {
        setRowHeight(row, MOBILE_ROW_H);
      }
      if (shown % 5 === 4) {
        markGroup(row);
      }
      shown++;
      if (shown >= (lowMode ? 50 : 200)) {
        break;
      }
    }

    if (shown === 0) {
      msgRow(tbody, filter !== '' ? '没有匹配的条目' : '此目录为空');
    } else if (shown >= (lowMode ? 50 : 200) && state.items.length > (lowMode ? 50 : 200)) {
      msgRow(tbody, '条目过多, 请进入子目录 (已显示前 ' + (lowMode ? 50 : 200) + ' 项, 共 ' +
        state.items.length + ' 项)');
    }
  }

  function renderPager() {
    var box = byId('pager');
    var html;
    if (!box || noStatus) {
      return;
    }
    html = '共 ' + state.total + ' 项';
    if (state.items.length > 0 && state.items.length < state.total) {
      html = html + ', 已显示 ' + state.items.length + ' 条';
    }
    setHtml(box, html);
  }

  /* 顶部说明 / 底部说明: 先转义再放进 <pre>, 换行交给 pre 自身
   * 三个版式都默认展开, 展开时给一行 "收起" 链接, 收起后显示 "说明（点击展开）" */
  /* 说明块: 展开=只显示内容 + 小[收起]; 收起=只显示标题文字(可点) */
  function fillNote(boxId, textId, toggleId, titleId, key, label, text) {
    var box = byId(boxId);
    var pre = byId(textId);
    var lnk = byId(toggleId);
    var title = titleId ? byId(titleId) : null;
    var open;
    if (!box || !pre) {
      return;
    }
    if (!text) {
      setStyle(box, 'display', 'none');
      pre.innerHTML = '';
      return;
    }
    setStyle(box, 'display', '');
    if (title) {
      setStyle(title, 'display', 'none');
    }
    open = (state.noteOpen[key] !== false);
    if (open) {
      if (pre.oscText !== text) {
        pre.innerHTML = renderMarkdown(text);
        pre.oscText = text;
      }
      setStyle(pre, 'display', '');
      if (lnk) {
        setStyle(lnk, 'display', '');
        lnk.innerHTML = '[收起]';
        setStyle(lnk, 'fontSize', '11px');
        setStyle(lnk, 'color', '#8899aa');
      }
    } else {
      setStyle(pre, 'display', 'none');
      if (lnk) {
        setStyle(lnk, 'display', '');
        lnk.innerHTML = label;
        setStyle(lnk, 'fontSize', '12px');
        setStyle(lnk, 'color', '#1f5f9e');
      }
    }
  }

  /* 公告: 默认只显示第一行 + "展开"; 展开后显示 Markdown 全文, 链接变"收起" */
  function firstLineOf(text) {
    var s = String(text);
    var i;
    var c;
    var line = '';
    var out = '';
    var n = 0;
    for (i = 0; i < s.length; i++) {
      c = s.charAt(i);
      if (c === '\n' || c === '\r') {
        break;
      }
      line = line + c;
    }
    line = mdTrim(line);
    /* 去掉行首的 Markdown 块标记, 预览里不该出现 # 或 > */
    while (n < line.length) {
      c = line.charAt(n);
      if (c === '#' || c === '>' || c === ' ' || c === '-' || c === '*') {
        n++;
      } else {
        break;
      }
    }
    /* 有序列表前缀 "1." */
    var d = n;
    while (d < line.length && line.charAt(d) >= '0' && line.charAt(d) <= '9') {
      d++;
    }
    if (d > n && line.charAt(d) === '.') {
      n = d + 1;
    }
    out = mdTrim(line.substring(n));
    return out === '' ? mdTrim(line) : out;
  }

  function renderAnnounce() {
    var box = byId('announce');
    var one = byId('announceOne');
    var full = byId('announceFull');
    var lnk = byId('announceToggle');
    var text = state.announcement ? String(state.announcement) : '';
    var first;
    var more;
    if (lowMode) {
      if (!box) {
        return;
      }
      if (!text) {
        box.innerHTML = '';
        setStyle(box, 'display', 'none');
        return;
      }
      setStyle(box, 'display', '');
      if (lowOpen.ann !== false) {
        box.innerHTML = renderMarkdown(text) +
          ' <a href="#" onclick="return OSC.lowToggle(\'ann\');" style="color:#8899aa;font-size:11px;">[收起]</a>';
      } else {
        box.innerHTML = '<a href="#" onclick="return OSC.lowToggle(\'ann\');" style="color:#1f5f9e;">公告</a>';
      }
      return;
    }
    if (!box || !one || !full) {
      return;
    }
    if (text === '') {
      setStyle(box, 'display', 'none');
      one.innerHTML = '';
      full.innerHTML = '';
      one.oscNode = null;
      full.oscText = null;
      return;
    }
    setStyle(box, 'display', '');
    first = firstLineOf(text);
    more = (strIndex(text, '\n', 0) >= 0) || (strIndex(text, '\r', 0) >= 0);
    if (!one.oscNode) {
      clearNode(one);
      one.appendChild(document.createTextNode(''));
      one.oscNode = one.firstChild;
    }
    one.oscNode.nodeValue = first + (more ? '…' : '');
    if (full.oscText !== text) {
      full.innerHTML = renderMarkdown(text);
      full.oscText = text;
    }
    if (state.announceOpen) {
      setStyle(one, 'display', 'none');
      setStyle(full, 'display', '');
      if (lnk) {
        setStyle(lnk, 'display', '');
        lnk.innerHTML = '[收起]';
        setStyle(lnk, 'fontSize', '11px');
        setStyle(lnk, 'color', '#8899aa');
      }
    } else {
      setStyle(one, 'display', 'none');
      setStyle(full, 'display', 'none');
      if (lnk) {
        setStyle(lnk, 'display', '');
        lnk.innerHTML = '公告';
        setStyle(lnk, 'fontSize', '12px');
        setStyle(lnk, 'color', '#1f5f9e');
      }
    }
  }

  function toggleAnnounce() {
    if (lowMode) {
      lowToggle('ann');
      return false;
    }
    state.announceOpen = (state.announceOpen === true) ? false : true;
    renderAnnounce();
    return false;
  }

  function onAnnounceClick() {
    return toggleAnnounce();
  }

  function renderNotes() {
    mark('renderNotes header=' + (state.header ? 'yes' : 'no') + ' readme=' + (state.readme ? 'yes' : 'no'));
    if (noMd) {
      trace('nomd: 跳过说明渲染');
      return;
    }
    if (lowMode) {
      lowNote('siteHeader', '站点说明', state.header, 'hdr');
      lowNote('readme', '说明', state.readme, 'rdm');
      return;
    }
    fillNote('siteHeader', 'siteHeaderText', 'hdrToggle', '', 'hdr', '站点说明', state.header);
    fillNote('readme', 'readmeText', 'readmeToggle', 'readmeTitle', 'rdm', '说明', state.readme);
  }

  /* 低占用: 折叠成一行 + 展开/收起, 通过换内容实现, 不切 display */
  function lowNote(boxId, title, text, key) {
    var box = byId(boxId);
    if (!box) {
      return;
    }
    if (!text) {
      box.innerHTML = '';
      setStyle(box, 'display', 'none');
      return;
    }
    setStyle(box, 'display', '');
    if (lowOpen[key] !== false) {
      box.innerHTML = renderMarkdown(text) +
        ' <a href="#" onclick="return OSC.lowToggle(\'' + key + '\');" style="color:#8899aa;font-size:11px;">[收起]</a>';
    } else {
      box.innerHTML = '<a href="#" onclick="return OSC.lowToggle(\'' + key + '\');" style="color:#1f5f9e;">' +
        escapeHtml(title) + '</a>';
    }
  }

  function lowToggle(key) {
    lowOpen[key] = (lowOpen[key] === true) ? false : true;
    if (key === 'hdr' || key === 'rdm') {
      renderNotes();
    } else if (key === 'ann') {
      renderAnnounce();
    } else if (key === 'about') {
      renderAboutLow();
    } else if (key === 'foot') {
      renderFoot();
    }
    return false;
  }

  function renderAboutLow() {
    var box = byId('aboutBox');
    if (!box) {
      return;
    }
    if (lowOpen.about !== true) {
      /* 默认收起: 只留页面上的"关于"按钮这一行 */
      box.innerHTML = '';
      setStyle(box, 'display', 'none');
      return;
    }
    setStyle(box, 'display', '');
    if (lowOpen.about === true) {
      box.innerHTML = 'OpenStarCloud <b>v' + escapeHtml(OSC_VERSION) + '</b><br>' +
        '站点: ' + (state.siteTitle ? escapeHtml(state.siteTitle) : 'OpenList') + '<br>' +
        '兼容模式 · 只读浏览 · ES3<br>' +
        '兼容基线: Windows 95 / IE5.0 及以上<br>' +
        '<a id="debugOpen" href="#" onclick="return OSC.debugLink();">调试</a> | ' +
        '<a href="../../">返回标准版</a> ' +
        '<a href="#" onclick="return OSC.lowToggle(\'about\');">收起</a>';
    } else {
      box.innerHTML = '关于: OpenStarCloud <b>v' + escapeHtml(OSC_VERSION) + '</b> · 只读浏览 ' +
        '<a href="#" onclick="return OSC.lowToggle(\'about\');">展开</a>';
    }
  }


  /* 说明的折叠: 只切 display, 不用动画也不用 DOM 2 事件 */
  function toggleNote(which) {
    var key = (which === 'hdr') ? 'hdr' : 'rdm';
    var pre = byId(which === 'hdr' ? 'siteHeaderText' : 'readmeText');
    if (!pre) {
      return false;
    }
    state.noteOpen[key] = (state.noteOpen[key] === false) ? true : false;
    renderNotes();
    return false;
  }

  function toggleNoteLegacy(which) {
    var pre = byId(which === 'hdr' ? 'siteHeaderText' : 'readmeText');
    var lnk = byId(which === 'hdr' ? 'hdrToggle' : 'readmeToggle');
    var title = (which === 'hdr') ? null : byId('readmeTitle');
    if (!pre) {
      return false;
    }
    if (pre.style.display === 'none') {
      setStyle(pre, 'display', '');
      if (lnk) {
        lnk.innerHTML = '收起';
      }
      if (title) {
        setStyle(title, 'display', '');
      }
    } else {
      setStyle(pre, 'display', 'none');
      if (lnk) {
        lnk.innerHTML = '说明（点击展开）';
      }
      if (title) {
        setStyle(title, 'display', 'none');
      }
    }
    return false;
  }

  function renderFoot() {
    var way = byId('transportNote');
    if (noStatus) {
      return;
    }
    if (lowMode) {
      var stat = byId('footStat');
      if (!stat) {
        return;
      }
      setHtml(stat, '共 ' + state.total + ' 项 · 当前: ' + escapeHtml(state.path) +
        ' <a href="#" onclick="return OSC.lowToggle(\'foot\');">' +
        (lowOpen.foot === true ? '收起' : '更多') + '</a>');
      var showExtra = (lowOpen.foot === true) || debugOn;
      if (way) {
        setHtml(way, showExtra
          ? '传输通道: ' + (state.transport ? escapeHtml(state.transport) : '未使用')
          : '');
      }
      var ci = byId('channelInfo');
      if (ci) {
        setHtml(ci, showExtra
          ? '通道: ' + (channelInfo.progId ? escapeHtml(channelInfo.progId) : '未探测')
          : '');
      }
      return;
    }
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
    var ci = byId('channelInfo');
    if (ci) {
      ci.innerHTML = '通道: ' + (channelInfo.progId ? escapeHtml(channelInfo.progId) : '未探测') +
        ' | open: ' + escapeHtml(channelInfo.open ? channelInfo.open : '-') +
        ' | send: ' + escapeHtml(channelInfo.send ? channelInfo.send : '-') +
        ' | open形式: ' + (channelInfo.form ? escapeHtml(channelInfo.form) : '-') +
        ' | 请求头: ' + (channelInfo.header ? escapeHtml(channelInfo.header) : '-');
    }
  }

  /* 关于区块: 只做 display 切换, 不用动画也不用 DOM 2 事件 */
  function toggleAbout() {
    var box = byId('aboutBox');
    if (!box) {
      return false;
    }
    if (lowMode) {
      lowToggle('about');
      applyI18n();
      return false;
    }
    if (box.style.display === 'none') {
      setStyle(box, 'display', '');
    } else {
      setStyle(box, 'display', 'none');
    }
    applyI18n();
    return false;
  }

  function renderAll() {
    if (stage < 2) {
      return;
    }
    if (initStep < 5) {
      trace('init5 跳过: init=' + initStep);
      return;
    }
    document.title = 'stage5 v' + OSC_VERSION;
    trace('init5 渲染表格 ' + state.path);
    renderCrumb();
    renderTable();
    renderPager();
    renderFoot();
    if (stage >= 3 && initStep >= 6) {
      document.title = 'stage6 v' + OSC_VERSION;
      trace('init6 渲染说明');
      renderNotes();
    }
    applyI18n();
  }
  /* ================= 业务动作 ================= */

  function loadSettings() {
    mark('loadSettings');
    api('GET', '/api/public/settings', null, function (r) {
      if (!r.ok || !r.data) {
        return;
      }
      var title = r.data.site_title ? String(r.data.site_title) : '';
      state.announcement = r.data.announcement ? String(r.data.announcement) : '';
      renderAnnounce();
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
      if (initStep >= 6) {
        document.title = title + ' - ' + cfg.brand + ' v' + OSC_VERSION;
      }
      applyI18n();
    });
  }

  /* 把一份列表数据落到状态和界面上; noHash 时不写地址栏 */
  function applyList(p, items, total, readme, header, status) {
    if (!noAjax && state.items && state.items !== items) {
      state.items.length = 0;
    }
    state.path = p;
    state.items = items;
    state.total = (typeof total === 'number') ? total : items.length;
    state.readme = readme ? String(readme) : '';
    state.header = header ? String(header) : '';
    showError('');
    setStatus('');
    if (!noHash) {
      if (location.hash !== '#' + encodePath(p)) {
        location.hash = '#' + encodePath(p);
      }
    }
    applyWriteVisibility();
    if (stage === 1) {
      showStageInfo('请求成功 path=' + p + ' , 收到 ' + state.items.length + ' 条 (阶段 1: 不渲染表格)');
      return;
    }
    renderAll();
    if (initStep >= 6) {
      /* 标题只在变化时写, 避免老 IE 反复重画窗口标题 */
      var wantTitle = (state.siteTitle ? state.siteTitle + ' - ' : '') +
        cfg.brand + ' v' + OSC_VERSION;
      if (document.title !== wantTitle) {
        document.title = wantTitle;
      }
    }
    trace('request done status=' + status + ' path=' + p + ' , ' + state.items.length + ' 条');
    if (state.hashError) {
      trace('hash_decode_failed: ' + state.hashError);
      state.hashError = '';
    }
  }

  function loadList(path, isRefresh) {
    var p = normPath(path);
    var cache;
    var search;
    var body;
    mark('loadList path=' + p + ' refresh=' + isRefresh);
    state.filterText = '';
    search = byId('searchBox');
    if (search) {
      search.value = '';
    }
    showError('');
    trace('request begin path=' + p);
    /* ?noajax=1: 同一个目录只请求一次, 之后复用内存里的结果 */
    if (noAjax) {
      cache = ajaxCache[p];
      if (cache) {
        trace('noajax 复用缓存 path=' + p);
        state.dirWrite = (cache.write === true);
        state.dirBypass = (cache.bypass === false) ? false : true;
        applyList(p, cache.items, cache.total, cache.readme, cache.header, 200);
        return;
      }
    }
    body = toJSONString({
      path: p,
      password: '',
      page: 1,
      per_page: cfg.perPage,
      refresh: isRefresh ? true : false
    });
    api('POST', '/api/fs/list', body, function (r) {
      var reason;
      var fatal;
      var d;
      var items;
      var total;
      var rdm;
      var hdr;
      if (!r.ok) {
        reason = errText(r);
        if (r.status === 401 || r.status === 403 || r.code === 401 || r.code === 403) {
          reason = '该目录需要登录, 本版只做游客浏览';
        }
        fatal = (r.error === 'no_xhr' || r.error === 'open_failed' || r.error === 'send_failed');
        if (fatal) {
          showFatal('无法访问接口: ' + reason +
            ' —— 若这是 IE, 多半是 ActiveX 被禁用或处于 InPrivate/受限站点, ' +
            '请把本站加入"可信站点"后刷新, 或点右侧链接回标准版。');
        } else {
          showError('加载失败 [loadList path=' + p + ']: ' + reason);
        }
        /* 失败时保留原来的列表和面包屑, 只更新状态行 */
        setStatus('');
        trace('request fail: ' + reason + ' path=' + p);
        renderFoot();
        return;
      }
      d = r.data;
      if (!d || typeof d !== 'object') {
        d = {};
      }
      state.dirWrite = (d.write === true);
      /* OpenList 4.2.x 有些版本不返回 write_content_bypass；缺省时按“不否决”处理，
         只有显式 false 才拦住目录级写入，否则游客在可写目录会全部失去写入口。 */
      state.dirBypass = (d.write_content_bypass === false) ? false : true;
      items = (isArr(d.content)) ? d.content : [];
      total = (typeof d.total === 'number') ? d.total : items.length;
      rdm = d.readme ? String(d.readme) : '';
      hdr = d.header ? String(d.header) : '';
      if (noAjax) {
        ajaxCache[p] = { items: items, total: total, readme: rdm,
        header: hdr, write: state.dirWrite, bypass: state.dirBypass };
      }
      applyList(p, items, total, rdm, hdr, r.status);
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
    /* ?nohash=1: 不读 location.hash, 路径只放内存 */
    if (noHash) {
      return state.path ? state.path : state.root;
    }
    var h = location.hash ? String(location.hash) : '';
    var p;
    if (h.charAt(0) === '#') {
      h = h.substring(1);
    }
    if (h === '') {
      return state.root;
    }
    p = utf8Decode(h);
    if (p === null) {
      state.hashError = h;
      stageLine('hash_decode_failed: ' + h);
      return state.root;
    }
    return normPath(p);
  }

  function navHash(hash) {
    var h = String(hash);
    var p;
    if (h.charAt(0) === '#') {
      h = h.substring(1);
    }
    p = utf8Decode(h);
    if (p === null) {
      stageLine('hash_decode_failed: ' + h);
      return false;
    }
    return goDir(normPath(p));
  }

  function navPath(p) {
    return navHash('#' + encodePath(p));
  }

  /* 统一取消默认动作: IE 用 window.event.returnValue, 标准用 preventDefault */
  function stopEvent(e) {
    var ev = e ? e : (window.event ? window.event : null);
    if (ev) {
      ev.returnValue = false;
      if (ev.preventDefault) {
        ev.preventDefault();
      }
      if (ev.cancelBubble) {
        ev.cancelBubble = true;
      }
    }
    return false;
  }

  /* 名称链接只阻止默认跳转; 点击整行(含链接)统一交给 rowClick / upClick */
  function onRowLinkClick(e) {
    stopEvent(e);
    return false;
  }

  /* 上级目录: 不拼 name, 直接取当前路径的父级 */
  function upClick(e) {
    var target;
    stopEvent(e);
    trace('click-start name=.. cur=' + state.path);
    target = parentPath(state.path);
    state.lastClick = 'name=.. cur=' + state.path + ' target=' + target;
    trace('click-end name=.. target=' + target);
    return goDir(target);
  }

  /* 目录点击入口: 先发请求, 成功后才切面包屑/表格; 失败保留原列表 */
  function goDir(path) {
    var p = normPath(path);
    var segs;
    mark('goDir(' + p + ')');
    trace('goDir target=' + p);
    segs = p.split('/');
    if (segs.length > 64) {
      trace('path_too_deep: ' + p);
      return false;
    }
    if (p === state.path) {
      trace('已在该目录 path=' + p);
      return false;
    }
    loadList(p, false);
    return false;
  }

  /* 面包屑: 每级链接存该级完整路径, 点击直接赋值, 不再拼接 */
  function crumbClick(e) {
    var h = this.oscHash;
    var p;
    stopEvent(e);
    if (!h) {
      trace('bind_failed: 面包屑没有 oscHash');
      return false;
    }
    trace('click-start crumb=' + h + ' cur=' + state.path);
    p = utf8Decode(h.charAt(0) === '#' ? h.substring(1) : h);
    if (p === null) {
      trace('hash_decode_failed: ' + h);
      return false;
    }
    state.lastClick = 'crumb cur=' + state.path + ' target=' + normPath(p);
    trace('click-end crumb target=' + normPath(p));
    return goDir(normPath(p));
  }

  /* 刷新按钮的处理器: 用命名函数, 不依赖闭包 */
  function onRefreshClick() {
    return refresh();
  }

  function bindEvents() {
    var el;

    document.title = 'bind0 v' + OSC_VERSION;
    trace('init2 绑事件开始');

    document.title = 'bind1 v' + OSC_VERSION;
    el = byId('btnRefresh');
    if (el && el.tagName) {
      if (el.onclick !== onRefreshClick) {
        el.onclick = onRefreshClick;
      }
      trace('bind btnRefresh');
    } else {
      trace('bind skip btnRefresh (null)');
    }

    /* 不再给 input 绑键盘事件: IE5 对 input 的 DOM0 赋值有已知问题,
     * 页面也没有搜索框, 宁少勿多 */
    document.title = 'bind2 v' + OSC_VERSION;
    el = byId('announceToggle');
    if (el && el.tagName) {
      if (el.onclick !== onAnnounceClick) {
        el.onclick = onAnnounceClick;
      }
      trace('bind announceToggle');
    } else {
      trace('bind skip announceToggle (null)');
    }

    /* 从管理页/另一个标签页登录回来后, 重新取 /api/me 并重绘按钮 */
    window.onfocus = onWindowFocus;

    document.title = 'bind3 v' + OSC_VERSION;
    trace('bind done');
  }

  function start() {
    if (state.booted) {
      return;
    }
    if (!byId('fileTable')) {
      return;
    }
    state.booted = true;
    mark('start mode=' + mode + ' stage=' + stage + ' init=' + initStep);

    /* init 1: 建骨架 */
    document.title = 'stage1 v' + OSC_VERSION;
    applyDebug();
    trace('init1 建骨架');
    applyTextImgHeaders();
    if (lowMode) {
      /* 空块用 display:none 隐藏(不占位), 有内容才显示 */
      renderAboutLow();
      trace('lowMode on');
    } else {
      ensureDebugLink();
    }
    if (initStep < 2) {
      return;
    }

    /* init 2: 绑事件 */
    document.title = 'stage2 v' + OSC_VERSION;
    trace('init2 绑事件');
    bindEvents();
    document.title = 'after-bind v' + OSC_VERSION;
    trace('init2 结束');
    if (initStep < 3) {
      return;
    }

    /* init 3: 读 hash */
    document.title = 'stage3 v' + OSC_VERSION;
    state.path = hashPath();
    trace('init3 读 hash path=' + state.path);
    /* 电脑版遇到手机 UA 自动转手机版; 地址栏带 pc=1 时留在电脑版 */
    if (initStep >= 4 && stage >= 3 && mode === 'index' && isMobileUA() && !queryPc()) {
      goPage('mobile.html');
      return;
    }
    if (initStep < 4) {
      return;
    }

    /* init 4: 发请求 */
    document.title = 'stage4 v' + OSC_VERSION;
    trace('init4 发请求 path=' + state.path);
    loadMe();
    loadSettings();
    loadList(state.path, false);
  }
  if (noInit) {
    /* ?noinit=1: 只定义函数, 不建 DOM / 不发请求 */
    var noInitBox = byId('stageOut');
    if (!noInitBox) {
      noInitBox = byId('status');
    }
    if (noInitBox) {
      noInitBox.innerHTML = 'compat.js 已加载 (noinit=1): 只定义了函数, 未执行 init';
      setStyle(noInitBox, 'display', '');
    }
    document.title = 'noinit v' + OSC_VERSION;
  } else if (window.OSC_NOAUTO) {
    /* 独立页面(admin/search/upload)自带启动逻辑, 这里不接管标题和列表 */
    document.title = 'ready v' + OSC_VERSION;
  } else {
    document.title = 'boot v' + OSC_VERSION;
    start();
  }

  return {
    refresh: refresh,
    setFilter: setFilter,
    toggleAbout: toggleAbout,
    toggleNote: toggleNote,
    toggleAnnounce: toggleAnnounce,
    lowToggle: lowToggle,
    debugLink: debugLink,
    closeDebug: closeDebug,
    lowMode: function () {
      return lowMode;
    },
    switches: function () {
      return {
        nohash: noHash,
        noajax: noAjax,
        noremove: noRemove,
        nocrumb: noCrumb,
        nomd: noMd,
        nostatus: noStatus,
        notdattr: noTdAttr,
        low: lowMode
      };
    },
    renderAnnounce: renderAnnounce,
    goDir: goDir,
    go: function (p) {
      loadList(p, false);
      return false;
    },
    state: state,
    stage: function () {
      return stage;
    },
    lastStep: function () {
      return lastStep;
    },
    cfg: cfg,
    parseJSON: parseJSON,
    toJSONString: toJSONString,
    escapeHtml: escapeHtml,
    rootEl: rootEl,
    imgTextMode: function () {
      return imgTextMode;
    },
    textModeParam: function () {
      return parseFlag('text');
    },
    textImgSrc: textImgSrc,
    utf8Encode: utf8Encode,
    utf8Decode: utf8Decode,
    renderMarkdown: renderMarkdown,
    safeLink: safeLink,
    extOf: extOf,
    previewKind: previewKind,
    buildPreviewUrl: buildPreviewUrl,
    buildDownloadUrl: buildDownloadUrl,
    encodePath: encodePath,
    fetchText: fetchText,
    probeUrl: probeUrl,
    api: api,
    errText: errText,
    localizeMessage: localizeMessage,
    getUiLang: getUiLang,
    getLangPref: getLangPref,
    setLangPref: setLangPref,
    bindEvent: bindEvent,
    applyI18n: applyI18n,
    i18nText: i18nText,
    getToken: getToken,
    setToken: setToken,
    clearToken: clearToken,
    fsMkdir: fsMkdir,
    fsRename: fsRename,
    fsDelete: fsDelete,
    fsCopy: fsCopy,
    fsMove: fsMove,
    startDownload: startDownload,
    gotoUpload: gotoUpload,
    gotoSearch: gotoSearch,
    trimText: trimText,
    canWrite: canWrite,
    isAdmin: isAdmin,
    loadMe: loadMe,
    refreshAuth: loadMe,
    formatSize: formatSize,
    formatModified: formatModified,
    normPath: normPath,
    joinPath: joinPath,
    byId: byId
  };
})();


