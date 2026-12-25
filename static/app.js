const state = {
  me: null, users: [], tasks: [], notifications: [], activity: [], settings: {}, unread: {}, emailStatus: null,
  view: 'dashboard', ganttPerson: 'all', ganttStatus: 'all', taskFilter: 'open', search: '',
  openChats: [], chatMessages: {}, chatAttachments: {}, recorders: {}, fullChatPeer: 'group',
  fileFilter: 'all', accountSearch: '', pollTimer: null, sidebarOpen: false
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const isManager = () => ['manager','admin'].includes(state.me?.role);
const isAdmin = () => state.me?.role === 'admin';
const userById = id => state.users.find(u => Number(u.id) === Number(id));
const employees = () => state.users.filter(u => !['manager','admin'].includes(u.role));
const projectTeam = () => state.users;
const fmtDate = (value, withTime = false) => {
  if (!value) return '—';
  const d = new Date(value);
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {day:'numeric', month:'short', year:'numeric', ...(withTime ? {hour:'numeric', minute:'2-digit'} : {})}).format(d);
};
const fmtShort = value => new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {day:'numeric', month:'short'}).format(new Date(value));
const fmtTime = value => new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {hour:'numeric', minute:'2-digit'}).format(new Date(value));
const relative = value => {
  const diff = new Date(value) - new Date();
  const abs = Math.abs(diff), mins = Math.round(abs / 60000), hours = Math.round(abs / 3600000), days = Math.round(abs / 86400000);
  const text = mins < 60 ? `${Math.max(1, mins)} دقيقة` : hours < 24 ? `${hours} ساعة` : `${days} يوم`;
  return diff >= 0 ? `بعد ${text}` : `منذ ${text}`;
};
const fileSize = bytes => {
  if (!bytes) return '0 بايت';
  const units = ['بايت','KB','MB','GB']; let i = 0, n = Number(bytes);
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
};
const initials = name => String(name || '؟').trim().split(/\s+/).slice(0,2).map(x => x[0]).join('');
const statusLabels = {not_started:'لم تبدأ', in_progress:'قيد التنفيذ', review:'للمـراجعة', revision:'مطلوب تعديل', blocked:'متعطلة', completed:'مكتملة'};
const priorityLabels = {high:'عالية', medium:'متوسطة', low:'منخفضة'};
const roleLabels = {admin:'مشرف عام (Admin)', manager:'مدير المشروع', employee:'موظف'};

const icons = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  tasks:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m8 12 2.5 2.5L16 9"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.2-5.2 6.5-5.2s5.7 1.7 6.5 5.2M16 5.2a3.5 3.5 0 0 1 0 6.1M17.5 15c2 .6 3.4 2.2 4 5"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  chat:'<path d="M21 12a8 8 0 0 1-8 8H4l-1 1V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z"/><path d="M8 11h8M8 14h5"/>',
  activity:'<path d="M3 12h4l2.5-6 4 12L16 12h5"/>',
  shield:'<path d="M12 3 5 6v5c0 4.6 2.8 8.2 7 10 4.2-1.8 7-5.4 7-10V6Z"/><path d="m9 12 2 2 4-4"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z"/>',
  bell:'<path d="M18 9a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21a2.2 2.2 0 0 0 4 0"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
  logout:'<path d="M10 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h5M14 8l4 4-4 4M18 12H9"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check:'<path d="m4 12.5 5 5L20 6.5"/>', alert:'<path d="M12 3 2.5 20h19Z"/><path d="M12 9v5M12 17.5v.1"/>',
  pause:'<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  eye:'<path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"/><circle cx="12" cy="12" r="3"/>',
  edit:'<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  upload:'<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', download:'<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  file:'<path d="M6 2h8l5 5v15H6Z"/><path d="M14 2v5h5"/>', paperclip:'<path d="m20 12.5-8.2 8.2a5 5 0 0 1-7-7L13 5.5a3.5 3.5 0 0 1 5 5l-8.2 8.2a1.7 1.7 0 0 1-2.4-2.4L14 9.6"/>',
  mic:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/>',
  send:'<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>', x:'<path d="M6 6l12 12M18 6 6 18"/>',
  minus:'<path d="M5 12h14"/>', expand:'<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
  phone:'<path d="M5 3h4l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2Z"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c.9-4 4-6 8-6s7.1 2 8 6"/>',
  lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  flag:'<path d="M5 22V3M5 4h12l-2.5 4L17 12H5"/>', target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 13 9 5 9-5"/>', spark:'<path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8Z"/>'
};
const icon = (name, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.grid}</svg>`;

function avatar(user, cls = '', online = false) {
  if (!user) return `<span class="avatar ${cls}">؟</span>`;
  const content = user.avatar_url ? `<img src="${esc(user.avatar_url)}" alt="${esc(user.name)}">` : esc(initials(user.name));
  return `<span class="avatar avatar-clickable ${cls}" data-avatar-user="${user.id}" role="button" tabindex="0" aria-label="عرض بيانات ${esc(user.name)}" style="background:linear-gradient(145deg,${esc(user.color || '#2d716e')},#01587f)" title="عرض بيانات ${esc(user.name)}">${content}${online && user.online ? '<i class="online-dot"></i>' : ''}</span>`;
}

async function api(path, options = {}) {
  const response = await fetch(path, {credentials:'same-origin', ...options});
  const type = response.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await response.json() : null;
  if (!response.ok) throw new Error(data?.error || 'حدث خطأ غير متوقع');
  return data;
}
const jsonOptions = (method, body) => ({method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});

function toast(message, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icon(type === 'error' ? 'alert' : 'check','icon icon-sm')}<span>${esc(message)}</span>`;
  $('#toast-root').append(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; setTimeout(() => el.remove(), 250); }, 3600);
}

function renderLogin(error = '') {
  document.body.classList.remove('chat-page');
  clearInterval(state.pollTimer);
  $('#chat-root').innerHTML = '';
  $('#app').innerHTML = `
  <main class="login-page">
    <section class="login-shell">
      <div class="login-card">
        <img class="login-logo" src="/assets/logo.svg" alt="مسار" style="width:72px;height:72px">
        <h1>مسار</h1><p class="login-tagline">مشروعك على المسار الصحيح</p>
        <p class="lead">سجّل الدخول لمتابعة مهام فريقك وتسليمات المشروع والمحادثات في مكان واحد.</p>
        <form class="login-form" id="login-form">
          <div class="login-error ${error ? 'show' : ''}">${esc(error)}</div>
          <div class="field"><label for="username">اسم المستخدم</label><div class="input-wrap">${icon('user')}<input class="input" id="username" name="username" autocomplete="username" required placeholder="username"></div></div>
          <div class="field"><label for="password">كلمة المرور</label><div class="input-wrap">${icon('lock')}<input class="input" id="password" name="password" type="password" autocomplete="current-password" required placeholder="••••••••••"><button class="password-toggle" type="button" data-action="toggle-password" aria-label="إظهار كلمة المرور">${icon('eye','icon icon-sm')}</button></div></div>
          <button class="btn btn-primary login-submit" type="submit">دخول المنصة ${icon('send','icon icon-sm')}</button>
        </form>
      </div>
    </section>
  </main>`;
  $('#login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button[type=submit]');
    button.disabled = true; button.textContent = 'جارٍ الدخول...';
    try {
      await api('/api/login', jsonOptions('POST', {username:$('#username').value, password:$('#password').value}));
      await loadApp();
    } catch (err) { renderLogin(err.message); }
  });
}

function renderForcedPasswordChange(error = '') {
  document.body.classList.remove('chat-page');
  clearInterval(state.pollTimer);
  $('#chat-root').innerHTML = '';
  $('#app').innerHTML = `
  <main class="login-page"><section class="login-shell"><div class="login-card">
    <h1>غيّر كلمة المرور</h1>
    <p class="lead">كلمة المرور الحالية مؤقتة. عيّن كلمة مرور جديدة للمتابعة إلى المنصة.</p>
    <form class="login-form" id="forced-password-form">
      <div class="login-error ${error ? 'show' : ''}">${esc(error)}</div>
      <div class="field"><label for="current-password">كلمة المرور الحالية</label><input class="input" id="current-password" type="password" autocomplete="current-password" required></div>
      <div class="field"><label for="new-password">كلمة المرور الجديدة</label><input class="input" id="new-password" type="password" autocomplete="new-password" minlength="8" required></div>
      <div class="field"><label for="confirm-password">تأكيد كلمة المرور الجديدة</label><input class="input" id="confirm-password" type="password" autocomplete="new-password" minlength="8" required></div>
      <button class="btn btn-primary login-submit" type="submit">حفظ والمتابعة</button>
    </form>
  </div></section></main>`;
  $('#forced-password-form').addEventListener('submit', async event => {
    event.preventDefault();
    const current = $('#current-password').value, next = $('#new-password').value;
    if (next !== $('#confirm-password').value) return renderForcedPasswordChange('كلمتا المرور الجديدتان غير متطابقتين');
    if (next === current) return renderForcedPasswordChange('اختر كلمة مرور مختلفة عن المؤقتة');
    try {
      await api('/api/password', jsonOptions('POST', {current_password: current, new_password: next}));
      toast('تم تغيير كلمة المرور');
      await loadApp();
    } catch (err) { renderForcedPasswordChange(err.message); }
  });
}

async function loadApp(preserveView = false) {
  const data = await api('/api/bootstrap');
  Object.assign(state, {me:data.me, users:data.users, tasks:data.tasks, notifications:data.notifications, activity:data.activity, settings:data.settings, unread:data.unread, emailStatus:data.email_status || null});
  if (state.me?.must_change_password) { renderForcedPasswordChange(); return; }
  if (!preserveView) state.view = 'dashboard';
  renderApp();
  clearInterval(state.pollTimer);
  state.pollTimer = setInterval(refreshLight, 7000);
}

async function refreshLight() {
  if (!state.me || document.hidden) return;
  try {
    const data = await api('/api/bootstrap');
    const oldUnread = JSON.stringify(state.unread);
    const oldSignature = JSON.stringify({
      tasks:state.tasks.map(t => [t.id,t.status,t.progress,t.assignee_id,t.due_at,t.title,t.submissions?.length || 0,t.attachments?.length || 0]),
      notifications:state.notifications.map(n => [n.id,n.is_read]),
      users:state.users.map(u => [u.id,u.online,u.active,u.name,u.email]),
      activity:state.activity.slice(0,5).map(a => a.id)
    });
    Object.assign(state, {me:data.me, users:data.users, tasks:data.tasks, notifications:data.notifications, activity:data.activity, settings:data.settings, unread:data.unread, emailStatus:data.email_status || null});
    const newSignature = JSON.stringify({
      tasks:state.tasks.map(t => [t.id,t.status,t.progress,t.assignee_id,t.due_at,t.title,t.submissions?.length || 0,t.attachments?.length || 0]),
      notifications:state.notifications.map(n => [n.id,n.is_read]),
      users:state.users.map(u => [u.id,u.online,u.active,u.name,u.email]),
      activity:state.activity.slice(0,5).map(a => a.id)
    });
    const overlayOpen = Boolean($('#overlay-root')?.children.length);
    const typing = ['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);
    if (oldSignature !== newSignature && state.view === 'dashboard' && !overlayOpen && !typing) {
      const scrollY = window.scrollY;
      renderApp();
      window.scrollTo({top:scrollY, behavior:'instant'});
    }
    renderChatDock();
    updateBadges();
    if (state.openChats.length) {
      for (const peer of [...state.openChats]) await fetchMessages(peer, false);
      renderChatWindows();
    }
    if (oldUnread !== JSON.stringify(state.unread)) toast('وصلتك رسالة جديدة');
  } catch (_) {}
}

function navItems() {
  const manager = isManager();
  const items = [
    ['dashboard','grid',manager ? 'لوحة المشروع' : 'لوحتي'],
    ['timeline','chart','الجدول الزمني'],
    ['today','sun','عملي اليوم'],
    ['team','users','الفريق'],
    ['files','folder',manager ? 'الملفات والتسليمات' : 'تسليماتي'],
    ['chats','chat','المحادثات'],
  ];
  if (isAdmin()) items.push(['accounts','shield','إدارة الحسابات']);
  items.push(['settings','settings',manager ? 'الإعدادات' : 'ملفي والإعدادات']);
  return items;
}

function renderApp() {
  document.body.classList.toggle('chat-page', state.view === 'chats');
  const unreadTotal = Object.values(state.unread).reduce((a,b) => a + b, 0);
  const notifUnread = state.notifications.filter(n => !n.is_read).length;
  $('#app').innerHTML = `
  <div class="app-shell">
    <aside class="sidebar ${state.sidebarOpen ? 'open' : ''}" id="sidebar">
      <div class="sidebar-inner">
        <div class="brand">
          <img class="brand-logo" src="/assets/logo.svg" alt="شعار المنصة">
          <div class="brand-text"><h1>${esc(state.settings.project_name || 'مسار')}</h1><p>${esc(state.settings.project_subtitle || 'مشروعك على المسار الصحيح')}</p></div>
        </div>
        ${isManager() ? `<button class="btn new-task-btn" data-action="new-task">${icon('plus')} مهمة جديدة</button>` : ''}
        <div class="nav-label">التنقل</div>
        <nav class="nav-list">
          ${navItems().map(([view, ic, label]) => `
            <button class="nav-item ${state.view === view || (state.view === 'dashboard' && ['today','timeline','team'].includes(view) && view === 'dashboard') ? 'active' : ''}" data-nav="${view}">
              ${icon(ic)}<span>${label}</span>
              ${view === 'chats' && unreadTotal ? `<span class="nav-count">${unreadTotal}</span>` : ''}
            </button>`).join('')}
        </nav>
        <div class="sidebar-user">
          ${avatar(state.me,'avatar-sm',true)}
          <div><strong>${esc(state.me.name)}</strong><span>${esc(state.me.title)}</span></div>
          <button class="logout-btn" data-action="logout" title="تسجيل الخروج">${icon('logout','icon icon-sm')}</button>
        </div>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" data-action="toggle-sidebar" aria-label="القائمة">${icon('menu')}</button>
        <div class="topbar-title"><h2>${esc(pageTitle())}</h2><p>${new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date())} </p></div>
        <div class="search-box">${icon('search','icon icon-sm')}<input id="global-search" placeholder="ابحث عن مهمة أو شخص..." value="${esc(state.search)}"></div>
        <div class="top-actions">
          ${isManager() ? `<button class="btn btn-primary btn-sm" data-action="new-task">${icon('plus','icon icon-sm')} مهمة</button>` : ''}
          ${`<button class="icon-btn" data-action="open-chats" aria-label="المحادثات">${icon('chat')}<span class="badge" data-chat-badge style="display:${unreadTotal ? 'grid' : 'none'}">${unreadTotal}</span></button>`}
          <button class="icon-btn" data-action="notifications" aria-label="الإشعارات">${icon('bell')}<span class="badge" data-notif-badge style="display:${notifUnread ? 'grid' : 'none'}">${notifUnread}</span></button>
          <button class="avatar avatar-sm" data-profile="${state.me.id}" style="background:linear-gradient(145deg,${esc(state.me.color)},#01587f)">${state.me.avatar_url ? `<img src="${esc(state.me.avatar_url)}" alt="">` : esc(initials(state.me.name))}</button>
        </div>
      </header>
      <main class="content" id="content">${renderView()}</main>
    </div>
  </div>`;
  bindShell();
  animateCounters();
  requestAnimationFrame(drawDependencies);
  renderChatDock();
  renderChatWindows();
}

function pageTitle() {
  return ({dashboard:isManager() ? 'لوحة المشروع' : 'لوحتي', files:isManager() ? 'الملفات والتسليمات' : 'تسليماتي', chats:'المحادثات', accounts:'إدارة الحسابات', settings:'الإعدادات'})[state.view] || 'لوحة المشروع';
}

function bindShell() {
  $$('[data-nav]').forEach(btn => btn.addEventListener('click', () => navigate(btn.dataset.nav)));
  const search = $('#global-search');
  if (search) search.addEventListener('input', () => {
    state.search = search.value;
    if (state.view !== 'dashboard') state.view = 'dashboard';
    $('#content').innerHTML = renderDashboard();
    bindContent(); animateCounters(); requestAnimationFrame(drawDependencies);
    const next = $('#global-search'); next.focus(); next.setSelectionRange(next.value.length, next.value.length);
  });
  bindContent();
}

function navigate(view) {
  state.sidebarOpen = false;
  if (['today','timeline','team'].includes(view)) {
    if (state.view !== 'dashboard') { state.view = 'dashboard'; renderApp(); }
    setTimeout(() => document.getElementById(view)?.scrollIntoView({behavior:'smooth', block:'start'}), 30);
    $$('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.nav === view));
    return;
  }
  state.view = view;
  renderApp();
  window.scrollTo({top:0, behavior:'smooth'});
}

function updateBadges() {
  const unreadTotal = Object.values(state.unread).reduce((a,b) => a + b, 0);
  const notifUnread = state.notifications.filter(n => !n.is_read).length;
  const chatBadge = $('[data-chat-badge]'), notifBadge = $('[data-notif-badge]');
  if (chatBadge) { chatBadge.textContent = unreadTotal; chatBadge.style.display = unreadTotal ? 'grid' : 'none'; }
  if (notifBadge) { notifBadge.textContent = notifUnread; notifBadge.style.display = notifUnread ? 'grid' : 'none'; }
}

function animateCounters() {
  $$('[data-count]').forEach(el => {
    const target = Number(el.dataset.count || 0), suffix = el.dataset.suffix || '';
    const start = performance.now(), duration = 850;
    const tick = now => {
      const p = Math.min(1, (now - start) / duration), eased = 1 - Math.pow(1 - p, 3);
      el.textContent = `${Math.round(target * eased)}${suffix}`;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function visibleTasks() {
  let tasks = [...state.tasks];
  if (state.search.trim()) {
    const q = state.search.trim().toLowerCase();
    tasks = tasks.filter(t => `${t.title} ${t.description} ${t.assignee?.name || ''}`.toLowerCase().includes(q));
  }
  return tasks;
}
const openTasks = () => visibleTasks().filter(t => t.status !== 'completed');
const byStatus = status => visibleTasks().filter(t => t.status === status);
const overdueTasks = () => visibleTasks().filter(t => t.overdue);
const dueWithin = days => visibleTasks().filter(t => {
  const due = new Date(t.due_at), now = new Date();
  return t.status !== 'completed' && due >= now && due <= new Date(now.getTime() + days * 86400000);
});
const projectProgress = () => {
  const tasks = visibleTasks();
  if (!tasks.length) return 0;
  const weighted = tasks.reduce((sum, t) => {
    const duration = Math.max(1, new Date(t.due_at) - new Date(t.start_at));
    return sum + (t.status === 'completed' ? duration : duration * Math.min(t.progress, 99) / 100);
  }, 0);
  const total = tasks.reduce((sum,t) => sum + Math.max(1, new Date(t.due_at) - new Date(t.start_at)), 0);
  return Math.round(weighted / total * 100);
};
const personalProgress = userId => {
  const tasks = state.tasks.filter(t => t.assignee_id === userId);
  if (!tasks.length) return 0;
  return Math.round(tasks.reduce((s,t) => s + (t.status === 'completed' ? 100 : Math.min(t.progress,99)),0) / tasks.length);
};

function renderView() {
  if (state.view === 'files') return renderFiles();
  if (state.view === 'chats') return renderFullChat();
  if (state.view === 'accounts') return renderAccounts();
  if (state.view === 'settings') return renderSettings();
  return renderDashboard();
}

function kpiCard({iconName,value,suffix='',label,detail,c1,c2,glow,action}) {
  return `<article class="kpi-card reveal" style="--c1:${c1};--c2:${c2};--glow:${glow}" ${action ? `data-kpi-action="${action}"` : ''}>
    <div class="kpi-top"><span class="kpi-icon">${icon(iconName)}</span><span class="pill">${esc(label)}</span></div>
    <div class="kpi-value" data-count="${value}" data-suffix="${suffix}">0${suffix}</div>
    <div class="kpi-label">${esc(label)}</div><div class="kpi-detail">${esc(detail)}</div>
    <svg class="spark" viewBox="0 0 120 28" preserveAspectRatio="none"><path class="area" d="M0 24 C18 20 28 8 45 14 S76 22 92 10 110 5 120 8 L120 28 L0 28Z"/><path d="M0 24 C18 20 28 8 45 14 S76 22 92 10 110 5 120 8"/></svg>
  </article>`;
}

function renderDashboard() {
  const manager = isManager();
  const progress = manager ? projectProgress() : personalProgress(state.me.id);
  const todayTasks = visibleTasks().filter(t => t.status !== 'completed' && new Date(t.due_at).toDateString() === new Date().toDateString());
  const nearest = openTasks().sort((a,b) => new Date(a.due_at)-new Date(b.due_at))[0];
  const kpis = manager ? [
    {iconName:'target',value:progress,suffix:'%',label:'إنجاز المشروع',detail:`${byStatus('completed').length} مهمة معتمدة من ${visibleTasks().length}`,c1:'#8ec783',c2:'#2d716e',glow:'rgba(45,113,110,.35)',action:'timeline'},
    {iconName:'activity',value:byStatus('in_progress').length,label:'قيد التنفيذ',detail:'مهام يعمل عليها الفريق الآن',c1:'#2d9cdb',c2:'#01587f',glow:'rgba(1,88,127,.35)',action:'timeline:in_progress'},
    {iconName:'eye',value:byStatus('review').length,label:'بانتظار المراجعة',detail:'تسليمات تحتاج قرارك',c1:'#8b7ee0',c2:'#6554b8',glow:'rgba(101,84,184,.35)',action:'today'},
    {iconName:'edit',value:byStatus('revision').length,label:'مطلوب تعديل',detail:'مهام أُرجعت للموظفين',c1:'#f2b04e',c2:'#d98218',glow:'rgba(217,130,24,.35)',action:'timeline:revision'},
    {iconName:'alert',value:overdueTasks().length,label:'متأخرة',detail:'تجاوزت موعد التسليم',c1:'#e66a70',c2:'#bd3d47',glow:'rgba(189,61,71,.35)',action:'timeline:overdue'},
    {iconName:'calendar',value:dueWithin(7).length,label:'تسليمات هذا الأسبوع',detail:nearest ? `الأقرب: ${nearest.title}` : 'لا تسليمات قريبة',c1:'#36757f',c2:'#013655',glow:'rgba(54,117,127,.35)',action:'today'}
  ] : [
    {iconName:'target',value:progress,suffix:'%',label:'تقدمي العام',detail:`${byStatus('completed').length} مهمة معتمدة`,c1:'#8ec783',c2:'#2d716e',glow:'rgba(45,113,110,.35)',action:'timeline'},
    {iconName:'sun',value:todayTasks.length,label:'مهام اليوم',detail:'المستحقة اليوم',c1:'#f2b04e',c2:'#d98218',glow:'rgba(217,130,24,.35)',action:'today'},
    {iconName:'activity',value:byStatus('in_progress').length,label:'قيد التنفيذ',detail:'مهامك الجارية الآن',c1:'#2d9cdb',c2:'#01587f',glow:'rgba(1,88,127,.35)',action:'timeline:in_progress'},
    {iconName:'edit',value:byStatus('revision').length,label:'مطلوب تعديل',detail:'ملاحظات تحتاج إعادة تسليم',c1:'#e66a70',c2:'#bd3d47',glow:'rgba(189,61,71,.35)',action:'today'},
    {iconName:'eye',value:byStatus('review').length,label:'بانتظار المراجعة',detail:'عند مدير المشروع',c1:'#8b7ee0',c2:'#6554b8',glow:'rgba(101,84,184,.35)',action:'timeline:review'},
    {iconName:'clock',value:nearest ? Math.max(0, Math.ceil((new Date(nearest.due_at)-new Date())/86400000)) : 0,label:'أيام لأقرب تسليم',detail:nearest ? nearest.title : 'لا مهام مفتوحة',c1:'#36757f',c2:'#013655',glow:'rgba(54,117,127,.35)',action:'today'}
  ];
  return `
  <section class="hero reveal">
    <div class="hero-grid">
      <div>
        <span class="eyebrow" style="color:#b9efaa">${manager ? 'لوحة قيادة المشروع' : esc(state.me.title)}</span>
        <h2>${manager ? `أهلًا ${esc(state.me.name)}` : `أهلًا ${esc(state.me.name)}، يومك مرتب وواضح.`}</h2>
        <p>${manager ? 'تابع تقدم الفريق والجدول الزمني والتسليمات التي تحتاج قرارك.' : roleFocusText()}</p>
        <div class="hero-meta">
          <span class="hero-chip">${icon('tasks','icon icon-sm')} ${openTasks().length} مهمة مفتوحة</span>
          <span class="hero-chip">${icon('calendar','icon icon-sm')} ${dueWithin(7).length} تسليمات خلال 7 أيام</span>
          <span class="hero-chip">${icon('alert','icon icon-sm')} ${overdueTasks().length} متأخرة</span>
          ${manager ? `<button class="hero-chip" data-action="new-task" style="cursor:pointer;color:#fff">${icon('plus','icon icon-sm')} توكيل مهمة</button>` : ''}
        </div>
      </div>
      <div class="hero-ring" style="--value:${progress}"><div><strong data-count="${progress}" data-suffix="%">0%</strong><span>${manager ? 'إنجاز المشروع' : 'تقدمي العام'}</span></div></div>
    </div>
  </section>
  <section class="kpi-grid">${kpis.map(kpiCard).join('')}</section>
  <section class="section dashboard-insights ${manager ? 'manager-insights' : 'employee-insights'}" id="project-overview">
    <div class="grid-2">
      <div class="card panel reveal"><h3>توزيع حالات المهام</h3><p class="panel-sub">قراءة بصرية سريعة لحالة العمل.</p>${renderStatusChart()}</div>
      ${manager ? `<div class="card panel reveal reveal-2"><h3>تقدم كل شخص</h3><p class="panel-sub">نسبة زمنية وتسليمية مجمعة لكل موظف.</p>${renderPeopleProgress()}</div>` : ''}
      <div class="card panel reveal reveal-3"><h3>آخر النشاطات</h3><p class="panel-sub">أحدث التسليمات والقرارات والتحديثات.</p>${renderActivity()}</div>
    </div>
  </section>  <section class="section" id="timeline">
    <div class="section-head"><div><span class="eyebrow">Gantt Timeline</span><h2>الجدول الزمني</h2><p>${manager ? 'مهام الفريق مدمجة في خط زمني واحد، مجمعة حسب كل موظف.' : 'خطك الزمني الشخصي ومواعيد تسليمك.'}</p></div></div>
    ${renderGantt()}
  </section>
  <section class="section" id="today">
    <div class="section-head"><div><span class="eyebrow">Focus</span><h2>عملي اليوم</h2><p>${manager ? 'ما يحتاج قرارك ومتابعتك الآن.' : 'أولوياتك وطلبات التعديل وأقرب التسليمات.'}</p></div></div>
    <div class="grid-2">
      <div class="card panel reveal"><h3>${manager ? 'بانتظار قرارك' : 'أولوياتي الآن'}</h3><p class="panel-sub">${manager ? 'تسليمات جاهزة للاعتماد أو الإرجاع للتعديل.' : 'ابدأ بالمطلوب تعديله ثم الأقرب موعدًا.'}</p>${renderTaskList(todayFocusTasks(), manager ? 'لا توجد تسليمات بانتظار المراجعة الآن.' : 'لا توجد أولويات عاجلة الآن.')}</div>
      <div class="card panel reveal reveal-2"><h3>أقرب التسليمات</h3><p class="panel-sub">خلال الأيام القادمة، مرتبة بالأقرب.</p>${renderDeadlines()}</div>
    </div>
  </section>
  <section class="section" id="team">
    <div class="section-head"><div><span class="eyebrow">Team</span><h2>الفريق</h2><p>${manager ? 'حمل كل شخص وتقدمه وأقرب تسليم عنده.' : 'بيانات التواصل وفتح الشات مع زملائك والمدير.'}</p></div></div>
    <div class="grid-3">${teamCards()}</div>
  </section>
`;
}

function roleFocusText() {
  if (state.me.role === 'admin') return 'أدر الحسابات والصلاحيات وتابع كل مهام المشروع وفريقه من مكان واحد.';
  if (state.me.role === 'manager') return 'وكّل المهام وراجع التسليمات وتابع تقدم الفريق والجدول الزمني من لوحة واحدة.';
  return 'كل مهامك ومواعيدك وتسليماتك مرتبة في مكان واحد.';
}

function todayFocusTasks() {
  if (isManager()) return byStatus('review').sort((a,b) => new Date(a.due_at)-new Date(b.due_at));
  return openTasks().sort((a,b) => {
    const rank = t => t.status === 'revision' ? 0 : t.overdue ? 1 : 2;
    return rank(a)-rank(b) || new Date(a.due_at)-new Date(b.due_at);
  }).slice(0,6);
}
function filteredTasks() {
  let tasks = visibleTasks();
  if (state.taskFilter === 'open') tasks = tasks.filter(t => t.status !== 'completed');
  else if (state.taskFilter === 'overdue') tasks = tasks.filter(t => t.overdue);
  else if (state.taskFilter !== 'all') tasks = tasks.filter(t => t.status === state.taskFilter);
  return tasks.sort((a,b) => new Date(a.due_at)-new Date(b.due_at));
}

function renderTaskList(tasks, emptyText) {
  if (!tasks.length) return `<div class="empty">${icon('check','icon-lg')}<p>${esc(emptyText)}</p></div>`;
  return `<div class="task-list">${tasks.map(task => `
    <article class="task-card" data-open-task="${task.id}" tabindex="0">
      ${avatar(task.assignee,'avatar-sm')}
      <div class="task-card-main">
        <h4>${esc(task.title)}</h4>
        <div class="task-meta">
          <span>${icon('user','icon icon-sm')} ${esc(task.assignee?.name || '')}</span>
          <span>${icon('calendar','icon icon-sm')} ${fmtDate(task.due_at)} · ${relative(task.due_at)}</span>
          <span class="priority-${esc(task.priority)}">${icon('flag','icon icon-sm')} أولوية ${priorityLabels[task.priority] || task.priority}</span>
          ${task.milestone ? `<span>${icon('target','icon icon-sm')} مرحلة رئيسية</span>` : ''}
        </div>
      </div>
      <span class="pill status-${task.status}">${task.overdue && task.status !== 'completed' ? 'متأخرة' : statusLabels[task.status]}</span>
      <div class="task-side"><strong>${task.progress}%</strong><div class="progress"><span style="width:${task.progress}%"></span></div></div>
    </article>`).join('')}</div>`;
}

function renderDeadlines() {
  const tasks = openTasks().sort((a,b) => new Date(a.due_at)-new Date(b.due_at)).slice(0,6);
  if (!tasks.length) return '<div class="empty">لا توجد تسليمات قادمة.</div>';
  return tasks.map(task => {
    const d = new Date(task.due_at);
    return `<div class="deadline-item" data-open-task="${task.id}" style="cursor:pointer">
      <div class="date-box"><div><strong>${d.getDate()}</strong><span>${new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{month:'short'}).format(d)}</span></div></div>
      <div style="min-width:0;flex:1"><strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(task.title)}</strong><span class="muted small">${esc(task.assignee?.name || '')} · ${relative(task.due_at)}</span></div>
      <span class="pill status-${task.status}">${statusLabels[task.status]}</span>
    </div>`;
  }).join('');
}

function teamCards() {
  const people = isManager() ? employees() : state.users.filter(u => u.id !== state.me.id);
  return people.map((person, index) => {
    const tasks = state.tasks.filter(t => t.assignee_id === person.id);
    const open = tasks.filter(t => t.status !== 'completed');
    const overdue = tasks.filter(t => t.overdue);
    const nearest = open.sort((a,b) => new Date(a.due_at)-new Date(b.due_at))[0];
    return `<article class="card team-card reveal reveal-${index+1}">
      <div class="team-head">${avatar(person,'avatar-lg',true)}<div><h3>${esc(person.name)}</h3><p>${esc(person.title)} · ${person.online ? 'متصل الآن' : 'غير متصل'}</p></div></div>
      ${isManager() ? `<div class="team-stats">
        <div class="mini-stat"><strong>${personalProgress(person.id)}%</strong><span>التقدم</span></div>
        <div class="mini-stat"><strong>${open.length}</strong><span>مهام مفتوحة</span></div>
        <div class="mini-stat"><strong>${overdue.length}</strong><span>متأخرة</span></div>
      </div>
      <div class="progress"><span style="width:${personalProgress(person.id)}%"></span></div>
      <p class="muted small" style="margin:12px 0 0">أقرب تسليم: <strong style="color:var(--ink)">${nearest ? `${esc(nearest.title)} · ${fmtShort(nearest.due_at)}` : 'لا يوجد'}</strong></p>` : `
      <div class="account-details"><span>${icon('mail','icon icon-sm')}<b>${esc(person.email || 'لا يوجد إيميل')}</b></span><span>${icon('phone','icon icon-sm')}<b dir="ltr">${esc(person.phone || 'لا يوجد رقم')}</b></span></div>`}
      <div class="team-actions">
        ${person.id !== state.me.id ? `<button class="btn btn-primary btn-sm" data-open-chat="${person.id}">${icon('chat','icon icon-sm')} فتح الشات</button>` : ''}
      </div>
    </article>`;
  }).join('');
}

function renderStatusChart() {
  const statuses = ['in_progress','review','revision','blocked','completed','not_started'];
  const colors = {in_progress:'#2d9cdb',review:'#7c6cc9',revision:'#e8a13a',blocked:'#dc5b62',completed:'#43b581',not_started:'#9db0bf'};
  const total = Math.max(1, visibleTasks().length);
  let cursor = 0;
  const segments = statuses.map(status => {
    const count = byStatus(status).length, start = cursor, end = cursor + count / total * 100;
    cursor = end;
    return `${colors[status]} ${start}% ${end}%`;
  }).join(',');
  return `<div class="donut-wrap">
    <button type="button" class="donut" data-status-timeline="all" title="عرض كل المهام في الجدول الزمني" aria-label="إجمالي المهام ${visibleTasks().length}، اضغط لعرض كل المهام في الجدول الزمني" style="--donut:conic-gradient(${segments})"><div><strong>${visibleTasks().length}</strong><span>إجمالي المهام</span></div></button>
    <div class="chart-legend">${statuses.map(status => { const count = byStatus(status).length; const percent = Math.round(count / total * 100); return `<button type="button" class="chart-legend-item" data-status-timeline="${status}" title="عرض مهام ${statusLabels[status]} في الجدول الزمني" aria-label="${statusLabels[status]}: ${count} مهمة، ${percent} بالمئة. اضغط لعرضها في الجدول الزمني"><span class="chart-legend-main"><i style="background:${colors[status]}"></i><strong>${statusLabels[status]}</strong><b>${count}</b></span><span class="chart-legend-bar"><span style="width:${percent}%;background:${colors[status]}"></span></span><small>${percent}%</small></button>`; }).join('')}</div>
  </div>`;
}

function renderPeopleProgress() {
  const circumference = 2 * Math.PI * 30;
  return `<div class="person-progress">${employees().map(person => {
    const progress = personalProgress(person.id);
    const tasks = state.tasks.filter(task => task.assignee_id === person.id);
    const completed = tasks.filter(task => task.status === 'completed').length;
    const offset = circumference * (1 - progress / 100);
    return `<article class="person-progress-card" style="--person-color:${esc(person.color || '#2d716e')}">
      ${avatar(person,'avatar-lg',true)}
      <div class="person-progress-info">
        <strong>${esc(person.name)}</strong>
        <span>${esc(person.title)}</span>
        <small>${completed} من ${tasks.length} مهام مكتملة</small>
        <div class="progress"><span style="width:${progress}%"></span></div>
      </div>
      <button type="button" class="person-gauge" data-person-timeline="${person.id}" title="عرض الجدول الزمني لـ${esc(person.name)}" aria-label="تقدم ${esc(person.name)} ${progress}%، اضغط لعرض جدوله الزمني">
        <svg viewBox="0 0 76 76" aria-hidden="true">
          <defs><linearGradient id="gauge-${person.id}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#8ec783"/><stop offset=".55" stop-color="#2d716e"/><stop offset="1" stop-color="#01587f"/></linearGradient></defs>
          <circle class="gauge-track" cx="38" cy="38" r="30"></circle>
          <circle class="gauge-value" cx="38" cy="38" r="30" stroke="url(#gauge-${person.id})" stroke-dasharray="${circumference}" stroke-dashoffset="${offset}" style="--gauge-offset:${offset}"></circle>
        </svg>
        <div><strong>${progress}%</strong><span>التقدم</span></div>
      </button>
    </article>`;
  }).join('')}</div>`;
}

function renderActivity() {
  if (!state.activity.length) return '<div class="empty">لا توجد نشاطات بعد.</div>';
  return `<div class="timeline-list activity-scroll" tabindex="0" aria-label="آخر النشاطات، مرر لأسفل لرؤية النشاطات السابقة">${state.activity.slice(0,100).map(item => `
    <div class="activity-item"><span class="activity-icon">${icon(item.kind === 'submission' ? 'upload' : item.kind === 'approved' ? 'check' : item.kind === 'revision' ? 'edit' : 'activity','icon icon-sm')}</span>
    <div><p>${esc(item.text)}</p><time>${fmtDate(item.created_at,true)} · ${relative(item.created_at)}</time></div></div>`).join('')}</div>`;
}

function ganttRange(tasks) {
  const now = new Date();
  let min = tasks.length ? new Date(Math.min(...tasks.map(t => new Date(t.start_at)))) : now;
  let max = tasks.length ? new Date(Math.max(...tasks.map(t => new Date(t.due_at)))) : new Date(now.getTime() + 28*86400000);
  min = new Date(min); min.setDate(min.getDate() - ((min.getDay() + 1) % 7) - 2); min.setHours(0,0,0,0);
  max = new Date(max); max.setDate(max.getDate() + (7 - ((max.getDay() + 1) % 7)) + 3); max.setHours(23,59,59,999);
  if ((max-min)/86400000 < 35) max = new Date(min.getTime() + 42*86400000);
  const weeks = Math.ceil((max-min)/(7*86400000));
  return {min,max,weeks};
}

function renderGantt() {
  let tasks = visibleTasks();
  if (state.ganttPerson !== 'all') tasks = tasks.filter(t => String(t.assignee_id) === String(state.ganttPerson));
  if (state.ganttStatus === 'open') tasks = tasks.filter(t => t.status !== 'completed');
  else if (state.ganttStatus === 'overdue') tasks = tasks.filter(t => t.overdue);
  else if (state.ganttStatus !== 'all') tasks = tasks.filter(t => t.status === state.ganttStatus);
  const {min,max,weeks} = ganttRange(tasks.length ? tasks : visibleTasks());
  const total = max - min;
  const pos = date => Math.max(0, Math.min(100, (new Date(date)-min)/total*100));
  const people = isManager() ? employees().filter(p => state.ganttPerson === 'all' || String(p.id) === String(state.ganttPerson)) : [state.me];
  const weekHeads = Array.from({length:weeks}, (_,i) => {
    const d = new Date(min.getTime() + i*7*86400000);
    return `<div class="gantt-week"><strong>${fmtShort(d)}</strong>الأسبوع ${i+1}</div>`;
  }).join('');
  const groups = people.map(person => {
    const personTasks = tasks.filter(t => t.assignee_id === person.id).sort((a,b) => new Date(a.start_at)-new Date(b.start_at));
    if (!personTasks.length && state.ganttStatus !== 'all') return '';
    return `<div class="gantt-group">
      <div class="gantt-group-head">
        <div class="gantt-person">${avatar(person,'avatar-sm',true)}<div><strong>${esc(person.name)}</strong><span>${esc(person.title)} · ${personTasks.length} مهمة</span></div></div>
        <div class="gantt-person-progress"><span>تقدم ${esc(person.name)}</span><div class="progress"><span style="width:${personalProgress(person.id)}%"></span></div><strong>${personalProgress(person.id)}%</strong></div>
      </div>
      ${personTasks.map(task => {
        const right = pos(task.start_at), width = Math.max(4, pos(task.due_at)-right);
        return `<div class="gantt-row">
          <div class="gantt-task-cell">${avatar(person,'avatar-xs')}
            <button data-open-task="${task.id}"><div class="gantt-task-title">${esc(task.title)}</div><div class="gantt-task-meta">${fmtShort(task.start_at)} ← ${fmtShort(task.due_at)} · ${statusLabels[task.status]}</div></button>
          </div>
          <div class="gantt-track" style="--weeks:${weeks}">
            <div class="gantt-bar bar-${task.status}" data-gantt-task="${task.id}" style="right:${right}%;width:${width}%;--progress:${task.progress}%">
              ${avatar(person)}<span>${esc(task.title)}</span><em>${task.progress}%</em>
            </div>
          </div>
        </div>`;
      }).join('') || '<div class="empty">لا توجد مهام مطابقة.</div>'}
    </div>`;
  }).join('');
  const todayRight = 330 + (pos(new Date())/100) * 0; // line positioned by CSS var below
  return `<div class="card gantt-card reveal">
    <div class="gantt-toolbar">
      <div><h3>${isManager() ? 'خطة الفريق التنفيذية' : 'خطتي التنفيذية'}</h3><p>${fmtDate(min)} — ${fmtDate(max)} · التقدم يتحرك تلقائيًا مع الوقت</p></div>
      <div class="filter-group">
        ${isManager() ? `<button class="filter-btn ${state.ganttPerson==='all'?'active':''}" data-gantt-person="all">كل الفريق</button>${employees().map(p => `<button class="filter-btn ${String(state.ganttPerson)===String(p.id)?'active':''}" data-gantt-person="${p.id}">${avatar(p,'avatar-xs')} ${esc(p.name)}</button>`).join('')}` : ''}
        <select class="select" id="gantt-status" style="width:165px;padding:9px 12px;border-radius:99px">
          <option value="all">كل الحالات</option><option value="open" ${state.ganttStatus==='open'?'selected':''}>المفتوحة</option>${Object.entries(statusLabels).map(([v,l]) => `<option value="${v}" ${state.ganttStatus===v?'selected':''}>${l}</option>`).join('')}<option value="overdue" ${state.ganttStatus==='overdue'?'selected':''}>متأخرة</option>
        </select>
      </div>
    </div>
    <div class="legend">
      ${Object.entries(statusLabels).map(([status,label]) => `<span><i class="bar-${status}"></i>${label}</span>`).join('')}
      <span><i style="background:linear-gradient(90deg,#e8a13a,#dc5b62)"></i>خط اليوم</span>
    </div>
    <div class="gantt-scroll" id="gantt-scroll">
      <div class="gantt" id="gantt" data-min="${min.toISOString()}" data-max="${max.toISOString()}">
        <div class="gantt-head"><div class="gantt-corner"><span>المهمة / المسؤول</span><span class="pill">${tasks.length} مهمة</span></div><div class="gantt-weeks" style="grid-template-columns:repeat(${weeks},1fr)">${weekHeads}</div></div>
        ${groups}
        <div class="today-line" id="today-line"></div>
        <svg class="dependency-layer" id="dependency-layer"></svg>
      </div>
    </div>
  </div>`;
}

function drawDependencies() {
  const gantt = $('#gantt'); if (!gantt) return;
  const min = new Date(gantt.dataset.min), max = new Date(gantt.dataset.max);
  const track = $('.gantt-track', gantt);
  const line = $('#today-line');
  if (track && line) {
    const gRect = gantt.getBoundingClientRect(), tRect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (new Date()-min)/(max-min)));
    line.style.right = `${gRect.right - (tRect.right - ratio*tRect.width)}px`;
  }
  const svg = $('#dependency-layer'); if (!svg) return;
  const gRect = gantt.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${gantt.scrollWidth} ${gantt.scrollHeight}`);
  svg.style.width = `${gantt.scrollWidth}px`; svg.style.height = `${gantt.scrollHeight}px`;
  let paths = '';
  for (const task of state.tasks) {
    if (!task.dependency_id) continue;
    const from = $(`[data-gantt-task="${task.dependency_id}"]`, gantt);
    const to = $(`[data-gantt-task="${task.id}"]`, gantt);
    if (!from || !to) continue;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const x1 = a.left - gRect.left, y1 = a.top - gRect.top + a.height/2;
    const x2 = b.right - gRect.left, y2 = b.top - gRect.top + b.height/2;
    const mid = Math.max(18, Math.abs(x2-x1)/2);
    paths += `<path d="M ${x1} ${y1} C ${x1-mid} ${y1}, ${x2+mid} ${y2}, ${x2} ${y2}"/><circle cx="${x2}" cy="${y2}" r="3.5"/>`;
  }
  svg.innerHTML = paths;
}

function allSubmissions() {
  return visibleTasks().flatMap(task => task.submissions.map(sub => ({...sub, task})))
    .sort((a,b) => new Date(b.created_at)-new Date(a.created_at));
}

function renderFiles() {
  let subs = allSubmissions();
  let taskFiles = state.tasks.flatMap(task => (task.attachments || []).map(file => ({...file, task})));
  if (state.fileFilter !== 'all') { subs = subs.filter(s => String(s.task.assignee_id) === String(state.fileFilter)); taskFiles = taskFiles.filter(file => String(file.task.assignee_id) === String(state.fileFilter)); }
  if (state.search.trim()) {
    const q = state.search.trim().toLowerCase();
    subs = subs.filter(s => `${s.file_name} ${s.task.title} ${s.user_name}`.toLowerCase().includes(q));
    taskFiles = taskFiles.filter(file => `${file.file_name} ${file.task.title} ${file.uploader_name || ''}`.toLowerCase().includes(q));
  }
  return `<div class="view-head reveal"><div><span class="eyebrow">Deliverables</span><h2>الملفات والتسليمات</h2><p>ملفات المهام المرسلة للعمل عليها، وكل نسخة تسليم محفوظة بملفها وملاحظتها وتاريخها.</p></div></div>
  <div class="toolbar reveal">
    <button class="filter-btn ${state.fileFilter==='all'?'active':''}" data-file-filter="all">كل التسليمات</button>
    ${isManager() ? employees().map(p => `<button class="filter-btn ${String(state.fileFilter)===String(p.id)?'active':''}" data-file-filter="${p.id}">${avatar(p,'avatar-xs')} ${esc(p.name)}</button>`).join('') : ''}
    <span class="pill" style="margin-inline-start:auto">${taskFiles.length} ملف مهمة · ${subs.length} نسخة تسليم</span>
  </div>
  <section class="card panel reveal" style="margin-bottom:18px">
    <div class="section-head"><div><h2 style="font-size:21px">ملفات المهام المرفقة</h2><p>${isManager() ? 'الملفات المرسلة إلى الفريق للعمل عليها.' : 'الملفات التي أرسلها المدير مع مهامك.'}</p></div><span class="pill">${taskFiles.length} ملف</span></div>
    <div style="display:grid;gap:10px">${taskFiles.length ? taskFiles.map(file => `<article style="display:flex;align-items:center;gap:12px;background:#f7fafb;border:1px solid var(--line);border-radius:16px;padding:13px"><span class="file-icon">${icon('file')}</span><div style="min-width:0"><strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(file.file_name)}</strong><span class="muted small">${esc(file.task.title)} · ${fileSize(file.file_size)} · ${fmtDate(file.created_at,true)}</span></div><div style="display:flex;gap:7px;margin-inline-start:auto;flex-wrap:wrap"><button class="btn btn-ghost btn-sm" data-open-task="${file.task.id}">فتح المهمة</button><a class="btn btn-primary btn-sm" href="${file.download_url}" download="${esc(file.file_name)}">${icon('download','icon icon-sm')} تنزيل</a></div></article>`).join('') : '<div class="empty">لا توجد ملفات مرفقة مع المهام بعد.</div>'}</div>
  </section>
  <div class="card table-wrap reveal"><table class="data-table"><thead><tr><th>الملف</th><th>المهمة</th><th>صاحب التسليم</th><th>النسخة</th><th>التاريخ</th><th>الحالة</th><th></th></tr></thead>
  <tbody>${subs.length ? subs.map(sub => `<tr>
    <td><div class="file-cell"><span class="file-icon">${icon('file')}</span><div><strong>${esc(sub.file_name || 'ملاحظة بدون ملف')}</strong><span>${sub.file_size ? fileSize(sub.file_size) : 'تسليم نصي'}${sub.note ? ` · ${esc(sub.note.slice(0,55))}` : ''}</span></div></div></td>
    <td><button class="btn btn-ghost btn-sm" data-open-task="${sub.task.id}">${esc(sub.task.title)}</button></td>
    <td>${esc(sub.user_name)}</td><td><span class="pill">v${sub.version}</span></td><td>${fmtDate(sub.created_at,true)}</td>
    <td><span class="pill status-${sub.task.status}">${statusLabels[sub.task.status]}</span></td>
    <td>${sub.download_url ? `<a class="btn btn-soft btn-sm" href="${sub.download_url}" download="${esc(sub.file_name || 'ملف التسليم')}" title="تنزيل الملف">${icon('download','icon icon-sm')} تنزيل</a>` : ''}</td>
  </tr>`).join('') : '<tr><td colspan="7"><div class="empty">لا توجد تسليمات بعد. عند تسليم أي مهمة ستظهر نسختها هنا.</div></td></tr>'}</tbody></table></div>`;
}


function renderEmailPanel() {
  const status = state.emailStatus || {configured:false, counts:{}, recipients:state.users.map(u => ({...u, has_email:Boolean(u.email)}))};
  const counts = status.counts || {};
  const recipients = status.recipients?.length ? status.recipients : state.users.map(u => ({...u, has_email:Boolean(u.email)}));
  return `<section class="card panel email-panel reveal">
    <div class="email-panel-head">
      <div><span class="eyebrow">Email Notifications</span><h3>ربط إشعارات البريد</h3>
      <p>كل إشعار يظهر داخل المنصة يُرسل أيضًا إلى إيميل صاحبه: مهمة جديدة، تحديث أو حذف مهمة، ملفات مرفقة، تسليم، طلب تعديل، اعتماد، تغير حالة، ورسائل الشات.</p></div>
      <span class="pill ${status.configured ? 'status-completed' : 'status-revision'}">${status.configured ? 'البريد مربوط' : 'بانتظار بيانات المرسل'}</span>
    </div>
    <div class="email-meta">
      <span>${icon('mail','icon icon-sm')} المرسل: <b dir="ltr">${esc(status.from || 'لم يُضبط بعد')}</b></span>
      <span>الخادم: <b dir="ltr">${esc(status.host || 'SMTP غير مضبوط')}</b>${status.host ? `:${status.port}` : ''}</span>
      <span>تم إرسالها: <b>${counts.sent || 0}</b></span>
      <span>في الانتظار: <b>${(counts.queued || 0) + (counts.retry || 0)}</b></span>
      <span>فشلت: <b>${counts.failed || 0}</b></span>
      ${counts.failed ? `<button class="btn btn-soft btn-sm" data-email-retry>إعادة محاولة الفاشلة</button>` : ''}
    </div>
    <div class="email-recipients">${recipients.map(user => `<div class="email-recipient">
      <div><strong>${esc(user.name)}</strong><span>${esc(user.title || roleLabels[user.role] || '')}</span><b dir="ltr">${esc(user.email || 'لا يوجد إيميل')}</b></div>
      <span class="pill ${user.has_email ? 'status-completed' : 'status-blocked'}">${user.has_email ? 'الإيميل جاهز' : 'الإيميل ناقص'}</span>
      <button class="btn btn-primary btn-sm" data-edit-account="${user.id}">${icon('edit','icon icon-sm')} ${user.has_email ? 'تغيير الإيميل' : 'إضافة إيميل'}</button>
      <button class="btn btn-soft btn-sm" data-email-test="${user.id}" ${!status.configured || !user.has_email ? 'disabled' : ''}>إرسال اختبار</button>
    </div>`).join('')}</div>
    ${!status.configured ? '<p class="email-note">إيميلات المستلمين مربوطة بالحسابات، لكن الإرسال الفعلي يحتاج بريد مرسل وخدمة SMTP أو مزود بريد معتمد. بعد إضافة بيانات المرسل ستعمل الإشعارات تلقائيًا دون تغيير إيميلات الفريق.</p>' : ''}
  </section>`;
}

function renderAccounts() {
  if (!isAdmin()) return '<div class="empty">هذه الصفحة للمشرف العام (Admin) فقط.</div>';
  const q = state.accountSearch.trim().toLowerCase();
  const users = state.users.filter(u => !q || `${u.name} ${u.title} ${u.username} ${u.email}`.toLowerCase().includes(q));
  return `<div class="view-head reveal"><div><span class="eyebrow">إدارة النظام</span><h2>إدارة الحسابات</h2><p>أنشئ حسابات الموظفين وعدّل بياناتهم وصورهم وصلاحياتهم.</p></div>
    <button class="btn btn-primary" data-action="new-account">${icon('plus')} حساب جديد</button></div>
  ${renderEmailPanel()}
  <div class="toolbar reveal"><div class="search-box">${icon('search','icon icon-sm')}<input id="account-search" placeholder="ابحث بالاسم أو المسمى أو اسم المستخدم..." value="${esc(state.accountSearch)}"></div><span class="pill">${users.length} حساب</span></div>
  <div class="accounts-grid">${users.map((user,index) => `<article class="card account-card reveal reveal-${(index%3)+1}">
    <div class="account-top">${avatar(user,'avatar-lg',true)}<div><h3>${esc(user.name)}</h3><p>${esc(user.title)} · ${roleLabels[user.role] || user.role}</p></div><span class="pill ${user.active ? 'status-completed' : 'status-blocked'}" style="margin-inline-start:auto">${user.active ? 'نشط' : 'معطل'}</span></div>
    <div class="account-details">
      <span>${icon('user','icon icon-sm')}<b dir="ltr">${esc(user.username)}</b></span>
      <span>${icon('mail','icon icon-sm')}<b>${esc(user.email || 'لا يوجد إيميل')}</b></span>
      <span>${icon('phone','icon icon-sm')}<b dir="ltr">${esc(user.phone || 'لا يوجد رقم')}</b></span>
    </div>
    <div class="team-actions"><button class="btn btn-soft btn-sm" data-profile="${user.id}">الملف التعريفي</button><button class="btn btn-primary btn-sm" data-edit-account="${user.id}">${icon('edit','icon icon-sm')} تعديل الحساب</button></div>
  </article>`).join('')}</div>`;
}

function renderSettings() {
  const me = state.me;
  return `<div class="view-head reveal"><div><span class="eyebrow">Profile & Settings</span><h2>${isManager() ? 'الإعدادات' : 'ملفي والإعدادات'}</h2><p>بياناتك الشخصية وكلمة المرور${isManager() ? ' وبيانات المشروع' : ''}.</p></div></div>
  <div class="settings-grid">
    <section class="card panel reveal" style="padding:0;overflow:hidden">
      <div class="profile-banner"></div>
      <div class="profile-summary">${avatar(me,'avatar-xl')}<div><h3>${esc(me.name)}</h3><p>${esc(me.title)} · ${roleLabels[me.role]}</p></div></div>
      <form id="profile-form" style="padding:0 22px 22px;display:grid;gap:15px">
        <div class="form-grid">
          <div class="field"><label>الاسم الكامل</label><input class="input" name="name" value="${esc(me.name)}" required></div>
          <div class="field"><label>المسمى الوظيفي</label><input class="input" value="${esc(me.title)}" disabled></div>
          <div class="field"><label>الإيميل</label><input class="input" name="email" type="email" value="${esc(me.email || '')}"></div>
          <div class="field"><label>رقم الهاتف</label><input class="input" name="phone" value="${esc(me.phone || '')}"></div>
          <div class="field span-2"><label>الصورة الشخصية</label><label class="upload-box">${icon('upload')}<strong style="display:block;margin-top:7px">اختر صورة جديدة</strong><span class="muted small">PNG أو JPG، وستظهر في الجدول والشات والملف التعريفي</span><input type="file" name="avatar" accept="image/*"></label></div>
        </div>
        <button class="btn btn-primary" type="submit">${icon('check')} حفظ بياناتي</button>
      </form>
    </section>
    <div style="display:grid;gap:18px">
      <section class="card panel reveal reveal-2"><h3>تغيير كلمة المرور</h3><p class="panel-sub">${me.must_change_password ? 'كلمة المرور الحالية مؤقتة، غيّرها الآن.' : 'استخدم كلمة مرور قوية لا تقل عن 8 أحرف.'}</p>
        <form id="password-form" style="display:grid;gap:14px">
          <div class="field"><label>كلمة المرور الحالية</label><input class="input" name="current_password" type="password" required></div>
          <div class="field"><label>كلمة المرور الجديدة</label><input class="input" name="new_password" type="password" minlength="8" required></div>
          <button class="btn btn-soft" type="submit">${icon('lock')} تحديث كلمة المرور</button>
        </form>
      </section>
      ${isManager() ? `<section class="card panel reveal reveal-3"><h3>بيانات المشروع</h3><p class="panel-sub">تظهر في الشريط الجانبي وعناوين المنصة.</p>
        <form id="project-settings-form" style="display:grid;gap:14px">
          <div class="field"><label>اسم المشروع</label><input class="input" name="project_name" value="${esc(state.settings.project_name || '')}"></div>
          <div class="field"><label>وصف مختصر</label><input class="input" name="project_subtitle" value="${esc(state.settings.project_subtitle || '')}"></div>
          <button class="btn btn-primary" type="submit">${icon('check')} حفظ بيانات المشروع</button>
        </form>
      </section>` : ''}
      <section class="card panel reveal reveal-4"><h3>الإشعارات</h3><p class="panel-sub">كل إشعار يصلك داخل المنصة تصلك نسخة منه على إيميلك المسجل: ${esc(me.email || 'لا يوجد إيميل مسجل')}.</p>
        <span class="pill status-completed">داخل المنصة مفعلة</span> <span class="pill ${me.email ? 'status-completed' : 'status-blocked'}">${me.email ? 'الإيميل مربوط بالحساب' : 'أضف إيميلك'}</span>
      </section>
    </div>
  </div>`;
}

function conversationPeople() {
  return [{id:'group', name:'محادثة المشروع', title:'كل فريق المشروع', avatar_url:'/assets/logo.svg', color:'#2d716e', online:true},
    ...state.users.filter(u => u.id !== state.me.id)];
}

function renderFullChat() {
  const peer = String(state.fullChatPeer || 'group');
  return `<div class="view-head reveal"><div><span class="eyebrow">Messages</span><h2>المحادثات</h2><p>تواصل سريع بالنص والملفات والرسائل الصوتية.</p></div></div>
  <section class="card full-chat reveal" id="full-chat">
    <aside class="conversation-list">
      ${conversationPeople().map(person => `<button class="conversation-item ${peer===String(person.id)?'active':''}" data-full-chat="${person.id}">
        ${person.id === 'group' ? `<span class="avatar"><img src="/assets/logo.svg" alt="محادثة المشروع"></span>` : avatar(person,'',true)}
        <span style="min-width:0"><strong>${esc(person.name)}</strong><span>${esc(person.title)}</span></span>
        ${state.unread[String(person.id)] ? `<span class="badge">${state.unread[String(person.id)]}</span>` : ''}
      </button>`).join('')}
    </aside>
    <div id="full-chat-window">${chatWindowHtml(peer, true)}</div>
  </section>`;
}

function peerInfo(peer) {
  if (String(peer) === 'group') return {id:'group',name:'محادثة المشروع',title:'كل فريق المشروع',online:true,color:'#2d716e',avatar_url:'/assets/logo.svg'};
  return userById(peer) || {id:peer,name:'مستخدم',title:'',online:false,color:'#2d716e'};
}

function chatWindowHtml(peer, full = false) {
  const person = peerInfo(peer);
  const messages = state.chatMessages[String(peer)] || [];
  const attachment = state.chatAttachments[String(peer)];
  return `<section class="chat-window ${full ? 'full' : ''}" data-chat-window="${peer}">
    <header class="chat-head" data-chat-head="${peer}">
      ${String(peer)==='group' ? `<span class="avatar avatar-sm"><img src="/assets/logo.svg" alt="محادثة المشروع"></span>` : avatar(person,'avatar-sm',true)}
      <div><strong>${esc(person.name)}</strong><span>${String(peer)==='group' ? 'محادثة جماعية' : person.online ? 'متصل الآن' : esc(person.title || 'غير متصل')}</span></div>
      <div class="chat-head-actions">
        ${full ? '' : `<button data-chat-expand="${peer}" title="تكبير">${icon('expand','icon icon-sm')}</button><button data-chat-minimize="${peer}" title="تصغير">${icon('minus','icon icon-sm')}</button><button data-chat-close="${peer}" title="إغلاق">${icon('x','icon icon-sm')}</button>`}
      </div>
    </header>
    <div class="chat-messages" data-chat-messages="${peer}">
      ${messages.length ? messages.map(messageHtml).join('') : `<div class="empty">${icon('chat','icon-lg')}<p>ابدأ المحادثة برسالة أو ملف أو فويس.</p></div>`}
    </div>
    <form class="chat-compose" data-chat-form="${peer}">
      <div class="chat-attachment ${attachment ? 'show' : ''}">${icon('paperclip','icon icon-sm')}<span>${esc(attachment?.name || '')}</span><button type="button" data-remove-attachment="${peer}">${icon('x','icon icon-sm')}</button></div>
      <div class="chat-compose-row">
        <label class="chat-tool" title="إرفاق ملف">${icon('paperclip','icon icon-sm')}<input type="file" data-chat-file="${peer}" hidden></label>
        <button class="chat-tool" type="button" data-record="${peer}" title="تسجيل صوتي">${icon('mic','icon icon-sm')}</button>
        <textarea class="chat-input" data-chat-input="${peer}" rows="1" placeholder="اكتب رسالة..."></textarea>
        <button class="chat-send" type="submit" title="إرسال">${icon('send','icon icon-sm')}</button>
      </div>
    </form>
  </section>`;
}

function messageHtml(message) {
  const sender = userById(message.sender_id);
  let content = '';
  if (message.kind === 'voice' && message.download_url) {
    content = `<audio controls preload="metadata" src="${message.download_url}"></audio>`;
  } else if (message.download_url) {
    content = `<div class="message-file-card">
      <span class="message-file-icon">${icon('file')}</span>
      <span class="message-file-info"><strong>${esc(message.file_name || 'ملف مرفق')}</strong><small>${fileSize(message.file_size)}</small></span>
      <span class="message-file-actions">
        <a href="${message.download_url}" target="_blank" rel="noopener">فتح</a>
        <a href="${message.download_url}" download="${esc(message.file_name || 'ملف')}">${icon('download','icon icon-sm')} تنزيل</a>
      </span>
    </div>`;
  }
  if (message.body) content += `<div>${esc(message.body).replace(/\n/g,'<br>')}</div>`;
  return `<div class="message-row ${message.mine ? 'mine' : 'theirs'}">
    ${message.mine ? '' : avatar(sender,'avatar-xs')}
    <div class="message-bubble">${message.group_chat && !message.mine ? `<span class="message-sender">${esc(message.sender_name)}</span>` : ''}${content}<span class="message-time">${fmtTime(message.created_at)}</span></div>
  </div>`;
}

function renderChatDock() {
  if (!state.me) { const root = $('#chat-root'); if (root) root.innerHTML = ''; return; }
  const people = conversationPeople();
  let root = $('#chat-root');
  let dock = $('.chat-dock', root);
  if (!dock) {
    root.innerHTML = '<div class="chat-dock"></div><div class="chat-windows"></div>';
    dock = $('.chat-dock', root);
  }
  dock.innerHTML = people.map(person => `
    <button class="dock-avatar" data-open-chat="${person.id}" aria-label="محادثة ${esc(person.name)}">
      ${person.id === 'group' ? `<span class="avatar"><img src="/assets/logo.svg" alt="محادثة المشروع"></span>` : avatar(person,'',true)}
      ${state.unread[String(person.id)] ? `<span class="badge">${state.unread[String(person.id)]}</span>` : ''}
      <span class="dock-label">${esc(person.name)}<br><small style="opacity:.7">${esc(person.title)}</small></span>
    </button>`).join('');
  bindChatDock();
}

function renderChatWindows() {
  const wrap = $('.chat-windows');
  if (!wrap) return;
  wrap.innerHTML = state.openChats.slice(-3).map(peer => chatWindowHtml(peer)).join('');
  bindChatWindows();
  $$('[data-chat-messages]').forEach(el => { el.scrollTop = el.scrollHeight; });
}

async function fetchMessages(peer, render = true, forceScroll = false) {
  const existingBox = $(`[data-chat-messages="${peer}"]`);
  const wasNearBottom = !existingBox || existingBox.scrollHeight - existingBox.scrollTop - existingBox.clientHeight < 140;
  const previousScrollTop = existingBox?.scrollTop || 0;
  const data = await api(`/api/messages?peer=${encodeURIComponent(peer)}`);
  state.chatMessages[String(peer)] = data.messages;
  await api('/api/messages/read', jsonOptions('POST', {peer:String(peer)}));
  state.unread[String(peer)] = 0;
  updateBadges(); renderChatDock();
  if (render) {
    if (state.view === 'chats' && String(state.fullChatPeer) === String(peer)) {
      $('#full-chat-window').innerHTML = chatWindowHtml(peer, true);
      bindChatWindows();
      const box = $(`[data-chat-messages="${peer}"]`);
      if (box) box.scrollTop = (forceScroll || wasNearBottom) ? box.scrollHeight : previousScrollTop;
    } else {
      renderChatWindows();
      const box = $(`[data-chat-messages="${peer}"]`);
      if (box && !forceScroll && !wasNearBottom) box.scrollTop = previousScrollTop;
    }
  }
  return data.messages;
}

async function openChat(peer) {
  peer = String(peer);
  if (window.innerWidth <= 820) {
    state.fullChatPeer = peer; state.view = 'chats'; renderApp();
    await fetchMessages(peer); return;
  }
  if (!state.openChats.includes(peer)) state.openChats.push(peer);
  state.openChats = state.openChats.slice(-3);
  renderChatWindows();
  try { await fetchMessages(peer); } catch (err) { toast(err.message,'error'); }
  setTimeout(() => $(`[data-chat-input="${peer}"]`)?.focus(), 80);
}

function closeOverlay() { $('#overlay-root').innerHTML = ''; }

function openModal(title, subtitle, body, foot = '') {
  $('#overlay-root').innerHTML = `<div class="modal-wrap" data-close-overlay>
    <section class="modal" role="dialog" aria-modal="true">
      <header class="modal-head"><div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div><button class="icon-btn" style="margin-inline-start:auto" data-close-overlay>${icon('x')}</button></header>
      <div class="modal-body">${body}</div>${foot ? `<footer class="modal-foot">${foot}</footer>` : ''}
    </section></div>`;
  $$('[data-close-overlay]').forEach(el => el.addEventListener('click', event => {
    if (event.target === el || el.tagName === 'BUTTON') closeOverlay();
  }));
}

function localInputValue(value) {
  const d = value ? new Date(value) : new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0,16);
}

function taskForm(task = null) {
  const start = task?.start_at || new Date().toISOString();
  const due = task?.due_at || new Date(Date.now() + 7*86400000).toISOString();
  return `<form id="task-form" class="form-grid">
    <div class="field span-2"><label>عنوان المهمة</label><input class="input" name="title" required value="${esc(task?.title || '')}" placeholder="مثال: إعداد النسخة الأولى من..."></div>
    <div class="field span-2"><label>وصف المهمة والمخرجات المطلوبة</label><textarea class="textarea" name="description" placeholder="اكتب المطلوب بوضوح ومعايير القبول...">${esc(task?.description || '')}</textarea></div>
    <div class="field"><label>المسؤول</label><select class="select" name="assignee_id" required>${employees().map(p => `<option value="${p.id}" ${task?.assignee_id===p.id?'selected':''}>${esc(p.name)} — ${esc(p.title)}</option>`).join('')}</select></div>
    <div class="field"><label>الأولوية</label><select class="select" name="priority">${Object.entries(priorityLabels).map(([v,l]) => `<option value="${v}" ${task?.priority===v?'selected':''}>${l}</option>`).join('')}</select></div>
    <div class="field"><label>تاريخ ووقت البداية</label><input class="input" type="datetime-local" name="start_at" required value="${localInputValue(start)}"></div>
    <div class="field"><label>تاريخ ووقت التسليم</label><input class="input" type="datetime-local" name="due_at" required value="${localInputValue(due)}"></div>
    <div class="field"><label>الحالة</label><select class="select" name="status">${Object.entries(statusLabels).map(([v,l]) => `<option value="${v}" ${task?.status===v?'selected':''}>${l}</option>`).join('')}</select></div>
    <div class="field"><label>تعتمد على مهمة</label><select class="select" name="dependency_id"><option value="">بدون اعتماد</option>${state.tasks.filter(t => t.id !== task?.id).map(t => `<option value="${t.id}" ${task?.dependency_id===t.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select></div>
    <div class="field span-2"><label>ملفات المهمة للمسؤول</label>
      <label class="upload-box">${icon('upload','icon-lg')}<strong style="display:block;margin-top:8px">أضف ملفات يشتغل عليها المسؤول</strong><span class="muted small">يمكن اختيار أكثر من ملف، وبأي نوع، وستظهر للمسؤول داخل المهمة للفتح والتنزيل</span><input type="file" name="attachments" id="task-attachments" multiple><div id="task-attachments-name" style="margin-top:10px;font-weight:900;color:var(--green);line-height:1.8"></div></label>
      ${task?.attachments?.length ? `<div style="display:grid;gap:8px;margin-top:10px">${task.attachments.map(file => `<div style="display:flex;align-items:center;gap:9px;background:#f4f8fa;border:1px solid var(--line);border-radius:13px;padding:10px 12px">${icon('file','icon icon-sm')}<strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(file.file_name)}</strong><span class="muted small">${fileSize(file.file_size)}</span><a class="btn btn-soft btn-sm" style="margin-inline-start:auto" href="${file.download_url}" download="${esc(file.file_name)}">${icon('download','icon icon-sm')} تنزيل</a></div>`).join('')}</div>` : ''}
    </div>
    <label class="field span-2" style="display:flex;align-items:center;gap:10px;background:#f4f8fa;border:1px solid var(--line);border-radius:14px;padding:13px"><input type="checkbox" name="milestone" ${task?.milestone?'checked':''}> هذه مرحلة رئيسية Milestone</label>
  </form>`;
}

function openTaskModal(task = null) {
  if (!isManager()) return;
  openModal(task ? 'تعديل المهمة' : 'مهمة جديدة', 'نسبة التقدم ستتحرك تلقائيًا مع الوقت، والتسليم يجعلها 100%.', taskForm(task),
    `${task ? `<button class="btn btn-danger-soft" data-delete-task="${task.id}" style="margin-inline-end:auto">${icon('trash')} حذف نهائي</button>` : ''}<button class="btn btn-ghost" data-close-overlay>إلغاء</button><button class="btn btn-primary" id="save-task">${icon('check')} ${task ? 'حفظ التعديلات' : 'إنشاء وتوكيل المهمة'}</button>`);
  $$('[data-delete-task]').forEach(el => el.addEventListener('click', () => openDeleteTaskModal(state.tasks.find(t => t.id === Number(el.dataset.deleteTask)))));
  $('#task-attachments')?.addEventListener('change', event => {
    const files = [...event.target.files];
    $('#task-attachments-name').innerHTML = files.map(file => `${esc(file.name)} · ${fileSize(file.size)}`).join('<br>');
  });
  $('#save-task').addEventListener('click', async () => {
    const form = $('#task-form');
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    data.set('start_at', new Date(data.get('start_at')).toISOString());
    data.set('due_at', new Date(data.get('due_at')).toISOString());
    data.set('milestone', data.has('milestone') ? 'true' : 'false');
    if (![...data.getAll('attachments')].some(file => file?.size)) data.delete('attachments');
    try {
      await api(task ? `/api/tasks/${task.id}` : '/api/tasks', {method:task ? 'PATCH' : 'POST', body:data});
      closeOverlay(); toast(task ? 'تم حفظ تعديلات المهمة' : 'تم إنشاء المهمة وإشعار المسؤول');
      await loadApp(true);
    } catch (err) { toast(err.message,'error'); }
  });
}

function openDeleteTaskModal(task) {
  if (!task || !isManager()) return;
  const filesCount = (task.attachments?.length || 0) + (task.submissions?.filter(sub => sub.file_name).length || 0);
  openModal('حذف المهمة نهائيًا', 'هذا الإجراء لا يمكن التراجع عنه.', `
    <div class="delete-warning">
      <span class="delete-warning-icon">${icon('trash','icon-lg')}</span>
      <div>
        <strong>${esc(task.title)}</strong>
        <p>ستُحذف المهمة نهائيًا من الجدول الزمني ولوحة المشروع وعملي اليوم، مع ${task.submissions?.length || 0} نسخة تسليم و${filesCount} ملف مرتبط بها. سيصل المسؤول إشعار بالحذف داخل المنصة وعلى الإيميل.</p>
      </div>
    </div>`,
    `<button class="btn btn-ghost" data-close-overlay>إلغاء</button><button class="btn btn-danger" id="confirm-delete-task">${icon('trash')} نعم، حذف نهائي</button>`);
  $('#confirm-delete-task').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    try {
      await api(`/api/tasks/${task.id}`, {method:'DELETE'});
      closeOverlay();
      toast('تم حذف المهمة نهائيًا');
      await loadApp(true);
    } catch (err) {
      event.currentTarget.disabled = false;
      toast(err.message,'error');
    }
  });
}

function openTaskDrawer(taskId) {
  const task = state.tasks.find(t => t.id === Number(taskId));
  if (!task) return;
  const mine = task.assignee_id === state.me.id;
  const canSubmit = mine && task.status !== 'completed';
  const canReview = isManager() && task.status === 'review';
  $('#overlay-root').innerHTML = `<div class="scrim" data-close-overlay></div>
  <aside class="drawer" role="dialog" aria-modal="true">
    <header class="drawer-head">
      <div style="min-width:0"><span class="pill status-${task.status}">${task.overdue && task.status!=='completed' ? 'متأخرة' : statusLabels[task.status]}</span>
      <h2>${esc(task.title)}</h2><p class="muted" style="margin:0;line-height:1.75">${esc(task.description || 'لا يوجد وصف إضافي.')}</p></div>
      <button class="icon-btn" style="margin-inline-start:auto" data-close-overlay>${icon('x')}</button>
    </header>
    <div class="drawer-body">
      <section class="card panel">
        <div style="display:flex;align-items:center;gap:13px">${avatar(task.assignee,'avatar-lg',true)}<div><strong style="font-size:18px">${esc(task.assignee?.name || '')}</strong><div class="muted small">${esc(task.assignee?.title || '')}</div></div>
        <div style="margin-inline-start:auto;text-align:left"><strong style="font-family:Tajawal;font-size:34px">${task.progress}%</strong><div class="muted small">تقدم تلقائي</div></div></div>
        <div class="progress" style="height:11px;margin-top:17px"><span style="width:${task.progress}%"></span></div>
        <div class="detail-grid" style="margin-top:17px">
          <div class="detail-box"><span>البداية</span><strong>${fmtDate(task.start_at,true)}</strong></div>
          <div class="detail-box"><span>موعد التسليم</span><strong>${fmtDate(task.due_at,true)}<br><small class="muted">${relative(task.due_at)}</small></strong></div>
          <div class="detail-box"><span>الأولوية</span><strong class="priority-${task.priority}">${priorityLabels[task.priority]}</strong></div>
          <div class="detail-box"><span>أنشأها</span><strong>${esc(task.creator?.name || 'مدير المشروع')}</strong></div>
        </div>
        <div style="display:flex;gap:9px;flex-wrap:wrap;margin-top:17px">
          ${canSubmit ? `<button class="btn btn-primary" data-submit-task="${task.id}">${icon('upload')} تسليم المهمة</button>` : ''}
          ${mine && ['not_started','blocked'].includes(task.status) ? `<button class="btn btn-soft" data-task-status="${task.id}:in_progress">${icon('activity')} بدء التنفيذ</button>` : ''}
          ${mine && task.status === 'in_progress' ? `<button class="btn btn-soft" data-task-status="${task.id}:blocked">${icon('pause')} إعلان تعطل</button>` : ''}
          ${canReview ? `<button class="btn btn-primary" data-review-task="${task.id}:approve">${icon('check')} اعتماد نهائي</button><button class="btn btn-soft" data-review-task="${task.id}:revision">${icon('edit')} إرجاع للتعديل</button>` : ''}
          ${isManager() ? `<button class="btn btn-soft" data-edit-task="${task.id}">${icon('edit')} تعديل</button><button class="btn btn-ghost" data-delete-task="${task.id}" style="color:#bd3d47">${icon('trash')} حذف</button>` : ''}
          ${task.assignee_id !== state.me.id ? `<button class="btn btn-soft" data-open-chat="${task.assignee_id}">${icon('chat')} محادثة المسؤول</button>` : ''}
        </div>
      </section>
      <section>
        <div class="section-head"><div><h2 style="font-size:21px">ملفات المهمة</h2><p>الملفات التي أرسلها المدير للمسؤول للعمل عليها.</p></div><span class="pill">${task.attachments?.length || 0} ملف</span></div>
        <div style="display:grid;gap:10px">${task.attachments?.length ? task.attachments.map(file => `
          <article class="submission-card" style="display:flex;align-items:center;gap:12px">
            <span class="file-icon">${icon('file')}</span>
            <div style="min-width:0"><strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(file.file_name)}</strong><span class="muted small">${fileSize(file.file_size)} · أضافه ${esc(file.uploader_name || 'مدير المشروع')} · ${fmtDate(file.created_at,true)}</span></div>
            <div style="display:flex;gap:7px;margin-inline-start:auto;flex-wrap:wrap"><a class="btn btn-primary btn-sm" href="${file.download_url}" download="${esc(file.file_name)}">${icon('download','icon icon-sm')} تنزيل</a><a class="btn btn-soft btn-sm" href="${file.download_url}" target="_blank" rel="noopener">فتح</a></div>
          </article>`).join('') : '<div class="card empty">لا توجد ملفات مرفقة مع هذه المهمة.</div>'}</div>
      </section>
      <section>
        <div class="section-head"><div><h2 style="font-size:21px">نسخ التسليم</h2><p>كل ملف وملاحظة محفوظة بتاريخها.</p></div><span class="pill">${task.submissions.length} نسخة</span></div>
        <div style="display:grid;gap:12px">${task.submissions.length ? task.submissions.map(sub => `
          <article class="submission-card">
            <div class="submission-head">${avatar(userById(sub.user_id),'avatar-sm')}<div><strong>${esc(sub.user_name)}</strong><div class="muted small">النسخة ${sub.version} · ${fmtDate(sub.created_at,true)}</div></div><span class="pill" style="margin-inline-start:auto">v${sub.version}</span></div>
            ${sub.note ? `<p>${esc(sub.note)}</p>` : ''}
            ${sub.download_url ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn btn-primary btn-sm" href="${sub.download_url}" download="${esc(sub.file_name || 'ملف التسليم')}">${icon('download','icon icon-sm')} تنزيل</a><a class="btn btn-soft btn-sm" href="${sub.download_url}" target="_blank" rel="noopener">${icon('file','icon icon-sm')} ${esc(sub.file_name)} · ${fileSize(sub.file_size)}</a></div>` : '<span class="pill">تسليم بملاحظة</span>'}
          </article>`).join('') : '<div class="card empty">لم يتم تسليم المهمة بعد.</div>'}</div>
      </section>
      <section class="card panel"><h3>سجل المهمة</h3><p class="panel-sub">الإنشاء والتسليمات وقرارات المراجعة.</p>
        <div class="timeline-list">${task.events.length ? task.events.map(event => `<div class="activity-item"><span class="activity-icon">${icon(event.kind==='approved'?'check':event.kind==='submitted'?'upload':event.kind==='revision'?'edit':'activity','icon icon-sm')}</span><div><p><strong>${esc(event.user_name || '')}</strong> — ${esc(event.note || event.kind)}</p><time>${fmtDate(event.created_at,true)}</time></div></div>`).join('') : '<div class="empty">لا توجد أحداث مسجلة.</div>'}</div>
      </section>
    </div>
  </aside>`;
  bindOverlayActions();
}

function openSubmitModal(task) {
  openModal('تسليم المهمة', task.title, `<form id="submit-form" style="display:grid;gap:16px">
    <label class="upload-box">${icon('upload','icon-lg')}<strong style="display:block;margin-top:9px">اختر ملف التسليم</strong><span class="muted small">أي نوع ملف مقبول، حتى 100MB</span><input type="file" name="file" id="submit-file"><div id="submit-file-name" style="margin-top:10px;font-weight:900;color:var(--green)"></div></label>
    <div class="field"><label>ملاحظة التسليم</label><textarea class="textarea" name="note" placeholder="اشرح ما تم تسليمه أو أي ملاحظة للمدير..."></textarea></div>
  </form>`, `<button class="btn btn-ghost" data-close-overlay>إلغاء</button><button class="btn btn-primary" id="confirm-submit">${icon('send')} إرسال التسليم</button>`);
  $('#submit-file').addEventListener('change', event => {
    const file = event.target.files[0];
    $('#submit-file-name').textContent = file ? `${file.name} · ${fileSize(file.size)}` : '';
  });
  $('#confirm-submit').addEventListener('click', async () => {
    const form = $('#submit-form'), data = new FormData(form);
    if (!data.get('file')?.size && !String(data.get('note') || '').trim()) return toast('أرفق ملفًا أو اكتب ملاحظة التسليم','error');
    try {
      await api(`/api/tasks/${task.id}/submit`, {method:'POST', body:data});
      closeOverlay(); toast('تم تسليم المهمة وأصبحت 100% بانتظار المراجعة');
      await loadApp(true);
    } catch (err) { toast(err.message,'error'); }
  });
  bindOverlayActions();
}

function openReviewModal(task, decision) {
  const approve = decision === 'approve';
  openModal(approve ? 'اعتماد المهمة نهائيًا' : 'إرجاع المهمة للتعديل', task.title,
    `<div class="field"><label>${approve ? 'ملاحظة الاعتماد (اختيارية)' : 'ما التعديل المطلوب؟'}</label><textarea class="textarea" id="review-note" placeholder="${approve ? 'شكرًا، تم اعتماد التسليم...' : 'اكتب التعديلات المطلوبة بوضوح...'}"></textarea></div>`,
    `<button class="btn btn-ghost" data-close-overlay>إلغاء</button><button class="btn ${approve ? 'btn-primary' : 'btn-danger'}" id="confirm-review">${icon(approve ? 'check' : 'edit')} ${approve ? 'اعتماد وإغلاق' : 'إرجاع للموظف'}</button>`);
  $('#confirm-review').addEventListener('click', async () => {
    const note = $('#review-note').value.trim();
    if (!approve && !note) return toast('اكتب ملاحظة التعديل المطلوب','error');
    try {
      await api(`/api/tasks/${task.id}/review`, jsonOptions('POST', {decision, note}));
      closeOverlay(); toast(approve ? 'تم اعتماد المهمة وإغلاقها' : 'تم إرجاع المهمة للتعديل');
      await loadApp(true);
    } catch (err) { toast(err.message,'error'); }
  });
  bindOverlayActions();
}

function accountForm(user = null) {
  return `<form id="account-form" class="form-grid">
    <div class="field"><label>الاسم الكامل</label><input class="input" name="name" required value="${esc(user?.name || '')}"></div>
    <div class="field"><label>المسمى الوظيفي</label><input class="input" name="title" required value="${esc(user?.title || '')}" placeholder="مثال: خبير إعلامي"></div>
    <div class="field"><label>الدور والصلاحية</label><select class="select" name="role">${Object.entries(roleLabels).map(([v,l]) => `<option value="${v}" ${user?.role===v?'selected':''}>${l}</option>`).join('')}</select></div>
    <div class="field"><label>اسم المستخدم</label><input class="input" name="username" dir="ltr" required ${user?'disabled':''} value="${esc(user?.username || '')}" placeholder="username"></div>
    <div class="field"><label>الإيميل</label><input class="input" name="email" type="email" value="${esc(user?.email || '')}"></div>
    <div class="field"><label>رقم الهاتف</label><input class="input" name="phone" value="${esc(user?.phone || '')}" placeholder="05xxxxxxxx"></div>
    <div class="field"><label>${user ? 'كلمة مرور جديدة (اختياري)' : 'كلمة مرور مؤقتة'}</label><input class="input" name="password" type="password" ${user?'':'required'} minlength="8" placeholder="8 أحرف على الأقل"></div>
    <div class="field"><label>لون الأفاتار</label><input class="input" name="color" type="color" value="${esc(user?.color || '#2d716e')}" style="height:48px;padding:5px"></div>
    <div class="field span-2"><label>الصورة الشخصية</label><label class="upload-box">${icon('upload')}<strong style="display:block;margin-top:7px">اختر صورة الموظف</strong><span class="muted small">ستظهر دائرية في الفريق والجدول والشات</span><input type="file" name="avatar" accept="image/*" id="account-avatar"><div id="account-avatar-name" style="margin-top:8px;font-weight:900;color:var(--green)"></div></label></div>
    ${user ? `<label class="field span-2" style="display:flex;align-items:center;gap:10px;background:#f4f8fa;border:1px solid var(--line);border-radius:14px;padding:13px"><input type="checkbox" name="active" ${user.active?'checked':''}> الحساب نشط ويمكنه تسجيل الدخول</label>` : ''}
  </form>`;
}

function openAccountModal(user = null) {
  openModal(user ? 'تعديل الحساب' : 'إنشاء حساب جديد', 'البيانات تظهر في الملف التعريفي والفريق والجدول الزمني والشات.', accountForm(user),
    `<button class="btn btn-ghost" data-close-overlay>إلغاء</button><button class="btn btn-primary" id="save-account">${icon('check')} ${user ? 'حفظ الحساب' : 'إنشاء الحساب'}</button>`);
  $('#account-avatar')?.addEventListener('change', event => {
    $('#account-avatar-name').textContent = event.target.files[0]?.name || '';
  });
  $('#save-account').addEventListener('click', async () => {
    const form = $('#account-form');
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    if (user) {
      data.set('active', data.has('active') ? 'true' : 'false');
      if (!data.get('password')) data.delete('password');
      if (!data.get('avatar')?.size) data.delete('avatar');
    } else if (!data.get('avatar')?.size) data.delete('avatar');
    try {
      await api(user ? `/api/users/${user.id}` : '/api/users', {method:user ? 'PATCH' : 'POST', body:data});
      closeOverlay(); toast(user ? 'تم تحديث الحساب' : 'تم إنشاء الحساب بنجاح');
      await loadApp(true);
    } catch (err) { toast(err.message,'error'); }
  });
  bindOverlayActions();
}

function openProfile(userId, anchor) {
  const user = userById(userId); if (!user) return;
  const rect = anchor?.getBoundingClientRect();
  const left = rect ? Math.max(14, Math.min(window.innerWidth - 364, rect.left - 150)) : 24;
  const top = rect ? Math.min(window.innerHeight - 430, rect.bottom + 12) : 90;
  $('#overlay-root').innerHTML = `<div class="scrim" data-close-overlay style="background:rgba(3,19,38,.28)"></div>
  <section class="profile-pop" style="left:${left}px;top:${Math.max(14,top)}px">
    <div class="profile-pop-cover"></div>
    <div class="profile-pop-body">
      ${avatar(user,'avatar-xl',true)}
      <h3>${esc(user.name)}</h3><p>${esc(user.title)} · ${user.online ? 'متصل الآن' : 'غير متصل'}</p>
      <div class="profile-contact">
        <span>${icon('mail','icon icon-sm')} ${esc(user.email || 'لا يوجد إيميل')}</span>
        <span>${icon('phone','icon icon-sm')} <b dir="ltr">${esc(user.phone || 'لا يوجد رقم')}</b></span>
        <span>${icon('shield','icon icon-sm')} ${roleLabels[user.role] || user.role}</span>
      </div>
      ${user.id !== state.me.id ? `<button class="btn btn-primary btn-block" data-open-chat="${user.id}">${icon('chat')} فتح الشات</button>` : user.id === state.me.id ? `<button class="btn btn-primary btn-block" data-nav-settings>تعديل ملفي</button>` : ''}
    </div>
  </section>`;
  bindOverlayActions();
}

function openNotifications() {
  $('#overlay-root').innerHTML = `<div class="scrim" data-close-overlay style="background:rgba(3,19,38,.22)"></div>
  <section class="notification-pop">
    <header class="notification-pop-head"><h3>الإشعارات</h3><button class="btn btn-ghost btn-sm" data-read-notifications>تحديد الكل كمقروء</button></header>
    ${state.notifications.length ? state.notifications.map(n => `<article class="notification-item ${n.is_read?'':'unread'}">
      <span class="activity-icon">${icon(n.kind.includes('task')?'tasks':n.kind==='approved'?'check':'bell','icon icon-sm')}</span>
      <div><strong>${esc(n.title)}</strong><p>${esc(n.body)}</p><time>${fmtDate(n.created_at,true)} · ${relative(n.created_at)}</time></div>
    </article>`).join('') : '<div class="empty">لا توجد إشعارات بعد.</div>'}
  </section>`;
  bindOverlayActions();
}

function bindOverlayActions() {
  $$('[data-close-overlay]').forEach(el => el.addEventListener('click', event => {
    if (event.target === el || el.tagName === 'BUTTON') closeOverlay();
  }));
  $$('[data-open-task]').forEach(el => el.addEventListener('click', () => openTaskDrawer(el.dataset.openTask)));
  $$('[data-submit-task]').forEach(el => el.addEventListener('click', () => openSubmitModal(state.tasks.find(t => t.id === Number(el.dataset.submitTask)))));
  $$('[data-review-task]').forEach(el => el.addEventListener('click', () => {
    const [id, decision] = el.dataset.reviewTask.split(':');
    openReviewModal(state.tasks.find(t => t.id === Number(id)), decision);
  }));
  $$('[data-edit-task]').forEach(el => el.addEventListener('click', () => openTaskModal(state.tasks.find(t => t.id === Number(el.dataset.editTask)))));
  $$('[data-delete-task]').forEach(el => el.addEventListener('click', () => openDeleteTaskModal(state.tasks.find(t => t.id === Number(el.dataset.deleteTask)))));
  $$('[data-task-status]').forEach(el => el.addEventListener('click', async () => {
    const [id,status] = el.dataset.taskStatus.split(':');
    try { await api(`/api/tasks/${id}/status`, jsonOptions('POST',{status})); closeOverlay(); toast('تم تحديث حالة المهمة'); await loadApp(true); }
    catch (err) { toast(err.message,'error'); }
  }));
  $$('[data-open-chat]').forEach(el => el.addEventListener('click', () => { closeOverlay(); openChat(el.dataset.openChat); }));
  $$('[data-nav-settings]').forEach(el => el.addEventListener('click', () => { closeOverlay(); navigate('settings'); }));
  $$('[data-read-notifications]').forEach(el => el.addEventListener('click', async () => {
    await api('/api/notifications/read', {method:'POST'});
    state.notifications.forEach(n => n.is_read = 1); updateBadges(); openNotifications();
  }));
}

function bindContent() {
  $$('[data-action]').forEach(el => el.addEventListener('click', async () => {
    const action = el.dataset.action;
    if (action === 'toggle-sidebar') { state.sidebarOpen = !state.sidebarOpen; $('#sidebar').classList.toggle('open', state.sidebarOpen); }
    if (action === 'new-task') openTaskModal();
    if (action === 'new-account') openAccountModal();
    if (action === 'notifications') openNotifications();
    if (action === 'open-chats') navigate('chats');
    if (action === 'logout') {
      await api('/api/logout', {method:'POST'}).catch(() => {});
      state.me = null; state.openChats = []; renderLogin();
    }
  }));
  $$('[data-open-task]').forEach(el => {
    el.addEventListener('click', () => openTaskDrawer(el.dataset.openTask));
    el.addEventListener('keydown', event => { if (event.key === 'Enter') openTaskDrawer(el.dataset.openTask); });
  });
  $$('[data-profile]').forEach(el => el.addEventListener('click', event => { event.stopPropagation(); openProfile(el.dataset.profile, el); }));
  $$('[data-open-chat]').forEach(el => el.addEventListener('click', () => openChat(el.dataset.openChat)));
  $$('[data-gantt-person]').forEach(el => el.addEventListener('click', () => { state.ganttPerson = el.dataset.ganttPerson; renderApp(); setTimeout(() => $('#timeline')?.scrollIntoView(), 30); }));
  const ganttStatus = $('#gantt-status');
  if (ganttStatus) ganttStatus.addEventListener('change', () => { state.ganttStatus = ganttStatus.value; renderApp(); setTimeout(() => $('#timeline')?.scrollIntoView(), 30); });
  $$('[data-status-timeline]').forEach(el => el.addEventListener('click', () => {
    state.ganttStatus = el.dataset.statusTimeline;
    state.ganttPerson = 'all';
    renderApp();
    navigate('timeline');
  }));
  $$('[data-person-timeline]').forEach(el => el.addEventListener('click', () => { state.ganttPerson = el.dataset.personTimeline; state.ganttStatus = 'all'; renderApp(); navigate('timeline'); }));
  $$('[data-kpi-action]').forEach(el => el.addEventListener('click', () => { const [view,status] = el.dataset.kpiAction.split(':'); if (status) { state.ganttStatus = status; renderApp(); } navigate(view); }));
  $$('[data-file-filter]').forEach(el => el.addEventListener('click', () => { state.fileFilter = el.dataset.fileFilter; renderApp(); }));
  $$('[data-email-test]').forEach(el => el.addEventListener('click', async () => {
    el.disabled = true;
    try {
      const result = await api('/api/email/test', {method:'POST', body:JSON.stringify({user_id:Number(el.dataset.emailTest)})});
      toast(result.status === 'sent' ? 'تم إرسال إيميل الاختبار بنجاح' : 'تمت إضافة إيميل الاختبار لقائمة الإرسال');
      await loadApp(true);
    } catch (err) { toast(err.message, 'error'); el.disabled = false; }
  }));
  $$('[data-email-retry]').forEach(el => el.addEventListener('click', async () => {
    try { await api('/api/email/retry', {method:'POST', body:'{}'}); toast('تمت إعادة محاولة الإيميلات الفاشلة'); await loadApp(true); }
    catch (err) { toast(err.message, 'error'); }
  }));
  $$('[data-edit-account]').forEach(el => el.addEventListener('click', () => openAccountModal(userById(el.dataset.editAccount))));
  const accountSearch = $('#account-search');
  if (accountSearch) accountSearch.addEventListener('input', () => {
    state.accountSearch = accountSearch.value;
    $('#content').innerHTML = renderAccounts(); bindContent();
    const next = $('#account-search'); next.focus(); next.setSelectionRange(next.value.length,next.value.length);
  });
  $$('[data-full-chat]').forEach(el => el.addEventListener('click', async () => {
    state.fullChatPeer = el.dataset.fullChat; renderApp(); await fetchMessages(state.fullChatPeer);
  }));

  const profileForm = $('#profile-form');
  if (profileForm) profileForm.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(profileForm);
    if (!data.get('avatar')?.size) data.delete('avatar');
    try { await api('/api/profile', {method:'PATCH', body:data}); toast('تم حفظ بياناتك'); await loadApp(true); }
    catch (err) { toast(err.message,'error'); }
  });
  const passwordForm = $('#password-form');
  if (passwordForm) passwordForm.addEventListener('submit', async event => {
    event.preventDefault();
    try { await api('/api/password', jsonOptions('POST', Object.fromEntries(new FormData(passwordForm)))); toast('تم تحديث كلمة المرور'); await loadApp(true); }
    catch (err) { toast(err.message,'error'); }
  });
  const projectForm = $('#project-settings-form');
  if (projectForm) projectForm.addEventListener('submit', async event => {
    event.preventDefault();
    try { await api('/api/settings', jsonOptions('PATCH', Object.fromEntries(new FormData(projectForm)))); toast('تم حفظ بيانات المشروع'); await loadApp(true); }
    catch (err) { toast(err.message,'error'); }
  });

  // Gantt tooltip
  let tooltip = $('.gantt-tooltip');
  if (!tooltip) { tooltip = document.createElement('div'); tooltip.className = 'gantt-tooltip'; document.body.append(tooltip); }
  $$('[data-gantt-task]').forEach(bar => {
    const task = state.tasks.find(t => t.id === Number(bar.dataset.ganttTask));
    bar.addEventListener('mouseenter', event => {
      tooltip.innerHTML = `<h4>${esc(task.title)}</h4>
        <p><strong>المسؤول:</strong> ${esc(task.assignee?.name || '')} — ${esc(task.assignee?.title || '')}</p>
        <p><strong>الحالة:</strong> ${statusLabels[task.status]} · <strong>التقدم:</strong> ${task.progress}%</p>
        <p><strong>المدة:</strong> ${fmtDate(task.start_at)} ← ${fmtDate(task.due_at)}</p>
        <p><strong>الوقت المتبقي:</strong> ${task.status==='completed' ? 'مكتملة' : relative(task.due_at)}</p>`;
      tooltip.classList.add('show');
    });
    bar.addEventListener('mousemove', event => {
      tooltip.style.left = `${Math.min(window.innerWidth - 310, event.clientX + 16)}px`;
      tooltip.style.top = `${Math.min(window.innerHeight - 210, event.clientY + 16)}px`;
    });
    bar.addEventListener('mouseleave', () => tooltip.classList.remove('show'));
    bar.addEventListener('click', () => { tooltip.classList.remove('show'); openTaskDrawer(task.id); });
  });
  bindChatWindows();
}

function bindChatDock() {
  $$('.chat-dock [data-open-chat]').forEach(el => el.addEventListener('click', () => openChat(el.dataset.openChat)));
}

function bindChatWindows() {
  $$('[data-chat-close]').forEach(el => el.addEventListener('click', event => {
    event.stopPropagation();
    state.openChats = state.openChats.filter(peer => peer !== el.dataset.chatClose);
    renderChatWindows();
  }));
  $$('[data-chat-minimize]').forEach(el => el.addEventListener('click', event => {
    event.stopPropagation();
    $(`[data-chat-window="${el.dataset.chatMinimize}"]`)?.classList.toggle('minimized');
  }));
  $$('[data-chat-expand]').forEach(el => el.addEventListener('click', async event => {
    event.stopPropagation();
    state.fullChatPeer = el.dataset.chatExpand;
    state.openChats = state.openChats.filter(peer => peer !== state.fullChatPeer);
    navigate('chats'); await fetchMessages(state.fullChatPeer);
  }));
  $$('[data-chat-file]').forEach(input => input.addEventListener('change', () => {
    const peer = input.dataset.chatFile;
    state.chatAttachments[peer] = input.files[0] || null;
    if (state.view === 'chats') { $('#full-chat-window').innerHTML = chatWindowHtml(peer,true); bindChatWindows(); }
    else renderChatWindows();
  }));
  $$('[data-remove-attachment]').forEach(el => el.addEventListener('click', () => {
    const peer = el.dataset.removeAttachment; delete state.chatAttachments[peer];
    if (state.view === 'chats') { $('#full-chat-window').innerHTML = chatWindowHtml(peer,true); bindChatWindows(); }
    else renderChatWindows();
  }));
  $$('[data-chat-form]').forEach(form => form.addEventListener('submit', async event => {
    event.preventDefault();
    const peer = form.dataset.chatForm;
    const input = $(`[data-chat-input="${peer}"]`, form);
    const data = new FormData();
    data.set('peer', peer);
    data.set('body', input.value.trim());
    if (state.chatAttachments[peer]) data.set('file', state.chatAttachments[peer]);
    if (!input.value.trim() && !state.chatAttachments[peer]) return;
    try {
      await api('/api/messages', {method:'POST', body:data});
      delete state.chatAttachments[peer];
      await fetchMessages(peer, true, true);
    } catch (err) { toast(err.message,'error'); }
  }));
  $$('[data-chat-input]').forEach(input => input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      input.closest('form').requestSubmit();
    }
  }));
  $$('[data-record]').forEach(btn => btn.addEventListener('click', () => toggleRecording(btn.dataset.record, btn)));
}

async function toggleRecording(peer, button) {
  const existing = state.recorders[peer];
  if (existing?.recorder?.state === 'recording') {
    existing.recorder.stop();
    button.classList.remove('recording');
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    toast('المتصفح لا يدعم تسجيل الصوت هنا','error'); return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    const recorder = new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = event => chunks.push(event.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(track => track.stop());
      const blob = new Blob(chunks, {type:recorder.mimeType || 'audio/webm'});
      const ext = blob.type.includes('mp4') ? 'm4a' : 'webm';
      const file = new File([blob], `voice-${Date.now()}.${ext}`, {type:blob.type});
      const data = new FormData(); data.set('peer',peer); data.set('kind','voice'); data.set('file',file);
      try { await api('/api/messages', {method:'POST', body:data}); toast('تم إرسال الرسالة الصوتية'); await fetchMessages(peer); }
      catch (err) { toast(err.message,'error'); }
      delete state.recorders[peer];
    };
    state.recorders[peer] = {recorder, stream};
    recorder.start();
    button.classList.add('recording');
    toast('جارٍ التسجيل... اضغط الميكروفون مرة أخرى للإرسال');
  } catch (_) { toast('لم يتم السماح باستخدام الميكروفون','error'); }
}

document.addEventListener('click', event => {
  const avatarEl = event.target.closest('[data-avatar-user]');
  if (avatarEl && !event.target.closest('[data-open-chat],[data-gantt-person],[data-file-filter],.conversation-item,.profile-pop')) {
    event.preventDefault(); event.stopPropagation();
    openProfile(avatarEl.dataset.avatarUser, avatarEl);
    return;
  }
  const toggle = event.target.closest('[data-action="toggle-password"]');
  if (toggle) {
    const input = $('#password');
    input.type = input.type === 'password' ? 'text' : 'password';
  }
  if (state.sidebarOpen && !event.target.closest('#sidebar') && !event.target.closest('[data-action="toggle-sidebar"]')) {
    state.sidebarOpen = false; $('#sidebar')?.classList.remove('open');
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeOverlay();
  const avatarEl = event.target.closest?.('[data-avatar-user]');
  if (avatarEl && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault(); openProfile(avatarEl.dataset.avatarUser, avatarEl);
  }
});
window.addEventListener('resize', () => requestAnimationFrame(drawDependencies));

(async function init() {
  try { await loadApp(); }
  catch (_) { renderLogin(); }
})();
