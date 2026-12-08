const CODE = decodeURIComponent(location.pathname.split('/').pop());
const S = { data: null, table: null, cat: 0, q: '', cart: new Map(), orders: [], view: 'menu', sheet: false, err: '', busy: false };
const KEY = 'orders_' + CODE;
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]').filter(o => Date.now() - o.at < 8 * 3600e3); } catch { return []; } };
const store = () => localStorage.setItem(KEY, JSON.stringify(S.orders.map(o => ({ id: o.id, token: o.token, at: o.at }))));
const cur = () => S.data.settings.currency;
const count = () => [...S.cart.values()].reduce((a, b) => a + b.qty, 0);
const total = () => [...S.cart.entries()].reduce((a, [id, v]) => a + v.qty * S.data.items.find(i => i.id === id).price, 0);
function toast(m) { const e = $('#toast'); e.textContent = m; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', 2600); }
const active = o => o.status && !['served', 'cancelled'].includes(o.status);

async function init() {
  try { S.table = await api('/api/table/' + CODE); } catch { $('#app').innerHTML = `<div class="fatal"><h1>😕</h1><p>${t('bad_qr')}</p></div>`; return; }
  S.data = await api('/api/public'); applyTheme(S.data.settings);
  if (!localStorage.getItem('lang')) setLang(S.data.settings.default_lang || 'en'); else setLang(LANG);
  S.orders = saved(); await pollOrders(); draw();
  setInterval(async () => { if (S.orders.some(active)) { await pollOrders(); if (S.view === 'track') drawTrack(); else drawBanner(); } }, 5000);
}
async function pollOrders() {
  const out = [];
  for (const o of S.orders) { try { const f = await api(`/api/orders/${o.id}?token=${o.token}`); out.push({ ...o, ...f }); } catch { /* order removed */ } }
  S.orders = out; store();
}
function draw() { document.title = S.data.settings.name + ' · ' + S.table.name; S.view === 'track' ? drawTrack() : drawMenu(); }

function itemRow(it) {
  const c = S.cart.get(it.id);
  const ctl = !it.available ? `<span class="soldout">${t('sold_out')}</span>` : S.data.settings.ordering_enabled === '0' ? '' :
    c ? `<div class="stepper"><button data-dec="${it.id}" aria-label="−">−</button><b>${c.qty}</b><button data-inc="${it.id}" aria-label="+">+</button></div>` : `<button class="add" data-inc="${it.id}">${t('add')}</button>`;
  return `<div class="it ${it.available ? '' : 'out'}"><div class="art" style="${artStyle(it)}">${artHtml(it)}</div><div class="it-b"><h3>${esc(pick(it, 'name'))}</h3>${LANG === 'am' ? `<div class="alt">${esc(it.name_en)}</div>` : it.name_am ? `<div class="alt">${esc(it.name_am)}</div>` : ''}
  <div class="desc">${esc(pick(it, 'desc') || '')}</div><div class="tags">${tagsHtml(it)}</div><div class="it-f"><span class="price">${money(it.price, cur())}</span>${ctl}</div></div></div>`;
}
function drawMenu() {
  const d = S.data, s = d.settings, ql = S.q.trim().toLowerCase();
  const secs = d.categories.filter(c => !S.cat || c.id === S.cat).map(c => {
    const its = d.items.filter(i => i.category_id === c.id && (!ql || (i.name_en + ' ' + (i.name_am || '') + ' ' + (i.desc_en || '')).toLowerCase().includes(ql)));
    return its.length ? `<div class="sec" id="c${c.id}"><h2>${esc(c.icon || '')} ${esc(pick(c, 'name'))}</h2>${its.map(itemRow).join('')}</div>` : '';
  }).join('');
  const keepQ = document.activeElement && document.activeElement.id === 'q';
  $('#app').innerHTML = `<div class="top"><div class="top-r"><div class="name">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ''}${esc(s.name)}</div><div class="top-r"><span class="chip-t">${esc(S.table.name)}</span><button class="pill" id="lang">${LANG === 'en' ? 'አማ' : 'EN'}</button></div></div>
    <p class="welcome">${esc(s.ordering_enabled === '0' ? t('ordering_off') : L(s.order_welcome_en, s.order_welcome_am))}</p></div>
    <div class="sticky"><input class="q" id="q" type="search" placeholder="${t('search')}" value="${esc(S.q)}"><div class="cats"><button class="cat ${!S.cat ? 'on' : ''}" data-cat="0">${t('all')}</button>${d.categories.map(c => `<button class="cat ${S.cat === c.id ? 'on' : ''}" data-cat="${c.id}">${esc(c.icon || '')} ${esc(pick(c, 'name'))}</button>`).join('')}</div></div>
    ${secs || `<p class="empty">${t('no_results')}</p>`}<div id="banner"></div>
    ${count() ? `<div class="bar"><button id="cartBtn"><span>${t('view_order')} · ${count()} ${t('items')}</span><span>${money(total(), cur())}</span></button></div>` : ''}${S.sheet ? sheetHtml() : ''}`;
  drawBanner(); bind(); if (keepQ) { const q = $('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}
function drawBanner() {
  const b = $('#banner'); if (!b) return; const o = S.orders.filter(active).pop() || S.orders.slice(-1)[0];
  b.innerHTML = o && S.view === 'menu' ? `<div class="track-b" style="bottom:${count() ? 84 : 16}px"><button id="trk">🔔 ${t('order_num')} #${o.id} · ${t('status_' + o.status)}</button></div>` : '';
  const tb = $('#trk'); if (tb) tb.onclick = () => { S.view = 'track'; draw(); };
}
function sheetHtml() {
  const lines = [...S.cart.entries()].map(([id, v]) => { const it = S.data.items.find(i => i.id === id); return `<div class="line"><b>${esc(pick(it, 'name'))}</b><span>${money(it.price * v.qty, cur())}</span>
    <div class="stepper" style="width:max-content"><button data-dec="${id}">−</button><b>${v.qty}</b><button data-inc="${id}">+</button></div><span></span><input data-note="${id}" placeholder="${t('item_note')}" value="${esc(v.note || '')}" maxlength="140"></div>`; }).join('');
  return `<div class="sheet-bg" id="bg"><div class="sheet" role="dialog" aria-modal="true"><h2>${t('your_order')} · ${esc(S.table.name)}<button class="x" id="close" aria-label="Close">✕</button></h2>${lines || `<p class="empty">${t('empty_cart')}</p>`}
    ${lines ? `<input class="nm" id="cname" placeholder="${t('name_ph')}" maxlength="60" value="${esc(S.cname || '')}"><textarea id="onote" placeholder="${t('note_ph')}" maxlength="300">${esc(S.onote || '')}</textarea>
    <div class="tot"><span>${t('total')}</span><span>${money(total(), cur())}</span></div><button class="send" id="send" ${S.busy ? 'disabled' : ''}>${t('send_kitchen')}</button>${S.err ? `<div class="err">${esc(S.err)}</div>` : ''}` : ''}</div></div>`;
}
function bind() {
  const a = $('#app');
  $('#lang').onclick = () => { setLang(LANG === 'en' ? 'am' : 'en'); draw(); };
  $('#q').oninput = e => { S.q = e.target.value; drawMenu(); };
  $$('[data-cat]').forEach(b => b.onclick = () => { S.cat = +b.dataset.cat; drawMenu(); window.scrollTo({ top: 0 }); });
  $$('[data-inc]').forEach(b => b.onclick = () => { const id = +b.dataset.inc, c = S.cart.get(id) || { qty: 0, note: '' }; c.qty = Math.min(50, c.qty + 1); S.cart.set(id, c); keep(); });
  $$('[data-dec]').forEach(b => b.onclick = () => { const id = +b.dataset.dec, c = S.cart.get(id); if (!c) return; c.qty--; if (c.qty <= 0) S.cart.delete(id); if (!count()) S.sheet = false; keep(); });
  $$('[data-note]').forEach(i => i.oninput = () => { S.cart.get(+i.dataset.note).note = i.value; });
  const cb = $('#cartBtn'); if (cb) cb.onclick = () => { S.sheet = true; S.err = ''; keep(); };
  const cl = $('#close'); if (cl) { cl.onclick = () => { S.sheet = false; keep(); }; $('#bg').onclick = e => { if (e.target.id === 'bg') { S.sheet = false; keep(); } }; }
  const cn = $('#cname'); if (cn) cn.oninput = () => S.cname = cn.value; const on = $('#onote'); if (on) on.oninput = () => S.onote = on.value;
  const sd = $('#send'); if (sd) sd.onclick = send;
}
function keep() { const y = window.scrollY, sh = $('.sheet') ? $('.sheet').scrollTop : 0; drawMenu(); window.scrollTo(0, y); if ($('.sheet')) $('.sheet').scrollTop = sh; }
async function send() {
  S.busy = true; S.err = ''; keep();
  try {
    const r = await api('/api/orders', 'POST', { table: CODE, customer_name: S.cname || '', note: S.onote || '', items: [...S.cart.entries()].map(([id, v]) => ({ id, qty: v.qty, note: v.note })) });
    S.orders.push({ id: r.id, token: r.token, at: Date.now(), status: 'received' }); store(); S.cart.clear(); S.sheet = false; S.onote = ''; S.busy = false;
    await pollOrders(); S.view = 'track'; draw(); window.scrollTo(0, 0);
  } catch (e) { S.busy = false; S.err = e.message; keep(); }
}
function drawTrack() {
  const list = [...S.orders].reverse(), icons = ['📥', '👩‍🍳', '🍽️'], keys = ['received', 'preparing', 'served'];
  const card = o => { const i = keys.indexOf(o.status);
    return `<div class="big"><div style="display:flex;justify-content:space-between;font-weight:700"><span>${t('order_num')} #${o.id}</span><span>${money(o.total, cur())}</span></div>
    ${o.status === 'cancelled' ? `<p class="msg" style="margin-top:1rem">${t('st_cancelled')}</p>` : `<div class="steps">${keys.map((k, n) => `<div class="stp ${n < i || o.status === 'served' ? 'done' : n === i ? 'now' : ''}"><div class="dot">${n < i || o.status === 'served' ? '✓' : icons[n]}</div>${t('status_' + k)}</div>`).join('')}</div><p class="msg">${t('st_' + o.status)}</p>`}
    <div class="ol">${(o.items || []).map(x => `<div><span>${x.qty} × ${esc(x.name)}</span><span>${money(x.qty * x.price, cur())}</span></div>`).join('')}</div></div>`; };
  $('#app').innerHTML = `<div class="trk"><h1>${esc(S.table.name)}</h1>${list.map(card).join('') || ''}
    <div class="row"><button class="p" id="back">${t('order_more')}</button><button id="wtr">${t('call_waiter')}</button><button id="bill">${t('request_bill')}</button></div></div><div id="toast"></div>`;
  $('#back').onclick = () => { S.view = 'menu'; draw(); };
  const call = type => async () => { try { await api('/api/call', 'POST', { table: CODE, type }); toast(t('waiter_coming')); } catch (e) { toast(e.message); } };
  $('#wtr').onclick = call('waiter'); $('#bill').onclick = call('bill');
}
init();
