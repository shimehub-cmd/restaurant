'use strict';
const express = require('express'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const multer = require('multer'), QRCode = require('qrcode');
const { db, DATA_DIR, DEFAULTS, getSettings, hash, verify } = require('./db');

const app = express();
app.set('trust proxy', 1); app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use((q, r, n) => { r.set('X-Content-Type-Options', 'nosniff'); n(); });

const UPLOADS = path.join(DATA_DIR, 'uploads'); fs.mkdirSync(UPLOADS, { recursive: true });
const E = (status, message) => Object.assign(new Error(message), { status });
const h = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return res.status(400).json({ error: 'That value already exists or is invalid.' });
    console.error(e); res.status(500).json({ error: 'Something went wrong on the server.' });
  }
};
const bool = v => (v === true || v === 1 || v === '1' || v === 'true') ? 1 : 0;

/* ---------- Sessions (signed cookie) ---------- */
let SECRET = process.env.SESSION_SECRET;
if (!SECRET) {
  const r = db.prepare("select value from settings where key='_secret'").get();
  if (r) SECRET = r.value; else { SECRET = crypto.randomBytes(32).toString('hex'); db.prepare("insert into settings(key,value) values('_secret',?)").run(SECRET); }
}
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
const cookie = (req, n) => { const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(n + '=')); return m ? decodeURIComponent(m.slice(n.length + 1)) : ''; };
function readSession(req) {
  const t = cookie(req, 'sid').split('.'); if (t.length !== 3) return null;
  const good = sign(t[0] + '.' + t[1]); if (t[2].length !== good.length || !crypto.timingSafeEqual(Buffer.from(t[2]), Buffer.from(good))) return null;
  if (+t[1] < Date.now()) return null;
  const u = db.prepare('select id,username,name,role,active from users where id=?').get(+t[0]);
  return u && u.active ? u : null;
}
const auth = roles => (req, res, next) => {
  const u = readSession(req);
  if (!u) return res.status(401).json({ error: 'Please sign in.' });
  if (roles && !roles.includes(u.role)) return res.status(403).json({ error: 'Your role does not have access to this.' });
  req.user = u; next();
};
const ADMIN = ['admin'], STAFF = ['admin', 'waiter', 'kitchen'], FLOOR = ['admin', 'waiter'];

const hits = new Map();
const limited = (key, max, ms) => { const now = Date.now(), r = hits.get(key); if (!r || now - r.t > ms) { hits.set(key, { n: 1, t: now }); return false; } return ++r.n > max; };
setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (n - v.t > 3600e3) hits.delete(k); }, 600e3).unref();

/* ---------- Live updates (Server-Sent Events) ---------- */
const clients = new Set();
const broadcast = (ev, data) => { for (const c of clients) c.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`); };
setInterval(() => clients.forEach(c => c.write(': ping\n\n')), 25000).unref();
app.get('/api/admin/stream', auth(STAFF), (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders(); res.write('retry: 3000\n\n'); clients.add(res); req.on('close', () => clients.delete(res));
});

/* ---------- Orders ---------- */
function withItems(rows) {
  if (!rows.length) return rows;
  const its = db.prepare(`select * from order_items where order_id in (${rows.map(() => '?').join(',')})`).all(...rows.map(r => r.id));
  const m = {}; its.forEach(i => (m[i.order_id] = m[i.order_id] || []).push(i));
  rows.forEach(r => r.items = m[r.id] || []); return rows;
}
const getOrder = id => withItems([db.prepare('select * from orders where id=?').get(id)])[0];

function createOrder(b) {
  if (getSettings().ordering_enabled === '0') throw E(403, 'Online ordering is switched off right now. Please ask your waiter.');
  const table = db.prepare('select * from tables where code=?').get(String(b.table || ''));
  if (!table) throw E(400, 'This table code is not valid. Please scan the QR code again.');
  const lines = (Array.isArray(b.items) ? b.items : []).slice(0, 60);
  if (!lines.length) throw E(400, 'Your order is empty.');
  let total = 0; const rows = [];
  for (const l of lines) {
    const it = db.prepare('select * from items where id=?').get(+l.id);
    if (!it || !it.available) throw E(400, `${it ? it.name_en : 'An item'} is sold out. Please remove it and try again.`);
    const q = Math.max(1, Math.min(50, parseInt(l.qty) || 1));
    rows.push([it.id, it.name_en, it.price, q, String(l.note || '').slice(0, 140)]); total += it.price * q;
  }
  const token = crypto.randomBytes(8).toString('hex');
  const id = db.transaction(() => {
    const oid = db.prepare('insert into orders(table_id,table_name,customer_name,note,total,token) values(?,?,?,?,?,?)')
      .run(table.id, table.name, String(b.customer_name || '').slice(0, 60), String(b.note || '').slice(0, 300), total, token).lastInsertRowid;
    const ins = db.prepare('insert into order_items(order_id,item_id,name,price,qty,note) values(?,?,?,?,?,?)');
    rows.forEach(r => ins.run(oid, ...r)); return oid;
  })();
  broadcast('order', getOrder(id));
  return { id, token };
}

app.get('/api/public', h((q, r) => r.json({
  settings: getSettings(),
  categories: db.prepare('select * from categories where active=1 order by sort,id').all(),
  items: db.prepare('select i.* from items i join categories c on c.id=i.category_id where c.active=1 order by i.sort,i.id').all(),
  gallery: db.prepare('select * from gallery order by sort,id').all()
})));
app.get('/api/table/:code', h((q, r) => {
  const t = db.prepare('select id,name,code from tables where code=?').get(q.params.code);
  if (!t) throw E(404, 'Unknown table'); r.json(t);
}));
app.post('/api/orders', h((q, r) => {
  if (limited('ord:' + q.ip, 20, 600e3)) throw E(429, 'Too many orders from this device. Please ask your waiter.');
  r.json(createOrder(q.body));
}));
app.get('/api/orders/:id', h((q, r) => {
  const o = db.prepare('select * from orders where id=? and token=?').get(+q.params.id, String(q.query.token || ''));
  if (!o) throw E(404, 'Order not found');
  const full = getOrder(o.id); delete full.token; r.json(full);
}));
app.post('/api/call', h((q, r) => {
  const t = db.prepare('select name from tables where code=?').get(String(q.body.table || ''));
  if (!t) throw E(400, 'Unknown table');
  if (limited('call:' + q.body.table, 1, 30e3)) throw E(429, 'We already got your request. A waiter is on the way.');
  broadcast('call', { id: Date.now(), table: t.name, type: q.body.type === 'bill' ? 'bill' : 'waiter' }); r.json({ ok: true });
}));
app.post('/api/contact', h((q, r) => {
  if (limited('msg:' + q.ip, 5, 600e3)) throw E(429, 'Too many messages. Please try again later.');
  const b = q.body; if (!String(b.name || '').trim() || !String(b.message || '').trim()) throw E(400, 'Please enter your name and a message.');
  db.prepare('insert into messages(name,phone,message) values(?,?,?)').run(String(b.name).slice(0, 80), String(b.phone || '').slice(0, 40), String(b.message).slice(0, 2000));
  broadcast('message', {}); r.json({ ok: true });
}));

/* ---------- Auth ---------- */
app.post('/api/login', h((q, r) => {
  if (limited('login:' + q.ip, 10, 600e3)) throw E(429, 'Too many attempts. Try again in a few minutes.');
  const u = db.prepare('select * from users where username=? and active=1').get(String(q.body.username || '').trim().toLowerCase());
  if (!u || !verify(String(q.body.password || ''), u.password)) throw E(401, 'Wrong username or password.');
  const exp = Date.now() + 12 * 3600e3, p = u.id + '.' + exp;
  r.cookie('sid', p + '.' + sign(p), { httpOnly: true, sameSite: 'lax', secure: q.secure, maxAge: 12 * 3600e3 });
  r.json({ id: u.id, username: u.username, name: u.name, role: u.role });
}));
app.post('/api/logout', (q, r) => { r.clearCookie('sid'); r.json({ ok: true }); });
app.get('/api/me', auth(), (q, r) => r.json(q.user));
app.put('/api/admin/me/password', auth(), h((q, r) => {
  const u = db.prepare('select * from users where id=?').get(q.user.id);
  if (!verify(String(q.body.current || ''), u.password)) throw E(400, 'Current password is wrong.');
  if (String(q.body.next || '').length < 6) throw E(400, 'New password must be at least 6 characters.');
  db.prepare('update users set password=? where id=?').run(hash(q.body.next), u.id); r.json({ ok: true });
}));

/* ---------- Admin: orders ---------- */
app.get('/api/admin/orders', auth(STAFF), h((q, r) => {
  let rows;
  if (q.query.scope === 'history') {
    const from = /^\d{4}-\d\d-\d\d$/.test(q.query.from) ? q.query.from : '2000-01-01', to = /^\d{4}-\d\d-\d\d$/.test(q.query.to) ? q.query.to : '2999-01-01';
    rows = db.prepare("select * from orders where date(created_at,'+3 hours') between ? and ? order by id desc limit 400").all(from, to);
  } else {
    rows = db.prepare("select * from orders where date(created_at,'+3 hours')=date('now','+3 hours') or status in ('received','preparing') order by id desc limit 300").all();
  }
  rows.forEach(o => delete o.token); r.json(withItems(rows));
}));
app.patch('/api/admin/orders/:id', auth(STAFF), h((q, r) => {
  const o = db.prepare('select * from orders where id=?').get(+q.params.id); if (!o) throw E(404, 'Order not found');
  const b = q.body;
  if (b.status !== undefined) {
    if (!['received', 'preparing', 'served', 'cancelled'].includes(b.status)) throw E(400, 'Bad status');
    db.prepare("update orders set status=?,updated_at=datetime('now') where id=?").run(b.status, o.id);
  }
  if (b.paid !== undefined) { if (q.user.role === 'kitchen') throw E(403, 'Kitchen accounts cannot change payment.'); db.prepare('update orders set paid=? where id=?').run(bool(b.paid), o.id); }
  const n = getOrder(o.id); delete n.token; broadcast('order', n); r.json(n);
}));
app.delete('/api/admin/orders/:id', auth(ADMIN), h((q, r) => { db.prepare('delete from orders where id=?').run(+q.params.id); broadcast('order-deleted', { id: +q.params.id }); r.json({ ok: true }); }));

/* ---------- Admin: generic save helper (fields are whitelisted) ---------- */
const norm = v => v === true ? 1 : v === false ? 0 : v;
function save(table, fields, b, id) {
  const pick = fields.filter(f => b[f] !== undefined);
  if (id) { if (pick.length) db.prepare(`update ${table} set ${pick.map(f => f + '=?').join(',')} where id=?`).run(...pick.map(f => norm(b[f])), id); return id; }
  return db.prepare(`insert into ${table}(${pick.join(',')}) values(${pick.map(() => '?').join(',')})`).run(...pick.map(f => norm(b[f]))).lastInsertRowid;
}

/* ---------- Admin: categories & items ---------- */
const CAT_F = ['name_en', 'name_am', 'icon', 'sort', 'active'];
const ITEM_F = ['category_id', 'name_en', 'name_am', 'desc_en', 'desc_am', 'price', 'image', 'emoji', 'tags', 'available', 'featured', 'sort'];
app.get('/api/admin/categories', auth(STAFF), (q, r) => r.json(db.prepare('select c.*,(select count(*) from items where category_id=c.id) items from categories c order by sort,id').all()));
app.post('/api/admin/categories', auth(ADMIN), h((q, r) => { if (!String(q.body.name_en || '').trim()) throw E(400, 'English name is required.'); r.json({ id: save('categories', CAT_F, q.body) }); }));
app.put('/api/admin/categories/:id', auth(ADMIN), h((q, r) => r.json({ id: save('categories', CAT_F, q.body, +q.params.id) })));
app.delete('/api/admin/categories/:id', auth(ADMIN), h((q, r) => { db.prepare('delete from categories where id=?').run(+q.params.id); r.json({ ok: true }); }));
app.get('/api/admin/items', auth(STAFF), (q, r) => r.json(db.prepare('select * from items order by category_id,sort,id').all()));
app.post('/api/admin/items', auth(ADMIN), h((q, r) => {
  if (!String(q.body.name_en || '').trim() || !q.body.category_id) throw E(400, 'Name and category are required.');
  r.json({ id: save('items', ITEM_F, q.body) });
}));
app.put('/api/admin/items/:id', auth(ADMIN), h((q, r) => r.json({ id: save('items', ITEM_F, q.body, +q.params.id) })));
app.patch('/api/admin/items/:id/availability', auth(STAFF), h((q, r) => { db.prepare('update items set available=? where id=?').run(bool(q.body.available), +q.params.id); r.json({ ok: true }); }));
app.delete('/api/admin/items/:id', auth(ADMIN), h((q, r) => { db.prepare('delete from items where id=?').run(+q.params.id); r.json({ ok: true }); }));

/* ---------- Admin: tables & QR codes ---------- */
const newCode = () => crypto.randomBytes(5).toString('hex');
app.get('/api/admin/tables', auth(FLOOR), (q, r) => r.json(db.prepare('select * from tables order by id').all()));
app.post('/api/admin/tables', auth(ADMIN), h((q, r) => {
  const ins = db.prepare('insert into tables(name,code) values(?,?)');
  if (q.body.count) {
    const n = Math.min(100, Math.max(1, parseInt(q.body.count))), start = db.prepare('select count(*) c from tables').get().c;
    db.transaction(() => { for (let i = 1; i <= n; i++) ins.run(`${q.body.prefix || 'Table'} ${start + i}`, newCode()); })();
    return r.json({ ok: true });
  }
  if (!String(q.body.name || '').trim()) throw E(400, 'Table name is required.');
  r.json({ id: ins.run(String(q.body.name).trim(), newCode()).lastInsertRowid });
}));
app.put('/api/admin/tables/:id', auth(ADMIN), h((q, r) => {
  if (q.body.name) db.prepare('update tables set name=? where id=?').run(String(q.body.name).trim(), +q.params.id);
  if (q.body.regenerate) db.prepare('update tables set code=? where id=?').run(newCode(), +q.params.id);
  r.json({ ok: true });
}));
app.delete('/api/admin/tables/:id', auth(ADMIN), h((q, r) => { db.prepare('delete from tables where id=?').run(+q.params.id); r.json({ ok: true }); }));
app.get('/api/admin/tables/:id/qr.:ext', auth(FLOOR), h(async (q, r) => {
  const t = db.prepare('select * from tables where id=?').get(+q.params.id); if (!t) throw E(404, 'Not found');
  const base = (process.env.PUBLIC_URL || getSettings().public_url || `${q.protocol}://${q.get('host')}`).replace(/\/$/, '');
  const url = `${base}/t/${t.code}`, opt = { margin: 2, errorCorrectionLevel: 'M', color: { dark: '#1c1410', light: '#ffffff' } };
  if (q.query.dl) r.set('Content-Disposition', `attachment; filename="${t.name.replace(/[^\w-]+/g, '_')}-qr.${q.params.ext}"`);
  if (q.params.ext === 'png') { r.type('png').send(await QRCode.toBuffer(url, { ...opt, width: 1000 })); }
  else { r.type('image/svg+xml').send(await QRCode.toString(url, { ...opt, type: 'svg' })); }
}));
app.get('/api/admin/qr-url/:id', auth(FLOOR), h((q, r) => {
  const t = db.prepare('select * from tables where id=?').get(+q.params.id); if (!t) throw E(404, 'Not found');
  r.json({ url: `${(process.env.PUBLIC_URL || getSettings().public_url || `${q.protocol}://${q.get('host')}`).replace(/\/$/, '')}/t/${t.code}` });
}));

/* ---------- Admin: staff ---------- */
const ROLES = ['admin', 'waiter', 'kitchen'];
function adminGuard(id, role, active) {
  const others = db.prepare("select count(*) c from users where role='admin' and active=1 and id!=?").get(id).c;
  if (!others && (role !== 'admin' || !active)) throw E(400, 'There must be at least one active admin.');
}
app.get('/api/admin/users', auth(ADMIN), (q, r) => r.json(db.prepare('select id,username,name,role,active from users order by id').all()));
app.post('/api/admin/users', auth(ADMIN), h((q, r) => {
  const b = q.body;
  if (!String(b.username || '').trim() || String(b.password || '').length < 6) throw E(400, 'Username and a password of at least 6 characters are required.');
  if (!ROLES.includes(b.role)) throw E(400, 'Choose a role.');
  r.json({ id: db.prepare('insert into users(username,name,password,role,active) values(?,?,?,?,1)').run(String(b.username).trim().toLowerCase(), b.name || b.username, hash(b.password), b.role).lastInsertRowid });
}));
app.put('/api/admin/users/:id', auth(ADMIN), h((q, r) => {
  const id = +q.params.id, u = db.prepare('select * from users where id=?').get(id), b = q.body; if (!u) throw E(404, 'Not found');
  const role = b.role !== undefined ? b.role : u.role, active = b.active !== undefined ? bool(b.active) : u.active;
  if (!ROLES.includes(role)) throw E(400, 'Bad role'); adminGuard(id, role, active);
  db.prepare('update users set name=?,role=?,active=? where id=?').run(b.name !== undefined ? b.name : u.name, role, active, id);
  if (b.password) { if (String(b.password).length < 6) throw E(400, 'Password must be at least 6 characters.'); db.prepare('update users set password=? where id=?').run(hash(b.password), id); }
  r.json({ ok: true });
}));
app.delete('/api/admin/users/:id', auth(ADMIN), h((q, r) => {
  const id = +q.params.id; if (id === q.user.id) throw E(400, 'You cannot delete your own account.');
  const u = db.prepare('select * from users where id=?').get(id); if (u) adminGuard(id, 'none', 0);
  db.prepare('delete from users where id=?').run(id); r.json({ ok: true });
}));

/* ---------- Admin: gallery, messages, settings, uploads ---------- */
const upload = multer({
  storage: multer.diskStorage({ destination: UPLOADS, filename: (q, f, cb) => cb(null, crypto.randomBytes(8).toString('hex') + path.extname(f.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '')) }),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (q, f, cb) => cb(/^image\/(jpeg|png|webp|gif)$/.test(f.mimetype) ? null : new Error('Only JPG, PNG, WEBP or GIF images are allowed.'), /^image\/(jpeg|png|webp|gif)$/.test(f.mimetype))
});
app.post('/api/admin/upload', auth(ADMIN), (q, r) => upload.single('file')(q, r, err => {
  if (err) return r.status(400).json({ error: err.message }); if (!q.file) return r.status(400).json({ error: 'No file received.' });
  r.json({ url: '/uploads/' + q.file.filename });
}));
app.get('/api/admin/gallery', auth(ADMIN), (q, r) => r.json(db.prepare('select * from gallery order by sort,id').all()));
app.post('/api/admin/gallery', auth(ADMIN), h((q, r) => r.json({ id: save('gallery', ['image', 'emoji', 'caption', 'sort'], q.body) })));
app.delete('/api/admin/gallery/:id', auth(ADMIN), h((q, r) => { db.prepare('delete from gallery where id=?').run(+q.params.id); r.json({ ok: true }); }));
app.get('/api/admin/messages', auth(ADMIN), (q, r) => r.json(db.prepare('select * from messages order by id desc limit 200').all()));
app.patch('/api/admin/messages/:id', auth(ADMIN), h((q, r) => { db.prepare('update messages set is_read=? where id=?').run(bool(q.body.is_read), +q.params.id); r.json({ ok: true }); }));
app.delete('/api/admin/messages/:id', auth(ADMIN), h((q, r) => { db.prepare('delete from messages where id=?').run(+q.params.id); r.json({ ok: true }); }));
app.get('/api/admin/settings', auth(STAFF), (q, r) => r.json(getSettings()));
app.put('/api/admin/settings', auth(ADMIN), h((q, r) => {
  const up = db.prepare('insert into settings(key,value) values(?,?) on conflict(key) do update set value=excluded.value');
  db.transaction(() => { for (const k of Object.keys(DEFAULTS)) if (q.body[k] !== undefined) up.run(k, String(q.body[k])); })();
  r.json(getSettings());
}));

/* ---------- Admin: reports & export ---------- */
app.get('/api/admin/reports', auth(ADMIN), h((q, r) => {
  const days = [1, 7, 30, 90].includes(+q.query.days) ? +q.query.days : 7, off = `-${days - 1} days`;
  const W = "status!='cancelled' and date(created_at,'+3 hours')>=date('now','+3 hours',?)";
  const totals = db.prepare(`select count(*) orders, coalesce(sum(total),0) revenue from orders where ${W}`).get(off);
  const cancelled = db.prepare("select count(*) c from orders where status='cancelled' and date(created_at,'+3 hours')>=date('now','+3 hours',?)").get(off).c;
  let series = [];
  if (days === 1) {
    const m = {}; db.prepare(`select strftime('%H',created_at,'+3 hours') k, sum(total) v, count(*) n from orders where ${W} group by k`).all(off).forEach(x => m[+x.k] = x);
    for (let i = 6; i <= 23; i++) series.push({ label: String(i).padStart(2, '0') + ':00', value: m[i] ? m[i].v : 0, orders: m[i] ? m[i].n : 0 });
  } else {
    const m = {}; db.prepare(`select date(created_at,'+3 hours') k, sum(total) v, count(*) n from orders where ${W} group by k`).all(off).forEach(x => m[x.k] = x);
    for (let i = days - 1; i >= 0; i--) { const d = new Date(Date.now() + 3 * 3600e3 - i * 864e5).toISOString().slice(0, 10); series.push({ label: d.slice(5), value: m[d] ? m[d].v : 0, orders: m[d] ? m[d].n : 0 }); }
  }
  const J = "from order_items oi join orders o on o.id=oi.order_id where o.status!='cancelled' and date(o.created_at,'+3 hours')>=date('now','+3 hours',?)";
  const top = db.prepare(`select oi.name, sum(oi.qty) qty, sum(oi.qty*oi.price) revenue ${J} group by oi.name order by qty desc limit 8`).all(off);
  const byCat = db.prepare(`select coalesce(c.name_en,'Other') name, sum(oi.qty*oi.price) revenue ${J.replace('where', 'left join items i on i.id=oi.item_id left join categories c on c.id=i.category_id where')} group by 1 order by revenue desc`).all(off);
  const byTable = db.prepare(`select o.table_name name, count(*) orders, sum(o.total) revenue from orders o where ${W.replace(/status/, 'o.status').replace(/created_at/g, 'o.created_at')} group by o.table_name order by revenue desc limit 5`).all(off);
  r.json({ days, ...totals, avg: totals.orders ? totals.revenue / totals.orders : 0, cancelled, series, top, byCat, byTable });
}));
app.get('/api/admin/export.csv', auth(ADMIN), (q, r) => {
  const rows = withItems(db.prepare('select * from orders order by id desc').all());
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const out = ['Order,Date (UTC),Table,Status,Paid,Total,Items'].concat(rows.map(o => [o.id, o.created_at, o.table_name, o.status, o.paid ? 'yes' : 'no', o.total, o.items.map(i => `${i.qty}x ${i.name}`).join('; ')].map(esc).join(',')));
  r.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="orders.csv"' }).send('\ufeff' + out.join('\n'));
});

/* ---------- Static files & pages ---------- */
const PUB = path.join(__dirname, 'public');
app.get('/healthz', (q, r) => r.send('ok'));
app.use('/uploads', express.static(UPLOADS, { maxAge: '7d' }));
app.get('/t/:code', (q, r) => r.sendFile(path.join(PUB, 'qr.html')));
app.use(express.static(PUB, { extensions: ['html'] }));
app.use('/api', (q, r) => r.status(404).json({ error: 'Not found' }));
app.use((q, r) => r.status(404).sendFile(path.join(PUB, '404.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`Restaurant app running on port ${PORT}`));
