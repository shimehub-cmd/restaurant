'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const A = { user: null, orders: [], calls: [], settings: {}, sound: true, known: new Set(), unread: 0 };
const cur = () => A.settings.currency || 'ETB';
const money = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + cur();
const utc = s => new Date(String(s).replace(' ', 'T') + 'Z');
const ago = s => { const m = Math.max(0, Math.round((Date.now() - utc(s)) / 60000)); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm ago'; };
const fmt = s => utc(s).toLocaleString('en-GB', { timeZone: 'Africa/Addis_Ababa', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const ART = [['#f0c36b', '#c8832b'], ['#d9694f', '#7d2418'], ['#7fae6d', '#2f6b3a'], ['#e8d3a8', '#b88a4a'], ['#c8794b', '#5d2a14'], ['#e5a93b', '#8a5a12']];
const art = it => { const a = ART[it.id % ART.length]; return `background:linear-gradient(135deg,${a[0]},${a[1]})`; };

async function api(url, method = 'GET', body) {
  const r = await fetch(url, { method, headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 && url !== '/api/login') showLogin(); throw new Error(j.error || 'Request failed'); }
  return j;
}
function toast(m, bad) { const d = document.createElement('div'); d.textContent = m; if (bad) d.className = 'bad'; $('#toast').append(d); setTimeout(() => d.remove(), 3200); }
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };
function beep() { if (!A.sound) return; try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.type = 'sine'; o.frequency.value = 880; g.gain.setValueAtTime(.2, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .6); o.start(); o.stop(c.currentTime + .6); } catch { } }

/* ---------- forms & modals ---------- */
function fieldHtml(f, v) {
  const val = v ?? f.def ?? '', id = 'f_' + f.k, help = f.help ? `<span class="help">${f.help}</span>` : '';
  if (f.type === 'check') return `<label class="chk"><input type="checkbox" name="${f.k}" ${+val || val === true ? 'checked' : ''}> ${esc(f.label)}</label>`;
  if (f.type === 'select') return `<label>${esc(f.label)}<select name="${f.k}">${f.opts.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(val) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>${help}</label>`;
  if (f.type === 'textarea') return `<label>${esc(f.label)}<textarea name="${f.k}" ${f.max ? `maxlength="${f.max}"` : ''}>${esc(val)}</textarea>${help}</label>`;
  if (f.type === 'image') return `<label>${esc(f.label)}<div class="imgf" data-img="${f.k}"><input type="hidden" name="${f.k}" value="${esc(val)}">${val ? `<img src="${esc(val)}" alt="">` : '<span class="ph">🖼️</span>'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif">${val ? '<button type="button" class="btn sm" data-clear>Remove</button>' : ''}</div>${help}</label>`;
  if (f.type === 'color') return `<label class="colorf">${esc(f.label)}<input type="color" name="${f.k}" value="${esc(val || '#000000')}"></label>`;
  return `<label>${esc(f.label)}<input name="${f.k}" id="${id}" type="${f.type || 'text'}" value="${esc(val)}" ${f.type === 'number' ? 'step="any"' : ''} ${f.req ? 'required' : ''} ${f.ph ? `placeholder="${esc(f.ph)}"` : ''} ${f.type === 'password' ? 'autocomplete="new-password"' : ''}>${help}</label>`;
}
function wireImages(root) {
  $$('[data-img]', root).forEach(box => {
    const inp = $('input[type=file]', box), hid = $('input[type=hidden]', box);
    inp.onchange = guard(async () => { if (!inp.files[0]) return; const fd = new FormData(); fd.append('file', inp.files[0]); const r = await api('/api/admin/upload', 'POST', fd); hid.value = r.url; let im = $('img', box) || $('.ph', box); const n = document.createElement('img'); n.src = r.url; im.replaceWith(n); toast('Image uploaded'); });
    const c = $('[data-clear]', box); if (c) c.onclick = () => { hid.value = ''; const n = document.createElement('span'); n.className = 'ph'; n.textContent = '🖼️'; ($('img', box) || $('.ph', box)).replaceWith(n); c.remove(); };
  });
}
function collect(form, fields) {
  const o = {};
  fields.forEach(f => { const el = form.elements[f.k]; if (!el) return; o[f.k] = f.type === 'check' ? el.checked : f.type === 'number' ? (el.value === '' ? 0 : parseFloat(el.value)) : el.value; });
  return o;
}
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
function formModal({ title, fields, values = {}, onSave, wide, saveLabel = 'Save' }) {
  const m = $('#modal'); m.hidden = false;
  const body = [], row = [];
  fields.forEach(f => { if (f.half) { row.push(f); if (row.length === 2) { body.push(`<div class="g2">${row.map(x => fieldHtml(x, values[x.k])).join('')}</div>`); row.length = 0; } } else { if (row.length) { body.push(`<div class="g2">${row.map(x => fieldHtml(x, values[x.k])).join('')}</div>`); row.length = 0; } body.push(fieldHtml(f, values[f.k])); } });
  if (row.length) body.push(`<div class="g2">${row.map(x => fieldHtml(x, values[x.k])).join('')}</div>`);
  m.innerHTML = `<div class="dlg ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><div class="dlg-h"><h3>${esc(title)}</h3><button data-x aria-label="Close">✕</button></div><form class="dlg-b">${body.join('')}<div class="err" hidden></div><div class="dlg-f"><button type="button" class="btn" data-x>Cancel</button><button class="btn primary">${saveLabel}</button></div></form></div>`;
  $$('[data-x]', m).forEach(b => b.onclick = closeModal); m.onclick = e => { if (e.target === m) closeModal(); };
  const form = $('form', m); wireImages(form); const first = $('input:not([type=hidden]):not([type=file]),select,textarea', form); if (first) first.focus();
  form.onsubmit = async e => { e.preventDefault(); const er = $('.err', form); er.hidden = true; try { await onSave(collect(form, fields)); closeModal(); } catch (x) { er.textContent = x.message; er.hidden = false; } };
}
const confirmDo = (msg, fn) => { if (confirm(msg)) guard(fn)(); };
const sw = (on, attr) => `<label class="sw"><input type="checkbox" ${on ? 'checked' : ''} ${attr}><i></i></label>`;

/* ---------- auth ---------- */
function showLogin() { if (A.es) A.es.close(); $('#app').hidden = true; $('#login').hidden = false; $('#lname').textContent = A.settings.name || ''; }
$('#lf').onsubmit = async e => {
  e.preventDefault(); const er = $('#lerr'); er.hidden = true;
  try { A.user = await api('/api/login', 'POST', Object.fromEntries(new FormData(e.target))); e.target.reset(); await start(); } catch (x) { er.textContent = x.message; er.hidden = false; }
};
$('#out').onclick = async () => { await api('/api/logout', 'POST'); location.hash = ''; showLogin(); };
$('#pw').onclick = () => formModal({ title: 'Change password', fields: [{ k: 'current', label: 'Current password', type: 'password', req: 1 }, { k: 'next', label: 'New password (6+ characters)', type: 'password', req: 1 }],
  onSave: async v => { await api('/api/admin/me/password', 'PUT', v); toast('Password changed'); } });
$('#snd').onclick = () => { A.sound = !A.sound; $('#snd').textContent = A.sound ? '🔔' : '🔕'; if (A.sound) beep(); };
$('#burger').onclick = () => $('#side').classList.toggle('open');

/* ---------- views ---------- */
const VIEWS = {
  orders: { label: 'Live orders', icon: '🧾', roles: ['admin', 'waiter', 'kitchen'], fn: vOrders },
  history: { label: 'Order history', icon: '🗂️', roles: ['admin', 'waiter'], fn: vHistory },
  menu: { label: 'Menu items', icon: '🍛', roles: ['admin', 'waiter', 'kitchen'], fn: vMenu },
  categories: { label: 'Categories', icon: '🏷️', roles: ['admin'], fn: vCats },
  tables: { label: 'Tables & QR codes', icon: '🔳', roles: ['admin', 'waiter'], fn: vTables },
  reports: { label: 'Sales reports', icon: '📊', roles: ['admin'], fn: vReports },
  gallery: { label: 'Gallery', icon: '🖼️', roles: ['admin'], fn: vGallery },
  messages: { label: 'Messages', icon: '✉️', roles: ['admin'], fn: vMessages },
  staff: { label: 'Staff accounts', icon: '👥', roles: ['admin'], fn: vStaff },
  settings: { label: 'Website settings', icon: '⚙️', roles: ['admin'], fn: vSettings }
};
const allowed = () => Object.keys(VIEWS).filter(k => VIEWS[k].roles.includes(A.user.role));
function route() {
  const k = (location.hash || '#').slice(1), v = allowed().includes(k) ? k : allowed()[0]; A.view = v;
  $('#title').textContent = VIEWS[v].label; $('#side').classList.remove('open');
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.k === v));
  $('#view').innerHTML = '<p class="empty">Loading…</p>'; guard(VIEWS[v].fn)();
}
window.addEventListener('hashchange', () => A.user && route());
function navHtml() {
  $('#nav').innerHTML = allowed().map(k => `<a href="#${k}" data-k="${k}"><span>${VIEWS[k].icon}</span>${VIEWS[k].label}${k === 'messages' && A.unread ? `<span class="badge">${A.unread}</span>` : ''}</a>`).join('');
}
async function start() {
  A.settings = await api('/api/admin/settings');
  $('#login').hidden = true; $('#app').hidden = false; document.title = 'Admin · ' + A.settings.name;
  $('#brand').innerHTML = `<i>${esc((A.settings.name || 'R')[0])}</i><span>${esc(A.settings.name)}</span>`;
  $('#me').innerHTML = `<b>${esc(A.user.name || A.user.username)}</b><span>${esc(A.user.role)}</span>`;
  if (A.user.role === 'admin') { try { A.unread = (await api('/api/admin/messages')).filter(m => !m.is_read).length; } catch { } }
  navHtml(); connect(); route();
}
function connect() {
  if (A.es) A.es.close(); const es = A.es = new EventSource('/api/admin/stream'), live = $('#live');
  es.onopen = () => { live.textContent = 'Live'; live.classList.add('on'); };
  es.onerror = () => { live.textContent = 'Reconnecting'; live.classList.remove('on'); };
  es.addEventListener('order', e => onOrder(JSON.parse(e.data)));
  es.addEventListener('order-deleted', e => { const id = JSON.parse(e.data).id; A.orders = A.orders.filter(o => o.id !== id); if (A.view === 'orders') drawBoard(); });
  es.addEventListener('call', e => { const c = JSON.parse(e.data); A.calls.push(c); beep(); toast(`${c.table}: ${c.type === 'bill' ? 'wants the bill' : 'needs a waiter'}`); if (A.view === 'orders') drawBoard(); });
  es.addEventListener('message', () => { if (A.user.role === 'admin') { A.unread++; navHtml(); $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.k === A.view)); toast('New website message'); } });
}
function onOrder(o) {
  const i = A.orders.findIndex(x => x.id === o.id), isNew = i < 0;
  if (isNew) { A.orders.unshift(o); if (A.view === 'orders') { beep(); toast(`New order #${o.id} · ${o.table_name}`); } } else A.orders[i] = o;
  if (A.view === 'orders') drawBoard(isNew ? o.id : 0);
}

/* ---------- Live orders ---------- */
function ticket(o) {
  const w = window.open('', '_blank', 'width=360,height=600'); if (!w) return toast('Allow pop-ups to print', true);
  w.document.write(`<html><body style="font-family:monospace;width:300px;font-size:14px"><h2 style="margin:0">${esc(A.settings.name)}</h2><p>Order #${o.id} · ${esc(o.table_name)}<br>${fmt(o.created_at)}${o.customer_name ? '<br>' + esc(o.customer_name) : ''}</p><hr>${o.items.map(i => `<div>${i.qty} × ${esc(i.name)}${i.note ? `<br>&nbsp;&nbsp;<i>${esc(i.note)}</i>` : ''}</div>`).join('')}<hr>${o.note ? `<p>Note: ${esc(o.note)}</p>` : ''}<h3>Total: ${money(o.total)}</h3><script>onload=()=>{print()}<\/script></body></html>`); w.document.close();
}
async function vOrders() {
  A.orders = await api('/api/admin/orders'); A.settings = await api('/api/admin/settings');
  $('#view').innerHTML = `<div id="calls" class="calls"></div><div class="stats" id="stats"></div><div class="board" id="board"></div>`; drawBoard();
  clearInterval(A.poll); A.poll = setInterval(async () => { if (A.view === 'orders') { try { A.orders = await api('/api/admin/orders'); drawBoard(); } catch { } } else clearInterval(A.poll); }, 30000);
}
function drawBoard(newId) {
  if (!$('#board')) return;
  const os = A.orders;
  const act = os.filter(o => ['received', 'preparing'].includes(o.status)).length, unpaid = os.filter(o => o.status === 'served' && !o.paid).length;
  $('#stats').innerHTML = `<div class="stat"><span>Active orders</span><b>${act}</b></div><div class="stat"><span>Today's orders</span><b>${os.filter(o => o.status !== 'cancelled').length}</b></div><div class="stat"><span>Served, not paid</span><b>${unpaid}</b></div>${A.user.role !== 'kitchen' ? `<div class="stat"><span>Today's sales</span><b>${money(os.filter(o => o.status !== 'cancelled').reduce((a, o) => a + o.total, 0))}</b></div>` : ''}`;
  $('#calls').innerHTML = A.calls.map((c, i) => `<div class="call"><span>🔔 ${esc(c.table)} ${c.type === 'bill' ? 'is asking for the bill' : 'is calling a waiter'}</span><button data-call="${i}">Done</button></div>`).join('');
  $$('[data-call]').forEach(b => b.onclick = () => { A.calls.splice(+b.dataset.call, 1); drawBoard(); });
  const cols = [['received', 'New'], ['preparing', 'Preparing'], ['served', 'Served today']];
  const canPay = A.user.role !== 'kitchen';
  $('#board').innerHTML = cols.map(([k, label]) => {
    const list = os.filter(o => o.status === k).sort((a, b) => k === 'served' ? b.id - a.id : a.id - b.id);
    return `<div class="col"><h2>${label}<span>${list.length}</span></h2>${list.map(o => `<div class="ord ${k} ${o.id === newId ? 'new' : ''}"><div class="ord-h"><span>#${o.id} · ${esc(o.table_name)}</span><small>${ago(o.created_at)}</small></div>
      ${o.customer_name ? `<small>${esc(o.customer_name)}</small>` : ''}<ul>${o.items.map(i => `<li><b>${i.qty}×</b> ${esc(i.name)}${i.note ? `<em>${esc(i.note)}</em>` : ''}</li>`).join('')}</ul>${o.note ? `<div class="note">📝 ${esc(o.note)}</div>` : ''}
      <div class="ord-f"><span class="tot">${canPay ? money(o.total) : ''}</span>${canPay ? `<span class="pill ${o.paid ? 'paid' : 'unpaid'}">${o.paid ? 'Paid' : 'Unpaid'}</span>` : ''}</div>
      <div class="ord-f">${k === 'received' ? `<button class="btn sm primary" data-st="preparing" data-id="${o.id}">Start preparing</button>` : ''}${k === 'preparing' ? `<button class="btn sm primary" data-st="served" data-id="${o.id}">Mark served</button>` : ''}
      ${k === 'served' && canPay ? `<button class="btn sm" data-pay="${o.id}" data-v="${o.paid ? 0 : 1}">${o.paid ? 'Mark unpaid' : 'Mark paid'}</button>` : ''}
      ${k !== 'served' ? `<button class="btn sm danger" data-st="cancelled" data-id="${o.id}">Cancel</button>` : `<button class="btn sm" data-st="preparing" data-id="${o.id}">Reopen</button>`}<button class="btn sm" data-print="${o.id}">Print</button></div></div>`).join('') || '<p class="empty">Nothing here</p>'}</div>`;
  }).join('');
  $$('[data-st]').forEach(b => b.onclick = guard(async () => { if (b.dataset.st === 'cancelled' && !confirm('Cancel this order?')) return; onOrder(await api('/api/admin/orders/' + b.dataset.id, 'PATCH', { status: b.dataset.st })); }));
  $$('[data-pay]').forEach(b => b.onclick = guard(async () => onOrder(await api('/api/admin/orders/' + b.dataset.pay, 'PATCH', { paid: +b.dataset.v }))));
  $$('[data-print]').forEach(b => b.onclick = () => ticket(A.orders.find(o => o.id === +b.dataset.print)));
}

/* ---------- History ---------- */
async function vHistory() {
  const d = new Date(Date.now() + 3 * 3600e3), to = d.toISOString().slice(0, 10), from = new Date(d - 6 * 864e5).toISOString().slice(0, 10);
  $('#view').innerHTML = `<div class="bar"><label>From<input type="date" id="hf" value="${from}"></label><label>To<input type="date" id="ht" value="${to}"></label><span class="sp"></span>${A.user.role === 'admin' ? '<a class="btn" href="/api/admin/export.csv">Export all (CSV)</a>' : ''}</div><div id="hl"></div>`;
  const load = guard(async () => {
    const rows = await api(`/api/admin/orders?scope=history&from=${$('#hf').value}&to=${$('#ht').value}`);
    $('#hl').innerHTML = rows.length ? `<div class="tw"><table><thead><tr><th>#</th><th>Time</th><th>Table</th><th>Items</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(o => `<tr><td>${o.id}</td><td>${fmt(o.created_at)}</td><td>${esc(o.table_name)}</td><td>${o.items.map(i => `${i.qty}× ${esc(i.name)}`).join(', ')}</td><td>${money(o.total)}</td><td><span class="pill ${o.status === 'cancelled' ? 'cancelled' : o.paid ? 'paid' : 'unpaid'}">${o.status}${o.status === 'served' ? (o.paid ? ' · paid' : ' · unpaid') : ''}</span></td><td class="acts">${A.user.role === 'admin' ? `<button class="btn sm danger" data-del="${o.id}">Delete</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No orders in this period.</p>';
    $$('[data-del]').forEach(b => b.onclick = () => confirmDo('Delete this order permanently?', async () => { await api('/api/admin/orders/' + b.dataset.del, 'DELETE'); load(); }));
  });
  $('#hf').onchange = $('#ht').onchange = load; load();
}

/* ---------- Menu items ---------- */
async function vMenu() {
  const [items, cats] = await Promise.all([api('/api/admin/items'), api('/api/admin/categories')]); const admin = A.user.role === 'admin'; let f = 0, q = '';
  const itemFields = () => [{ k: 'name_en', label: 'Name (English)', req: 1, half: 1 }, { k: 'name_am', label: 'Name (አማርኛ)', half: 1 }, { k: 'category_id', label: 'Category', type: 'select', opts: cats.map(c => [c.id, c.name_en]), half: 1 }, { k: 'price', label: `Price (${cur()})`, type: 'number', req: 1, half: 1 },
    { k: 'desc_en', label: 'Description (English)', type: 'textarea' }, { k: 'desc_am', label: 'Description (አማርኛ)', type: 'textarea' }, { k: 'image', label: 'Photo', type: 'image', help: 'Optional. Without a photo the emoji below is shown.' },
    { k: 'emoji', label: 'Emoji icon', half: 1 }, { k: 'tags', label: 'Tags', half: 1, help: 'comma list: spicy, fasting, vegan, popular, new' }, { k: 'available', label: 'Available (untick when sold out)', type: 'check', def: 1 }, { k: 'featured', label: 'Show on home page', type: 'check' }];
  const edit = it => formModal({ title: it ? 'Edit dish' : 'Add dish', fields: itemFields(), values: it || { category_id: f || (cats[0] && cats[0].id), emoji: '🍽️' }, wide: 1,
    onSave: async v => { await api(it ? '/api/admin/items/' + it.id : '/api/admin/items', it ? 'PUT' : 'POST', v); toast('Saved'); vMenu(); } });
  const draw = () => {
    const rows = items.filter(i => (!f || i.category_id === f) && (!q || (i.name_en + (i.name_am || '')).toLowerCase().includes(q.toLowerCase())));
    $('#tb').innerHTML = rows.map(i => `<tr><td><div class="nm"><div class="thumb" style="${art(i)}">${i.image ? `<img src="${esc(i.image)}" alt="">` : esc(i.emoji)}</div><div><b>${esc(i.name_en)}</b><small>${esc(i.name_am || '')}</small></div></div></td><td>${esc((cats.find(c => c.id === i.category_id) || {}).name_en || '')}</td><td>${money(i.price)}</td><td>${sw(i.available, `data-av="${i.id}"`)}</td>${admin ? `<td class="acts"><button class="btn sm" data-e="${i.id}">Edit</button><button class="btn sm danger" data-d="${i.id}">Delete</button></td>` : '<td></td>'}</tr>`).join('') || '<tr><td colspan="5" class="empty">No dishes found.</td></tr>';
    $$('[data-av]').forEach(c => c.onchange = guard(async () => { await api(`/api/admin/items/${c.dataset.av}/availability`, 'PATCH', { available: c.checked }); items.find(i => i.id === +c.dataset.av).available = c.checked ? 1 : 0; toast(c.checked ? 'Back on the menu' : 'Marked sold out'); }));
    $$('[data-e]').forEach(b => b.onclick = () => edit(items.find(i => i.id === +b.dataset.e)));
    $$('[data-d]').forEach(b => b.onclick = () => confirmDo('Delete this dish?', async () => { await api('/api/admin/items/' + b.dataset.d, 'DELETE'); vMenu(); }));
  };
  $('#view').innerHTML = `<div class="bar"><select id="cf"><option value="0">All categories</option>${cats.map(c => `<option value="${c.id}">${esc(c.name_en)}</option>`).join('')}</select><input id="sq" type="search" placeholder="Search dishes"><span class="sp"></span>${admin ? '<button class="btn primary" id="add">+ Add dish</button>' : '<span class="help">Toggle a dish off when it is sold out. It updates the QR menu instantly.</span>'}</div><div class="tw"><table><thead><tr><th>Dish</th><th>Category</th><th>Price</th><th>Available</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>`;
  $('#cf').onchange = e => { f = +e.target.value; draw(); }; $('#sq').oninput = e => { q = e.target.value; draw(); }; if (admin) $('#add').onclick = () => edit(null); draw();
}

/* ---------- Categories ---------- */
async function vCats() {
  const cats = await api('/api/admin/categories');
  const F = [{ k: 'name_en', label: 'Name (English)', req: 1, half: 1 }, { k: 'name_am', label: 'Name (አማርኛ)', half: 1 }, { k: 'icon', label: 'Emoji icon', half: 1 }, { k: 'sort', label: 'Display order', type: 'number', half: 1 }, { k: 'active', label: 'Visible on website and QR menu', type: 'check', def: 1 }];
  const edit = c => formModal({ title: c ? 'Edit category' : 'Add category', fields: F, values: c || { icon: '🍽️', sort: cats.length, active: 1 }, onSave: async v => { await api(c ? '/api/admin/categories/' + c.id : '/api/admin/categories', c ? 'PUT' : 'POST', v); toast('Saved'); vCats(); } });
  $('#view').innerHTML = `<div class="bar"><span class="help">Lower order numbers appear first.</span><span class="sp"></span><button class="btn primary" id="add">+ Add category</button></div><div class="tw"><table><thead><tr><th>Category</th><th>Dishes</th><th>Order</th><th>Visible</th><th></th></tr></thead><tbody>${cats.map(c => `<tr><td><b>${esc(c.icon)} ${esc(c.name_en)}</b> <small>${esc(c.name_am || '')}</small></td><td>${c.items}</td><td>${c.sort}</td><td>${c.active ? 'Yes' : 'Hidden'}</td><td class="acts"><button class="btn sm" data-e="${c.id}">Edit</button><button class="btn sm danger" data-d="${c.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>`;
  $('#add').onclick = () => edit(null); $$('[data-e]').forEach(b => b.onclick = () => edit(cats.find(c => c.id === +b.dataset.e)));
  $$('[data-d]').forEach(b => b.onclick = () => confirmDo('Delete this category AND all dishes inside it?', async () => { await api('/api/admin/categories/' + b.dataset.d, 'DELETE'); vCats(); }));
}

/* ---------- Tables & QR ---------- */
async function vTables() {
  const tabs = await api('/api/admin/tables'), admin = A.user.role === 'admin';
  const urls = await Promise.all(tabs.map(t => api('/api/admin/qr-url/' + t.id).then(r => r.url)));
  $('#view').innerHTML = `<div class="bar"><span class="help">Print a QR code for every table. Guests scan it to see the menu and order.</span><span class="sp"></span><button class="btn" id="sheet">Print QR sheet</button>${admin ? '<button class="btn" id="bulk">+ Add several</button><button class="btn primary" id="add">+ Add table</button>' : ''}</div>
  <div class="tgrid">${tabs.map((t, i) => `<div class="card tcard"><h3>${esc(t.name)}</h3><img src="/api/admin/tables/${t.id}/qr.svg" alt="QR code for ${esc(t.name)}"><small>${esc(urls[i])}</small><div class="acts"><a class="btn sm" href="/api/admin/tables/${t.id}/qr.png?dl=1">PNG</a><a class="btn sm" href="/api/admin/tables/${t.id}/qr.svg?dl=1">SVG</a><a class="btn sm" href="${esc(urls[i])}" target="_blank">Test</a>${admin ? `<button class="btn sm" data-r="${t.id}">Rename</button><button class="btn sm danger" data-d="${t.id}">Delete</button>` : ''}</div></div>`).join('') || '<p class="empty">No tables yet.</p>'}</div>`;
  $('#sheet').onclick = () => { const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to print', true);
    w.document.write(`<html><head><title>QR sheet</title><style>body{font-family:system-ui;margin:0}.p{display:grid;grid-template-columns:1fr 1fr;gap:12mm;padding:12mm}.c{border:3px solid #1c1410;border-radius:18px;padding:12mm 8mm;text-align:center;break-inside:avoid}.c img{width:100%;max-width:62mm}h1{margin:0 0 4px;font-size:22px}h2{margin:6px 0 0;font-size:30px}p{margin:4px 0;color:#555}</style></head><body><div class="p">${tabs.map(t => `<div class="c"><h1>${esc(A.settings.name)}</h1><p>Scan to see the menu & order</p><img src="/api/admin/tables/${t.id}/qr.svg"><h2>${esc(t.name)}</h2><p>ለማዘዝ ስካን ያድርጉ</p></div>`).join('')}</div><script>onload=()=>setTimeout(print,600)<\/script></body></html>`); w.document.close(); };
  if (!admin) return;
  $('#add').onclick = () => formModal({ title: 'Add table', fields: [{ k: 'name', label: 'Table name', req: 1, ph: 'e.g. Table 9 or Garden 2' }], onSave: async v => { await api('/api/admin/tables', 'POST', v); vTables(); } });
  $('#bulk').onclick = () => formModal({ title: 'Add several tables', fields: [{ k: 'count', label: 'How many tables?', type: 'number', def: 5, req: 1 }, { k: 'prefix', label: 'Name prefix', def: 'Table' }], onSave: async v => { await api('/api/admin/tables', 'POST', v); vTables(); } });
  $$('[data-r]').forEach(b => b.onclick = () => { const t = tabs.find(x => x.id === +b.dataset.r); formModal({ title: 'Rename table', fields: [{ k: 'name', label: 'Table name', req: 1 }, { k: 'regenerate', label: 'Create a new QR code (the old printed code stops working)', type: 'check' }], values: t, onSave: async v => { await api('/api/admin/tables/' + t.id, 'PUT', v); vTables(); } }); });
  $$('[data-d]').forEach(b => b.onclick = () => confirmDo('Delete this table? Its printed QR code will stop working.', async () => { await api('/api/admin/tables/' + b.dataset.d, 'DELETE'); vTables(); }));
}

/* ---------- Reports ---------- */
let RANGE = 7;
async function vReports() {
  A.settings = await api('/api/admin/settings'); const r = await api('/api/admin/reports?days=' + RANGE);
  const max = Math.max(1, ...r.series.map(s => s.value)), W = 760, H = 250, bw = W / r.series.length, step = Math.ceil(r.series.length / 12);
  const bars = r.series.map((s, i) => { const h = Math.round(s.value / max * (H - 40)); return `<g><title>${s.label}: ${money(s.value)} · ${s.orders} orders</title><rect x="${i * bw + bw * .15}" y="${H - 22 - h}" width="${bw * .7}" height="${Math.max(h, 1)}" rx="3" fill="var(--green)"/>${i % step === 0 ? `<text x="${i * bw + bw / 2}" y="${H - 6}" font-size="10" text-anchor="middle" fill="#7b6a58">${s.label}</text>` : ''}</g>`; }).join('');
  const topMax = Math.max(1, ...r.top.map(x => x.qty)), catMax = Math.max(1, ...r.byCat.map(x => x.revenue));
  $('#view').innerHTML = `<div class="bar"><div class="rng">${[[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days']].map(([d, l]) => `<button data-d="${d}" class="${d === RANGE ? 'on' : ''}">${l}</button>`).join('')}</div><span class="sp"></span><a class="btn" href="/api/admin/export.csv">Export orders (CSV)</a></div>
  <div class="stats"><div class="stat"><span>Sales</span><b>${money(r.revenue)}</b></div><div class="stat"><span>Orders</span><b>${r.orders}</b></div><div class="stat"><span>Average order</span><b>${money(r.avg)}</b></div><div class="stat"><span>Cancelled</span><b>${r.cancelled}</b></div></div>
  <div class="cols2"><div class="card"><h3>Sales over time</h3><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Sales chart"><line x1="0" x2="${W}" y1="${H - 22}" y2="${H - 22}" stroke="#e6dccb"/>${bars}</svg></div>
  <div class="card"><h3>Sales by category</h3><div class="hb">${r.byCat.map(c => `<div><span>${esc(c.name)}</span><i style="width:${Math.max(4, c.revenue / catMax * 100)}%;background:var(--gold)"></i><b>${money(c.revenue)}</b></div>`).join('') || '<p class="empty">No data</p>'}</div></div></div>
  <div class="cols2b" style="margin-top:1rem"><div class="card"><h3>Best sellers</h3><div class="hb">${r.top.map(x => `<div><span>${esc(x.name)}</span><i style="width:${Math.max(4, x.qty / topMax * 100)}%;background:var(--red)"></i><b>${x.qty} sold</b></div>`).join('') || '<p class="empty">No data</p>'}</div></div>
  <div class="card"><h3>Busiest tables</h3><div class="hb">${r.byTable.map(x => `<div><span>${esc(x.name)}</span><i style="width:${Math.max(4, x.revenue / Math.max(1, r.byTable[0].revenue) * 100)}%"></i><b>${money(x.revenue)}</b></div>`).join('') || '<p class="empty">No data</p>'}</div></div></div>`;
  $$('[data-d]').forEach(b => b.onclick = () => { RANGE = +b.dataset.d; vReports(); });
}

/* ---------- Gallery ---------- */
async function vGallery() {
  const g = await api('/api/admin/gallery');
  $('#view').innerHTML = `<div class="bar"><span class="help">Photos shown on the Gallery page. Without a photo, the emoji tile is used.</span><span class="sp"></span><button class="btn primary" id="add">+ Add photo</button></div><div class="gal">${g.map((x, i) => `<div class="g"><div class="pic" style="${art({ id: i + 1 })}">${x.image ? `<img src="${esc(x.image)}" alt="">` : esc(x.emoji)}</div><div class="cap"><span>${esc(x.caption || '')}</span><button class="btn sm danger" data-d="${x.id}">Delete</button></div></div>`).join('') || '<p class="empty">No photos yet.</p>'}</div>`;
  $('#add').onclick = () => formModal({ title: 'Add to gallery', fields: [{ k: 'image', label: 'Photo', type: 'image' }, { k: 'caption', label: 'Caption' }, { k: 'emoji', label: 'Emoji (used if there is no photo)', def: '🍽️' }], onSave: async v => { await api('/api/admin/gallery', 'POST', { ...v, sort: g.length }); vGallery(); } });
  $$('[data-d]').forEach(b => b.onclick = () => confirmDo('Remove this photo?', async () => { await api('/api/admin/gallery/' + b.dataset.d, 'DELETE'); vGallery(); }));
}

/* ---------- Messages ---------- */
async function vMessages() {
  const m = await api('/api/admin/messages'); A.unread = m.filter(x => !x.is_read).length; navHtml(); $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.k === 'messages'));
  $('#view').innerHTML = `<div class="msgs">${m.map(x => `<div class="msg ${x.is_read ? '' : 'unread'}"><header><span>${esc(x.name)} ${x.phone ? `· <a href="tel:${esc(x.phone)}">${esc(x.phone)}</a>` : ''}</span><small>${fmt(x.created_at)}</small></header><p>${esc(x.message)}</p><button class="btn sm" data-r="${x.id}" data-v="${x.is_read ? 0 : 1}">${x.is_read ? 'Mark unread' : 'Mark read'}</button> <button class="btn sm danger" data-d="${x.id}">Delete</button></div>`).join('') || '<p class="empty">No messages yet.</p>'}</div>`;
  $$('[data-r]').forEach(b => b.onclick = guard(async () => { await api('/api/admin/messages/' + b.dataset.r, 'PATCH', { is_read: +b.dataset.v }); vMessages(); }));
  $$('[data-d]').forEach(b => b.onclick = () => confirmDo('Delete this message?', async () => { await api('/api/admin/messages/' + b.dataset.d, 'DELETE'); vMessages(); }));
}

/* ---------- Staff ---------- */
async function vStaff() {
  const us = await api('/api/admin/users');
  const F = u => [{ k: 'name', label: 'Full name', half: 1 }, { k: 'username', label: 'Username', req: 1, half: 1, ...(u ? {} : {}) }, { k: 'role', label: 'Role', type: 'select', opts: [['admin', 'Admin – full control'], ['waiter', 'Waiter – orders, tables, payments'], ['kitchen', 'Kitchen – orders and sold-out toggles']], half: 1 }, { k: 'password', label: u ? 'New password (leave empty to keep)' : 'Password (6+ characters)', type: 'password', half: 1, req: !u }, { k: 'active', label: 'Account is active', type: 'check', def: 1 }];
  const edit = u => formModal({ title: u ? 'Edit staff member' : 'Add staff member', fields: F(u), values: u || { role: 'waiter', active: 1 }, onSave: async v => { if (u) delete v.username; if (!v.password) delete v.password; await api(u ? '/api/admin/users/' + u.id : '/api/admin/users', u ? 'PUT' : 'POST', v); toast('Saved'); vStaff(); } });
  $('#view').innerHTML = `<div class="bar"><span class="help">Admins control everything. Waiters handle orders, tables and payments. Kitchen sees orders only.</span><span class="sp"></span><button class="btn primary" id="add">+ Add staff</button></div><div class="tw"><table><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>${us.map(u => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td><span class="pill">${u.role}</span></td><td>${u.active ? 'Active' : 'Disabled'}</td><td class="acts"><button class="btn sm" data-e="${u.id}">Edit</button>${u.id !== A.user.id ? `<button class="btn sm danger" data-d="${u.id}">Delete</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  $('#add').onclick = () => edit(null); $$('[data-e]').forEach(b => b.onclick = () => edit(us.find(u => u.id === +b.dataset.e)));
  $$('[data-d]').forEach(b => b.onclick = () => confirmDo('Delete this account?', async () => { await api('/api/admin/users/' + b.dataset.d, 'DELETE'); vStaff(); }));
}

/* ---------- Website settings ---------- */
async function vSettings() {
  const s = A.settings = await api('/api/admin/settings');
  const groups = [
    ['Restaurant', [{ k: 'name', label: 'Restaurant name', req: 1 }, { k: 'tagline_en', label: 'Tagline (English)', half: 1 }, { k: 'tagline_am', label: 'Tagline (አማርኛ)', half: 1 }, { k: 'logo', label: 'Logo', type: 'image' }, { k: 'hero_image', label: 'Home page hero photo', type: 'image', help: 'Optional. Replaces the injera platter illustration.' }]],
    ['Our story', [{ k: 'about_en', label: 'About (English)', type: 'textarea' }, { k: 'about_am', label: 'About (አማርኛ)', type: 'textarea' }]],
    ['Contact & hours', [{ k: 'phone', label: 'Phone', half: 1 }, { k: 'email', label: 'Email', half: 1 }, { k: 'address', label: 'Address' }, { k: 'hours_en', label: 'Opening hours (English)', type: 'textarea', half: 1 }, { k: 'hours_am', label: 'Opening hours (አማርኛ)', type: 'textarea', half: 1 }, { k: 'map_url', label: 'Google Maps embed URL', help: 'Optional. In Google Maps choose Share › Embed a map and copy the src link. If empty, the address is used.' }]],
    ['Social media', [{ k: 'instagram', label: 'Instagram link', half: 1 }, { k: 'tiktok', label: 'TikTok link', half: 1 }, { k: 'facebook', label: 'Facebook link', half: 1 }]],
    ['Look & feel', [{ k: 'color_primary', label: 'Main green', type: 'color', half: 1 }, { k: 'color_accent', label: 'Accent gold', type: 'color', half: 1 }, { k: 'color_red', label: 'Highlight red', type: 'color', half: 1 }, { k: 'default_lang', label: 'Default language', type: 'select', opts: [['en', 'English'], ['am', 'አማርኛ'], ], half: 1 }]],
    ['QR ordering', [{ k: 'ordering_enabled', label: 'Guests can send orders from the QR menu', type: 'check' }, { k: 'currency', label: 'Currency label', half: 1 }, { k: 'public_url', label: 'Website address for QR codes', half: 1, help: 'Optional, e.g. https://myrestaurant.com. Empty = the address you are on now. Reprint QR codes if you change it.' }, { k: 'order_welcome_en', label: 'QR menu welcome note (English)', type: 'textarea', half: 1 }, { k: 'order_welcome_am', label: 'QR menu welcome note (አማርኛ)', type: 'textarea', half: 1 }]]
  ];
  const all = groups.flatMap(g => g[1]); s.ordering_enabled = s.ordering_enabled === '1' ? 1 : 0;
  const pairs = fs => { const out = [], row = []; fs.forEach(f => { if (f.half) { row.push(f); if (row.length === 2) { out.push(`<div class="g2">${row.map(x => fieldHtml(x, s[x.k])).join('')}</div>`); row.length = 0; } } else { if (row.length) { out.push(`<div class="g2">${row.map(x => fieldHtml(x, s[x.k])).join('')}</div>`); row.length = 0; } out.push(fieldHtml(f, s[f.k])); } }); if (row.length) out.push(`<div class="g2">${row.map(x => fieldHtml(x, s[x.k])).join('')}</div>`); return out.join(''); };
  $('#view').innerHTML = `<form class="set" id="sf">${groups.map(([t, fs]) => `<div class="card"><h3>${t}</h3>${pairs(fs)}</div>`).join('')}<div class="savebar"><button class="btn primary">Save changes</button></div></form>`;
  const form = $('#sf'); wireImages(form);
  form.onsubmit = guard(async e => { e.preventDefault(); const v = collect(form, all); v.ordering_enabled = v.ordering_enabled ? '1' : '0'; A.settings = await api('/api/admin/settings', 'PUT', v); $('#brand').innerHTML = `<i>${esc(A.settings.name[0] || 'R')}</i><span>${esc(A.settings.name)}</span>`; toast('Settings saved. Your website is updated.'); });
}

(async () => { try { A.settings = await fetch('/api/public').then(r => r.json()).then(j => j.settings); A.user = await api('/api/me'); await start(); } catch { showLogin(); } })();
