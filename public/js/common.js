const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let LANG = localStorage.getItem('lang') || 'en';
const T = {
  en: { nav_home: 'Home', nav_about: 'About', nav_menu: 'Menu', nav_gallery: 'Gallery', nav_contact: 'Contact', order_cta: 'Order at your table',
    all: 'All', search: 'Search dishes', sold_out: 'Sold out', spicy: 'Spicy', fasting: 'Fasting', vegan: 'Vegan', popular: 'Popular', new: 'New',
    hours: 'Opening hours', find_us: 'Find us', follow: 'Follow us', rights: 'All rights reserved', call: 'Call us', email: 'Email',
    your_order: 'Your order', add: 'Add', table: 'Table', items: 'items', total: 'Total', send_kitchen: 'Send to kitchen', note_ph: 'Anything we should know? (allergies, spice level)',
    name_ph: 'Your name (optional)', item_note: 'Add a note', empty_cart: 'Your order is empty. Add dishes from the menu.', view_order: 'View order',
    status_received: 'Received', status_preparing: 'Preparing', status_served: 'Served', status_cancelled: 'Cancelled',
    st_received: 'Order received', st_preparing: 'The kitchen is preparing your food', st_served: 'Enjoy your meal!', st_cancelled: 'This order was cancelled',
    call_waiter: 'Call waiter', request_bill: 'Ask for the bill', order_more: 'Order more', back_menu: 'Back to menu', track: 'Track order', no_results: 'No dishes match your search.',
    waiter_coming: 'A waiter is on the way.', ordering_off: 'Online ordering is off right now. Please ask your waiter.', bad_qr: 'This QR code is not valid. Please ask a team member for help.', order_num: 'Order' },
  am: { nav_home: 'ዋና ገጽ', nav_about: 'ስለ እኛ', nav_menu: 'ምናሌ', nav_gallery: 'ፎቶዎች', nav_contact: 'አድራሻ', order_cta: 'ከጠረጴዛዎ ይዘዙ',
    all: 'ሁሉም', search: 'ምግብ ይፈልጉ', sold_out: 'አልቋል', spicy: 'ቅመም', fasting: 'ጾም', vegan: 'የጾም', popular: 'ተወዳጅ', new: 'አዲስ',
    hours: 'የሥራ ሰዓት', find_us: 'አድራሻችን', follow: 'ይከተሉን', rights: 'መብቱ በሕግ የተጠበቀ ነው', call: 'ይደውሉ', email: 'ኢሜይል',
    your_order: 'ትዕዛዝዎ', add: 'ጨምር', table: 'ጠረጴዛ', items: 'ዕቃዎች', total: 'ጠቅላላ', send_kitchen: 'ወደ ማዕድ ቤት ላክ', note_ph: 'ማወቅ ያለብን ነገር አለ? (አለርጂ፣ የቅመም መጠን)',
    name_ph: 'ስምዎ (አማራጭ)', item_note: 'ማስታወሻ ጨምር', empty_cart: 'ትዕዛዝዎ ባዶ ነው። ከምናሌው ምግብ ይጨምሩ።', view_order: 'ትዕዛዝ እይ',
    status_received: 'ደርሷል', status_preparing: 'እየተዘጋጀ ነው', status_served: 'ቀርቧል', status_cancelled: 'ተሰርዟል',
    st_received: 'ትዕዛዝዎ ደርሶናል', st_preparing: 'ማዕድ ቤቱ ምግብዎን እያዘጋጀ ነው', st_served: 'መልካም ጊዜ!', st_cancelled: 'ይህ ትዕዛዝ ተሰርዟል',
    call_waiter: 'አስተናጋጅ ጥራ', request_bill: 'ሂሳብ ጠይቅ', order_more: 'ተጨማሪ ይዘዙ', back_menu: 'ወደ ምናሌ ተመለስ', track: 'ትዕዛዝ ተከታተል', no_results: 'ከፍለጋዎ ጋር የሚመሳሰል ምግብ አልተገኘም።',
    waiter_coming: 'አስተናጋጅ እየመጣ ነው።', ordering_off: 'የኦንላይን ትዕዛዝ አሁን ዝግ ነው። እባክዎ አስተናጋጁን ይጠይቁ።', bad_qr: 'ይህ QR ኮድ ትክክል አይደለም። እባክዎ ሠራተኛ ይጠይቁ።', order_num: 'ትዕዛዝ' }
};
const t = k => (T[LANG] && T[LANG][k]) || T.en[k] || k;
const L = (en, am) => (LANG === 'am' && am) ? am : en;
const pick = (o, k) => (LANG === 'am' && o[k + '_am']) ? o[k + '_am'] : o[k + '_en'];
const money = (n, cur) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + (cur || 'ETB');
const ART = [['#f0c36b', '#c8832b'], ['#d9694f', '#7d2418'], ['#7fae6d', '#2f6b3a'], ['#e8d3a8', '#b88a4a'], ['#c8794b', '#5d2a14'], ['#e5a93b', '#8a5a12']];
const artStyle = it => { const a = ART[it.id % ART.length]; return `background:linear-gradient(135deg,${a[0]},${a[1]})`; };
const artHtml = it => it.image ? `<img src="${esc(it.image)}" alt="${esc(it.name_en)}" loading="lazy">` : `<span class="emo">${esc(it.emoji || '🍽️')}</span>`;
const tagsHtml = it => (it.tags || '').split(',').map(s => s.trim()).filter(Boolean).map(x => `<span class="tag t-${esc(x)}">${esc(({ spicy: '🌶 ', fasting: '🌱 ', vegan: '🌿 ', popular: '★ ', new: '✦ ' })[x] || '')}${esc(t(x))}</span>`).join('');
async function api(url, method = 'GET', body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Request failed'); return j;
}
function applyTheme(s) {
  const r = document.documentElement.style;
  if (s.color_primary) r.setProperty('--green', s.color_primary); if (s.color_accent) r.setProperty('--gold', s.color_accent); if (s.color_red) r.setProperty('--red', s.color_red);
}
function setLang(l) { LANG = l; localStorage.setItem('lang', l); document.documentElement.lang = l === 'am' ? 'am' : 'en'; }
