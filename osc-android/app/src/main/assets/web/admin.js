'use strict';

/*
 * OpenStarCloud 管理后台
 * 依赖 app.js 暴露的 window.OSC。纯 ES5 / XMLHttpRequest / 回调。
 */

(function () {
  var MENU = [
    { key: 'storage', label: '存储管理', icon: '🗄️' },
    { key: 'users', label: '用户管理', icon: '👤' },
    { key: 'tasks', label: '任务管理', icon: '⚙️' },
    { key: 'settings', label: '站点设置', icon: '🎛️' },
    { key: 'shares', label: '分享管理', icon: '🔗' },
    { key: 'metas', label: '元信息', icon: '🏷️' },
    { key: 'indexes', label: '索引管理', icon: '🔎' },
    { key: 'drivers', label: '驱动列表', icon: '🔌' },
    { key: 'profile', label: '个人资料', icon: '🪪' },
    { key: 'backup', label: '备份恢复', icon: '💾' },
    { key: 'plugins', label: '插件', icon: '🧩' },
    { key: 'media', label: '媒体库', icon: '🎬' },
    { key: 'about', label: '关于', icon: 'ℹ️' }
  ];

  var permissions = [
    { bit: 1, label: '查看隐藏文件' },
    { bit: 2, label: '免密码访问' },
    { bit: 4, label: '离线下载' },
    { bit: 8, label: '写入文件' },
    { bit: 16, label: '重命名' },
    { bit: 32, label: '移动' },
    { bit: 64, label: '复制' },
    { bit: 128, label: '删除' },
    { bit: 256, label: 'WebDAV 读取' },
    { bit: 512, label: 'WebDAV 管理' },
    { bit: 1024, label: 'FTP 读取' },
    { bit: 2048, label: 'FTP 管理' },
    { bit: 4096, label: '读取压缩包' },
    { bit: 8192, label: '解压' },
    { bit: 16384, label: '创建分享' },
    { bit: 32768, label: '自定义分享 ID' }
  ];

  var settingGroupLabels = {
    0: '系统内部 / 高级',
    1: '站点',
    2: '外观',
    3: '预览',
    4: '全局',
    5: '离线下载',
    6: '索引',
    7: 'SSO',
    8: 'LDAP',
    9: 'S3',
    10: 'FTP',
    11: '流量'
  };

  var settingLabels = {
    version: '版本',
    site_title: '站点标题',
    announcement: '站点公告',
    favicon: '站点图标（favicon）地址',
    logo: '图标地址',
    allow_mounted: '允许挂载',
    allow_indexed: '允许索引',
    default_page_size: '默认每页数量',
    pagination_type: '分页方式',
    robots_txt: 'robots.txt',
    external_previews: '外部预览',
    iframe_previews: 'iframe 预览',
    media_enabled: '启用媒体库',
    package_download: '允许打包下载',
    readme_autorender: '自动渲染 README',
    sso_login_enabled: '启用 SSO 登录',
    sso_login_platform: 'SSO 平台',
    ldap_login_enabled: '启用 LDAP 登录',
    main_color: '主色',
    home_container: '首页容器宽度',
    home_icon: '主页图标',
    share_icon: '分享图标',
    settings_layout: '设置页布局',
    hide_storage_details: '隐藏存储详情',
    hide_storage_details_in_manage_page: '管理页隐藏存储详情',
    show_disk_usage_in_plain_text: '纯文本显示磁盘用量'
  };

  var storageLabels = {
    mount_path: '挂载路径',
    order: '排序',
    remark: '备注',
    webdav_policy: 'WebDAV 策略',
    down_proxy_url: '下载代理地址',
    disable_proxy_sign: '禁用代理签名',
    order_by: '排序字段',
    order_direction: '排序方向',
    extract_folder: '解压目录',
    disable_index: '禁用索引',
    enable_sign: '启用签名',
    seed_policy: '做种策略',
    cache_expiration: '缓存时间（分钟）',
    custom_cache_policies: '自定义缓存规则',
    root_folder_path: '根文件夹路径',
    directory_size: '计算目录大小',
    thumbnail: '生成缩略图',
    pdf_thumbnail: 'PDF 缩略图',
    thumb_cache_folder: '缩略图缓存目录',
    thumb_concurrency: '缩略图并发数',
    video_thumb_pos: '视频缩略图位置',
    show_hidden: '显示隐藏文件',
    mkdir_perm: '新建目录权限',
    recycle_bin_path: '回收站路径',
    webdav_url: '服务地址',
    url: '服务地址',
    username: '用户名',
    password: '密码',
    access_token: '访问令牌',
    token: '访问令牌',
    refresh_token: '刷新令牌',
    client_id: '客户端 ID',
    client_secret: '客户端密钥',
    bucket: '存储桶',
    endpoint: '端点',
    region: '区域',
    base_path: '基础路径',
    root_path: '根目录路径',
    domain: '域名',
    host: '主机',
    port: '端口',
    path: '路径',
    private_key: '私钥',
    key_file: '密钥文件',
    secret: '密钥',
    site_url: '站点地址',
    chunk_size: '分块大小'
  };

  var storageOptionLabels = {
    webdav_policy: { '302_redirect': '302 重定向', use_proxy_url: '使用代理地址', native_proxy: '本地代理' },
    order_by: { name: '名称', size: '大小', modified: '修改时间' },
    order_direction: { asc: '升序', desc: '降序' },
    extract_folder: { front: '前置', back: '后置' },
    seed_policy: { inherit: '继承', on: '开启', off: '关闭' }
  };

  var settingOptionLabels = {
    pagination_type: { all: '全部', pagination: '分页', load_more: '加载更多', auto_load_more: '自动加载更多' }
  };

  var driverCache = null;
  var storageList = [];
  var settingsCache = null;
  var settingsGroup = 1;
  var taskType = 'copy';
  var taskBody = null;

  function h(tag, className, text) {
    return window.OSC.el(tag, className, text);
  }

  function api(method, path, payload, callback) {
    window.OSC.api(method, path, payload, callback);
  }

  function menuActive(page) {
    var i;
    var nav = window.OSC.byId('admin-menu');
    var button;
    var isAdmin = window.OSC.isAdmin();
    window.OSC.clear(nav);
    for (i = 0; i < MENU.length; i++) {
      if (!isAdmin && MENU[i].key !== 'profile' && MENU[i].key !== 'about') {
        continue;
      }
      (function (item) {
        var active = item.key === page;
        button = h('button', 'admin-menu-link' + (active ? ' active' : ''));
        button.type = 'button';
        button.appendChild(h('span', 'admin-menu-ico', item.icon));
        button.appendChild(h('span', 'admin-menu-text', item.label));
        window.OSC.on(button, 'click', function () {
          window.OSC.navigateAdmin(item.key);
        });
        nav.appendChild(button);
      })(MENU[i]);
    }
  }

  function pageHead(container, title, desc, actions) {
    var head;
    var text;
    var actionBox;
    var body;
    window.OSC.clear(container);
    head = h('div', 'admin-head');
    text = h('div', 'admin-head-text');
    text.appendChild(h('h1', 'admin-title', title));
    if (desc) {
      text.appendChild(h('p', 'admin-desc', desc));
    }
    head.appendChild(text);
    if (actions && actions.length) {
      actionBox = h('div', 'admin-toolbar');
      actionBox.style.marginBottom = '0';
      for (var i = 0; i < actions.length; i++) {
        actionBox.appendChild(actions[i]);
      }
      head.appendChild(actionBox);
    }
    container.appendChild(head);
    body = h('div');
    container.appendChild(body);
    return body;
  }

  function button(text, className, handler) {
    var node = h('button', 'btn ' + (className || 'btn-ghost'), text);
    node.type = 'button';
    if (handler) {
      window.OSC.on(node, 'click', handler);
    }
    return node;
  }

  function loading(container, text) {
    window.OSC.clear(container);
    container.appendChild(h('div', 'admin-empty', text || '加载中…'));
  }

  function errorBox(container, text) {
    window.OSC.clear(container);
    var box = h('div', 'admin-note', text);
    container.appendChild(box);
  }

  function badge(text, kind) {
    return h('span', 'badge ' + (kind || ''), text);
  }

  function roleLabel(role) {
    if (window.OSC_ROLE) return window.OSC_ROLE(role);
    if (Number(role) === 2) {
      return '管理员';
    }
    if (Number(role) === 1) {
      return '访客';
    }
    return '普通用户';
  }

  function boolLabel(value) {
    return value ? '是' : '否';
  }

  function fieldValue(item, value) {
    var type = item.type || 'string';
    if (type === 'bool') {
      return value === true || value === 'true';
    }
    if (type === 'number' || type === 'float') {
      return value === '' || typeof value === 'undefined' ? 0 : Number(value);
    }
    return value === null || typeof value === 'undefined' ? (item.default || '') : value;
  }

  function defaultFieldValue(item) {
    if (item.type === 'bool') {
      return item.default === 'true';
    }
    if (item.type === 'number' || item.type === 'float') {
      return item.default ? Number(item.default) : 0;
    }
    return item.default || '';
  }

  function settingOptions(item) {
    var values;
    var mapped;
    var result = [];
    var map;
    var i;
    if (!item.options) {
      return [];
    }
    values = String(item.options).split(',');
    mapped = settingOptionLabels[item.key] || null;
    for (i = 0; i < values.length; i++) {
      result.push({ value: values[i], label: mapped && mapped[values[i]] ? mapped[values[i]] : values[i] });
    }
    return result;
  }

  function storageOptions(fieldName, rawOptions) {
    var values = String(rawOptions || '').split(',');
    var mapped = storageOptionLabels[fieldName] || null;
    var result = [];
    for (var i = 0; i < values.length; i++) {
      if (values[i] !== '' || values.length === 1) {
        result.push({ value: values[i], label: mapped && mapped[values[i]] ? mapped[values[i]] : values[i] });
      }
    }
    return result;
  }

  function storageLabel(name) {
    if (window.OSC_LANG && window.OSC_LANG() === 'en' && window.OSC_LABEL) return window.OSC_LABEL(name);
    return storageLabels[name] || (String(name).replace(/_/g, ' ') + ' ?');
  }

  function storageAdvanced(name) {
    return /^(down_proxy_url|disable_proxy_sign|order_by|order_direction|extract_folder|disable_index|enable_sign|seed_policy|cache_expiration|custom_cache_policies|directory_size|thumbnail|pdf_thumbnail|thumb_cache_folder|thumb_concurrency|video_thumb_pos|show_hidden|mkdir_perm|recycle_bin_path|chunk_size|client_id|client_secret|region)$/.test(String(name));
  }

  function escapeName(value) {
    return String(value === null || typeof value === 'undefined' ? '' : value);
  }

  function requestError(container, result) {
    var msg = window.OSC_ERROR ? window.OSC_ERROR(result.message) : result.message;
    errorBox(container, '加载失败：' + msg);
    window.OSC.showError(msg);
  }

  /* ===================== 存储 ===================== */

  function getDrivers(callback) {
    if (driverCache) {
      callback(null, driverCache);
      return;
    }
    api('GET', '/api/admin/driver/list', null, function (result) {
      if (!result.ok) {
        callback(result.message);
        return;
      }
      driverCache = result.data || {};
      callback(null, driverCache);
    });
  }

  function getDriverInfo(driver, callback) {
    getDrivers(function (err, drivers) {
      if (err) {
        callback(err);
        return;
      }
      if (drivers[driver]) {
        callback(null, drivers[driver]);
        return;
      }
      api('GET', '/api/admin/driver/info?driver=' + encodeURIComponent(driver), null, function (result) {
        if (!result.ok) {
          callback(result.message);
          return;
        }
        drivers[driver] = result.data || {};
        callback(null, drivers[driver]);
      });
    });
  }

  function renderStorage(container) {
    var body;
    var actions = [];
    var addButton = button('＋ 新增存储', 'btn-primary', function () {
      openStorageForm(null);
    });
    var reloadButton = button('重载全部', 'btn-ghost', function () {
      window.OSC.confirmAction('重载存储', '将重新加载全部存储挂载，可能短暂影响文件访问。继续吗？', function (modal) {
        modal.setBusy(true, '重载中…');
        api('POST', '/api/admin/storage/load_all', null, function (result) {
          modal.setBusy(false, '确认');
          if (!result.ok) {
            modal.setError(result.message);
            return;
          }
          window.OSC.closeModal();
          window.OSC.toast('已触发全部存储重载');
          renderStorage(window.OSC.byId('admin-content'));
        });
      });
    });
    var refreshButton = button('刷新', 'btn-ghost', function () {
      renderStorage(window.OSC.byId('admin-content'));
    });
    actions.push(addButton);
    actions.push(reloadButton);
    actions.push(refreshButton);
    body = pageHead(container, '存储管理', '挂载、启用、禁用、复制和删除 OpenList 存储。', actions);
    loading(body, '正在读取存储列表…');

    api('GET', '/api/admin/storage/list', null, function (result) {
      var content;
      var i;
      if (!result.ok) {
        requestError(body, result);
        return;
      }
      storageList = (result.data && result.data.content) || [];
      window.OSC.clear(body);
      if (!storageList.length) {
        body.appendChild(h('div', 'admin-empty', '暂无存储。'));
        return;
      }
      var list = h('div', 'admin-list');
      var head = h('div', 'admin-list-head');
      head.appendChild(h('div', 'admin-col admin-col-main', '名称 / 备注'));
      head.appendChild(h('div', 'admin-col admin-col-mid', '驱动'));
      head.appendChild(h('div', 'admin-col admin-col-mid', '挂载路径'));
      head.appendChild(h('div', 'admin-col admin-col-narrow', '状态'));
      head.appendChild(h('div', 'admin-col admin-col-narrow', '启用'));
      head.appendChild(h('div', 'admin-col admin-col-actions', '操作'));
      list.appendChild(head);

      for (i = 0; i < storageList.length; i++) {
        (function (storage) {
          var row = h('div', 'admin-row');
          var nameCol = h('div', 'admin-col admin-col-main');
          var mountCol = h('div', 'admin-col admin-col-mid');
          var driverCol = h('div', 'admin-col admin-col-mid');
          var statusCol = h('div', 'admin-col admin-col-narrow');
          var enabledCol = h('div', 'admin-col admin-col-narrow');
          var actionCol = h('div', 'admin-col admin-col-actions admin-row-actions');
          var edit;
          var copy;
          var toggle;
          var remove;

          nameCol.appendChild(h('span', 'admin-row-title', storage.remark || ('存储 #' + storage.id)));
          nameCol.appendChild(h('span', 'admin-row-sub', 'ID ' + storage.id));
          driverCol.appendChild(h('span', '', window.OSC_DRIVER ? window.OSC_DRIVER(storage.driver) : storage.driver));
        driverCol.lastChild.title = storage.driver;
          mountCol.appendChild(h('span', '', storage.mount_path));
          mountCol.appendChild(h('span', 'admin-row-sub', '缓存 ' + storage.cache_expiration + ' 分钟'));
          statusCol.appendChild(badge(storage.disabled ? '已禁用' : '启用中', storage.disabled ? 'badge-warn' : 'badge-ok'));
          enabledCol.appendChild(badge(storage.disabled ? '否' : '是', storage.disabled ? '' : 'badge-ok'));

          edit = button('编辑', 'btn-ghost', function () {
            api('GET', '/api/admin/storage/get?id=' + storage.id, null, function (result) {
              if (!result.ok) {
                window.OSC.showError(result.message);
                return;
              }
              openStorageForm(result.data, false);
            });
          });
          copy = button('复制', 'btn-ghost', function () {
            api('GET', '/api/admin/storage/get?id=' + storage.id, null, function (result) {
              var clone;
              if (!result.ok) {
                window.OSC.showError(result.message);
                return;
              }
              clone = result.data;
              delete clone.id;
              delete clone.modified;
              clone.mount_path = storage.mount_path + '_copy';
              clone.remark = (storage.remark || storage.driver) + '（副本）';
              clone.disabled = true;
              clone.status = 'disabled';
              openStorageForm(clone, false);
            });
          });
          toggle = button(storage.disabled ? '启用' : '禁用', storage.disabled ? 'btn-primary' : 'btn-ghost', function () {
            if (!storage.disabled) {
              window.OSC.confirmAction('禁用存储', '禁用“' + (storage.remark || storage.mount_path) + '”后，该挂载点将不可访问。继续吗？', function (modal) {
                toggleStorage(storage, modal);
              }, true);
            } else {
              toggleStorage(storage, null);
            }
          });
          remove = button('删除', 'btn-danger-ghost', function () {
            window.OSC.confirmAction('删除存储', '确定删除“' + (storage.remark || storage.mount_path) + '”吗？该操作不可撤销。', function (modal) {
              modal.setBusy(true, '删除中…');
              api('POST', '/api/admin/storage/delete?id=' + storage.id, null, function (result) {
                modal.setBusy(false, '确认删除');
                if (!result.ok) {
                  modal.setError(result.message);
                  return;
                }
                window.OSC.closeModal();
                window.OSC.toast('存储已删除');
                renderStorage(window.OSC.byId('admin-content'));
              });
            }, true);
          });

          actionCol.appendChild(edit);
          actionCol.appendChild(copy);
          actionCol.appendChild(toggle);
          actionCol.appendChild(remove);
          row.appendChild(nameCol);
          row.appendChild(driverCol);
          row.appendChild(mountCol);
          row.appendChild(statusCol);
          row.appendChild(enabledCol);
          row.appendChild(actionCol);
          list.appendChild(row);
        })(storageList[i]);
      }
      body.appendChild(list);
    });
  }

  function toggleStorage(storage, modal) {
    var action = storage.disabled ? 'enable' : 'disable';
    var busy = modal;
    if (busy) {
      busy.setBusy(true, '处理中…');
    }
    api('POST', '/api/admin/storage/' + action + '?id=' + storage.id, null, function (result) {
      if (busy) {
        busy.setBusy(false, '确认');
      }
      if (!result.ok) {
        if (busy) {
          busy.setError(result.message);
        } else {
          window.OSC.showError(result.message);
        }
        return;
      }
      if (busy) {
        window.OSC.closeModal();
      }
      window.OSC.toast(storage.disabled ? '存储已启用' : '存储已禁用');
      renderStorage(window.OSC.byId('admin-content'));
    });
  }

  function openStorageForm(storage, isCopy) {
    getDriverInfo(storage && storage.driver ? storage.driver : 'Local', function (err, driverInfo) {
      if (err) {
        window.OSC.showError('读取驱动信息失败：' + err);
        return;
      }
      var isEdit = !!(storage && storage.id);
      var base = storage || {};
      var addition = {};
      var fields = [];
      var values = {};
      var i;
      var item;
      var commonNames = {};
      var driverNames = [];
      var driverSelect;

      if (base.addition) {
        try {
          addition = JSON.parse(base.addition);
        } catch (parseError) {
          addition = {};
        }
      }

      driverNames = [];
      for (i in driverCache) {
        if (driverCache.hasOwnProperty(i)) {
          driverNames.push(i);
        }
      }
      driverNames.sort();

      fields.push({
        name: 'driver',
        label: '驱动类型',
        type: 'select',
        options: driverNames.map(function (name) {
          return { value: name, label: window.OSC_DRIVER ? window.OSC_DRIVER(name) : name };
        }),
        value: base.driver || 'Local',
        readonly: isEdit,
        full: true
      });
      fields.push({
        name: 'disabled',
        label: '禁用此存储',
        type: 'bool',
        value: base.disabled === true,
        full: false
      });
      fields.push({
        name: 'cache_expiration',
        label: '缓存时间（分钟）',
        type: 'number',
        value: typeof base.cache_expiration !== 'undefined' ? base.cache_expiration : 0
      });

      for (i = 0; i < driverInfo.common.length; i++) {
        item = driverInfo.common[i];
        commonNames[item.name] = true;
        if (item.name === 'cache_expiration') {
          continue;
        }
        fields.push({
          name: 'c__' + item.name,
          label: storageLabel(item.name),
          type: item.type === 'bool' ? 'bool' : (item.type === 'number' ? 'number' : (item.type === 'text' ? 'text' : (item.type === 'select' ? 'select' : 'string'))),
          options: item.type === 'select' ? storageOptions(item.name, item.options) : null,
          value: typeof base[item.name] !== 'undefined' ? base[item.name] : defaultFieldValue(item),
          help: window.OSC_HELP ? window.OSC_HELP(item.name, item.help) : (item.help || ''),
          labelKey: item.name,
          advanced: storageAdvanced(item.name),
          full: item.type === 'text'
        });
      }
      if (!commonNames.custom_cache_policies) {
        fields.push({
          name: 'c__custom_cache_policies',
          label: '自定义缓存规则',
          type: 'text',
          value: typeof base.custom_cache_policies !== 'undefined' ? base.custom_cache_policies : '',
          full: true
        });
      }

      for (i = 0; i < driverInfo.additional.length; i++) {
        item = driverInfo.additional[i];
        fields.push({
          name: 'a__' + item.name,
          label: storageLabel(item.name),
          type: item.type === 'bool' ? 'bool' : (item.type === 'number' ? 'number' : (item.type === 'text' ? 'text' : (item.type === 'select' ? 'select' : 'string'))),
          options: item.type === 'select' ? storageOptions(item.name, item.options) : null,
          value: typeof addition[item.name] !== 'undefined' ? addition[item.name] : defaultFieldValue(item),
          help: window.OSC_HELP ? window.OSC_HELP(item.name, item.help) : (item.help || ''),
          labelKey: item.name,
          advanced: storageAdvanced(item.name),
          full: item.type === 'text'
        });
      }

      fields.sort(function (a, b) {
        return (a.advanced ? 1 : 0) - (b.advanced ? 1 : 0);
      });
      var form = window.OSC.makeForm(fields, values);
      driverSelect = window.OSC.byId('field_driver');

      if (driverSelect && !isEdit) {
        window.OSC.on(driverSelect, 'change', function () {
          var newDriver = driverSelect.value;
          window.OSC.closeModal();
          window.OSC.toast('已切换驱动，请重新填写该驱动的配置');
          openStorageForm({ driver: newDriver, addition: '{}' }, false);
        });
      }

      window.OSC.openModal({
        title: isEdit ? ('编辑存储 #' + storage.id) : (isCopy ? '复制存储' : '新增存储'),
        body: form.element,
        wide: true,
        confirmText: isEdit ? '保存' : '创建',        onConfirm: function (modal) {
          var result = form.read();
          var payload = {};
          var k;
          var mountPath;
          for (k in base) {
            if (base.hasOwnProperty(k) && k !== 'addition' && k !== 'driver') {
              payload[k] = base[k];
            }
          }
          payload.driver = result.driver;
          payload.disabled = result.disabled === true;
          payload.status = payload.disabled ? 'disabled' : 'work';
          payload.cache_expiration = Number(result.cache_expiration || 0);
          for (i = 0; i < driverInfo.common.length; i++) {
            item = driverInfo.common[i];
            if (item.name === 'cache_expiration') {
              continue;
            }
            payload[item.name] = result['c__' + item.name];
          }
          if (!commonNames.custom_cache_policies) {
            payload.custom_cache_policies = result.c__custom_cache_policies;
          }
          var newAddition = {};
          for (i = 0; i < driverInfo.additional.length; i++) {
            item = driverInfo.additional[i];
            newAddition[item.name] = result['a__' + item.name];
          }
          payload.addition = JSON.stringify(newAddition);
          mountPath = window.OSC.normalizePath(payload.mount_path || '');
          if (!payload.mount_path || !trim(mountPath)) {
            modal.setError('请填写挂载路径。');
            return;
          }
          modal.setBusy(true, isEdit ? '保存中…' : '创建中…');
          api('POST', isEdit ? '/api/admin/storage/update' : '/api/admin/storage/create', payload, function (response) {
            modal.setBusy(false, isEdit ? '保存' : '创建');
            if (!response.ok) {
              modal.setError(response.message);
              return;
            }
            window.OSC.closeModal();
            window.OSC.toast(isEdit ? '存储已保存' : '存储已创建');
            renderStorage(window.OSC.byId('admin-content'));
          });
        }
      });
    });
  }

  /* ===================== 用户 ===================== */

  function renderUsers(container) {
    var body;
    var actions = [
      button('＋ 新增用户', 'btn-primary', function () {
        openUserForm({ role: 0, base_path: '/', permission: 0, disabled: false, allow_ldap: false });
      }),
      button('刷新', 'btn-ghost', function () {
        renderUsers(container);
      })
    ];
    body = pageHead(container, '用户管理', '创建、编辑、禁用和删除 OpenList 用户。', actions);
    loading(body, '正在读取用户列表…');
    api('GET', '/api/admin/user/list', null, function (result) {
      var users;
      var list;
      var head;
      var i;
      if (!result.ok) {
        requestError(body, result);
        return;
      }
      users = (result.data && result.data.content) || [];
      window.OSC.clear(body);
      if (!users.length) {
        body.appendChild(h('div', 'admin-empty', '暂无用户。'));
        return;
      }
      list = h('div', 'admin-list');
      head = h('div', 'admin-list-head');
      head.appendChild(h('div', 'admin-col admin-col-main', window.OSC_T ? window.OSC_T('用户名 / ID') : '用户名 / ID'));
      head.appendChild(h('div', 'admin-col admin-col-mid', window.OSC_T ? window.OSC_T('角色') : '角色'));
      head.appendChild(h('div', 'admin-col admin-col-mid', window.OSC_T ? window.OSC_T('基础路径') : '基础路径'));
      head.appendChild(h('div', 'admin-col admin-col-narrow', window.OSC_T ? window.OSC_T('状态') : '状态'));
      head.appendChild(h('div', 'admin-col admin-col-actions', window.OSC_T ? window.OSC_T('操作') : '操作'));
      list.appendChild(head);

      for (i = 0; i < users.length; i++) {
        (function (user) {
          var row = h('div', 'admin-row');
          var nameCol = h('div', 'admin-col admin-col-main');
          var roleCol = h('div', 'admin-col admin-col-mid');
          var baseCol = h('div', 'admin-col admin-col-mid');
          var statusCol = h('div', 'admin-col admin-col-narrow');
          var actionCol = h('div', 'admin-col admin-col-actions admin-row-actions');
          var edit = button('编辑', 'btn-ghost', function () {
            api('GET', '/api/admin/user/get?id=' + user.id, null, function (res) {
              if (!res.ok) {
                window.OSC.showError(res.message);
                return;
              }
              openUserForm(res.data);
            });
          });
          var remove = button('删除', 'btn-danger-ghost', function () {
            if (window.OSC.getUser() && window.OSC.getUser().id === user.id) {
              window.OSC.toast('不能删除当前登录账号', true);
              return;
            }
            window.OSC.confirmAction('删除用户', '确定删除用户“' + user.username + '”吗？', function (modal) {
              modal.setBusy(true, '删除中…');
              api('POST', '/api/admin/user/delete?id=' + user.id, null, function (res) {
                modal.setBusy(false, '确认删除');
                if (!res.ok) {
                  modal.setError(res.message);
                  return;
                }
                window.OSC.closeModal();
                window.OSC.toast('用户已删除');
                renderUsers(container);
              });
            }, true);
          });
          nameCol.appendChild(h('span', 'admin-row-title', user.username));
          nameCol.appendChild(h('span', 'admin-row-sub', 'ID ' + user.id + ' · 权限位 ' + user.permission));
          roleCol.appendChild(h('span', '', roleLabel(user.role)));
          baseCol.appendChild(h('span', '', user.base_path || '/'));
          statusCol.appendChild(badge(user.disabled ? '已禁用' : '正常', user.disabled ? 'badge-warn' : 'badge-ok'));
          actionCol.appendChild(edit);
          actionCol.appendChild(remove);
          row.appendChild(nameCol);
          row.appendChild(roleCol);
          row.appendChild(baseCol);
          row.appendChild(statusCol);
          row.appendChild(actionCol);
          list.appendChild(row);
        })(users[i]);
      }
      body.appendChild(list);
    });
  }

  function trim(value) {
    return String(value === null || typeof value === 'undefined' ? '' : value).replace(/^\s+|\s+$/g, '');
  }

  function openUserForm(user) {
    var isEdit = !!(user && user.id);
    var values = {
      username: user.username || '',
      password: '',
      base_path: user.base_path || '/',
      role: user.role === 2 ? '2' : (user.role === 1 ? '1' : '0'),
      permission: Number(user.permission || 0),
      disabled: user.disabled === true,
      allow_ldap: user.allow_ldap === true
    };
    var fields = [
      { name: 'username', label: '用户名', type: 'string', value: values.username, full: true },
      { name: 'password', label: isEdit ? '新密码（留空不修改）' : '密码', type: 'password', value: '', full: true },
      { name: 'base_path', label: 'Base Path', type: 'string', value: values.base_path, full: true },
      {
        name: 'role',
        label: '角色',
        type: 'select',
        options: [
          { value: '0', label: '普通用户' },
          { value: '1', label: '访客' },
          { value: '2', label: '管理员' }
        ],
        value: values.role
      },
      { name: 'disabled', label: '禁用账号', type: 'bool', value: values.disabled },
      { name: 'allow_ldap', label: '允许 LDAP 登录', type: 'bool', value: values.allow_ldap },
      { name: 'permission', label: '权限位', type: 'checks', options: permissions, value: values.permission, full: true }
    ];

    window.OSC.formModal(isEdit ? ('编辑用户：' + user.username) : '新增用户', fields, values, function (result, modal) {
      var name = trim(result.username);
      var payload;
      if (!name) {
        modal.setError('用户名不能为空。');
        return;
      }
      if (!isEdit && !result.password) {
        modal.setError('新用户必须设置密码。');
        return;
      }
      payload = {
        username: name,
        password: result.password || '',
        base_path: result.base_path || '/',
        role: Number(result.role),
        permission: Number(result.permission || 0),
        disabled: result.disabled === true,
        allow_ldap: result.allow_ldap === true
      };
      if (isEdit) {
        payload.id = user.id;
        payload.sso_id = user.sso_id || '';
      }
      modal.setBusy(true, '保存中…');
      api('POST', isEdit ? '/api/admin/user/update' : '/api/admin/user/create', payload, function (response) {
        modal.setBusy(false, '保存');
        if (!response.ok) {
          modal.setError(response.message);
          return;
        }
        window.OSC.closeModal();
        window.OSC.toast(isEdit ? '用户已保存' : '用户已创建');
        if (isEdit && window.OSC.getUser() && window.OSC.getUser().id === user.id) {
          window.OSC.loadMe(function () {
            window.OSC.updateAuthUI();
          });
        }
        renderUsers(window.OSC.byId('admin-content'));
      });
    }, { wide: true });
  }

  /* ===================== 任务 ===================== */

  var taskTypes = [
    { key: 'copy', label: '复制' },
    { key: 'upload', label: '上传' },
    { key: 'offline_download', label: '离线下载' },
    { key: 'move', label: '移动' },
    { key: 'decompress', label: '解压' }
  ];

  function taskStateLabel(task) {
    var state = Number(task.state);
    if (state === 0) {
      return '排队中';
    }
    if (state === 1) {
      return '进行中';
    }
    if (state === 2) {
      return '已完成';
    }
    if (state === 3) {
      return '失败';
    }
    if (state === 4) {
      return '已取消';
    }
    if (state === 5) {
      return '已取消';
    }
    if (state === 6) {
      return '重试中';
    }
    return task.status || ('状态 ' + task.state);
  }

  function renderTasks(container) {
    var actions = [
      button('刷新', 'btn-ghost', function () {
        loadTasks(currentBody());
      }),
      button('清除已完成', 'btn-danger-ghost', function () {
        window.OSC.confirmAction('清除已完成任务', '将清除“' + taskLabel(taskType) + '”的已完成任务记录。继续吗？', function (modal) {
          modal.setBusy(true, '清除中…');
          api('POST', '/api/task/' + taskType + '/clear_done', null, function (result) {
            modal.setBusy(false, '确认');
            if (!result.ok) {
              modal.setError(result.message);
              return;
            }
            window.OSC.closeModal();
            window.OSC.toast('已完成任务已清除');
            loadTasks(currentBody());
          });
        }, true);
      }),
      button('清除成功', 'btn-ghost', function () {
        api('POST', '/api/task/' + taskType + '/clear_succeeded', null, function (result) {
          if (!result.ok) {
            window.OSC.showError(result.message);
            return;
          }
          window.OSC.toast('成功任务已清除');
          loadTasks(currentBody());
        });
      })
    ];
    var body = pageHead(container, '任务管理', '查看复制、上传、离线下载、移动和解压任务。', actions);
    var tabs = h('div', 'admin-tabs');
    for (var i = 0; i < taskTypes.length; i++) {
      (function (item) {
        var tab = h('button', 'admin-tab' + (item.key === taskType ? ' active' : ''), item.label);
        tab.type = 'button';
        window.OSC.on(tab, 'click', function () {
          taskType = item.key;
          renderTasks(container);
        });
        tabs.appendChild(tab);
      })(taskTypes[i]);
    }
    container.insertBefore(tabs, body);
    taskBody = body;
    loadTasks(body);
  }

  function currentBody() {
    return taskBody || window.OSC.byId('admin-content');
  }

  function taskLabel(type) {
    for (var i = 0; i < taskTypes.length; i++) {
      if (taskTypes[i].key === type) {
        return taskTypes[i].label;
      }
    }
    return type;
  }

  function loadTasks(body) {
    var state = { undone: null, done: null };
    loading(body, '正在读取任务…');
    var finish = function () {
      if (!state.undone || !state.done) {
        return;
      }
      renderTaskLists(body, state.undone, state.done);
    };
    api('GET', '/api/task/' + taskType + '/undone', null, function (result) {
      state.undone = result;
      finish();
    });
    api('GET', '/api/task/' + taskType + '/done', null, function (result) {
      state.done = result;
      finish();
    });
  }

  function renderTaskLists(body, undoneRes, doneRes) {
    var wrap = h('div');
    window.OSC.clear(body);
    if (!undoneRes.ok && !doneRes.ok) {
      body.appendChild(h('div', 'admin-note', '任务接口不可用：' + undoneRes.message));
      return;
    }
    renderTaskSection(wrap, '未完成', undoneRes.ok ? (undoneRes.data || []) : [], false);
    renderTaskSection(wrap, '已完成', doneRes.ok ? (doneRes.data || []) : [], true);
    body.appendChild(wrap);
  }

  function renderTaskSection(parent, title, tasks, done) {
    var section = h('div');
    var head = h('div', 'admin-head');
    head.appendChild(h('h2', 'admin-title', title + '（' + tasks.length + '）'));
    section.appendChild(head);
    if (!tasks.length) {
      section.appendChild(h('div', 'admin-empty', '暂无任务。'));
      parent.appendChild(section);
      return;
    }
    var list = h('div', 'admin-list');
    for (var i = 0; i < tasks.length; i++) {
      (function (task) {
        var row = h('div', 'admin-row');
        var main = h('div', 'admin-col admin-col-main');
        var stateCol = h('div', 'admin-col admin-col-mid');
        var progressCol = h('div', 'admin-col admin-col-narrow');
        var actionCol = h('div', 'admin-col admin-col-actions admin-row-actions');
        var action;
        main.appendChild(h('span', 'admin-row-title', task.name || task.id));
        main.appendChild(h('span', 'admin-row-sub', '创建者 ' + (task.creator || '-') + ' · ' + task.id));
        stateCol.appendChild(badge(taskStateLabel(task), Number(task.state) === 3 ? 'badge-danger' : (Number(task.state) === 2 ? 'badge-ok' : 'badge-warn')));
        progressCol.appendChild(h('span', '', (task.progress || 0) + '%'));
        action = button(done ? '删除' : '取消', done ? 'btn-danger-ghost' : 'btn-ghost', function () {
          var operation = done ? 'delete' : 'cancel';
          window.OSC.confirmAction(done ? '删除任务' : '取消任务', '确定' + (done ? '删除' : '取消') + '任务“' + (task.name || task.id) + '”吗？', function (modal) {
            modal.setBusy(true, '处理中…');
            api('POST', '/api/task/' + taskType + '/' + operation + '?tid=' + encodeURIComponent(task.id), null, function (result) {
              modal.setBusy(false, done ? '删除' : '取消');
              if (!result.ok) {
                modal.setError(result.message);
                return;
              }
              window.OSC.closeModal();
              window.OSC.toast('操作成功');
              loadTasks(currentBody());
            });
          }, !done);
        });
        actionCol.appendChild(action);
        row.appendChild(main);
        row.appendChild(stateCol);
        row.appendChild(progressCol);
        row.appendChild(actionCol);
        list.appendChild(row);
      })(tasks[i]);
    }
    section.appendChild(list);
    parent.appendChild(section);
  }

  /* ===================== 设置 ===================== */

  function renderSettings(container) {
    var actions = [
      button('刷新', 'btn-ghost', function () {
        settingsCache = null;
        renderSettings(container);
      })
    ];
    var body = pageHead(container, '站点设置', '读取后端全部设置分组，保存后立即刷新前台站点信息。', actions);
    loading(body, '正在读取设置…');
    if (settingsCache) {
      drawSettings(body, settingsCache);
      return;
    }
    api('GET', '/api/admin/setting/list', null, function (result) {
      if (!result.ok) {
        requestError(body, result);
        return;
      }
      settingsCache = result.data || [];
      drawSettings(body, settingsCache);
    });
  }

  function drawSettings(body, settings) {
    var groups = [];
    var seen = {};
    var i;
    var currentItems = [];
    var tabs;
    var form;
    var fields = [];
    var values = {};
    var saveButton;

    for (i = 0; i < settings.length; i++) {
      if (!seen[settings[i].group]) {
        seen[settings[i].group] = true;
        groups.push(Number(settings[i].group));
      }
    }
    groups.sort(function (a, b) { return a - b; });
    if (seen[settingsGroup] !== true && groups.length) {
      settingsGroup = groups[0];
    }

    window.OSC.clear(body);
    tabs = h('div', 'admin-tabs');
    for (i = 0; i < groups.length; i++) {
      (function (group) {
        var tab = h('button', 'admin-tab' + (Number(settingsGroup) === group ? ' active' : ''), settingGroupLabels[group] || ('分组 ' + group));
        tab.type = 'button';
        window.OSC.on(tab, 'click', function () {
          settingsGroup = group;
          drawSettings(body, settings);
        });
        tabs.appendChild(tab);
      })(groups[i]);
    }
    body.appendChild(tabs);

    for (i = 0; i < settings.length; i++) {
      if (Number(settings[i].group) === Number(settingsGroup)) {
        currentItems.push(settings[i]);
      }
    }
    currentItems.sort(function (a, b) {
      return Number(a.index || 0) - Number(b.index || 0);
    });

    for (i = 0; i < currentItems.length; i++) {
      (function (item) {
        var type = item.type || 'string';
        var label = (window.OSC_LANG && window.OSC_LANG() === 'en' && window.OSC_LABEL) ? window.OSC_LABEL(item.key) : (settingLabels[item.key] || (window.OSC_LABEL ? window.OSC_LABEL(item.key) : item.key));
        var fieldHelp = window.OSC_HELP ? window.OSC_HELP(item.key, item.help) : (item.help || '');
        if (item.key === 'logo') fieldHelp = '站点左上角图标的图片地址';
        if (item.key === 'favicon') fieldHelp = '浏览器标签页图标地址，建议 32×32 的 .ico 或 .png';
        var fieldType = type === 'text' ? 'text' : (type === 'bool' ? 'bool' : (type === 'number' ? 'number' : (type === 'select' ? 'select' : 'string')));
        var options = type === 'select' ? settingOptions(item) : null;
        fields.push({
          name: item.key,
          label: label,
          type: fieldType,
          options: options,
          value: item.value,
          help: fieldHelp,
          full: type === 'text',
          readonly: Number(item.flag) === 2
        });
        values[item.key] = item.value;
      })(currentItems[i]);
    }

    if (Number(settingsGroup) === 1) {
      var customContent = window.__OSC_CUSTOM_CONTENT__ || {};
      fields.push({
        name: '__osc_custom_header',
        label: '自定义页头内容',
        type: 'text',
        value: customContent.header || '',
        help: '支持 HTML 片段；脚本、iframe、on* 属性会被过滤。',
        full: true
      });
      fields.push({
        name: '__osc_custom_footer',
        label: '自定义页脚内容',
        type: 'text',
        value: customContent.footer || '',
        help: '显示在版权行上方，支持 HTML 片段；空则不渲染。',
        full: true
      });
    }

    if (!fields.length) {
      body.appendChild(h('div', 'admin-empty', '该分组暂无设置项。'));
      return;
    }

    form = window.OSC.makeForm(fields, values);
    body.appendChild(form.element);

    var actions = h('div', 'admin-toolbar');
    actions.style.marginTop = '16px';
    saveButton = button('保存当前分组', 'btn-primary', function () {
      var result = form.read();
      var j;
      saveButton.disabled = true;
      for (j = 0; j < settings.length; j++) {
        if (result.hasOwnProperty(settings[j].key)) {
          if (typeof result[settings[j].key] === 'boolean') {
            settings[j].value = result[settings[j].key] ? 'true' : 'false';
          } else {
            settings[j].value = String(result[settings[j].key]);
          }
        }
      }
      api('POST', '/api/admin/setting/save', settings, function (response) {
        saveButton.disabled = false;
        if (!response.ok) {
          window.OSC.showError(response.message);
          return;
        }
        window.OSC.toast('设置已保存');
        var customResult = form.read();
        window.OSC.api('POST', '/api/site-custom-content', {
          header: String(customResult.__osc_custom_header || ''),
          footer: String(customResult.__osc_custom_footer || '')
        }, function (customResponse) {
          if (!customResponse.ok) {
            window.OSC.showError(customResponse.message || '自定义内容保存失败');
            return;
          }
          window.OSC.applyCustomSiteContent();
        });
        window.OSC.reloadSettings();
        drawSettings(body, settings);
      });
    });
    var resetButton = button('恢复本组默认', 'btn-ghost', function () {
      window.OSC.confirmAction('恢复默认设置', '将把“' + (settingGroupLabels[settingsGroup] || settingsGroup) + '”分组恢复为默认值。继续吗？', function (modal) {
        modal.setBusy(true, '恢复中…');
        api('POST', '/api/admin/setting/default?group=' + settingsGroup, null, function (response) {
          modal.setBusy(false, '确认');
          if (!response.ok) {
            modal.setError(response.message);
            return;
          }
          window.OSC.closeModal();
          window.OSC.toast('已恢复默认设置');
          settingsCache = null;
          window.OSC.reloadSettings();
          renderSettings(window.OSC.byId('admin-content'));
        });
      }, true);
    });
    actions.appendChild(saveButton);
    actions.appendChild(resetButton);
    body.appendChild(actions);
  }

  /* ===================== 分享 ===================== */

  function renderShares(container) {
    var actions = [
      button('＋ 新建分享', 'btn-primary', function () {
        openShareForm(null);
      }),
      button('刷新', 'btn-ghost', function () {
        renderShares(container);
      })
    ];
    var body = pageHead(container, '分享管理', '创建、编辑、启停和删除分享链接。', actions);
    loading(body, '正在读取分享列表…');
    api('GET', '/api/share/list', null, function (result) {
      var shares;
      var list;
      var head;
      var i;
      if (!result.ok) {
        requestError(body, result);
        return;
      }
      shares = (result.data && result.data.content) || [];
      window.OSC.clear(body);
      if (!shares.length) {
        body.appendChild(h('div', 'admin-empty', '暂无分享。'));
        return;
      }
      list = h('div', 'admin-list');
      head = h('div', 'admin-list-head');
      head.appendChild(h('div', 'admin-col admin-col-main', '分享 ID / 文件'));
      head.appendChild(h('div', 'admin-col admin-col-mid', '创建者'));
      head.appendChild(h('div', 'admin-col admin-col-narrow', '访问'));
      head.appendChild(h('div', 'admin-col admin-col-narrow', '状态'));
      head.appendChild(h('div', 'admin-col admin-col-actions', '操作'));
      list.appendChild(head);
      for (i = 0; i < shares.length; i++) {
        (function (share) {
          var row = h('div', 'admin-row');
          var main = h('div', 'admin-col admin-col-main');
          var creator = h('div', 'admin-col admin-col-mid');
          var accessed = h('div', 'admin-col admin-col-narrow');
          var status = h('div', 'admin-col admin-col-narrow');
          var actionCol = h('div', 'admin-col admin-col-actions admin-row-actions');
          var copy = button('复制链接', 'btn-ghost', function () {
            window.OSC.copyText(window.OSC.buildShareLink(share.id));
          });
          var edit = button('编辑', 'btn-ghost', function () {
            openShareForm(share);
          });
          var toggle = button(share.disabled ? '启用' : '禁用', 'btn-ghost', function () {
            api('POST', '/api/share/' + (share.disabled ? 'enable' : 'disable') + '?id=' + encodeURIComponent(share.id), null, function (res) {
              if (!res.ok) {
                window.OSC.showError(res.message);
                return;
              }
              window.OSC.toast(share.disabled ? '分享已启用' : '分享已禁用');
              renderShares(container);
            });
          });
          var remove = button('删除', 'btn-danger-ghost', function () {
            window.OSC.confirmAction('删除分享', '确定删除分享“' + share.id + '”吗？', function (modal) {
              modal.setBusy(true, '删除中…');
              api('POST', '/api/share/delete?id=' + encodeURIComponent(share.id), null, function (res) {
                modal.setBusy(false, '确认删除');
                if (!res.ok) {
                  modal.setError(res.message);
                  return;
                }
                window.OSC.closeModal();
                window.OSC.toast('分享已删除');
                renderShares(container);
              });
            }, true);
          });
          main.appendChild(h('span', 'admin-row-title', share.id));
          main.appendChild(h('span', 'admin-row-sub', (share.files || []).join('，')));
          creator.appendChild(h('span', '', share.creator || '-'));
          accessed.appendChild(h('span', '', String(share.accessed || 0) + ' / ' + String(share.max_accessed || '∞')));
          status.appendChild(badge(share.disabled ? '已禁用' : '正常', share.disabled ? 'badge-warn' : 'badge-ok'));
          actionCol.appendChild(copy);
          actionCol.appendChild(edit);
          actionCol.appendChild(toggle);
          actionCol.appendChild(remove);
          row.appendChild(main);
          row.appendChild(creator);
          row.appendChild(accessed);
          row.appendChild(status);
          row.appendChild(actionCol);
          list.appendChild(row);
        })(shares[i]);
      }
      body.appendChild(list);
    });
  }

  function openShareForm(share) {
    var isEdit = !!(share && share.id);
    var fields = [
      { name: 'id', label: '分享 ID（可空）', type: 'string', value: share ? share.id : '', readonly: isEdit, full: true },
      { name: 'files', label: '分享路径（每行一个）', type: 'text', value: share ? (share.files || []).join('\n') : '', full: true },
      { name: 'pwd', label: '访问密码', type: 'string', value: share ? share.pwd : '' },
      { name: 'expires', label: '过期时间（ISO 或本地时间，可空）', type: 'string', value: share && share.expires ? share.expires : '' },
      { name: 'max_accessed', label: '最大访问次数（0 不限）', type: 'number', value: share ? share.max_accessed : 0 },
      {
        name: 'order_by',
        label: '排序字段',
        type: 'select',
        options: [{ value: '', label: '默认' }, { value: 'name', label: '名称' }, { value: 'size', label: '大小' }, { value: 'modified', label: '修改时间' }],
        value: share ? share.order_by : ''
      },
      {
        name: 'order_direction',
        label: '排序方向',
        type: 'select',
        options: [{ value: '', label: '默认' }, { value: 'asc', label: '升序' }, { value: 'desc', label: '降序' }],
        value: share ? share.order_direction : ''
      },
      {
        name: 'extract_folder',
        label: '文件夹展开',
        type: 'select',
        options: [{ value: '', label: '默认' }, { value: 'front', label: '前置' }, { value: 'back', label: '后置' }],
        value: share ? share.extract_folder : ''
      },
      { name: 'remark', label: '备注', type: 'string', value: share ? share.remark : '', full: true },
      { name: 'readme', label: '分享公告', type: 'text', value: share ? share.readme : '', full: true },
      { name: 'header', label: '分享 Header', type: 'text', value: share ? share.header : '', full: true },
      { name: 'disabled', label: '禁用分享', type: 'bool', value: share ? share.disabled === true : false }
    ];
    window.OSC.formModal(isEdit ? ('编辑分享：' + share.id) : '新建分享', fields, null, function (result, modal) {
      var files = [];
      var lines = String(result.files || '').split('\n');
      var i;
      var payload;
      var date;
      for (i = 0; i < lines.length; i++) {
        if (trim(lines[i])) {
          files.push(window.OSC.normalizePath(trim(lines[i])));
        }
      }
      if (!files.length) {
        modal.setError('至少需要一个分享路径。');
        return;
      }
      payload = {
        id: trim(result.id) || undefined,
        files: files,
        pwd: result.pwd || '',
        expires: null,
        max_accessed: Number(result.max_accessed || 0),
        order_by: result.order_by || '',
        order_direction: result.order_direction || '',
        extract_folder: result.extract_folder || '',
        remark: result.remark || '',
        readme: result.readme || '',
        header: result.header || '',
        disabled: result.disabled === true
      };
      if (trim(result.expires)) {
        date = new Date(trim(result.expires));
        payload.expires = isNaN(date.getTime()) ? trim(result.expires) : date.toISOString();
      }
      if (isEdit) {
        payload.id = share.id;
      }
      modal.setBusy(true, '保存中…');
      api('POST', isEdit ? '/api/share/update' : '/api/share/create', payload, function (response) {
        modal.setBusy(false, '保存');
        if (!response.ok) {
          modal.setError(response.message);
          return;
        }
        window.OSC.closeModal();
        window.OSC.toast(isEdit ? '分享已保存' : '分享已创建');
        renderShares(window.OSC.byId('admin-content'));
      });
    }, { wide: true });
  }

  /* ===================== 元信息 ===================== */

  function renderMetas(container) {
    var actions = [
      button('＋ 新增元信息', 'btn-primary', function () {
        openMetaForm(null);
      }),
      button('刷新', 'btn-ghost', function () {
        renderMetas(container);
      })
    ];
    var body = pageHead(container, '元信息', '为目录设置密码、隐藏、写权限和公告。', actions);
    loading(body, '正在读取元信息…');
    api('GET', '/api/admin/meta/list', null, function (result) {
      var metas;
      var list;
      var i;
      if (!result.ok) {
        requestError(body, result);
        return;
      }
      metas = (result.data && result.data.content) || (isArray(result.data) ? result.data : []);
      window.OSC.clear(body);
      if (!metas.length) {
        body.appendChild(h('div', 'admin-empty', '暂无元信息。'));
        return;
      }
      list = h('div', 'admin-list');
      for (i = 0; i < metas.length; i++) {
        (function (meta) {
          var row = h('div', 'admin-row');
          var main = h('div', 'admin-col admin-col-main');
          var flags = h('div', 'admin-col admin-col-mid');
          var actionsCol = h('div', 'admin-col admin-col-actions admin-row-actions');
          var edit = button('编辑', 'btn-ghost', function () {
            openMetaForm(meta);
          });
          var remove = button('删除', 'btn-danger-ghost', function () {
            window.OSC.confirmAction('删除元信息', '确定删除“' + meta.path + '”的元信息吗？', function (modal) {
              modal.setBusy(true, '删除中…');
              api('POST', '/api/admin/meta/delete?id=' + meta.id, null, function (res) {
                modal.setBusy(false, '确认删除');
                if (!res.ok) {
                  modal.setError(res.message);
                  return;
                }
                window.OSC.closeModal();
                window.OSC.toast('元信息已删除');
                renderMetas(container);
              });
            }, true);
          });
          main.appendChild(h('span', 'admin-row-title', meta.path));
          main.appendChild(h('span', 'admin-row-sub', 'ID ' + meta.id + (meta.password ? ' · 已设密码' : '') + (meta.readme ? ' · 有公告' : '')));
          flags.appendChild(badge(meta.write ? '可写' : '只读', meta.write ? 'badge-ok' : ''));
          actionsCol.appendChild(edit);
          actionsCol.appendChild(remove);
          row.appendChild(main);
          row.appendChild(flags);
          row.appendChild(actionsCol);
          list.appendChild(row);
        })(metas[i]);
      }
      body.appendChild(list);
    });
  }

  function isArray(value) {
    return Object.prototype.toString.call(value) === '[object Array]';
  }

  function openMetaForm(meta) {
    var isEdit = !!(meta && meta.id);
    var values = meta || {};
    var fields = [
      { name: 'path', label: '路径', type: 'string', value: values.path || '', full: true },
      { name: 'password', label: '目录密码（可空）', type: 'string', value: values.password || '' },
      { name: 'write', label: '允许写入', type: 'bool', value: values.write === true },
      { name: 'hide', label: '隐藏规则', type: 'string', value: values.hide || '', full: true },
      { name: 'readme', label: 'README / 公告', type: 'text', value: values.readme || '', full: true },
      { name: 'header', label: window.OSC_T ? window.OSC_T('页头') : '页头', type: 'text', value: values.header || '', full: true },
      { name: 'read_users', label: '只读用户 ID（逗号分隔）', type: 'string', value: (values.read_users || []).join(',') },
      { name: 'write_users', label: '可写用户 ID（逗号分隔）', type: 'string', value: (values.write_users || []).join(',') },
      { name: 'read_users_sub', label: '只读权限应用到子目录', type: 'bool', value: values.read_users_sub === true },
      { name: 'write_users_sub', label: '可写权限应用到子目录', type: 'bool', value: values.write_users_sub === true },
      { name: 'p_sub', label: '密码应用到子目录', type: 'bool', value: values.p_sub === true },
      { name: 'w_sub', label: '写入应用到子目录', type: 'bool', value: values.w_sub === true },
      { name: 'h_sub', label: '隐藏应用到子目录', type: 'bool', value: values.h_sub === true },
      { name: 'r_sub', label: '公告应用到子目录', type: 'bool', value: values.r_sub === true },
      { name: 'header_sub', label: window.OSC_T ? window.OSC_T('页头应用到子目录') : '页头应用到子目录', type: 'bool', value: values.header_sub === true }
    ];
    window.OSC.formModal(isEdit ? '编辑元信息' : '新增元信息', fields, null, function (result, modal) {
      var payload;
      if (!trim(result.path)) {
        modal.setError('路径不能为空。');
        return;
      }
      payload = {
        path: window.OSC.normalizePath(result.path),
        password: result.password || '',
        write: result.write === true,
        hide: result.hide || '',
        readme: result.readme || '',
        header: result.header || '',
        read_users: parseIds(result.read_users),
        write_users: parseIds(result.write_users),
        read_users_sub: result.read_users_sub === true,
        write_users_sub: result.write_users_sub === true,
        p_sub: result.p_sub === true,
        w_sub: result.w_sub === true,
        h_sub: result.h_sub === true,
        r_sub: result.r_sub === true,
        header_sub: result.header_sub === true
      };
      if (isEdit) {
        payload.id = meta.id;
      }
      modal.setBusy(true, '保存中…');
      api('POST', isEdit ? '/api/admin/meta/update' : '/api/admin/meta/create', payload, function (response) {
        modal.setBusy(false, '保存');
        if (!response.ok) {
          modal.setError(response.message);
          return;
        }
        window.OSC.closeModal();
        window.OSC.toast('元信息已保存');
        renderMetas(window.OSC.byId('admin-content'));
      });
    }, { wide: true });
  }

  function parseIds(text) {
    var parts = String(text || '').split(',');
    var ids = [];
    for (var i = 0; i < parts.length; i++) {
      if (trim(parts[i])) {
        ids.push(Number(trim(parts[i])));
      }
    }
    return ids;
  }

  /* ===================== 索引 ===================== */

  function renderIndexes(container) {
    var actions = [
      button('刷新进度', 'btn-ghost', function () {
        renderIndexes(container);
      })
    ];
    var body = pageHead(container, '索引管理', '构建、更新、停止和清理搜索索引，并查看扫描进度。', actions);
    var grid = h('div', 'admin-grid');
    var indexCard = h('div', 'admin-grid-item');
    var scanCard = h('div', 'admin-grid-item');
    indexCard.appendChild(h('div', 'admin-note', '正在读取索引进度…'));
    scanCard.appendChild(h('div', 'admin-note', '正在读取扫描进度…'));
    grid.appendChild(indexCard);
    grid.appendChild(scanCard);
    body.appendChild(grid);

    api('GET', '/api/admin/index/progress', null, function (result) {
      var data = result.ok ? (result.data || {}) : null;
      window.OSC.clear(indexCard);
      indexCard.appendChild(h('h2', 'admin-title', '搜索索引'));
      indexCard.appendChild(h('p', 'admin-desc', result.ok ? ('状态：' + (data.is_done ? '空闲' : '构建中') + ' · 对象数：' + (data.obj_count || 0) + (!data.obj_count ? '。尚未建立索引，请点下方“构建索引”开始构建。' : '')) : ('不可用：' + result.message)));
      var actionsBox = h('div', 'admin-toolbar');
      actionsBox.style.marginTop = '12px';
      actionsBox.appendChild(button('构建索引', 'btn-primary', function () {
        window.OSC.confirmAction('构建索引', '将重新构建全部搜索索引，可能耗时较长。继续吗？', function (modal) {
          modal.setBusy(true, '启动中…');
          api('POST', '/api/admin/index/build', { paths: ['/'], max_depth: -1 }, function (res) {
            modal.setBusy(false, '确认');
            if (!res.ok) {
              modal.setError(res.message);
              return;
            }
            window.OSC.closeModal();
            window.OSC.toast('索引构建已启动');
            renderIndexes(container);
          });
        });
      }));
      actionsBox.appendChild(button('更新索引', 'btn-ghost', function () {
        openIndexUpdateForm();
      }));
      actionsBox.appendChild(button('停止', 'btn-ghost', function () {
        api('POST', '/api/admin/index/stop', null, function (res) {
          if (!res.ok) {
            window.OSC.showError(res.message);
            return;
          }
          window.OSC.toast('已请求停止');
          renderIndexes(container);
        });
      }));
      actionsBox.appendChild(button('清空', 'btn-danger-ghost', function () {
        window.OSC.confirmAction('清空索引', '确定清空全部搜索索引吗？', function (modal) {
          modal.setBusy(true, '清空中…');
          api('POST', '/api/admin/index/clear', null, function (res) {
            modal.setBusy(false, '确认');
            if (!res.ok) {
              modal.setError(res.message);
              return;
            }
            window.OSC.closeModal();
            window.OSC.toast('索引已清空');
            renderIndexes(container);
          });
        }, true);
      }));
      indexCard.appendChild(actionsBox);
    });

    api('GET', '/api/admin/scan/progress', null, function (result) {
      var data = result.ok ? (result.data || {}) : null;
      window.OSC.clear(scanCard);
      scanCard.appendChild(h('h2', 'admin-title', '手动扫描'));
      scanCard.appendChild(h('p', 'admin-desc', result.ok ? ('状态：' + (data.is_done ? '空闲' : '扫描中') + ' · 对象数：' + (data.obj_count || 0)) : ('不可用：' + result.message)));
      var actionsBox = h('div', 'admin-toolbar');
      actionsBox.style.marginTop = '12px';
      actionsBox.appendChild(button('开始扫描', 'btn-primary', function () {
        openScanForm();
      }));
      actionsBox.appendChild(button('停止扫描', 'btn-ghost', function () {
        api('POST', '/api/admin/scan/stop', null, function (res) {
          if (!res.ok) {
            window.OSC.showError(res.message);
            return;
          }
          window.OSC.toast('已请求停止扫描');
          renderIndexes(container);
        });
      }));
      scanCard.appendChild(actionsBox);
    });
  }

  function openIndexUpdateForm() {
    window.OSC.formModal('更新索引', [
      { name: 'paths', label: '路径（每行一个，留空表示全部）', type: 'text', full: true },
      { name: 'max_depth', label: '最大深度', type: 'number', value: 20 }
    ], null, function (values, modal) {
      var paths = [];
      var lines = String(values.paths || '').split('\n');
      for (var i = 0; i < lines.length; i++) {
        if (trim(lines[i])) {
          paths.push(trim(lines[i]));
        }
      }
      if (!paths.length) {
        paths.push('/');
      }
      modal.setBusy(true, '提交中…');
      api('POST', '/api/admin/index/update', { paths: paths, max_depth: Number(values.max_depth || -1) }, function (res) {
        modal.setBusy(false, '提交');
        if (!res.ok) {
          modal.setError(res.message);
          return;
        }
        window.OSC.closeModal();
        window.OSC.toast('索引更新已启动');
        renderIndexes(window.OSC.byId('admin-content'));
      });
    }, { wide: true });
  }

  function openScanForm() {
    window.OSC.formModal('开始扫描', [
      { name: 'path', label: '扫描路径', type: 'string', value: '/', full: true },
      { name: 'limit', label: '限速（0 表示不限）', type: 'number', value: 0 }
    ], null, function (values, modal) {
      modal.setBusy(true, '启动中…');
      api('POST', '/api/admin/scan/start', { path: values.path || '/', limit: Number(values.limit || 0) }, function (res) {
        modal.setBusy(false, '启动');
        if (!res.ok) {
          modal.setError(res.message);
          return;
        }
        window.OSC.closeModal();
        window.OSC.toast('扫描已启动');
        renderIndexes(window.OSC.byId('admin-content'));
      });
    });
  }

  /* ===================== 驱动 ===================== */

  function renderDrivers(container) {
    var body = pageHead(container, '驱动列表', 'OpenList 已注册的存储驱动和动态配置字段（只读）。', [
      button('刷新', 'btn-ghost', function () {
        driverCache = null;
        renderDrivers(container);
      })
    ]);
    loading(body, '正在读取驱动列表…');
    getDrivers(function (err, drivers) {
      var names;
      var i;
      if (err) {
        errorBox(body, '加载失败：' + err);
        return;
      }
      window.OSC.clear(body);
      names = [];
      for (i in drivers) {
        if (drivers.hasOwnProperty(i)) {
          names.push(i);
        }
      }
      names.sort();
      body.appendChild(h('p', 'admin-note', '共 ' + names.length + ' 个驱动。新增/编辑存储时会按驱动动态渲染配置字段。'));
      var list = h('div', 'admin-list');
      for (i = 0; i < names.length; i++) {
        (function (name) {
          var info = drivers[name] || {};
          var row = h('div', 'admin-row');
          var main = h('div', 'admin-col admin-col-main');
          var fields = h('div', 'admin-col admin-col-main');
          main.appendChild(h('span', 'admin-row-title', window.OSC_DRIVER ? window.OSC_DRIVER(name) : name));
          main.lastChild.title = name;
          main.appendChild(h('span', 'admin-row-sub', '通用字段 ' + (info.common || []).length + ' · 驱动字段 ' + (info.additional || []).length));
          fields.appendChild(h('span', 'admin-row-sub', window.OSC_LABEL ? (info.additional || []).map(function (item) { return window.OSC_LABEL(item.name); }).join(', ') : (info.additional || []).map(function (item) { return item.name; }).join(', ')));
          row.appendChild(main);
          row.appendChild(fields);
          list.appendChild(row);
        })(names[i]);
      }
      body.appendChild(list);
    });
  }

  /* ===================== 个人资料 ===================== */

  function renderProfile(container) {
    var user = window.OSC.getUser() || {};
    var body = pageHead(container, '个人资料', '修改当前账号的用户名和密码，查看权限与两步验证状态。', []);
    var info = h('div', 'admin-note');
    info.appendChild(h('strong', '', user.username + ' · ' + roleLabel(user.role)));
    info.appendChild(h('span', '', '　Base Path：' + (user.base_path || '/') + '　权限位：' + (user.permission || 0) + '　2FA：' + (user.otp ? '已开启' : '未开启')));
    body.appendChild(info);

    var fields = [
      { name: 'username', label: '用户名', type: 'string', value: user.username || '', full: true },
      { name: 'password', label: '新密码（留空不修改）', type: 'password', value: '' },
      { name: 'confirm', label: '确认新密码', type: 'password', value: '' }
    ];
    var form = window.OSC.makeForm(fields, { username: user.username || '', password: '', confirm: '' });
    body.appendChild(form.element);
    var actions = h('div', 'admin-toolbar');
    actions.style.marginTop = '12px';
    actions.appendChild(button('保存资料', 'btn-primary', function () {
      var result = form.read();
      if (!trim(result.username)) {
        window.OSC.showError('用户名不能为空。');
        return;
      }
      if (result.password && result.password !== result.confirm) {
        window.OSC.showError('两次输入的新密码不一致。');
        return;
      }
      api('POST', '/api/me/update', {
        username: trim(result.username),
        password: result.password || '',
        sso_id: user.sso_id || ''
      }, function (response) {
        if (!response.ok) {
          window.OSC.showError(response.message);
          return;
        }
        window.OSC.toast('资料已保存');
        window.OSC.loadMe(function () {
          window.OSC.updateAuthUI();
          renderProfile(container);
        });
      });
    }));
    body.appendChild(actions);

    var security = h('div', 'admin-note');
    security.appendChild(h('strong', '', '两步验证（2FA）'));
    security.appendChild(h('p', '', user.otp ? '当前账号已开启 2FA。登录时需要输入动态验证码。' : '当前账号未开启 2FA。可生成密钥后用认证器扫码并验证。'));
    if (!user.otp) {
      var enable = button('生成 2FA 密钥', 'btn-ghost', function () {
        api('POST', '/api/auth/2fa/generate', null, function (result) {
          if (!result.ok) {
            window.OSC.showError(result.message);
            return;
          }
          open2faModal(result.data || {});
        });
      });
      security.appendChild(enable);
    }
    body.appendChild(security);
  }

  function open2faModal(data) {
    var body = h('div');
    var codeInput = h('input', 'form-input');
    body.appendChild(h('p', '', '使用认证器扫描二维码，或手动输入密钥：'));
    if (data.qr) {
      var img = h('img', 'preview-media');
      img.src = data.qr;
      img.alt = '2FA QR';
      body.appendChild(img);
    }
    if (data.secret) {
      body.appendChild(h('div', 'share-link-box', data.secret));
    }
    body.appendChild(h('label', 'form-label', '6 位验证码'));
    codeInput.type = 'text';
    body.appendChild(codeInput);
    window.OSC.openModal({
      title: '开启两步验证',
      body: body,
      confirmText: '验证并开启',
      onConfirm: function (modal) {
        var code = trim(codeInput.value);
        if (!code) {
          modal.setError('请输入验证码。');
          return;
        }
        modal.setBusy(true, '验证中…');
        api('POST', '/api/auth/2fa/verify', { code: code, secret: data.secret }, function (result) {
          modal.setBusy(false, '验证并开启');
          if (!result.ok) {
            modal.setError(result.message);
            return;
          }
          window.OSC.closeModal();
          window.OSC.toast('2FA 已开启');
          window.OSC.loadMe(function () {
            renderProfile(window.OSC.byId('admin-content'));
          });
        });
      }
    });
  }

  /* ===================== 备份 / 占位页 ===================== */

  function renderBackup(container) {
    var body = pageHead(container, '备份恢复', '导出设置、用户、存储、元信息和分享的 JSON 快照。', [
      button('生成并下载备份', 'btn-primary', function () {
        exportBackup(body);
      })
    ]);
    body.appendChild(h('div', 'admin-note', '本轻前端提供只读快照导出，不包含官方前端的加密备份与覆盖恢复流程。恢复功能请使用 OpenList 官方管理端。'));
    var stats = h('div', 'admin-grid');
    body.appendChild(stats);
    api('GET', '/api/admin/storage/list', null, function (r1) {
      api('GET', '/api/admin/user/list', null, function (r2) {
        api('GET', '/api/admin/meta/list', null, function (r3) {
          api('GET', '/api/share/list', null, function (r4) {
            stats.appendChild(statCard(r1.ok ? ((r1.data && r1.data.content) || []).length : '?', '存储'));
            stats.appendChild(statCard(r2.ok ? ((r2.data && r2.data.content) || []).length : '?', '用户'));
            stats.appendChild(statCard(r3.ok ? ((r3.data && r3.data.content) || []).length : '?', '元信息'));
            stats.appendChild(statCard(r4.ok ? ((r4.data && r4.data.content) || []).length : '?', '分享'));
          });
        });
      });
    });
  }

  function statCard(value, label) {
    var item = h('div', 'admin-grid-item');
    var card = h('div', 'admin-stat');
    card.appendChild(h('span', 'admin-stat-value', String(value)));
    card.appendChild(h('span', 'admin-stat-label', label));
    item.appendChild(card);
    return item;
  }

  function exportBackup(body) {
    var data = { project: 'OpenStarCloud', exported_at: new Date().toISOString() };
    var pending = 5;
    var failed = false;

    function done() {
      var blob;
      var link;
      var url;
      if (failed) {
        return;
      }
      pending = pending - 1;
      if (pending > 0) {
        return;
      }
      blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      url = window.URL.createObjectURL(blob);
      link = h('a');
      link.href = url;
      link.download = 'openstarcloud-backup-' + new Date().toISOString().substr(0, 10) + '.json';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      window.setTimeout(function () {
        if (link.parentNode) {
          link.parentNode.removeChild(link);
        }
        window.URL.revokeObjectURL(url);
      }, 30000);
      window.OSC.toast('备份已生成');
    }

    function fail(message) {
      failed = true;
      window.OSC.showError('备份失败：' + message);
    }

    api('GET', '/api/admin/setting/list', null, function (r) {
      if (!r.ok) { fail(r.message); return; }
      data.settings = r.data;
      done();
    });
    api('GET', '/api/admin/user/list', null, function (r) {
      if (!r.ok) { fail(r.message); return; }
      data.users = r.data.content;
      done();
    });
    api('GET', '/api/admin/storage/list', null, function (r) {
      if (!r.ok) { fail(r.message); return; }
      data.storages = r.data.content;
      done();
    });
    api('GET', '/api/admin/meta/list', null, function (r) {
      if (!r.ok) { fail(r.message); return; }
      data.metas = r.data.content;
      done();
    });
    api('GET', '/api/share/list', null, function (r) {
      if (!r.ok) { fail(r.message); return; }
      data.shares = r.data.content;
      done();
    });
  }

  function renderPlugins(container) {
    var body = pageHead(container, '插件', '插件模块依赖 OpenList TS Worker 后端。', []);
    body.appendChild(h('div', 'admin-note', '当前实例的 Go 后端未在 server/router.go 暴露 /api/admin/plugin/* 接口，本页标记为“后端未实现”，不伪装支持。'));
  }

  function renderMedia(container) {
    var body = pageHead(container, '媒体库', '查看公共媒体库开关状态。', []);
    body.appendChild(h('div', 'admin-note', '完整媒体库（海报墙、刮削、转码、播放器）不在本次轻前端范围内，页面保留入口并显示后端状态。'));
    api('GET', '/api/public/media_status', null, function (result) {
      var state = result.ok ? (result.data || {}) : null;
      body.appendChild(h('p', '', '媒体库状态：' + (result.ok ? (state.enabled ? '已启用' : '未启用') : ('读取失败：' + result.message))));
    });
  }

  function renderAbout(container) {
    var body = pageHead(container, '关于 OpenStarCloud', '纯 ES5 的 OpenList 轻前端。', []);
    var info = h('div', 'about-list');
    var version = (window.OpenStarCloud && window.OpenStarCloud.version) ||
      (window.OSC && window.OSC.version) || '—';
    var buildTime = (window.OpenStarCloud && window.OpenStarCloud.buildTime) ||
      (window.OSC && window.OSC.buildTime) || '—';
    var rows = [
      ['项目', 'OpenStarCloud'],
      ['版本', version],
      ['构建时间', buildTime],
      ['前端', '纯 ES5 / XMLHttpRequest / 回调'],
      ['兼容', 'Chromium 37 / Android 5 WebView'],
      ['页面', '文件浏览、预览、上传、打包下载、分享、搜索、用户/存储/任务/设置/索引/元信息管理'],
      ['后端', 'OpenList API v4']
    ];
    for (var i = 0; i < rows.length; i++) {
      var row = h('div', 'about-row');
      row.appendChild(h('span', 'about-key', rows[i][0]));
      row.appendChild(h('span', 'about-val', rows[i][1]));
      info.appendChild(row);
    }
    body.appendChild(info);
  }

  function renderPlaceholder(container, page) {
    var label = page;
    for (var i = 0; i < MENU.length; i++) {
      if (MENU[i].key === page) {
        label = MENU[i].label;
      }
    }
    var body = pageHead(container, label, '该模块尚未实现。', []);
    body.appendChild(h('div', 'admin-empty', '此页面暂未实现，已在 docs/parity-checklist.md 中标注。'));
  }

  /* ===================== 入口 ===================== */

  function render(page, container) {
    var normalized = page || 'storage';
    var known = false;
    var isAdmin = window.OSC.isAdmin();
    for (var i = 0; i < MENU.length; i++) {
      if (MENU[i].key === normalized) {
        known = true;
      }
    }
    if (!known) {
      normalized = 'storage';
    }
    if (!isAdmin && normalized !== 'about') {
      normalized = 'profile';
    }
    menuActive(normalized);

    if (!window.OSC.getToken()) {
      window.OSC.clear(container);
      var box = h('div', 'admin-empty');
      box.appendChild(h('h2', 'admin-title', '需要登录'));
      box.appendChild(h('p', '', '登录管理员账号后即可进入 OpenStarCloud 管理后台。'));
      box.appendChild(button('登录', 'btn-primary', window.OSC.openLogin));
      container.appendChild(box);
      return;
    }

    if (!window.OSC.getUser()) {
      loading(container, '正在验证管理员身份…');
      window.OSC.loadMe(function () {
        render(normalized, container);
      });
      return;
    }

    if (!window.OSC.isAdmin() && normalized !== 'profile' && normalized !== 'about') {
      window.OSC.clear(container);
      var denied = h('div', 'admin-empty');
      denied.appendChild(h('h2', 'admin-title', '没有管理权限'));
      denied.appendChild(h('p', '', '当前账号不是管理员。'));
      denied.appendChild(button('返回文件浏览', 'btn-primary', function () {
        window.OSC.navigateFiles('/');
      }));
      container.appendChild(denied);
      return;
    }

    if (normalized === 'storage') {
      renderStorage(container);
    } else if (normalized === 'users') {
      renderUsers(container);
    } else if (normalized === 'tasks') {
      renderTasks(container);
    } else if (normalized === 'settings') {
      renderSettings(container);
    } else if (normalized === 'shares') {
      renderShares(container);
    } else if (normalized === 'metas') {
      renderMetas(container);
    } else if (normalized === 'indexes') {
      renderIndexes(container);
    } else if (normalized === 'drivers') {
      renderDrivers(container);
    } else if (normalized === 'profile') {
      renderProfile(container);
    } else if (normalized === 'backup') {
      renderBackup(container);
    } else if (normalized === 'plugins') {
      renderPlugins(container);
    } else if (normalized === 'media') {
      renderMedia(container);
    } else if (normalized === 'about') {
      renderAbout(container);
    } else {
      renderPlaceholder(container, normalized);
    }
  }

  window.OpenStarCloudAdmin = {
    render: render
  };
})();
