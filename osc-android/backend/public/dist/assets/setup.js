/* OpenStarCloud - 首启安装向导（setup.js）
 *
 * 作用：页面加载时先同步查询 GET /api/setup/status。
 *   - needs_setup = false：什么都不做，交给 app.js 正常初始化；
 *   - needs_setup = true ：接管启动流程（不执行 app.js 的 init），
 *     渲染全屏向导，阻止访问其它页面，创建管理员后才放行。
 *
 * 设计约束（与主界面一致）：
 *   - 纯 ES5、无外部依赖、无构建步骤；
 *   - 跟随主界面的深色/浅色主题（读取 localStorage: openstarcloud_theme）；
 *   - 桌面 / 手机 / 手表尺寸都可用（CSS 见 style.css 末尾的“首启安装向导”）。
 *
 * 依赖的后端接口（server/handles/setup_wizard.go）：
 *   GET  /api/setup/status -> {"code":200,"data":{"needs_setup":bool}}
 *   POST /api/setup/init   -> body {username,password}，成功 200 / 已初始化 403 / 限流 429
 */
(function () {
  'use strict';

  var THEME_KEY = 'openstarcloud_theme';

  var pendingInit = null;   // 被暂存的 app.js init()
  var needsSetup = false;   // 是否需要初始化
  var finished = false;     // 向导是否已完成（不再拦截 hash）
  var submitting = false;

  /* ---------- 基础工具（与 app.js 同名语义保持一致的极简实现） ---------- */

  function byId(id) {
    return document.getElementById(id);
  }

  function addClass(el, cls) {
    if (!el) {
      return;
    }
    if ((' ' + el.className + ' ').indexOf(' ' + cls + ' ') < 0) {
      el.className = el.className ? el.className + ' ' + cls : cls;
    }
  }

  function removeClass(el, cls) {
    if (!el) {
      return;
    }
    el.className = (' ' + el.className + ' ')
      .replace(' ' + cls + ' ', ' ')
      .replace(/^\s+|\s+$/g, '');
  }

  function setText(el, text) {
    if (!el) {
      return;
    }
    if (typeof el.textContent === 'string') {
      el.textContent = text;
    } else {
      el.innerText = text;
    }
  }

  function trim(value) {
    return String(value == null ? '' : value).replace(/^\s+|\s+$/g, '');
  }

  function storageGet(key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch (error) {
      return null;
    }
  }

  /* ---------- 主题：向导要在 app.js 初始化前就正确显示深/浅色 ---------- */

  function applyTheme() {
    var light = storageGet(THEME_KEY) === 'light';
    var html = document.documentElement;
    var body = document.body;
    if (light) {
      addClass(html, 'theme-light');
      addClass(body, 'light');
      removeClass(body, 'dark');
    } else {
      removeClass(html, 'theme-light');
      addClass(body, 'dark');
      removeClass(body, 'light');
    }
  }

  /* ---------- 查询是否需要初始化（同步 XHR，保证在 app.js 之前拿到结论） ---------- */

  function queryNeedsSetup() {
    var xhr;
    try {
      xhr = new XMLHttpRequest();
      xhr.open('GET', '/api/setup/status', false);
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.send(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        var body = JSON.parse(xhr.responseText);
        if (body && body.data && typeof body.data.needs_setup === 'boolean') {
          return body.data.needs_setup;
        }
      }
    } catch (error) {
      // 请求失败时按“已初始化”处理：宁可走正常界面，也不要把可用站点锁死在向导里
      return false;
    }
    return false;
  }

  function showError(message) {
    var box = byId('setup-error');
    if (!box) {
      return;
    }
    setText(box, message || '');
    if (message) {
      addClass(box, 'show');
    } else {
      removeClass(box, 'show');
    }
  }

  function setBusy(busy) {
    submitting = busy;
    var button = byId('setup-submit');
    if (button) {
      button.disabled = busy;
      setText(button, busy ? '正在创建…' : '创建管理员并完成初始化');
    }
  }

  function validate(username, password, confirm) {
    if (!username) {
      return '请填写管理员用户名';
    }
    if (!password) {
      return '请填写密码';
    }
    if (password !== confirm) {
      return '两次输入的密码不一致';
    }
    return '';
  }

  /* ---------- 向导 DOM ---------- */

  function buildWizard() {
    var screen = document.createElement('div');
    screen.className = 'setup-screen';
    screen.id = 'setup-screen';
    screen.setAttribute('role', 'dialog');
    screen.setAttribute('aria-modal', 'true');
    screen.setAttribute('aria-label', '首次安装向导');

    screen.innerHTML =
      '<div class="setup-aurora" aria-hidden="true"></div>' +
      '<div class="setup-card" id="setup-card">' +
      '  <div class="setup-brand">' +
      '    <span class="setup-logo" aria-hidden="true">☁</span>' +
      '    <span class="setup-brand-name">OpenStarCloud</span>' +
      '    <span class="setup-badge">首次安装</span>' +
      '  </div>' +
      '  <h1 class="setup-title">初始化你的实例</h1>' +
      '  <p class="setup-sub">这是第一次启动。创建管理员账号后，本向导将永久关闭。</p>' +
      '  <form class="setup-form" id="setup-form" method="post" action="/api/setup/init" autocomplete="off" novalidate>' +
      '    <label class="field-label" for="setup-username">管理员用户名</label>' +
      '    <input class="field" id="setup-username" name="username" type="text" autocapitalize="off" spellcheck="false" placeholder="例如 admin">' +
            '    <label class="field-label" for="setup-password">密码</label>' +
      '    <input class="field" id="setup-password" name="password" type="password" autocomplete="new-password" placeholder="请输入密码">' +
      '    <p class="setup-strength-text">建议使用 8 位以上密码（不做强制校验）</p>' +
      '    <label class="field-label" for="setup-password2">确认密码</label>' +
      '    <input class="field" id="setup-password2" name="password2" type="password" autocomplete="new-password" placeholder="再输入一次">' +
      '    <div class="form-error" id="setup-error"></div>' +
      '    <button class="btn btn-primary btn-block" id="setup-submit" type="submit">创建管理员并完成初始化</button>' +
      '  </form>' +
      '  <p class="setup-foot">仅首次启动出现 · 基于 OpenList 修改 · AGPL-3.0</p>' +
      '</div>' +
      '<div class="setup-card setup-done is-hidden" id="setup-done">' +
      '  <div class="setup-done-icon" aria-hidden="true">✓</div>' +
      '  <h1 class="setup-title">初始化完成</h1>' +
      '  <p class="setup-sub">管理员账号已创建，现在用刚才的账号登录。</p>' +
      '  <button class="btn btn-primary btn-block" id="setup-goto-login" type="button">前往登录</button>' +
      '</div>';

    document.body.appendChild(screen);
    applyTheme();

    var form = byId('setup-form');
    form.onsubmit = function (event) {
      if (event && event.preventDefault) {
        event.preventDefault();
      }
      submit();
      return false;
    };
    byId('setup-goto-login').onclick = finishAndLogin;

    // 表单一打开就聚焦，手机键盘可以直接弹出
    try {
      byId('setup-username').focus();
    } catch (error) {
      /* 忽略 */
    }
  }

  function showDone() {
    finished = true;
    addClass(byId('setup-card'), 'is-hidden');
    removeClass(byId('setup-done'), 'is-hidden');
    try {
      byId('setup-goto-login').focus();
    } catch (error) {
      /* 忽略 */
    }
  }

  function finishAndLogin() {
    var screen = byId('setup-screen');
    if (screen && screen.parentNode) {
      screen.parentNode.removeChild(screen);
    }
    document.body.style.overflow = '';
    // 放行主界面初始化，然后直接弹出登录框
    if (typeof pendingInit === 'function') {
      pendingInit();
      pendingInit = null;
    }
    if (window.OSC && typeof window.OSC.openLogin === 'function') {
      window.OSC.openLogin();
    }
  }

  function submit() {
    var username;
    var password;
    var confirm;
    var message;
    var xhr;

    if (submitting) {
      return;
    }
    username = trim(byId('setup-username') ? byId('setup-username').value : '');
    password = byId('setup-password') ? byId('setup-password').value : '';
    confirm = byId('setup-password2') ? byId('setup-password2').value : '';

    showError('');
    message = validate(username, password, confirm);
    if (message) {
      showError(message);
      return;
    }

    setBusy(true);
    xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/setup/init', true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.onreadystatechange = function () {
      var body = {};
      if (xhr.readyState !== 4) {
        return;
      }
      setBusy(false);
      try {
        body = JSON.parse(xhr.responseText) || {};
      } catch (error) {
        body = {};
      }
      if (xhr.status === 200) {
        showDone();
        return;
      }
      if (xhr.status === 403) {
        showError('系统已完成初始化，正在进入登录页…');
        window.setTimeout(function () {
          window.location.reload();
        }, 1200);
        return;
      }
      if (xhr.status === 429) {
        showError(body.message || '尝试次数过多，请 10 分钟后再试');
        return;
      }
      if (xhr.status === 400 && body.message) {
        showError(body.message);
        return;
      }
      showError(body.message || '初始化失败，请检查服务端日志后重试');
    };
    xhr.send(JSON.stringify({ username: username, password: password }));
  }

  /* ---------- 未初始化时，其它页面一律回到向导 ---------- */

  function guardHash() {
    if (finished) {
      return;
    }
    if (window.location.hash && window.location.hash !== '#/') {
      window.location.hash = '#/';
    }
  }

  /* ---------- 启动 ---------- */

  function boot() {
    applyTheme();
    needsSetup =
      typeof window.__OSC_SETUP_PENDING__ === 'boolean'
        ? window.__OSC_SETUP_PENDING__
        : queryNeedsSetup();
    if (!needsSetup) {
      // 不需要初始化：解除 index.html 里的防闪现遮罩，正常交给 app.js
      removeClass(document.documentElement, 'setup-pending');
      return;
    }
    // 接管 app.js 的 init：先存起来，向导完成后再执行
    window.__OSC_DEFER_INIT__ = function (initFn) {
      if (!needsSetup || finished) {
        initFn();
        return;
      }
      pendingInit = initFn;
    };
    if (document.body) {
      document.body.style.overflow = 'hidden';
      buildWizard();
      removeClass(document.documentElement, 'setup-pending');
      guardHash();
      if (window.addEventListener) {
        window.addEventListener('hashchange', guardHash, false);
      } else if (window.attachEvent) {
        window.attachEvent('onhashchange', guardHash);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener
      ? document.addEventListener('DOMContentLoaded', boot, false)
      : window.attachEvent('onload', boot);
  } else {
    boot();
  }
})();
