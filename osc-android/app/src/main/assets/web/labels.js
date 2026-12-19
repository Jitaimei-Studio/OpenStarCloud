/* OpenStarCloud admin bilingual labels, pure ES5 */
(function (window) {
  var LANG_KEY = 'osc_lang';
  var labels = {
    root_folder_path: { zh: '根文件夹路径', en: 'Root folder path' },
    mount_path: { zh: '挂载路径', en: 'Mount path' },
    webdav_url: { zh: '服务地址', en: 'Service URL' },
    url: { zh: '服务地址', en: 'Service URL' },
    username: { zh: '用户名', en: 'Username' },
    password: { zh: '密码', en: 'Password' },
    access_token: { zh: '访问令牌', en: 'Access token' },
    token: { zh: '访问令牌', en: 'Access token' },
    refresh_token: { zh: '刷新令牌', en: 'Refresh token' },
    client_id: { zh: '客户端 ID', en: 'Client ID' },
    client_secret: { zh: '客户端密钥', en: 'Client secret' },
    bucket: { zh: '存储桶', en: 'Bucket' },
    endpoint: { zh: '端点', en: 'Endpoint' },
    region: { zh: '区域', en: 'Region' },
    base_path: { zh: '基础路径', en: 'Base path' },
    root_path: { zh: '根目录路径', en: 'Root path' },
    domain: { zh: '域名', en: 'Domain' },
    host: { zh: '主机', en: 'Host' },
    port: { zh: '端口', en: 'Port' },
    path: { zh: '路径', en: 'Path' },
    private_key: { zh: '私钥', en: 'Private key' },
    key_file: { zh: '密钥文件', en: 'Key file' },
    secret: { zh: '密钥', en: 'Secret' },
    site_url: { zh: '站点地址', en: 'Site URL' },
    aria2: { zh: '辅助功能设置', en: 'Accessibility settings' },
    logo: { zh: '图标地址', en: 'Icon URL' },
    favicon: { zh: '站点图标（favicon）地址', en: 'Site favicon URL' },
    sso_login_enabled: { zh: '启用 SSO 登录', en: 'Enable SSO login' },
    ldap_login_enabled: { zh: '启用 LDAP 登录', en: 'Enable LDAP login' },
    media_enabled: { zh: '启用媒体库', en: 'Enable media library' },
    home_icon: { zh: '主页图标', en: 'Home icon' },
    share_icon: { zh: '分享图标', en: 'Share icon' },
    settings_layout: { zh: '设置页布局', en: 'Settings layout' },
    hide_storage_details: { zh: '隐藏存储详情', en: 'Hide storage details' },
    hide_storage_details_in_manage_page: { zh: '管理页隐藏存储详情', en: 'Hide storage details in manage page' },
    show_disk_usage_in_plain_text: { zh: '纯文本显示磁盘用量', en: 'Show disk usage in plain text' },
    transcode_enabled: { zh: '启用转码', en: 'Enable transcoding' },
    chunk_size: { zh: '分块大小', en: 'Chunk size' },
    order: { zh: '排序', en: 'Order' },
    remark: { zh: '备注', en: 'Remark' },
    webdav_policy: { zh: 'WebDAV 策略', en: 'WebDAV policy' },
    down_proxy_url: { zh: '下载代理地址', en: 'Download proxy URL' },
    disable_proxy_sign: { zh: '禁用代理签名', en: 'Disable proxy signing' },
    order_by: { zh: '排序字段', en: 'Order by' },
    order_direction: { zh: '排序方向', en: 'Order direction' },
    extract_folder: { zh: '解压目录', en: 'Extract folder' },
    disable_index: { zh: '禁用索引', en: 'Disable index' },
    enable_sign: { zh: '启用签名', en: 'Enable signing' },
    seed_policy: { zh: '做种策略', en: 'Seed policy' },
    cache_expiration: { zh: '缓存时间（分钟）', en: 'Cache expiration (minutes)' },
    custom_cache_policies: { zh: '自定义缓存规则', en: 'Custom cache policies' },
    directory_size: { zh: '计算目录大小', en: 'Calculate folder size' },
    thumbnail: { zh: '生成缩略图', en: 'Generate thumbnails' },
    pdf_thumbnail: { zh: 'PDF 缩略图', en: 'PDF thumbnail' },
    thumb_cache_folder: { zh: '缩略图缓存目录', en: 'Thumbnail cache folder' },
    thumb_concurrency: { zh: '缩略图并发数', en: 'Thumbnail concurrency' },
    video_thumb_pos: { zh: '视频缩略图位置', en: 'Video thumbnail position' },
    show_hidden: { zh: '显示隐藏文件', en: 'Show hidden files' },
    mkdir_perm: { zh: '新建目录权限', en: 'Create folder permission' },
    recycle_bin_path: { zh: '回收站路径', en: 'Recycle bin path' },
    site_title: { zh: '站点标题', en: 'Site title' },
    announcement: { zh: '站点公告', en: 'Announcement' },
    favicon: { zh: '站点图标（favicon）地址', en: 'Site favicon URL' },
    logo: { zh: '图标地址', en: 'Icon URL' },
    allow_mounted: { zh: '允许挂载', en: 'Allow mounted' },
    allow_indexed: { zh: '允许索引', en: 'Allow indexed' },
    default_page_size: { zh: '默认每页数量', en: 'Default page size' },
    pagination_type: { zh: '分页方式', en: 'Pagination type' },
    robots_txt: { zh: 'robots.txt', en: 'robots.txt' },
    external_previews: { zh: '外部预览', en: 'External previews' },
    iframe_previews: { zh: 'iframe 预览', en: 'iframe previews' },
    package_download: { zh: '允许打包下载', en: 'Allow package download' },
    readme_autorender: { zh: '自动渲染 README', en: 'Auto render README' },
    sso_login_enabled: { zh: '启用 SSO 登录', en: 'Enable SSO login' },
    ldap_login_enabled: { zh: '启用 LDAP 登录', en: 'Enable LDAP login' },
    main_color: { zh: '主色', en: 'Primary color' },
    home_container: { zh: '首页容器宽度', en: 'Home container width' },
    media_enabled: { zh: '启用媒体库', en: 'Enable media library' }
  };

  var phrasesEn = {
    '存储管理': 'Storage',
    '用户管理': 'Users',
    '任务管理': 'Tasks',
    '站点设置': 'Site settings',
    '分享管理': 'Shares',
    '元信息': 'Metadata',
    '索引管理': 'Index',
    '驱动列表': 'Drivers',
    '个人资料': 'Profile',
    '备份恢复': 'Backup',
    '插件': 'Plugins',
    '媒体库': 'Media library',
    '关于': 'About',
    '管理后台': 'Admin',
    '退出登录': 'Sign out',
    '新增存储': 'New storage',
    '重载全部': 'Reload all',
    '刷新': 'Refresh',
    '名称 / 备注': 'Name / remark',
    '驱动': 'Driver',
    '挂载路径': 'Mount path',
    '状态': 'Status',
    '启用': 'Enabled',
    '操作': 'Actions',
    '编辑': 'Edit',
    '复制': 'Copy',
    '删除': 'Delete',
    '禁用': 'Disable',
    '启用中': 'Enabled',
    '已禁用': 'Disabled',
    '正常': 'Enabled',
    '是': 'Yes',
    '否': 'No',
    '驱动类型': 'Driver type',
    '禁用此存储': 'Disable this storage',
    '缓存时间（分钟）': 'Cache expiration (minutes)',
    '自动渲染 README': 'Auto render README',
    '保存': 'Save',
    '取消': 'Cancel',
    '创建': 'Create',
    '保存中…': 'Saving…',
    '创建中…': 'Creating…',
    '存储已启用': 'Storage enabled',
    '存储已禁用': 'Storage disabled',
    '存储已保存': 'Storage saved',
    '存储已创建': 'Storage created',
    '高级选项': 'Advanced options',
    '自定义页头内容': 'Custom header content',
    '自定义页脚内容': 'Custom footer content',
    '保存当前分组': 'Save this group',
    '恢复本组默认': 'Restore group defaults',
    '设置已保存': 'Settings saved',
    '新增用户': 'New user',
    '禁用账号': 'Disable account',
    '用户名': 'Username',
    '密码': 'Password',
    '角色': 'Role',
    '基础路径': 'Base path',
    '权限': 'Permission',
    '正常': 'Enabled',
    '管理员': 'Admin',
    '访客': 'Guest',
    '普通用户': 'User',
    '存储已复制': 'Storage copied',
    '加载失败': 'Load failed',
    '该站点未启用索引，无法搜索，请联系管理员': 'Search index is not enabled on this site.',
    '新增存储': 'New storage',
    '驱动类型': 'Driver type',
    '禁用此存储': 'Disable this storage',
    '缓存时间（分钟）': 'Cache expiration (minutes)',
    '自定义缓存规则': 'Custom cache policies',
    '本地代理': 'Native proxy',
    '取消': 'Cancel',
    '创建': 'Create',
    '保存': 'Save',
    '编辑存储': 'Edit storage',
    '复制存储': 'Copy storage',
    '删除存储': 'Delete storage',
    '已恢复': 'Restored',
    '未知': 'Unknown',
    '管理员': 'Admin',
    '普通用户': 'User',
    '访客': 'Guest',
    '关闭': 'Close',
    '启用此存储': 'Enable this storage',
    '刷新': 'Refresh',
    '＋ 新增用户': '+ New user',
    '＋ 新增存储': '+ New storage',
    '创建、编辑、禁用和删除 OpenList 用户。': 'Create, edit, disable and delete OpenList users.',
    '加载失败：': 'Load failed: ',
    '兼容模式': 'Compatibility',
    '夜间': 'Dark',
    '日间': 'Light',
    '文件': 'Files',
    '管理后台': 'Admin',
    '搜索': 'Search',
    '搜索文件': 'Search files',
    '关于': 'About',
    '登录': 'Login',
    '退出': 'Sign out',
    '退出登录': 'Sign out',
    '名称': 'Name',
    '大小': 'Size',
    '修改时间': 'Modified',
    '类型': 'Type',
    '操作': 'Actions',
    '根目录': 'Root',
    '下载': 'Download',
    '复制链接': 'Copy link',
    '重命名': 'Rename',
    '移动': 'Move',
    '复制': 'Copy',
    '删除': 'Delete',
    '分享': 'Share',
    '详情': 'Details',
    '打开': 'Open',
    '上一页': 'Previous',
    '下一页': 'Next',
    '标准模式': 'Standard',
    '图片模式': 'Image',
    '适应宽度': 'Fit width',
    '适应屏幕': 'Fit screen',
    '旋转': 'Rotate',
    '原始尺寸': 'Original size',
    '全屏': 'Fullscreen',
    '重试标准模式': 'Retry standard',
    '取消': 'Cancel',
    '确定': 'OK',
    '保存': 'Save',
    '创建': 'Create',
    '关闭': 'Close',
    '用户名': 'Username',
    '密码': 'Password',
    '文件加载失败': 'File loading failed',
    '加载失败': 'Load failed',
    '预览加载失败': 'Preview failed',
    '文件或目录不存在': 'File or folder not found',
    '切换兼容模式': 'Compatibility mode',
    '纯 ES5 / 无构建 / 无外部依赖': 'Pure ES5 / no build / no dependencies',
    '中文 / English': '中文 / English',
    '支持 HTML 片段；脚本、iframe、on* 属性会被过滤。': 'HTML supported; scripts, iframes and on* attributes are filtered.',
    '显示在版权行上方，支持 HTML 片段；空则不渲染。': 'Shown above the copyright line; empty means hidden.',
    '读取后端全部设置分组，保存后立即刷新前台站点信息。': 'Read all backend setting groups; saving refreshes public site info.',
    '全部': 'All',
    '分页': 'Pagination',
    '加载更多': 'Load more',
    '流量': 'Traffic',
    '根目录': 'Root',
    '快速传送': 'Quick access',
    '主站': 'Main site',
    '去登录': 'Sign in',
    '站点说明': 'Site description',
    '时间': 'Time',
    '升序': 'Ascending',
    '降序': 'Descending',
    '名称 ↑': 'Name ↑',
    '名称 ↓': 'Name ↓',
    '大小 ↑': 'Size ↑',
    '大小 ↓': 'Size ↓',
    '时间 ↑': 'Time ↑',
    '时间 ↓': 'Time ↓',
    '类型 ↑': 'Type ↑',
    '类型 ↓': 'Type ↓',
    '网格': 'Grid',
    '未选择文件': 'No file selected',
    '退出选择': 'Exit selection',
    '清除选择': 'Clear selection',
    '返回当前目录': 'Back to current folder',
    '说明': 'Description',
    '松开即可上传': 'Drop to upload',
    '上传到当前目录': 'Upload to current folder',
    '登录 OpenStarCloud': 'Sign in to OpenStarCloud',
    '登录后可访问私有目录和需要权限的内容；部分站点允许游客直接浏览。': 'Sign in to access private folders and protected content; some sites allow guests.',
    '记住登录状态（关闭后仅本次会话有效）': 'Remember me (session only when off)',
    '两步验证码（如已开启）': 'Two-factor code (if enabled)',
    '先以游客身份浏览': 'Browse as guest',
    'OpenList 前端替代实现': 'OpenList frontend alternative',
    '由 Jitaimei Studio 开发维护': 'Built by Jitaimei Studio',
    '当前站点': 'Current site',
    '后端 / 前端': 'Backend / frontend',
    '同源 API': 'Same-origin API',
    '版本': 'Version',
    '构建时间': 'Build time',
    '访问官网': 'Visit website',
    '用户名 / ID': 'Username / ID',
    '基础路径': 'Base path',
    '角色': 'Role',
    '当前状态': 'Current status',
    '关于': 'About',
    '管理': 'Admin',
    '登录': 'Login',
    '退出': 'Sign out',
    '单页': 'Single page',
    '系统内部 / 高级': 'Internal / Advanced',
    '站点': 'Site',
    '外观': 'Appearance',
    '预览': 'Preview',
    '全局': 'Global',
    '离线下载': 'Offline download',
    '索引': 'Index',
    '安全': 'Security',
    '分享': 'Shares',
    '页头': 'Header',
    '页头应用到子目录': 'Apply header to subfolders',
    '路径': 'Path',
    '目录密码（可空）': 'Folder password (optional)',
    '允许写入': 'Allow write',
    '隐藏规则': 'Hide rules',
    'README / 公告': 'README / announcement'
  };

  var driverNames = {
    Local: { zh: '本机存储', en: 'Local storage' },
    WebDav: { zh: 'WebDAV', en: 'WebDAV' },
    '123Pan': { zh: '123 云盘', en: '123 Pan' },
    '115': { zh: '115 网盘', en: '115 Drive' },
    Aliyundrive: { zh: '阿里云盘', en: 'Aliyun Drive' },
    S3: { zh: 'S3 对象存储', en: 'S3 Object Storage' },
    FTP: { zh: 'FTP', en: 'FTP' },
    SFTP: { zh: 'SFTP', en: 'SFTP' },
    OneDrive: { zh: 'OneDrive', en: 'OneDrive' },
    GoogleDrive: { zh: 'Google Drive', en: 'Google Drive' }
  };

  var helpTexts = {
    mount_path: { zh: '挂载到站点的路径，全局唯一，不能重复', en: 'Path mounted to the site; must be unique.' },
    root_folder_path: { zh: '本机目录的绝对路径', en: 'Absolute path of the local folder.' },
    webdav_url: { zh: 'WebDAV 服务地址，如 https://example.com/dav', en: 'WebDAV service URL, e.g. https://example.com/dav' },
    username: { zh: '登录凭据', en: 'Login credential.' },
    password: { zh: '登录凭据', en: 'Login credential.' },
    access_token: { zh: '访问令牌', en: 'Access token.' },
    bucket: { zh: '对象存储桶名', en: 'Object storage bucket name.' },
    endpoint: { zh: '服务端点', en: 'Service endpoint.' },
    region: { zh: '区域', en: 'Region.' }
  };

  function driver(name) {
    var item = driverNames[name];
    var raw = String(name || '');
    if (item) return item[lang()];
    if (/^115(\s|$)/i.test(raw)) return lang() === 'en' ? '115 Drive' : '115 网盘';
    if (/^123(\s|$)/i.test(raw)) return lang() === 'en' ? '123 Pan' : '123 云盘';
    if (/aliyun/i.test(raw)) return lang() === 'en' ? 'Aliyun Drive' : '阿里云盘';
    if (/onedrive/i.test(raw)) return 'OneDrive';
    if (/google/i.test(raw)) return 'Google Drive';
    if (/^s3/i.test(raw)) return lang() === 'en' ? 'S3 Object Storage' : 'S3 对象存储';
    if (/^ftp/i.test(raw)) return 'FTP';
    if (/^sftp/i.test(raw)) return 'SFTP';
    return capitalize(raw);
  }

  function help(name, original) {
    var setting = settingText[name];
    var item = helpTexts[name];
    if (setting) return lang() === 'en' ? setting.helpEn : setting.helpZh;
    var originalMap = {
      'use to sort': { zh: '用于排序', en: 'Used for sorting.' },
      'The path you want to mount to, it is unique and cannot be repeated': { zh: '挂载到站点的路径，全局唯一，不能重复', en: 'Path mounted to the site; must be unique.' }
    };
    if (item) return item[lang()];
    if (!original) return '';
    if (originalMap[original]) return originalMap[original][lang()];
    return lang() === 'en' ? original : '该字段用于配置存储驱动，具体说明请参考驱动文档。';
  }

  var settingText = {
    '123_temp_dir': { zh: '123 云盘临时目录', en: '123 Pan temp directory', helpZh: '用于配置123 云盘临时目录。', helpEn: 'Configure 123 Pan temp directory.' },
    'allow_indexed': { zh: '允许索引', en: 'Allow indexed', helpZh: '用于配置允许索引。', helpEn: 'Configure Allow indexed.' },
    'allow_mounted': { zh: '允许挂载', en: 'Allow mounted', helpZh: '用于配置允许挂载。', helpEn: 'Configure Allow mounted.' },
    'announcement': { zh: '站点公告', en: 'Announcement', helpZh: '用于配置站点公告。', helpEn: 'Configure Announcement.' },
    'aria2_secret': { zh: 'Aria2 密钥', en: 'Aria2 secret', helpZh: '用于配置Aria2 密钥。', helpEn: 'Configure Aria2 secret.' },
    'aria2_uri': { zh: 'Aria2 地址', en: 'Aria2 URI', helpZh: '用于配置Aria2 地址。', helpEn: 'Configure Aria2 URI.' },
    'audio_autoplay': { zh: '音频自动播放', en: 'Audio autoplay', helpZh: '用于配置音频自动播放。', helpEn: 'Configure Audio autoplay.' },
    'audio_cover': { zh: '音频封面', en: 'Audio cover', helpZh: '用于配置音频封面。', helpEn: 'Configure Audio cover.' },
    'audio_types': { zh: '音频预览类型', en: 'Audio preview types', helpZh: '用于配置音频预览类型。', helpEn: 'Configure Audio preview types.' },
    'auto_update_index': { zh: '自动更新索引', en: 'Auto update index', helpZh: '用于配置自动更新索引。', helpEn: 'Configure Auto update index.' },
    'copy_task_threads_num': { zh: '复制任务线程数', en: 'Copy task threads', helpZh: '用于配置复制任务线程数。', helpEn: 'Configure Copy task threads.' },
    'customize_body': { zh: '自定义页脚', en: 'Custom footer', helpZh: '用于配置自定义页脚。', helpEn: 'Configure Custom footer.' },
    'customize_head': { zh: '自定义页头', en: 'Custom header', helpZh: '用于配置自定义页头。', helpEn: 'Configure Custom header.' },
    'decompress_download_task_threads_num': { zh: '解压下载任务线程数', en: 'Decompress download task threads', helpZh: '用于配置解压下载任务线程数。', helpEn: 'Configure Decompress download task threads.' },
    'decompress_upload_task_threads_num': { zh: '解压上传任务线程数', en: 'Decompress upload task threads', helpZh: '用于配置解压上传任务线程数。', helpEn: 'Configure Decompress upload task threads.' },
    'default_page_size': { zh: '默认每页数量', en: 'Default page size', helpZh: '用于配置默认每页数量。', helpEn: 'Configure Default page size.' },
    'external_previews': { zh: '外部预览', en: 'External previews', helpZh: '用于配置外部预览。', helpEn: 'Configure External previews.' },
    'favicon': { zh: '站点图标（favicon）地址', en: 'Site favicon URL', helpZh: '用于配置站点图标（favicon）地址。', helpEn: 'Configure Site favicon URL.' },
    'filename_char_mapping': { zh: '文件名替换规则', en: 'Filename character mapping', helpZh: '用于配置文件名替换规则。', helpEn: 'Configure Filename character mapping.' },
    'filter_readme_scripts': { zh: '过滤 README 脚本', en: 'Filter README scripts', helpZh: '用于配置过滤 README 脚本。', helpEn: 'Configure Filter README scripts.' },
    'forward_direct_link_params': { zh: '转发直链参数', en: 'Forward direct link parameters', helpZh: '用于配置转发直链参数。', helpEn: 'Configure Forward direct link parameters.' },
    'ftp_implicit_tls': { zh: 'FTP 隐式 TLS', en: 'FTP implicit TLS', helpZh: '用于配置FTP 隐式 TLS。', helpEn: 'Configure FTP implicit TLS.' },
    'ftp_mandatory_tls': { zh: 'FTP 强制 TLS', en: 'FTP mandatory TLS', helpZh: '用于配置FTP 强制 TLS。', helpEn: 'Configure FTP mandatory TLS.' },
    'ftp_pasv_port_map': { zh: 'FTP 被动端口映射', en: 'FTP passive port map', helpZh: '用于配置FTP 被动端口映射。', helpEn: 'Configure FTP passive port map.' },
    'ftp_proxy_user_agent': { zh: 'FTP 代理 User-Agent', en: 'FTP proxy User-Agent', helpZh: '用于配置FTP 代理 User-Agent。', helpEn: 'Configure FTP proxy User-Agent.' },
    'ftp_public_host': { zh: 'FTP 公网主机', en: 'FTP public host', helpZh: '用于配置FTP 公网主机。', helpEn: 'Configure FTP public host.' },
    'ftp_tls_private_key_path': { zh: 'FTP TLS 私钥路径', en: 'FTP TLS private key path', helpZh: '用于配置FTP TLS 私钥路径。', helpEn: 'Configure FTP TLS private key path.' },
    'ftp_tls_public_cert_path': { zh: 'FTP TLS 公钥证书路径', en: 'FTP TLS public cert path', helpZh: '用于配置FTP TLS 公钥证书路径。', helpEn: 'Configure FTP TLS public cert path.' },
    'handle_hook_after_writing': { zh: '写入后执行钩子', en: 'Run hook after writing', helpZh: '用于配置写入后执行钩子。', helpEn: 'Configure Run hook after writing.' },
    'handle_hook_rate_limit': { zh: '钩子执行频率限制', en: 'Hook rate limit', helpZh: '用于配置钩子执行频率限制。', helpEn: 'Configure Hook rate limit.' },
    'hide_files': { zh: '隐藏文件规则', en: 'Hide file rules', helpZh: '用于配置隐藏文件规则。', helpEn: 'Configure Hide file rules.' },
    'hide_storage_details': { zh: '隐藏存储详情', en: 'Hide storage details', helpZh: '用于配置隐藏存储详情。', helpEn: 'Configure Hide storage details.' },
    'hide_storage_details_in_manage_page': { zh: '管理页隐藏存储详情', en: 'Hide storage details in admin page', helpZh: '用于配置管理页隐藏存储详情。', helpEn: 'Configure Hide storage details in admin page.' },
    'home_container': { zh: '首页容器宽度', en: 'Home container width', helpZh: '用于配置首页容器宽度。', helpEn: 'Configure Home container width.' },
    'home_icon': { zh: '主页图标', en: 'Home icon', helpZh: '用于配置主页图标。', helpEn: 'Configure Home icon.' },
    'iframe_previews': { zh: 'iframe 预览', en: 'iframe previews', helpZh: '用于配置iframe 预览。', helpEn: 'Configure iframe previews.' },
    'ignore_direct_link_params': { zh: '忽略直链参数', en: 'Ignore direct link parameters', helpZh: '用于配置忽略直链参数。', helpEn: 'Configure Ignore direct link parameters.' },
    'ignore_paths': { zh: '忽略路径', en: 'Ignore paths', helpZh: '用于配置忽略路径。', helpEn: 'Configure Ignore paths.' },
    'ignore_system_files': { zh: '忽略系统文件', en: 'Ignore system files', helpZh: '用于配置忽略系统文件。', helpEn: 'Configure Ignore system files.' },
    'image_types': { zh: '图片预览类型', en: 'Image preview types', helpZh: '用于配置图片预览类型。', helpEn: 'Configure Image preview types.' },
    'index_progress': { zh: '索引进度', en: 'Index progress', helpZh: '用于配置索引进度。', helpEn: 'Configure Index progress.' },
    'ldap_default_dir': { zh: '默认目录', en: 'Default directory', helpZh: '用于配置默认目录。', helpEn: 'Configure Default directory.' },
    'ldap_default_permission': { zh: '默认权限', en: 'Default permission', helpZh: '用于配置默认权限。', helpEn: 'Configure Default permission.' },
    'ldap_login_enabled': { zh: '启用 LDAP 登录', en: 'Enable LDAP login', helpZh: '用于配置启用 LDAP 登录。', helpEn: 'Configure Enable LDAP login.' },
    'ldap_login_tips': { zh: '登录提示', en: 'Login tips', helpZh: '用于配置登录提示。', helpEn: 'Configure Login tips.' },
    'ldap_manager_dn': { zh: '管理员 DN', en: 'Manager DN', helpZh: '用于配置管理员 DN。', helpEn: 'Configure Manager DN.' },
    'ldap_manager_password': { zh: '管理员密码', en: 'Manager password', helpZh: '用于配置管理员密码。', helpEn: 'Configure Manager password.' },
    'ldap_server': { zh: 'LDAP 服务器', en: 'LDAP server', helpZh: '用于配置LDAP 服务器。', helpEn: 'Configure LDAP server.' },
    'ldap_skip_tls_verify': { zh: '跳过 TLS 校验', en: 'Skip TLS verification', helpZh: '用于配置跳过 TLS 校验。', helpEn: 'Configure Skip TLS verification.' },
    'ldap_user_search_base': { zh: '用户搜索基础 DN', en: 'User search base', helpZh: '用于配置用户搜索基础 DN。', helpEn: 'Configure User search base.' },
    'ldap_user_search_filter': { zh: '用户搜索过滤器', en: 'User search filter', helpZh: '用于配置用户搜索过滤器。', helpEn: 'Configure User search filter.' },
    'link_expiration': { zh: '直链有效期', en: 'Direct link expiration', helpZh: '用于配置直链有效期。', helpEn: 'Configure Direct link expiration.' },
    'logo': { zh: '图标地址', en: 'Icon URL', helpZh: '用于配置图标地址。', helpEn: 'Configure Icon URL.' },
    'main_color': { zh: '主色', en: 'Primary color', helpZh: '用于配置主色。', helpEn: 'Configure Primary color.' },
    'max_client_download_speed': { zh: '客户端最大下载速度', en: 'Max client download speed', helpZh: '用于配置客户端最大下载速度。', helpEn: 'Configure Max client download speed.' },
    'max_client_upload_speed': { zh: '客户端最大上传速度', en: 'Max client upload speed', helpZh: '用于配置客户端最大上传速度。', helpEn: 'Configure Max client upload speed.' },
    'max_index_depth': { zh: '最大索引深度', en: 'Maximum index depth', helpZh: '用于配置最大索引深度。', helpEn: 'Configure Maximum index depth.' },
    'max_server_download_speed': { zh: '服务端最大下载速度', en: 'Max server download speed', helpZh: '用于配置服务端最大下载速度。', helpEn: 'Configure Max server download speed.' },
    'max_server_upload_speed': { zh: '服务端最大上传速度', en: 'Max server upload speed', helpZh: '用于配置服务端最大上传速度。', helpEn: 'Configure Max server upload speed.' },
    'multipart_chunk_size': { zh: '分片大小（MB）', en: 'Multipart chunk size (MB)', helpZh: '用于配置分片大小（MB）。', helpEn: 'Configure Multipart chunk size (MB).' },
    'multipart_enabled': { zh: '启用分片上传', en: 'Enable multipart upload', helpZh: '用于配置启用分片上传。', helpEn: 'Configure Enable multipart upload.' },
    'non_efs_zip_encoding': { zh: '非 EFS 压缩编码', en: 'Non-EFS zip encoding', helpZh: '用于配置非 EFS 压缩编码。', helpEn: 'Configure Non-EFS zip encoding.' },
    'ocr_api': { zh: 'OCR 接口地址', en: 'OCR API URL', helpZh: '用于配置OCR 接口地址。', helpEn: 'Configure OCR API URL.' },
    'offline_download_task_threads_num': { zh: '离线下载任务线程数', en: 'Offline download task threads', helpZh: '用于配置离线下载任务线程数。', helpEn: 'Configure Offline download task threads.' },
    'offline_download_transfer_task_threads_num': { zh: '离线下载传输线程数', en: 'Offline transfer task threads', helpZh: '用于配置离线下载传输线程数。', helpEn: 'Configure Offline transfer task threads.' },
    'package_download': { zh: '允许打包下载', en: 'Allow package download', helpZh: '用于配置允许打包下载。', helpEn: 'Configure Allow package download.' },
    'pagination_type': { zh: '分页方式', en: 'Pagination type', helpZh: '用于配置分页方式。', helpEn: 'Configure Pagination type.' },
    'preview_archives_by_default': { zh: '预览默认解压', en: 'Preview archives by default', helpZh: '用于配置预览默认解压。', helpEn: 'Configure Preview archives by default.' },
    'preview_download_by_default': { zh: '预览默认下载', en: 'Preview downloads by default', helpZh: '用于配置预览默认下载。', helpEn: 'Configure Preview downloads by default.' },
    'privacy_regs': { zh: '隐私规则', en: 'Privacy rules', helpZh: '用于配置隐私规则。', helpEn: 'Configure Privacy rules.' },
    'proxy_ignore_headers': { zh: '代理忽略请求头', en: 'Proxy ignore headers', helpZh: '用于配置代理忽略请求头。', helpEn: 'Configure Proxy ignore headers.' },
    'proxy_types': { zh: '代理预览类型', en: 'Proxy preview types', helpZh: '用于配置代理预览类型。', helpEn: 'Configure Proxy preview types.' },
    'qbittorrent_seedtime': { zh: 'qBittorrent 做种时间', en: 'qBittorrent seed time', helpZh: '用于配置qBittorrent 做种时间。', helpEn: 'Configure qBittorrent seed time.' },
    'qbittorrent_url': { zh: 'qBittorrent 地址', en: 'qBittorrent URL', helpZh: '用于配置qBittorrent 地址。', helpEn: 'Configure qBittorrent URL.' },
    'readme_autorender': { zh: '自动渲染 README', en: 'Auto render README', helpZh: '用于配置自动渲染 README。', helpEn: 'Configure Auto render README.' },
    'robots_txt': { zh: 'robots 协议', en: 'robots.txt', helpZh: '用于配置robots 协议。', helpEn: 'Configure robots.txt.' },
    's3_access_key_id': { zh: 'S3 访问密钥 ID', en: 'S3 access key ID', helpZh: '用于配置S3 访问密钥 ID。', helpEn: 'Configure S3 access key ID.' },
    's3_buckets': { zh: 'S3 存储桶列表', en: 'S3 buckets', helpZh: '用于配置S3 存储桶列表。', helpEn: 'Configure S3 buckets.' },
    's3_secret_access_key': { zh: 'S3 访问密钥', en: 'S3 secret access key', helpZh: '用于配置S3 访问密钥。', helpEn: 'Configure S3 secret access key.' },
    'search_index': { zh: '搜索索引类型', en: 'Search index type', helpZh: '用于配置搜索索引类型。', helpEn: 'Configure Search index type.' },
    'settings_layout': { zh: '设置页布局', en: 'Settings layout', helpZh: '用于配置设置页布局。', helpEn: 'Configure Settings layout.' },
    'sftp_disable_password_login': { zh: 'SFTP 禁用密码登录', en: 'SFTP disable password login', helpZh: '用于配置SFTP 禁用密码登录。', helpEn: 'Configure SFTP disable password login.' },
    'share_archive_preview': { zh: '允许分享压缩包预览', en: 'Allow share archive preview', helpZh: '用于配置允许分享压缩包预览。', helpEn: 'Configure Allow share archive preview.' },
    'share_force_proxy': { zh: '分享强制代理', en: 'Force share proxy', helpZh: '用于配置分享强制代理。', helpEn: 'Configure Force share proxy.' },
    'share_icon': { zh: '分享图标', en: 'Share icon', helpZh: '用于配置分享图标。', helpEn: 'Configure Share icon.' },
    'share_preview': { zh: '允许分享预览', en: 'Allow share preview', helpZh: '用于配置允许分享预览。', helpEn: 'Configure Allow share preview.' },
    'share_preview_archives_by_default': { zh: '分享预览默认解压', en: 'Share preview archives by default', helpZh: '用于配置分享预览默认解压。', helpEn: 'Configure Share preview archives by default.' },
    'share_preview_download_by_default': { zh: '分享预览默认下载', en: 'Share preview downloads by default', helpZh: '用于配置分享预览默认下载。', helpEn: 'Configure Share preview downloads by default.' },
    'share_summary_content': { zh: '分享摘要内容', en: 'Share summary content', helpZh: '用于配置分享摘要内容。', helpEn: 'Configure Share summary content.' },
    'show_disk_usage_in_plain_text': { zh: '纯文本显示磁盘用量', en: 'Show disk usage as plain text', helpZh: '用于配置纯文本显示磁盘用量。', helpEn: 'Configure Show disk usage as plain text.' },
    'sign_all': { zh: '全部签名', en: 'Sign all links', helpZh: '用于配置全部签名。', helpEn: 'Configure Sign all links.' },
    'site_title': { zh: '站点标题', en: 'Site title', helpZh: '用于配置站点标题。', helpEn: 'Configure Site title.' },
    'sso_application_name': { zh: '应用名称', en: 'Application name', helpZh: '用于配置应用名称。', helpEn: 'Configure Application name.' },
    'sso_auto_register': { zh: '自动注册用户', en: 'Auto register users', helpZh: '用于配置自动注册用户。', helpEn: 'Configure Auto register users.' },
    'sso_client_id': { zh: 'SSO 客户端 ID', en: 'SSO client ID', helpZh: '用于配置SSO 客户端 ID。', helpEn: 'Configure SSO client ID.' },
    'sso_client_secret': { zh: 'SSO 客户端密钥', en: 'SSO client secret', helpZh: '用于配置SSO 客户端密钥。', helpEn: 'Configure SSO client secret.' },
    'sso_compatibility_mode': { zh: 'SSO 兼容模式', en: 'SSO compatibility mode', helpZh: '用于配置SSO 兼容模式。', helpEn: 'Configure SSO compatibility mode.' },
    'sso_default_dir': { zh: '默认目录', en: 'Default directory', helpZh: '用于配置默认目录。', helpEn: 'Configure Default directory.' },
    'sso_default_permission': { zh: '默认权限', en: 'Default permission', helpZh: '用于配置默认权限。', helpEn: 'Configure Default permission.' },
    'sso_endpoint_name': { zh: '端点名称', en: 'Endpoint name', helpZh: '用于配置端点名称。', helpEn: 'Configure Endpoint name.' },
    'sso_extra_scopes': { zh: '额外授权范围', en: 'Extra scopes', helpZh: '用于配置额外授权范围。', helpEn: 'Configure Extra scopes.' },
    'sso_jwt_public_key': { zh: 'JWT 公钥', en: 'JWT public key', helpZh: '用于配置JWT 公钥。', helpEn: 'Configure JWT public key.' },
    'sso_login_enabled': { zh: '启用 SSO 登录', en: 'Enable SSO login', helpZh: '用于配置启用 SSO 登录。', helpEn: 'Configure Enable SSO login.' },
    'sso_login_platform': { zh: 'SSO 平台', en: 'SSO platform', helpZh: '用于配置SSO 平台。', helpEn: 'Configure SSO platform.' },
    'sso_oidc_username_key': { zh: 'OIDC 用户名字段', en: 'OIDC username key', helpZh: '用于配置OIDC 用户名字段。', helpEn: 'Configure OIDC username key.' },
    'sso_organization_name': { zh: '组织名称', en: 'Organization name', helpZh: '用于配置组织名称。', helpEn: 'Configure Organization name.' },
    'text_types': { zh: '文本预览类型', en: 'Text preview types', helpZh: '用于配置文本预览类型。', helpEn: 'Configure Text preview types.' },
    'token': { zh: '访问令牌', en: 'Access token', helpZh: '用于配置访问令牌。', helpEn: 'Configure Access token.' },
    'transmission_seedtime': { zh: 'Transmission 做种时间', en: 'Transmission seed time', helpZh: '用于配置Transmission 做种时间。', helpEn: 'Configure Transmission seed time.' },
    'transmission_uri': { zh: 'Transmission 地址', en: 'Transmission URI', helpZh: '用于配置Transmission 地址。', helpEn: 'Configure Transmission URI.' },
    'upload_task_threads_num': { zh: '上传任务线程数', en: 'Upload task threads', helpZh: '用于配置上传任务线程数。', helpEn: 'Configure Upload task threads.' },
    'version': { zh: '版本', en: 'Version', helpZh: '用于配置版本。', helpEn: 'Configure Version.' },
    'video_autoplay': { zh: '视频自动播放', en: 'Video autoplay', helpZh: '用于配置视频自动播放。', helpEn: 'Configure Video autoplay.' },
    'video_types': { zh: '视频预览类型', en: 'Video preview types', helpZh: '用于配置视频预览类型。', helpEn: 'Configure Video preview types.' },
    'webauthn_login_enabled': { zh: '启用 WebAuthn 登录', en: 'Enable WebAuthn login', helpZh: '用于配置启用 WebAuthn 登录。', helpEn: 'Configure Enable WebAuthn login.' },
  };
  function lang() {
    try {
      var saved = window.localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'zh') return saved;
      return /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
    } catch (e) {
      return /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
    }
  }

  function setLang(value) {
    try { window.localStorage.setItem(LANG_KEY, value === 'en' ? 'en' : 'zh'); } catch (e) { /* ignore */ }
  }

  function capitalize(text) {
    text = String(text || '').replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function label(key) {
    var entry = settingText[key] || labels[key];
    if (entry) return entry[lang()];
    return lang() === 'en' ? capitalize(key) : (String(key).replace(/_/g, ' ') + ' ?');
  }

  function t(text) {
    if (lang() !== 'en') return text;
    return phrasesEn[text] || text;
  }

  function status(value) {
    var key = String(value || '');
    if (key === 'work' || key === 'enabled' || key === 'normal') return lang() === 'en' ? 'Enabled' : '正常';
    if (key === 'disabled') return lang() === 'en' ? 'Disabled' : '已禁用';
    return key;
  }

  function role(value) {
    var n = Number(value);
    if (n === 2) return lang() === 'en' ? 'Admin' : '管理员';
    if (n === 1) return lang() === 'en' ? 'Guest' : '访客';
    return lang() === 'en' ? 'User' : '普通用户';
  }

  function error(message) {
    var raw = String(message || '');
    var map = {
      'object not found': { zh: '文件或目录不存在', en: 'Not found' },
      'failed to get obj: object not found': { zh: '文件或目录不存在', en: 'Not found' },
      'You are not an admin': { zh: '需要管理员权限', en: 'Administrator permission required' },
      'method not allowed': { zh: '请求方式不允许', en: 'Method not allowed' }
    };
    var entry = map[raw];
    if (entry) return entry[lang()];
    return lang() === 'en' ? ('Original message: ' + raw) : raw;
  }

  function apply(root) {
    if (lang() !== 'en' || !root) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    var nodes = [];
    var node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue) {
        node.nodeValue = node.nodeValue
          .replace(/\u6743\u9650\u4f4d/g, 'Permissions')
          .replace(/\u5df2\u6062\u590d/g, 'Restored')
          .replace(/\u5df2\u7981\u7528/g, 'Disabled')
          .replace(/\u542f\u7528\u4e2d/g, 'Enabled')
          .replace(/\u7ba1\u7406\u5458/g, 'Admin')
          .replace(/\u5171\s*(\d+)\s*\u9879/g, '$1 items')
          .replace(/\u7b2c\s*(\d+)\s*\u9875/g, 'Page $1')
          .replace(/\/\s*(\d+)\s*\u9875/g, '/ $1 pages')
          .replace(/\u6587\u4ef6\u5939/g, 'Folder')
          .replace(/\u5feb\u901f\u4f20\u9001[\uff1a:]?/g, 'Quick access: ')
          .replace(/\u4e3b\u7ad9/g, 'Main site')
          .replace(/\u6839\u76ee\u5f55/g, 'Root')
          .replace(/\u7531\s*(.+?)\s*\u5f00\u53d1\u7ef4\u62a4/g, 'Built by $1');
      }
      if (node.nodeValue && phrasesEn[node.nodeValue.trim()]) {
        node.nodeValue = node.nodeValue.replace(node.nodeValue.trim(), phrasesEn[node.nodeValue.trim()]);
      }
    }
    var attrs = root.querySelectorAll('[placeholder],[title]');
    for (var i = 0; i < attrs.length; i++) {
      ['placeholder', 'title'].forEach(function (name) {
        var v = attrs[i].getAttribute(name);
        if (v && phrasesEn[v.trim()]) attrs[i].setAttribute(name, phrasesEn[v.trim()]);
      });
    }
  }

  function toggleButton() {
    var btn = document.getElementById('footer-lang-toggle');
    if (!btn) return;
    btn.innerText = '中文 / English';
    if (!btn.__oscBound) {
      btn.__oscBound = true;
      btn.onclick = function () {
        var next = lang() === 'en' ? 'zh' : 'en';
        setLang(next);
        try {
          if (window.OSCAndroid && window.OSCAndroid.setLanguage) window.OSCAndroid.setLanguage(next);
        } catch (e) { /* ignore */ }
        window.location.reload();
      };
    }
    btn.title = lang() === 'en' ? '切换到中文' : 'Switch to English';
  }

  window.OSC_LABEL = label;
  window.OSC_DRIVER = driver;
  window.OSC_HELP = help;
  window.OSC_T = t;
  window.OSC_STATUS = status;
  window.OSC_ROLE = role;
  window.OSC_ERROR = error;
  window.OSC_APPLY_LANG = apply;
  window.OSC_LANG = lang;
  window.OSC_SET_LANG = setLang;
  window.OSC_LANG_TOGGLE = toggleButton;
  if (document.addEventListener) {
    document.addEventListener('DOMContentLoaded', function () {
      toggleButton();
      if (lang() === 'en') apply(document.body);
    }, false);
  }
  if (window.setInterval) {
    window.setInterval(function () {
      if (document.body && lang() === 'en') apply(document.body);
    }, 700);
  }
})(window);
