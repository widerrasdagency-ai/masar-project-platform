'use strict';
/* Project Management Platform — Arabic RTL team project management.
   Zero external dependencies: node:http + node:sqlite (Node >= 22.5).
   Roles are transparent: admin (system administrator), manager, employee. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const STATIC = path.join(ROOT, 'static');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const UPLOADS = path.join(DATA, 'uploads');
const AVATARS = path.join(DATA, 'avatars');
const DB_PATH = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(DATA, 'platform.db');
const APP_NAME = (process.env.APP_NAME || 'مسار').trim();

function envBool(name, def = false) {
  const v = process.env[name];
  if (v === undefined) return def;
  return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
}
const COOKIE_SECURE = envBool('COOKIE_SECURE', false);
const HOST = process.env.HOST || '0.0.0.0';
const PORT = parseInt(process.env.PORT || '3000', 10);
const MAX_UPLOAD = parseInt(process.env.MAX_UPLOAD_MB || '100', 10) * 1024 * 1024;
const SESSION_DAYS = 14;
const MANAGER_ROLES = new Set(['admin', 'manager']);
const ROLES = new Set(['admin', 'manager', 'employee']);
const TASK_STATUSES = new Set(['not_started', 'in_progress', 'review', 'revision', 'blocked', 'completed']);
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/* ---------- time (fixed UTC offset, default +03:00; set TZ_OFFSET_HOURS) ---------- */
const TZ_OFFSET = parseFloat(process.env.TZ_OFFSET_HOURS || '3') || 0;
const TZ_LABEL = (TZ_OFFSET >= 0 ? '+' : '-') + String(Math.abs(Math.trunc(TZ_OFFSET))).padStart(2, '0') + ':' + String(Math.round((Math.abs(TZ_OFFSET) % 1) * 60)).padStart(2, '0');
function riyadhParts(d = new Date()) {
  const t = new Date(d.getTime() + TZ_OFFSET * 3600 * 1000);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth(), da: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds() };
}
function fmtIso(ms) {
  const p = riyadhParts(new Date(ms));
  const pad = (n) => String(n).padStart(2, '0');
  return `${p.y}-${pad(p.mo + 1)}-${pad(p.da)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}${TZ_LABEL}`;
}
const nowMs = () => Date.now();
const nowIso = () => fmtIso(Date.now());
function parseDt(value) {
  if (!value) return null;
  let s = String(value).trim();
  if (!s) return null;
  // Naive datetime-local values are treated as platform local time (TZ_OFFSET_HOURS).
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(s)) s = s.replace(' ', 'T') + (s.length === 16 ? ':00' : '') + TZ_LABEL;
  else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00' + TZ_LABEL;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : ms;
}
const isoOf = (ms) => fmtIso(ms);
function fmtDue(ms) { const p = riyadhParts(new Date(ms)); const pad = (n) => String(n).padStart(2, '0'); return `${p.y}-${pad(p.mo + 1)}-${pad(p.da)} ${pad(p.h)}:${pad(p.mi)}`; }

/* ---------- database ---------- */
fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(AVATARS, { recursive: true });
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
const all = (sql, ...p) => db.prepare(sql).all(...p);
const get = (sql, ...p) => db.prepare(sql).get(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);

function hashPassword(password, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const digest = crypto.pbkdf2Sync(password, Buffer.from(salt, 'hex'), 240000, 32, 'sha256').toString('hex');
  return `pbkdf2_sha256$240000$${salt}$${digest}`;
}
function verifyPassword(password, stored) {
  try {
    const [, rounds, salt, expected] = String(stored).split('$');
    const digest = crypto.pbkdf2Sync(password, Buffer.from(salt, 'hex'), parseInt(rounds, 10), 32, 'sha256').toString('hex');
    return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(expected));
  } catch { return false; }
}

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL COLLATE NOCASE, password_hash TEXT NOT NULL, name TEXT NOT NULL, title TEXT NOT NULL, role TEXT NOT NULL, email TEXT DEFAULT '', phone TEXT DEFAULT '', avatar TEXT DEFAULT '', color TEXT DEFAULT '#2d716e', active INTEGER NOT NULL DEFAULT 1, must_change_password INTEGER NOT NULL DEFAULT 0, last_seen TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT DEFAULT '', assignee_id INTEGER NOT NULL REFERENCES users(id), created_by INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'not_started', priority TEXT NOT NULL DEFAULT 'medium', start_at TEXT NOT NULL, due_at TEXT NOT NULL, dependency_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL, milestone INTEGER NOT NULL DEFAULT 0, submitted_at TEXT, completed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS task_attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, uploaded_by INTEGER NOT NULL REFERENCES users(id), file_name TEXT NOT NULL, stored_name TEXT NOT NULL, file_size INTEGER DEFAULT 0, mime_type TEXT DEFAULT '', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), note TEXT DEFAULT '', file_name TEXT DEFAULT '', stored_name TEXT DEFAULT '', file_size INTEGER DEFAULT 0, mime_type TEXT DEFAULT '', version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS task_events (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id), kind TEXT NOT NULL, note TEXT DEFAULT '', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL REFERENCES users(id), recipient_id INTEGER REFERENCES users(id), group_chat INTEGER NOT NULL DEFAULT 0, body TEXT DEFAULT '', file_name TEXT DEFAULT '', stored_name TEXT DEFAULT '', file_size INTEGER DEFAULT 0, mime_type TEXT DEFAULT '', kind TEXT NOT NULL DEFAULT 'text', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS message_reads (message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), read_at TEXT NOT NULL, PRIMARY KEY(message_id,user_id));
    CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT DEFAULT '', link TEXT DEFAULT '', is_read INTEGER NOT NULL DEFAULT 0, email_status TEXT DEFAULT 'not_configured', email_attempts INTEGER NOT NULL DEFAULT 0, email_error TEXT DEFAULT '', email_sent_at TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS email_outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, recipient_name TEXT DEFAULT '', recipient_email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT DEFAULT '', link TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT DEFAULT '', next_attempt_at TEXT NOT NULL, sent_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id), kind TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id,status,due_at);
    CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(sender_id,recipient_id,created_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id,is_read,created_at);
    CREATE INDEX IF NOT EXISTS idx_email_outbox_due ON email_outbox(status,next_attempt_at);
  `);
  const cols = new Set(all('PRAGMA table_info(notifications)').map((r) => r.name));
  for (const [c, d] of [['email_attempts', 'INTEGER NOT NULL DEFAULT 0'], ['email_error', "TEXT DEFAULT ''"], ['email_sent_at', 'TEXT']]) {
    if (!cols.has(c)) db.exec(`ALTER TABLE notifications ADD COLUMN ${c} ${d}`);
  }
  if (get('SELECT COUNT(*) AS c FROM users').c === 0) seedDemo();
}

function seedDemo() {
  // First run creates transparent demo accounts. Set INITIAL_PASSWORD to use
  // your own temporary password (forced change on first login); otherwise the
  // public demo password from the README is used — change it before real use.
  const initialPassword = process.env.INITIAL_PASSWORD || '';
  const password = initialPassword.length >= 8 ? initialPassword : 'demo1234';
  const mustChange = initialPassword.length >= 8 ? 1 : 0;
  if (!mustChange) console.warn('WARNING: demo accounts created with the public demo password (demo1234). Change passwords or set INITIAL_PASSWORD before any real deployment.');
  const created = nowIso();
  const users = [
    ['admin', 'مدير النظام', 'مشرف عام (Admin)', 'admin', 'admin@example.com', '', '#8ec783'],
    ['manager', 'سارة محمد', 'مديرة المشروع', 'manager', 'manager@example.com', '', '#01587f'],
    ['employee1', 'خالد أحمد', 'منسق المشروع', 'employee', 'employee1@example.com', '', '#36757f'],
    ['employee2', 'نورة علي', 'مصممة', 'employee', 'employee2@example.com', '', '#2d716e'],
    ['employee3', 'عمر حسن', 'مطوّر', 'employee', 'employee3@example.com', '', '#5b8c5a'],
  ];
  const ids = {};
  for (const [username, name, title, role, email, phone, color] of users) {
    const info = run(`INSERT INTO users(username,password_hash,name,title,role,email,phone,color,avatar,must_change_password,last_seen,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      username, hashPassword(password), name, title, role, email, phone, color, '', mustChange, created, created, created);
    ids[username] = Number(info.lastInsertRowid);
  }
  if (!envBool('SEED_DEMO_DATA', true)) {
    for (const [k, v] of Object.entries({ project_name: APP_NAME, project_subtitle: 'مشروعك على المسار الصحيح', timezone: process.env.APP_TIMEZONE || 'Asia/Riyadh' })) {
      run('INSERT INTO settings(key,value) VALUES(?,?)', k, v);
    }
    return;
  }
  const p = riyadhParts();
  const today9 = Date.UTC(p.y, p.mo, p.da, 9 - TZ_OFFSET, 0, 0);
  const d = (days, hour = 16) => isoOf(today9 + days * 86400000 + (hour - 9) * 3600000);
  const rows = [
    ['إعداد خطة المشروع والجدول الزمني', 'بناء خطة المشروع وتحديد المراحل والمسؤوليات والمواعيد المستهدفة.', 'employee1', 'in_progress', 'high', -8, 5, 1],
    ['تقرير حالة المشروع الأسبوعي', 'إعداد تقرير أسبوعي بحالة المهام والمخاطر والقرارات المطلوبة.', 'employee1', 'review', 'high', -5, 1, 0],
    ['تصميم الهوية البصرية للمنتج', 'تصميم الشعار والألوان والخطوط وتطبيقها على الواجهات.', 'employee2', 'in_progress', 'high', -6, 7, 1],
    ['تصميم صفحات الموقع التعريفي', 'تصميم الصفحة الرئيسية وصفحات الخدمات بصيغة متجاوبة.', 'employee2', 'revision', 'medium', -7, 2, 0],
    ['بناء واجهة تسجيل الدخول', 'تنفيذ صفحة تسجيل الدخول وربطها بنظام الحسابات.', 'employee3', 'completed', 'high', -9, -1, 0],
    ['تطوير لوحة المتابعة والمؤشرات', 'بناء لوحة متابعة تعرض مؤشرات تقدم المهام والفريق.', 'employee3', 'review', 'medium', -4, 0, 0],
    ['اختبار الجودة وإصلاح الملاحظات', 'اختبار المنصة على أجهزة مختلفة وتوثيق الملاحظات وإصلاحها.', 'employee3', 'not_started', 'medium', 2, 11, 0],
    ['تنظيم وثائق المشروع', 'تنظيم ملفات المشروع وإصداراتها وربطها بالمهام والتسليمات.', 'employee1', 'not_started', 'low', 3, 14, 0],
  ];
  const taskIds = [];
  for (const [title, desc, username, status, priority, sd, dd, milestone] of rows) {
    const submitted = ['review', 'completed'].includes(status) ? d(dd - 1) : null;
    const completed = status === 'completed' ? d(dd - 1) : null;
    const info = run(`INSERT INTO tasks(title,description,assignee_id,created_by,status,priority,start_at,due_at,dependency_id,milestone,submitted_at,completed_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      title, desc, ids[username], ids.manager, status, priority, d(sd, 9), d(dd), null, milestone, submitted, completed, created, created);
    taskIds.push(Number(info.lastInsertRowid));
  }
  for (const [prev, cur] of [[0,1],[2,3],[4,5],[5,6]]) run('UPDATE tasks SET dependency_id=? WHERE id=?', taskIds[prev], taskIds[cur]);
  const submissions = [
    [1, 'employee1', 'أرفقت مسودة التقرير الأسبوعي: حالة المهام والمخاطر والقرارات المطلوبة، بانتظار المراجعة.'],
    [3, 'employee2', 'أرفقت النسخة الأولى من تصميم صفحات الموقع، بانتظار الملاحظات.'],
    [5, 'employee3', 'لوحة المتابعة جاهزة للمراجعة مع مؤشرات تقدم المهام.'],
  ];
  for (const [idx, username, note] of submissions) {
    run('INSERT INTO submissions(task_id,user_id,note,version,created_at) VALUES(?,?,?,?,?)', taskIds[idx], ids[username], note, 1, d(-1));
    run('INSERT INTO task_events(task_id,user_id,kind,note,created_at) VALUES(?,?,?,?,?)', taskIds[idx], ids[username], 'submitted', note, d(-1));
  }
  run('INSERT INTO task_events(task_id,user_id,kind,note,created_at) VALUES(?,?,?,?,?)', taskIds[3], ids.manager, 'revision', 'يرجى تحسين تباين الألوان في القسم الرئيسي وإعادة التسليم.', d(0, 12));
  const msgs = [
    ['manager', 'employee1', 'مرحبًا خالد، نحتاج تحديث الجدول الزمني قبل اجتماع الغد.'],
    ['employee1', 'manager', 'تمام، أحدث المواعيد والمسؤوليات وأرفع النسخة اليوم.'],
    ['employee2', 'employee1', 'أرسلت ملاحظات الهوية البصرية، نحتاج ربطها بملف المشروع.'],
    ['employee1', 'employee2', 'وصلتني، أضيفها إلى الوثائق وأحدث حالة المهام المرتبطة بها.'],
  ];
  for (const [a, b, body] of msgs) {
    const info = run('INSERT INTO messages(sender_id,recipient_id,body,created_at) VALUES(?,?,?,?)', ids[a], ids[b], body, d(0, 11));
    run('INSERT OR IGNORE INTO message_reads(message_id,user_id,read_at) VALUES(?,?,?)', Number(info.lastInsertRowid), ids[b], d(0, 11));
  }
  const groupMsgs = [
    ['manager', 'أهلًا بالفريق، هذه مساحة التنسيق العامة للمشروع. كل التسليمات الرسمية تتم من داخل المهام.'],
    ['employee1', 'الجدول الزمني محدث، وكل واحد يراجع المهام المسندة إليه.'],
    ['employee2', 'الهوية البصرية جاهزة للمراجعة، وأنتظر ملاحظاتكم.'],
    ['employee3', 'لوحة المتابعة تعمل، وأراجع ملاحظات الجودة هذا الأسبوع.'],
  ];
  for (const [a, body] of groupMsgs) run('INSERT INTO messages(sender_id,group_chat,body,created_at) VALUES(?,1,?,?)', ids[a], body, d(0, 10));
  const acts = [
    [ids.employee1, 'submission', 'سلّم خالد أحمد «تقرير حالة المشروع الأسبوعي» للمراجعة.'],
    [ids.manager, 'revision', 'أرجعت سارة محمد «تصميم صفحات الموقع التعريفي» لطلب تعديل.'],
    [ids.employee3, 'task', 'بدأ عمر حسن تطوير لوحة المتابعة والمؤشرات.'],
  ];
  for (const [uid, kind, text] of acts) run('INSERT INTO activity(user_id,kind,text,created_at) VALUES(?,?,?,?)', uid, kind, text, created);
  const notifs = [
    ['manager', 'task_submitted', 'تسليم جديد للمراجعة', 'سلّم خالد أحمد «تقرير حالة المشروع الأسبوعي».'],
    ['employee2', 'revision', 'مطلوب تعديل على المهمة', 'يرجى تحسين تباين الألوان في القسم الرئيسي وإعادة التسليم.'],
  ];
  for (const [username, kind, title, body] of notifs) {
    run("INSERT INTO notifications(user_id,kind,title,body,link,email_status,created_at) VALUES(?,?,?,?,?,'not_configured',?)", ids[username], kind, title, body, '', d(0, 12));
  }
  for (const [k, v] of Object.entries({ project_name: APP_NAME, project_subtitle: 'مشروعك على المسار الصحيح', timezone: process.env.APP_TIMEZONE || 'Asia/Riyadh' })) {
    run('INSERT INTO settings(key,value) VALUES(?,?)', k, v);
  }
}

/* ---------- domain helpers ---------- */
function publicUser(row) {
  if (!row) return null;
  const u = { ...row };
  delete u.password_hash;
  u.active = !!u.active;
  u.must_change_password = !!u.must_change_password;
  const last = parseDt(u.last_seen);
  u.online = !!(last && (nowMs() - last) < 90000);
  u.avatar_url = u.avatar ? `/avatars/${encodeURIComponent(u.avatar)}` : '';
  return u;
}
function taskProgress(task) {
  if (['review', 'completed'].includes(task.status)) return 100;
  const start = parseDt(task.start_at), due = parseDt(task.due_at), cur = nowMs();
  if (!start || !due || due <= start || cur <= start) return 0;
  if (cur >= due) return 100;
  return Math.max(0, Math.min(100, Math.round((cur - start) / (due - start) * 100)));
}
function visibleActor(user) { return user; } // actions always appear under their real actor
function decorateTask(taskRow) {
  const task = { ...taskRow };
  const assignee = get('SELECT * FROM users WHERE id=?', task.assignee_id);
  const creator = get('SELECT * FROM users WHERE id=?', task.created_by);
  task.assignee = assignee ? publicUser(assignee) : null;
  task.creator = creator ? publicUser(visibleActor(creator)) : null;
  task.progress = taskProgress(task);
  task.overdue = !!(task.status !== 'review' && task.status !== 'completed' && parseDt(task.due_at) < nowMs());
  task.milestone = !!task.milestone;
  task.attachments = all(`SELECT a.*,u.name AS uploader_name FROM task_attachments a JOIN users u ON u.id=a.uploaded_by WHERE a.task_id=? ORDER BY a.id`, task.id)
    .map((row) => ({ ...row, download_url: `/api/files/task-attachment/${row.id}` }));
  task.submissions = all(`SELECT s.*,u.name AS user_name,u.title AS user_title,u.avatar AS user_avatar,u.color AS user_color FROM submissions s JOIN users u ON u.id=s.user_id WHERE s.task_id=? ORDER BY s.version DESC,s.id DESC`, task.id)
    .map((row) => ({ ...row, download_url: row.stored_name ? `/api/files/submission/${row.id}` : '' }));
  task.events = all(`SELECT e.*,u.name AS user_name FROM task_events e LEFT JOIN users u ON u.id=e.user_id WHERE e.task_id=? ORDER BY e.id DESC LIMIT 30`, task.id);
  return task;
}
function addActivity(userId, kind, text) {
  run('INSERT INTO activity(user_id,kind,text,created_at) VALUES(?,?,?,?)', userId ?? null, kind, text, nowIso());
}
const managers = () => all("SELECT id FROM users WHERE role IN ('manager','admin') AND active=1").map((r) => r.id);

/* ---------- email (optional SMTP from env, outbox + retries, Arabic template) ---------- */
function smtpConfig() {
  const user = (process.env.SMTP_USER || '').trim();
  return {
    host: (process.env.SMTP_HOST || '').trim(),
    port: parseInt(process.env.SMTP_PORT || '587', 10) || 587,
    user,
    password: process.env.SMTP_PASSWORD || '',
    from: (process.env.SMTP_FROM || '').trim() || user,
    fromName: (process.env.SMTP_FROM_NAME || APP_NAME).trim(),
    security: (process.env.SMTP_SECURITY || (process.env.SMTP_TLS === '0' ? 'none' : 'starttls')).trim().toLowerCase(),
    baseUrl: (process.env.APP_BASE_URL || '').trim().replace(/\/$/, ''),
  };
}
const emailConfigured = () => { const c = smtpConfig(); return !!(c.host && c.from && EMAIL_RE.test(c.from)); };
function emailStatusPayload() {
  const cfg = smtpConfig();
  const counts = {};
  for (const r of all('SELECT status,COUNT(*) AS c FROM email_outbox GROUP BY status')) counts[r.status] = r.c;
  const recipients = all(`SELECT id,name,title,role,email FROM users WHERE active=1 ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END,name`)
    .map((r) => ({ id: r.id, name: r.name, title: r.title, role: r.role, email: r.email || '', has_email: !!(r.email && EMAIL_RE.test(r.email)) }));
  return { configured: emailConfigured(), host: cfg.host, port: cfg.port, security: cfg.security, from: cfg.from, from_name: cfg.fromName, base_url: cfg.baseUrl, counts, recipients };
}
function queueEmail(notificationId, userId, recipientName, recipientEmail, title, body, link = '') {
  recipientEmail = (recipientEmail || '').trim();
  if (!EMAIL_RE.test(recipientEmail)) return 'no_email';
  if (!emailConfigured()) return 'not_configured';
  const now = nowIso();
  run(`INSERT INTO email_outbox(notification_id,user_id,recipient_name,recipient_email,subject,body,link,status,next_attempt_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'queued',?,?,?)`,
    notificationId ?? null, userId ?? null, recipientName, recipientEmail, `${APP_NAME} — ${title}`, body, link, now, now, now);
  return 'queued';
}
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function buildEmail(row) {
  const cfg = smtpConfig();
  const title = row.subject.startsWith(APP_NAME + ' — ') ? row.subject.slice(APP_NAME.length + 3) : row.subject;
  const body = row.body || '';
  const link = row.link || '';
  const url = cfg.baseUrl && link.startsWith('#') ? `${cfg.baseUrl}/${link}` : (cfg.baseUrl || '');
  let text = `مرحبًا ${row.recipient_name || ''}،\n\n${title}\n\n${body}\n`;
  if (url) text += `\nفتح المنصة: ${url}\n`;
  text += '\n' + APP_NAME;
  const button = url ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:30px 0 6px"><tr><td style="border-radius:14px;background:linear-gradient(135deg,#8ec783,#2d716e)"><a href="${escHtml(url)}" style="display:inline-block;color:#04263b;text-decoration:none;font-weight:800;font-size:16px;padding:14px 30px">فتح المنصة ومتابعة الإشعار</a></td></tr></table>` : '';
  const safeTitle = escHtml(title), safeName = escHtml(row.recipient_name || ''), safeBody = escHtml(body).replace(/\n/g, '<br>');
  const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title></head>
<body style="margin:0;padding:0;background:#e9f1f4;font-family:Tahoma,Arial,sans-serif;color:#17324a">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${safeTitle} — إشعار جديد من ${escHtml(APP_NAME)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:linear-gradient(180deg,#dfeef0,#eef5f6);padding:30px 14px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:660px;background:#ffffff;border-radius:28px;overflow:hidden;box-shadow:0 22px 60px rgba(4,25,48,.16);border:1px solid #d7e6eb">
<tr><td style="background:linear-gradient(125deg,#041930 0%,#013655 55%,#2d716e 100%);padding:30px 34px 26px;color:#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:top">
<div style="font-size:13px;font-weight:800;color:#bfe9b4;letter-spacing:.2px">إشعار من منصتك</div>
<div style="font-size:27px;line-height:1.45;font-weight:800;margin-top:9px">${escHtml(APP_NAME)}</div>
<div style="font-size:13px;line-height:1.8;color:#d7e9ee;margin-top:5px">إدارة مهام وفريق المشروع</div>
</td>
<td width="92" style="vertical-align:top;text-align:left">
<table role="presentation" cellpadding="0" cellspacing="0" align="left"><tr>
<td width="13" height="58" style="background:#8ec783;border-radius:8px"></td><td width="7"></td>
<td width="13" height="76" style="background:#57b8a2;border-radius:8px"></td><td width="7"></td>
<td width="13" height="46" style="background:#2d9db3;border-radius:8px"></td><td width="7"></td>
<td width="13" height="66" style="background:#01587f;border-radius:8px"></td>
</tr></table>
</td></tr></table>
</td></tr>
<tr><td style="padding:30px 34px 8px">
<span style="display:inline-block;background:#eaf6e7;color:#2d716e;border:1px solid #cfe8c9;border-radius:999px;padding:6px 13px;font-size:12px;font-weight:800">إشعار تلقائي من المنصة</span>
<h1 style="font-size:25px;line-height:1.55;margin:16px 0 8px;color:#082f4d">${safeTitle}</h1>
<p style="font-size:16px;line-height:1.9;margin:0;color:#425d70">مرحبًا <strong style="color:#082f4d">${safeName}</strong>،</p>
</td></tr>
<tr><td style="padding:12px 34px 30px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:linear-gradient(135deg,#f7fbfb,#eef6f5);border:1px solid #dce9ec;border-right:5px solid #8ec783;border-radius:18px"><tr>
<td style="padding:20px 22px;font-size:16px;line-height:1.95;color:#24465c">${safeBody}</td>
</tr></table>
${button}
<p style="font-size:13px;line-height:1.9;color:#71879a;margin:24px 0 0">تصلك هذه الرسالة لأن لديك إشعارًا جديدًا داخل منصة إدارة المشروع. يمكنك متابعة التفاصيل واتخاذ الإجراء المطلوب من داخل المنصة.</p>
</td></tr>
<tr><td style="background:#f2f7f8;border-top:1px solid #dfeaf0;padding:20px 34px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:12.5px;line-height:1.9;color:#647d90"><strong style="color:#17324a">${escHtml(APP_NAME)}</strong></td>
<td style="font-size:12px;line-height:1.9;color:#8aa0b1;text-align:left">رسالة آلية، لا حاجة للرد عليها</td>
</tr></table>
</td></tr>
</table>
<div style="max-width:660px;padding:16px 10px 0;font-size:11.5px;line-height:1.8;color:#8299aa">إذا وصلك هذا الإشعار بالخطأ، تجاهل الرسالة أو تواصل مع إدارة المشروع.</div>
</td></tr></table></body></html>`;
  return { subject: row.subject, text, html, toName: row.recipient_name || '', to: row.recipient_email };
}
const encHeader = (s) => /[^\x20-\x7e]/.test(s) ? `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=` : s;
function mimeMessage(row) {
  const cfg = smtpConfig();
  const msg = buildEmail(row);
  const boundary = '----=_Platform_' + crypto.randomBytes(12).toString('hex');
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
  const lines = [
    `From: ${encHeader(cfg.fromName)} <${cfg.from}>`,
    `To: ${msg.toName ? encHeader(msg.toName) + ' ' : ''}<${msg.to}>`,
    `Subject: ${encHeader(msg.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${(cfg.from.split('@')[1] || 'localhost')}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="utf-8"',
    'Content-Transfer-Encoding: base64',
    '',
    b64(msg.text),
    `--${boundary}`,
    'Content-Type: text/html; charset="utf-8"',
    'Content-Transfer-Encoding: base64',
    '',
    b64(msg.html),
    `--${boundary}--`,
    '',
  ];
  return lines.join('\r\n');
}
function smtpDeliver(row) {
  const cfg = smtpConfig();
  if (!emailConfigured()) return Promise.reject(new Error('SMTP is not configured'));
  const raw = mimeMessage(row).replace(/\r\n\./g, '\r\n..');
  return new Promise((resolve, reject) => {
    let socket, buffer = '', step = 0, settled = false;
    const fail = (e) => { if (!settled) { settled = true; try { socket.destroy(); } catch {} reject(e instanceof Error ? e : new Error(String(e))); } };
    const done = () => { if (!settled) { settled = true; try { socket.end('QUIT\r\n'); } catch {} resolve(); } };
    const send = (line) => socket.write(line + '\r\n');
    const steps = [];
    const ehlo = () => send(`EHLO ${cfg.from.split('@')[1] || 'localhost'}`);
    function onLine(line) {
      const code = parseInt(line.slice(0, 3), 10);
      if (line[3] === '-') return; // multiline continuation
      try {
        if (step === 0) { if (code !== 220) return fail(new Error(`SMTP greeting ${line}`)); step = 1; ehlo(); }
        else if (step === 1) {
          if (code >= 400) return fail(new Error(`SMTP EHLO ${line}`));
          if (cfg.security === 'starttls') { step = 2; send('STARTTLS'); }
          else { step = 3; authOrMail(); }
        } else if (step === 2) {
          if (code !== 220) return fail(new Error(`SMTP STARTTLS ${line}`));
          socket.removeAllListeners('data');
          const plain = socket;
          socket = tls.connect({ socket: plain, servername: cfg.host }, () => { step = 1; cfg.security = 'none'; attach(); ehlo(); });
          socket.setTimeout(20000, () => fail(new Error('SMTP timeout')));
          socket.on('error', fail);
        } else if (step === 3) { // AUTH LOGIN username prompt
          if (code !== 334) return fail(new Error(`SMTP AUTH ${line}`));
          step = 4; send(Buffer.from(cfg.user, 'utf8').toString('base64'));
        } else if (step === 4) {
          if (code !== 334) return fail(new Error(`SMTP AUTH user ${line}`));
          step = 5; send(Buffer.from(cfg.password, 'utf8').toString('base64'));
        } else if (step === 5) {
          if (code !== 235) return fail(new Error(`SMTP AUTH failed ${line}`));
          step = 6; send(`MAIL FROM:<${cfg.from}>`);
        } else if (step === 6) {
          if (code >= 400) return fail(new Error(`SMTP MAIL FROM ${line}`));
          step = 7; send(`RCPT TO:<${row.recipient_email}>`);
        } else if (step === 7) {
          if (code >= 400) return fail(new Error(`SMTP RCPT TO ${line}`));
          step = 8; send('DATA');
        } else if (step === 8) {
          if (code !== 354) return fail(new Error(`SMTP DATA ${line}`));
          step = 9; socket.write(raw + '\r\n.\r\n');
        } else if (step === 9) {
          if (code >= 400) return fail(new Error(`SMTP message rejected ${line}`));
          done();
        }
      } catch (e) { fail(e); }
    }
    function authOrMail() {
      if (cfg.user) { step = 3; send('AUTH LOGIN'); }
      else { step = 6; send(`MAIL FROM:<${cfg.from}>`); }
    }
    function attach() {
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let idx;
        while ((idx = buffer.indexOf('\r\n')) >= 0) {
          const line = buffer.slice(0, idx); buffer = buffer.slice(idx + 2);
          if (line) onLine(line);
        }
      });
    }
    if (cfg.security === 'ssl') socket = tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host });
    else socket = net.connect({ host: cfg.host, port: cfg.port });
    socket.setTimeout(20000, () => fail(new Error('SMTP timeout')));
    socket.on('error', fail);
    attach();
  });
}
let emailProcessing = false;
async function processEmailOutbox(limit = 20) {
  if (!emailConfigured() || emailProcessing) return 0;
  emailProcessing = true;
  let processed = 0;
  try {
    const rows = all(`SELECT * FROM email_outbox WHERE status IN ('queued','retry') AND next_attempt_at<=? ORDER BY id LIMIT ?`, nowIso(), limit);
    for (const row of rows) {
      const attempts = (row.attempts || 0) + 1;
      try {
        await smtpDeliver(row);
        const sentAt = nowIso();
        run(`UPDATE email_outbox SET status='sent',attempts=?,last_error='',sent_at=?,updated_at=? WHERE id=?`, attempts, sentAt, sentAt, row.id);
        if (row.notification_id) run(`UPDATE notifications SET email_status='sent',email_attempts=?,email_error='',email_sent_at=? WHERE id=?`, attempts, sentAt, row.notification_id);
      } catch (exc) {
        const status = attempts >= 5 ? 'failed' : 'retry';
        const delay = Math.min(60, 2 ** attempts) * 60000;
        const err = String(exc.message || exc).slice(0, 500);
        run(`UPDATE email_outbox SET status=?,attempts=?,last_error=?,next_attempt_at=?,updated_at=? WHERE id=?`, status, attempts, err, isoOf(nowMs() + delay), nowIso(), row.id);
        if (row.notification_id) run(`UPDATE notifications SET email_status=?,email_attempts=?,email_error=? WHERE id=?`, status, attempts, err, row.notification_id);
      }
      processed++;
    }
  } finally { emailProcessing = false; }
  return processed;
}
function notify(userId, kind, title, body = '', link = '') {
  const user = get('SELECT id,name,email FROM users WHERE id=? AND active=1', userId);
  if (!user) return;
  const email = (user.email || '').trim();
  const status = emailConfigured() && EMAIL_RE.test(email) ? 'queued' : (!EMAIL_RE.test(email) ? 'no_email' : 'not_configured');
  const info = run('INSERT INTO notifications(user_id,kind,title,body,link,email_status,created_at) VALUES(?,?,?,?,?,?,?)', userId, kind, title, body, link, status, nowIso());
  if (status === 'queued') queueEmail(Number(info.lastInsertRowid), userId, user.name, email, title, body, link);
}

/* ---------- uploads / multipart ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg' };
const mimeOf = (name) => MIME[path.extname(name).toLowerCase()] || 'application/octet-stream';
function safeFilename(name) {
  let n = path.basename(String(name || 'file')).trim().replace(/[^\w.\-()؀-ۿ ]+/g, '_');
  return n.slice(0, 180) || 'file';
}
function saveUpload(file, folder) {
  if (!file || !file.data || !file.data.length) return ['', '', 0, ''];
  if (file.data.length > MAX_UPLOAD) throw new ApiError(413, `حجم الملف أكبر من الحد المسموح (${Math.floor(MAX_UPLOAD / 1024 / 1024)}MB)`);
  const original = safeFilename(file.filename);
  const ext = path.extname(original).toLowerCase().slice(0, 16);
  const stored = crypto.randomUUID().replace(/-/g, '') + ext;
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, stored), file.data);
  return [original, stored, file.data.length, file.contentType || mimeOf(original)];
}
function saveTaskAttachments(taskId, uploadedBy, fileList) {
  let count = 0;
  for (const f of fileList || []) {
    if (!f || !f.data || !f.data.length) continue;
    const [original, stored, size, mime] = saveUpload(f, UPLOADS);
    run('INSERT INTO task_attachments(task_id,uploaded_by,file_name,stored_name,file_size,mime_type,created_at) VALUES(?,?,?,?,?,?,?)', taskId, uploadedBy, original, stored, size, mime, nowIso());
    count++;
  }
  return count;
}
function parseMultipart(body, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/.exec(contentType || '');
  if (!m) throw new ApiError(400, 'صيغة رفع غير صحيحة');
  const boundary = Buffer.from('--' + (m[1] || m[2]).trim());
  const fields = {}, files = {};
  let start = body.indexOf(boundary);
  while (start >= 0) {
    let partStart = start + boundary.length;
    if (body[partStart] === 45 && body[partStart + 1] === 45) break; // closing --
    if (body[partStart] === 13 && body[partStart + 1] === 10) partStart += 2;
    const next = body.indexOf(boundary, partStart);
    if (next < 0) break;
    let partEnd = next;
    if (body[partEnd - 2] === 13 && body[partEnd - 1] === 10) partEnd -= 2;
    const part = body.subarray(partStart, partEnd);
    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd >= 0) {
      const headers = part.subarray(0, headerEnd).toString('utf8');
      const data = part.subarray(headerEnd + 4);
      const disp = /Content-Disposition:\s*form-data;\s*name="([^"]+)"(?:;\s*filename="([^"]*)")?/i.exec(headers);
      if (disp) {
        const typeM = /Content-Type:\s*([^\r\n]+)/i.exec(headers);
        if (disp[2]) (files[disp[1]] = files[disp[1]] || []).push({ filename: disp[2], contentType: typeM ? typeM[1].trim() : '', data: Buffer.from(data) });
        else fields[disp[1]] = data.toString('utf8');
      }
    }
    start = next;
  }
  return [fields, files];
}
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

/* ---------- HTTP layer ---------- */
function sendBytes(res, req, data, contentType, status = 200, headers = {}) {
  res.writeHead(status, { 'Content-Type': contentType, 'Content-Length': data.length, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', ...headers });
  res.end(req.method === 'HEAD' ? undefined : data);
}
const sendJson = (res, req, payload, status = 200, headers = {}) => sendBytes(res, req, Buffer.from(JSON.stringify(payload), 'utf8'), 'application/json; charset=utf-8', status, headers);
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let total = 0;
    req.on('data', (c) => { total += c.length; if (total > MAX_UPLOAD + 2 * 1024 * 1024) { reject(new ApiError(413, 'حجم الطلب أكبر من الحد المسموح')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readPayload(req) {
  const body = await readBody(req);
  const ctype = req.headers['content-type'] || '';
  if (ctype.includes('multipart/form-data')) return parseMultipart(body, ctype);
  if (!body.length) return [{}, {}];
  try { return [JSON.parse(body.toString('utf8')), {}]; } catch { throw new ApiError(400, 'بيانات غير صحيحة'); }
}
function sessionToken(req) {
  const cookie = req.headers.cookie || '';
  for (const part of cookie.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === 'pm_session') return v.join('=');
  }
  return '';
}
const tokenHash = (t) => crypto.createHash('sha256').update(t).digest('hex');
function currentUser(req) {
  const token = sessionToken(req);
  if (!token) return null;
  return get(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1`, tokenHash(token), nowIso()) || null;
}
function requireUser(req) {
  const user = currentUser(req);
  if (!user) throw new ApiError(401, 'يرجى تسجيل الدخول');
  run('UPDATE users SET last_seen=? WHERE id=?', nowIso(), user.id);
  return user;
}
const requireManager = (user) => { if (!MANAGER_ROLES.has(user.role)) throw new ApiError(403, 'هذه الصلاحية لمدير المشروع فقط'); };
const requireAdmin = (user) => { if (user.role !== 'admin') throw new ApiError(403, 'هذه الصلاحية للمشرف العام (Admin) فقط'); };
const secureFlag = (req) => (COOKIE_SECURE || req.headers['x-forwarded-proto'] === 'https') ? '; Secure' : '';
const str = (v) => String(v ?? '').trim();
const truthy = (v) => ['1', 'true', 'on', 'yes'].includes(String(v ?? '').toLowerCase());

function staticFile(req, res, pathname) {
  let filePath;
  if (pathname === '/') filePath = path.join(STATIC, 'index.html');
  else if (pathname.startsWith('/avatars/')) {
    const name = path.basename(decodeURIComponent(pathname));
    filePath = path.join(AVATARS, name);
  } else {
    const relative = decodeURIComponent(pathname.replace(/^\//, ''));
    filePath = path.resolve(STATIC, relative);
    if (filePath !== STATIC && !filePath.startsWith(STATIC + path.sep)) throw new ApiError(403, 'غير مسموح');
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) filePath = path.join(STATIC, 'index.html');
  const base = path.basename(filePath);
  const cache = ['index.html', 'app.js', 'styles.css'].includes(base) ? 'no-cache' : 'public, max-age=86400';
  sendBytes(res, req, fs.readFileSync(filePath), mimeOf(base), 200, { 'Cache-Control': cache });
}

async function api(req, res, method, pathname, query) {
  if (pathname === '/api/login' && method === 'POST') return login(req, res);
  const user = requireUser(req);
  if (user.must_change_password && !['/api/logout', '/api/bootstrap', '/api/password'].includes(pathname)) {
    throw new ApiError(403, 'يجب تغيير كلمة المرور المؤقتة أولًا');
  }
  if (pathname === '/api/logout' && method === 'POST') {
    const token = sessionToken(req);
    if (token) run('DELETE FROM sessions WHERE token_hash=?', tokenHash(token));
    return sendJson(res, req, { ok: true }, 200, { 'Set-Cookie': `pm_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secureFlag(req)}` });
  }
  if (pathname === '/api/bootstrap' && method === 'GET') return bootstrap(req, res, user);
  if (pathname === '/api/email/status' && method === 'GET') { requireAdmin(user); return sendJson(res, req, { ok: true, email_status: emailStatusPayload() }); }
  if (pathname === '/api/email/test' && method === 'POST') return testEmail(req, res, user);
  if (pathname === '/api/email/retry' && method === 'POST') return retryEmail(req, res, user);
  if (pathname === '/api/users' && method === 'POST') return createUser(req, res, user);
  let m = /^\/api\/users\/(\d+)$/.exec(pathname);
  if (m && method === 'PATCH') return updateUser(req, res, user, +m[1]);
  if (pathname === '/api/profile' && method === 'PATCH') return updateProfile(req, res, user);
  if (pathname === '/api/password' && method === 'POST') return changePassword(req, res, user);
  if (pathname === '/api/tasks' && method === 'POST') return createTask(req, res, user);
  m = /^\/api\/tasks\/(\d+)$/.exec(pathname);
  if (m && method === 'PATCH') return updateTask(req, res, user, +m[1]);
  if (m && method === 'DELETE') return deleteTask(req, res, user, +m[1]);
  m = /^\/api\/tasks\/(\d+)\/submit$/.exec(pathname);
  if (m && method === 'POST') return submitTask(req, res, user, +m[1]);
  m = /^\/api\/tasks\/(\d+)\/review$/.exec(pathname);
  if (m && method === 'POST') return reviewTask(req, res, user, +m[1]);
  m = /^\/api\/tasks\/(\d+)\/status$/.exec(pathname);
  if (m && method === 'POST') return taskStatus(req, res, user, +m[1]);
  if (pathname === '/api/messages' && method === 'GET') return listMessages(req, res, user, query);
  if (pathname === '/api/messages' && method === 'POST') return createMessage(req, res, user);
  if (pathname === '/api/messages/read' && method === 'POST') return readMessages(req, res, user);
  if (pathname === '/api/notifications/read' && method === 'POST') {
    run('UPDATE notifications SET is_read=1 WHERE user_id=?', user.id);
    return sendJson(res, req, { ok: true });
  }
  m = /^\/api\/files\/(submission|message|task-attachment)\/(\d+)$/.exec(pathname);
  if (m && method === 'GET') return download(req, res, user, m[1], +m[2]);
  if (pathname === '/api/settings' && method === 'PATCH') return updateSettings(req, res, user);
  throw new ApiError(404, 'المسار غير موجود');
}

async function login(req, res) {
  const [payload] = await readPayload(req);
  const username = str(payload.username);
  const password = String(payload.password ?? '');
  const user = get('SELECT * FROM users WHERE username=? COLLATE NOCASE', username);
  if (!user || !user.active || !verifyPassword(password, user.password_hash)) throw new ApiError(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
  const token = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)', tokenHash(token), user.id, isoOf(nowMs() + SESSION_DAYS * 86400000), nowIso());
  run('UPDATE users SET last_seen=? WHERE id=?', nowIso(), user.id);
  const cookie = `pm_session=${token}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; SameSite=Lax${secureFlag(req)}`;
  sendJson(res, req, { ok: true, user: publicUser(user) }, 200, { 'Set-Cookie': cookie });
}
function bootstrap(req, res, user) {
  const isManager = MANAGER_ROLES.has(user.role);
  const userRows = user.role === 'admin'
    ? all(`SELECT * FROM users ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END,name`)
    : all(`SELECT * FROM users WHERE active=1 ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END,name`);
  const taskRows = isManager ? all('SELECT * FROM tasks ORDER BY due_at') : all('SELECT * FROM tasks WHERE assignee_id=? ORDER BY due_at', user.id);
  const notifications = all('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 40', user.id);
  const activity = all(`SELECT * FROM activity ORDER BY id DESC LIMIT 100`);
  const settings = Object.fromEntries(all('SELECT key,value FROM settings').map((r) => [r.key, r.value]));
  const unread = {};
  const unreadRows = all(`SELECT m.sender_id,m.group_chat,COUNT(*) AS count FROM messages m LEFT JOIN message_reads r ON r.message_id=m.id AND r.user_id=? WHERE m.sender_id<>? AND (m.group_chat=1 OR m.recipient_id=?) AND r.message_id IS NULL GROUP BY m.sender_id,m.group_chat`, user.id, user.id, user.id);
  for (const row of unreadRows) { const key = row.group_chat ? 'group' : String(row.sender_id); unread[key] = (unread[key] || 0) + row.count; }
  sendJson(res, req, {
    ok: true, me: publicUser(user), users: userRows.map(publicUser), tasks: taskRows.map(decorateTask),
    notifications, activity, settings, unread,
    email_status: user.role === 'admin' ? emailStatusPayload() : null, server_time: nowIso(),
  });
}
async function testEmail(req, res, user) {
  requireAdmin(user);
  if (!emailConfigured()) throw new ApiError(400, 'خدمة البريد غير مربوطة بعد. أضف إعدادات SMTP أولًا.');
  const [payload] = await readPayload(req);
  let target = null;
  if (/^\d+$/.test(String(payload.user_id ?? ''))) target = get('SELECT id,name,email FROM users WHERE id=? AND active=1', +payload.user_id);
  const recipientEmail = target ? target.email : str(payload.email);
  const recipientName = target ? target.name : 'فريق المشروع';
  if (!recipientEmail || !EMAIL_RE.test(recipientEmail)) throw new ApiError(400, 'لا يوجد إيميل صحيح لهذا الحساب');
  const status = queueEmail(null, target ? target.id : null, recipientName, recipientEmail, 'اختبار ربط إشعارات البريد',
    `تم ربط إيميلك بـ${APP_NAME} بنجاح. ستصلك هنا نسخة من كل إشعار يظهر لك داخل المنصة، مثل المهام الجديدة والتسليمات وطلبات التعديل والاعتماد والرسائل.`, '');
  await processEmailOutbox(50);
  const latest = get('SELECT status,last_error FROM email_outbox ORDER BY id DESC LIMIT 1');
  sendJson(res, req, { ok: true, status: latest ? latest.status : status, error: latest ? latest.last_error : '' });
}
async function retryEmail(req, res, user) {
  requireAdmin(user);
  if (!emailConfigured()) throw new ApiError(400, 'خدمة البريد غير مربوطة بعد');
  const info = run(`UPDATE email_outbox SET status='queued',attempts=0,next_attempt_at=?,updated_at=? WHERE status='failed'`, nowIso(), nowIso());
  await processEmailOutbox(20);
  sendJson(res, req, { ok: true, retried: Number(info.changes), email_status: emailStatusPayload() });
}
async function createUser(req, res, user) {
  requireAdmin(user);
  const [fields, files] = await readPayload(req);
  const username = str(fields.username).toLowerCase();
  const password = String(fields.password ?? '');
  const name = str(fields.name), title = str(fields.title), role = String(fields.role ?? 'employee');
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new ApiError(400, 'اسم المستخدم يجب أن يكون بالإنجليزية وبدون مسافات');
  if (password.length < 8 || !name || !title || !ROLES.has(role)) throw new ApiError(400, 'أكمل الاسم والمسمى والدور وكلمة مرور لا تقل عن 8 أحرف');
  if (get('SELECT 1 AS x FROM users WHERE username=? COLLATE NOCASE', username)) throw new ApiError(409, 'اسم المستخدم مستخدم بالفعل');
  const [, avatar] = saveUpload((files.avatar || [])[0], AVATARS);
  const info = run(`INSERT INTO users(username,password_hash,name,title,role,email,phone,avatar,color,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,1,?,?)`,
    username, hashPassword(password), name, title, role, str(fields.email), str(fields.phone), avatar, String(fields.color ?? '#2d716e'), nowIso(), nowIso());
  const newId = Number(info.lastInsertRowid);
  addActivity(user.id, 'account', `أنشأ ${user.name} حساب ${name}.`);
  notify(newId, 'account_created', `تم إنشاء حسابك في ${APP_NAME}`, `مرحبًا ${name}، تم إنشاء حسابك في ${APP_NAME}. اسم المستخدم الخاص بك هو ${username}. ستصلك إشعارات المهام والتسليمات والرسائل داخل المنصة وعلى هذا الإيميل.`);
  sendJson(res, req, { ok: true, user: publicUser(get('SELECT * FROM users WHERE id=?', newId)) }, 201);
}
async function updateUser(req, res, user, userId) {
  requireAdmin(user);
  const [fields, files] = await readPayload(req);
  const target = get('SELECT * FROM users WHERE id=?', userId);
  if (!target) throw new ApiError(404, 'الحساب غير موجود');
  const updates = {};
  for (const key of ['name', 'title', 'email', 'phone', 'color']) if (key in fields) updates[key] = str(fields[key]);
  if ('role' in fields && ROLES.has(fields.role)) updates.role = fields.role;
  if ('active' in fields) updates.active = ['1', 'true', 'yes'].includes(String(fields.active).toLowerCase()) ? 1 : 0;
  if (files.avatar) updates.avatar = saveUpload(files.avatar[0], AVATARS)[1];
  if (fields.password) {
    if (String(fields.password).length < 8) throw new ApiError(400, 'كلمة المرور قصيرة');
    updates.password_hash = hashPassword(String(fields.password));
    updates.must_change_password = 1;
    run('DELETE FROM sessions WHERE user_id=?', userId);
  }
  if (!Object.keys(updates).length) throw new ApiError(400, 'لا توجد تعديلات');
  updates.updated_at = nowIso();
  const keys = Object.keys(updates);
  run(`UPDATE users SET ${keys.map((k) => k + '=?').join(', ')} WHERE id=?`, ...keys.map((k) => updates[k]), userId);
  if (updates.active ?? target.active) {
    if ('password_hash' in updates) notify(userId, 'password_reset', 'تمت إعادة تعيين كلمة مرورك', `تمت إعادة تعيين كلمة مرور حسابك في ${APP_NAME}. تواصل مع إدارة المنصة للحصول على كلمة المرور المؤقتة، وغيّرها بعد تسجيل الدخول.`);
    else if (['email', 'role', 'title', 'name'].some((k) => k in updates)) notify(userId, 'account_updated', 'تم تحديث بيانات حسابك', `تم تحديث بيانات حسابك في ${APP_NAME}. إذا لم تكن تتوقع هذا التغيير، تواصل مع إدارة المنصة.`);
  }
  sendJson(res, req, { ok: true, user: publicUser(get('SELECT * FROM users WHERE id=?', userId)) });
}
async function updateProfile(req, res, user) {
  const [fields, files] = await readPayload(req);
  const updates = {};
  for (const key of ['name', 'email', 'phone']) if (key in fields && str(fields[key])) updates[key] = str(fields[key]);
  if (files.avatar) updates.avatar = saveUpload(files.avatar[0], AVATARS)[1];
  if (Object.keys(updates).length) {
    updates.updated_at = nowIso();
    const keys = Object.keys(updates);
    run(`UPDATE users SET ${keys.map((k) => k + '=?').join(', ')} WHERE id=?`, ...keys.map((k) => updates[k]), user.id);
  }
  sendJson(res, req, { ok: true, user: publicUser(get('SELECT * FROM users WHERE id=?', user.id)) });
}
async function changePassword(req, res, user) {
  const [payload] = await readPayload(req);
  if (!verifyPassword(String(payload.current_password ?? ''), user.password_hash)) throw new ApiError(400, 'كلمة المرور الحالية غير صحيحة');
  const next = String(payload.new_password ?? '');
  if (next.length < 8) throw new ApiError(400, 'كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف');
  run('UPDATE users SET password_hash=?,must_change_password=0,updated_at=? WHERE id=?', hashPassword(next), nowIso(), user.id);
  sendJson(res, req, { ok: true });
}

function getTaskForUser(user, taskId) {
  const task = get('SELECT * FROM tasks WHERE id=?', taskId);
  if (!task) throw new ApiError(404, 'المهمة غير موجودة');
  if (!MANAGER_ROLES.has(user.role) && task.assignee_id !== user.id) throw new ApiError(403, 'لا يمكنك الوصول إلى هذه المهمة');
  return task;
}
async function createTask(req, res, user) {
  requireManager(user);
  const [payload, files] = await readPayload(req);
  const title = str(payload.title);
  const assigneeId = parseInt(payload.assignee_id || 0, 10);
  const assignee = get('SELECT * FROM users WHERE id=? AND active=1', assigneeId);
  const start = parseDt(payload.start_at), due = parseDt(payload.due_at);
  if (!title || !assignee || MANAGER_ROLES.has(assignee.role) || !start || !due || due <= start) throw new ApiError(400, 'أكمل عنوان المهمة والمسؤول وتاريخي البداية والتسليم بشكل صحيح');
  const status = TASK_STATUSES.has(payload.status) ? payload.status : 'not_started';
  const dependency = /^\d+$/.test(String(payload.dependency_id ?? '')) ? +payload.dependency_id : null;
  const actor = visibleActor(user);
  const info = run(`INSERT INTO tasks(title,description,assignee_id,created_by,status,priority,start_at,due_at,dependency_id,milestone,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
    title, str(payload.description), assigneeId, actor.id, status, String(payload.priority ?? 'medium'), isoOf(start), isoOf(due), dependency, truthy(payload.milestone) ? 1 : 0, nowIso(), nowIso());
  const taskId = Number(info.lastInsertRowid);
  const attachmentCount = saveTaskAttachments(taskId, actor.id, files.attachments || []);
  const attachmentNote = attachmentCount ? ` مع ${attachmentCount} ملف مرفق للعمل عليه.` : '';
  run('INSERT INTO task_events(task_id,user_id,kind,note,created_at) VALUES(?,?,?,?,?)', taskId, actor.id, 'created', 'تم إنشاء المهمة وتوكيلها.' + attachmentNote, nowIso());
  addActivity(actor.id, 'task', `وكّل ${actor.name} مهمة «${title}» إلى ${assignee.name}.`);
  notify(assigneeId, 'task_assigned', 'مهمة جديدة', `تم توكيل مهمة «${title}» إليك.${attachmentNote} موعد التسليم ${fmtDue(due)}.`, `#task-${taskId}`);
  sendJson(res, req, { ok: true, task: decorateTask(get('SELECT * FROM tasks WHERE id=?', taskId)) }, 201);
}
async function updateTask(req, res, user, taskId) {
  requireManager(user);
  const task = getTaskForUser(user, taskId);
  const [payload, files] = await readPayload(req);
  const updates = {};
  for (const key of ['title', 'description', 'priority']) if (key in payload) updates[key] = str(payload[key]);
  if ('assignee_id' in payload) {
    const assignee = get('SELECT * FROM users WHERE id=? AND active=1', parseInt(payload.assignee_id, 10));
    if (!assignee || MANAGER_ROLES.has(assignee.role)) throw new ApiError(400, 'المسؤول غير صحيح');
    updates.assignee_id = assignee.id;
  }
  for (const key of ['start_at', 'due_at']) if (key in payload) {
    const dt = parseDt(payload[key]);
    if (!dt) throw new ApiError(400, 'تاريخ غير صحيح');
    updates[key] = isoOf(dt);
  }
  if ('status' in payload && TASK_STATUSES.has(payload.status)) updates.status = payload.status;
  if ('dependency_id' in payload) updates.dependency_id = /^\d+$/.test(String(payload.dependency_id ?? '')) ? +payload.dependency_id : null;
  if ('milestone' in payload) updates.milestone = truthy(payload.milestone) ? 1 : 0;
  const start = parseDt(updates.start_at || task.start_at), due = parseDt(updates.due_at || task.due_at);
  if (!start || !due || due <= start) throw new ApiError(400, 'موعد التسليم يجب أن يكون بعد البداية');
  updates.updated_at = nowIso();
  const keys = Object.keys(updates);
  run(`UPDATE tasks SET ${keys.map((k) => k + '=?').join(', ')} WHERE id=?`, ...keys.map((k) => updates[k]), taskId);
  const actor = visibleActor(user);
  const attachmentCount = saveTaskAttachments(taskId, actor.id, files.attachments || []);
  const note = attachmentCount ? `تمت إضافة ${attachmentCount} ملف مرفق إلى المهمة.` : 'تم تحديث بيانات المهمة.';
  run('INSERT INTO task_events(task_id,user_id,kind,note,created_at) VALUES(?,?,?,?,?)', taskId, actor.id, 'updated', note, nowIso());
  const assigneeId = updates.assignee_id ?? task.assignee_id;
  const taskTitle = updates.title ?? task.title;
  if (updates.assignee_id && updates.assignee_id !== task.assignee_id) {
    const fileNote = attachmentCount ? ` مع ${attachmentCount} ملف مرفق للعمل عليه.` : '';
    notify(assigneeId, 'task_assigned', 'مهمة جديدة', `تم توكيل مهمة «${taskTitle}» إليك.${fileNote} موعد التسليم ${fmtDue(due)}.`, `#task-${taskId}`);
    notify(task.assignee_id, 'task_reassigned', 'تم نقل مهمة منك', `تم نقل مهمة «${taskTitle}» إلى مسؤول آخر.`, `#task-${taskId}`);
  } else if (attachmentCount) {
    notify(assigneeId, 'task_files', 'ملفات جديدة للمهمة', `أُضيف ${attachmentCount} ملف إلى مهمة «${taskTitle}». يمكنك فتح الملفات وتنزيلها من تفاصيل المهمة.`, `#task-${taskId}`);
  } else {
    notify(assigneeId, 'task_updated', 'تم تحديث مهمة', `تم تحديث بيانات مهمة «${taskTitle}». موعد التسليم الحالي ${fmtDue(due)}.`, `#task-${taskId}`);
  }
  sendJson(res, req, { ok: true, task: decorateTask(get('SELECT * FROM tasks WHERE id=?', taskId)) });
}
function deleteTask(req, res, user, taskId) {
  requireManager(user);
  const task = getTaskForUser(user, taskId);
  const storedNames = all(`SELECT stored_name FROM task_attachments WHERE task_id=? UNION ALL SELECT stored_name FROM submissions WHERE task_id=?`, taskId, taskId)
    .map((r) => r.stored_name).filter(Boolean);
  run('DELETE FROM notifications WHERE link=?', `#task-${taskId}`);
  run('DELETE FROM tasks WHERE id=?', taskId);
  const actor = visibleActor(user);
  addActivity(actor.id, 'task', `حذف ${actor.name} مهمة «${task.title}» نهائيًا.`);
  notify(task.assignee_id, 'task_deleted', 'تم حذف مهمة', `تم حذف مهمة «${task.title}» نهائيًا من ${APP_NAME}.`);
  for (const name of storedNames) { try { fs.unlinkSync(path.join(UPLOADS, path.basename(name))); } catch {} }
  sendJson(res, req, { ok: true });
}
async function submitTask(req, res, user, taskId) {
  const task = getTaskForUser(user, taskId);
  if (task.assignee_id !== user.id) throw new ApiError(403, 'المسؤول عن المهمة فقط يمكنه تسليمها');
  if (task.status === 'completed') throw new ApiError(400, 'المهمة معتمدة ومغلقة بالفعل');
  const [fields, files] = await readPayload(req);
  const note = str(fields.note);
  if (!files.file && !note) throw new ApiError(400, 'أرفق ملفًا أو اكتب ملاحظة التسليم');
  const [original, stored, size, mime] = saveUpload((files.file || [])[0], UPLOADS);
  const version = get('SELECT COALESCE(MAX(version),0)+1 AS v FROM submissions WHERE task_id=?', taskId).v;
  run('INSERT INTO submissions(task_id,user_id,note,file_name,stored_name,file_size,mime_type,version,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
    taskId, user.id, note, original, stored, size, mime, version, nowIso());
  run(`UPDATE tasks SET status='review',submitted_at=?,updated_at=? WHERE id=?`, nowIso(), nowIso(), taskId);
  run('INSERT INTO task_events(task_id,user_id,kind,note,created_at) VALUES(?,?,?,?,?)', taskId, user.id, 'submitted', note || 'تم تسليم المهمة للمراجعة.', nowIso());
  addActivity(user.id, 'submission', `سلّم ${user.name} مهمة «${task.title}» للمراجعة.`);
  for (const managerId of managers()) notify(managerId, 'task_submitted', 'تسليم جديد للمراجعة', `سلّم ${user.name} مهمة «${task.title}».`, `#task-${taskId}`);
  sendJson(res, req, { ok: true, task: decorateTask(get('SELECT * FROM tasks WHERE id=?', taskId)) });
}
async function reviewTask(req, res, user, taskId) {
  requireManager(user);
  const task = getTaskForUser(user, taskId);
  const [payload] = await readPayload(req);
  const decision = payload.decision, note = str(payload.note);
  if (!['approve', 'revision'].includes(decision)) throw new ApiError(400, 'قرار المراجعة غير صحيح');
  if (decision === 'revision' && !note) throw new ApiError(400, 'اكتب ملاحظة التعديل المطلوب');
  if (task.status !== 'review') throw new ApiError(400, 'المهمة ليست بانتظار المراجعة');
  const status = decision === 'approve' ? 'completed' : 'revision';
  run('UPDATE tasks SET status=?,completed_at=?,updated_at=? WHERE id=?', status, decision === 'approve' ? nowIso() : null, nowIso(), taskId);
  const kind = decision === 'approve' ? 'approved' : 'revision';
  const actor = visibleActor(user);
  run('INSERT INTO task_events(task_id,user_id,kind,note,created_at) VALUES(?,?,?,?,?)', taskId, actor.id, kind, note, nowIso());
  const title = decision === 'approve' ? 'تم اعتماد المهمة' : 'مطلوب تعديل على المهمة';
  addActivity(actor.id, kind, `${title}: «${task.title}».`);
  notify(task.assignee_id, kind, title, note || `مهمة «${task.title}» أصبحت مكتملة.`, `#task-${taskId}`);
  sendJson(res, req, { ok: true, task: decorateTask(get('SELECT * FROM tasks WHERE id=?', taskId)) });
}
async function taskStatus(req, res, user, taskId) {
  const task = getTaskForUser(user, taskId);
  const [payload] = await readPayload(req);
  const status = payload.status;
  const allowed = MANAGER_ROLES.has(user.role) ? TASK_STATUSES : new Set(['not_started', 'in_progress', 'blocked']);
  if (!allowed.has(status)) throw new ApiError(400, 'حالة غير مسموحة');
  run('UPDATE tasks SET status=?,updated_at=? WHERE id=?', status, nowIso(), taskId);
  const actor = visibleActor(user);
  run('INSERT INTO task_events(task_id,user_id,kind,note,created_at) VALUES(?,?,?,?,?)', taskId, actor.id, 'status', `تغيرت الحالة إلى ${status}.`, nowIso());
  const labels = { not_started: 'لم تبدأ', in_progress: 'قيد التنفيذ', review: 'للمراجعة', revision: 'مطلوب تعديل', blocked: 'متعطلة', completed: 'مكتملة' };
  if (MANAGER_ROLES.has(user.role)) notify(task.assignee_id, 'task_status', 'تغيرت حالة مهمة', `أصبحت حالة مهمة «${task.title}»: ${labels[status] || status}.`, `#task-${taskId}`);
  else for (const managerId of managers()) notify(managerId, 'task_status', 'تغيرت حالة مهمة', `غيّر ${user.name} حالة مهمة «${task.title}» إلى: ${labels[status] || status}.`, `#task-${taskId}`);
  sendJson(res, req, { ok: true, task: decorateTask(get('SELECT * FROM tasks WHERE id=?', taskId)) });
}
function listMessages(req, res, user, query) {
  const peer = query.get('peer') || '';
  let rows;
  if (peer === 'group') {
    rows = all(`SELECT m.*,u.name AS sender_name,u.title AS sender_title,u.avatar AS sender_avatar,u.color AS sender_color FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.group_chat=1 ORDER BY m.id DESC LIMIT 150`);
  } else {
    const peerId = parseInt(peer, 10);
    if (Number.isNaN(peerId)) throw new ApiError(400, 'حدد المحادثة');
    const peerUser = get('SELECT role FROM users WHERE id=?', peerId);
    if (!peerUser) throw new ApiError(404, 'المحادثة غير موجودة');
    rows = all(`SELECT m.*,u.name AS sender_name,u.title AS sender_title,u.avatar AS sender_avatar,u.color AS sender_color FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.group_chat=0 AND ((m.sender_id=? AND m.recipient_id=?) OR (m.sender_id=? AND m.recipient_id=?)) ORDER BY m.id DESC LIMIT 150`,
      user.id, peerId, peerId, user.id);
  }
  const messages = rows.reverse().map((row) => ({ ...row, download_url: row.stored_name ? `/api/files/message/${row.id}` : '', mine: row.sender_id === user.id }));
  sendJson(res, req, { ok: true, messages });
}
async function createMessage(req, res, user) {
  const [fields, files] = await readPayload(req);
  const peer = String(fields.peer ?? '');
  const body = str(fields.body);
  let kind = String(fields.kind ?? 'text');
  if (!body && !files.file) throw new ApiError(400, 'اكتب رسالة أو أرفق ملفًا');
  const [original, stored, size, mime] = saveUpload((files.file || [])[0], UPLOADS);
  if (kind === 'voice' && stored) kind = 'voice';
  else if (mime.startsWith('audio/')) kind = 'voice';
  else if (stored) kind = 'file';
  let messageId, peerId = null;
  if (peer === 'group') {
    const info = run('INSERT INTO messages(sender_id,group_chat,body,file_name,stored_name,file_size,mime_type,kind,created_at) VALUES(?,1,?,?,?,?,?,?,?)',
      user.id, body, original, stored, size, mime, kind, nowIso());
    messageId = Number(info.lastInsertRowid);
  } else {
    peerId = parseInt(peer, 10);
    if (Number.isNaN(peerId)) throw new ApiError(400, 'حدد مستلم الرسالة');
    const recipient = get(`SELECT id FROM users WHERE id=? AND active=1`, peerId);
    if (!recipient || peerId === user.id) throw new ApiError(400, 'مستلم الرسالة غير صحيح');
    const info = run('INSERT INTO messages(sender_id,recipient_id,body,file_name,stored_name,file_size,mime_type,kind,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
      user.id, peerId, body, original, stored, size, mime, kind, nowIso());
    messageId = Number(info.lastInsertRowid);
  }
  const preview = body ? body.slice(0, 240) : (kind === 'voice' ? 'أرسل رسالة صوتية.' : `أرسل ملفًا: ${original}`);
  if (peer === 'group') {
    for (const r of all(`SELECT id FROM users WHERE active=1 AND id<>?`, user.id)) {
      notify(r.id, 'chat_group', 'رسالة جديدة في محادثة المشروع', `${user.name}: ${preview}`, '#chats');
    }
  } else notify(peerId, 'chat', 'رسالة جديدة', `${user.name}: ${preview}`, '#chats');
  sendJson(res, req, { ok: true, message_id: messageId }, 201);
}
async function readMessages(req, res, user) {
  const [payload] = await readPayload(req);
  const peer = String(payload.peer ?? '');
  let rows;
  if (peer === 'group') rows = all('SELECT id FROM messages WHERE group_chat=1 AND sender_id<>?', user.id);
  else {
    const peerId = parseInt(peer, 10);
    if (Number.isNaN(peerId)) throw new ApiError(400, 'حدد المحادثة');
    rows = all('SELECT id FROM messages WHERE group_chat=0 AND sender_id=? AND recipient_id=?', peerId, user.id);
  }
  for (const r of rows) run('INSERT OR IGNORE INTO message_reads(message_id,user_id,read_at) VALUES(?,?,?)', r.id, user.id, nowIso());
  sendJson(res, req, { ok: true });
}
function download(req, res, user, kind, itemId) {
  let row;
  if (kind === 'submission') {
    row = get(`SELECT s.*,t.assignee_id FROM submissions s JOIN tasks t ON t.id=s.task_id WHERE s.id=?`, itemId);
    if (!row || (!MANAGER_ROLES.has(user.role) && row.assignee_id !== user.id)) throw new ApiError(403, 'لا يمكنك تنزيل هذا الملف');
  } else if (kind === 'task-attachment') {
    row = get(`SELECT a.*,t.assignee_id FROM task_attachments a JOIN tasks t ON t.id=a.task_id WHERE a.id=?`, itemId);
    if (!row || (!MANAGER_ROLES.has(user.role) && row.assignee_id !== user.id)) throw new ApiError(403, 'لا يمكنك تنزيل هذا الملف');
  } else {
    row = get('SELECT * FROM messages WHERE id=?', itemId);
    if (!row || (!row.group_chat && user.id !== row.sender_id && user.id !== row.recipient_id)) throw new ApiError(403, 'لا يمكنك تنزيل هذا الملف');
  }
  if (!row.stored_name) throw new ApiError(404, 'الملف غير موجود');
  const filePath = path.join(UPLOADS, path.basename(row.stored_name));
  if (!fs.existsSync(filePath)) throw new ApiError(404, 'الملف غير موجود');
  const disposition = /^(audio\/|image\/|video\/|application\/pdf)/.test(row.mime_type || '') ? 'inline' : 'attachment';
  sendBytes(res, req, fs.readFileSync(filePath), row.mime_type || 'application/octet-stream', 200,
    { 'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(row.file_name || path.basename(filePath))}` });
}
async function updateSettings(req, res, user) {
  requireManager(user);
  const [payload] = await readPayload(req);
  for (const key of ['project_name', 'project_subtitle']) {
    if (key in payload && str(payload[key])) {
      run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, str(payload[key]));
    }
  }
  sendJson(res, req, { ok: true });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname = url.pathname.replace(/\/+$/, '') || '/';
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    if ((pathname === '/health' || pathname === '/api/health') && method === 'GET') return sendJson(res, req, { ok: true, status: 'healthy' });
    if (pathname.startsWith('/api/')) await api(req, res, method, pathname, url.searchParams);
    else if (method === 'GET') staticFile(req, res, pathname);
    else throw new ApiError(405, 'طريقة غير مدعومة');
  } catch (exc) {
    if (res.headersSent) { res.end(); return; }
    if (exc instanceof ApiError) sendJson(res, req, { ok: false, error: exc.message }, exc.status);
    else {
      console.error(exc);
      sendJson(res, req, { ok: false, error: process.env.DEBUG ? String(exc.message || exc) : 'حدث خطأ غير متوقع' }, 500);
    }
  }
});

try {
  initDb();
} catch (exc) {
  console.error(`ERROR: ${exc.message}`);
  process.exit(1);
}
setInterval(() => { processEmailOutbox().catch(() => {}); }, 15000).unref();
processEmailOutbox().catch(() => {});
server.listen(PORT, HOST, () => console.log(`${APP_NAME} running at http://${HOST}:${PORT}`));
