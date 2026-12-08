'use strict';
const Database = require('better-sqlite3'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, 'restaurant.db'));
db.pragma('journal_mode = WAL'); db.pragma('foreign_keys = ON');

db.exec(`
create table if not exists settings(key text primary key, value text);
create table if not exists categories(id integer primary key autoincrement, name_en text not null, name_am text, icon text default '🍽️', sort integer default 0, active integer default 1);
create table if not exists items(id integer primary key autoincrement, category_id integer not null references categories(id) on delete cascade, name_en text not null, name_am text, desc_en text, desc_am text, price real not null default 0, image text, emoji text default '🍽️', tags text default '', available integer default 1, featured integer default 0, sort integer default 0);
create table if not exists tables(id integer primary key autoincrement, name text not null, code text unique not null);
create table if not exists orders(id integer primary key autoincrement, table_id integer, table_name text, customer_name text, note text, status text default 'received', paid integer default 0, total real default 0, token text, created_at text default (datetime('now')), updated_at text default (datetime('now')));
create table if not exists order_items(id integer primary key autoincrement, order_id integer not null references orders(id) on delete cascade, item_id integer, name text, price real, qty integer, note text);
create table if not exists users(id integer primary key autoincrement, username text unique not null, name text, password text not null, role text default 'waiter', active integer default 1);
create table if not exists gallery(id integer primary key autoincrement, image text, emoji text default '🍽️', caption text, sort integer default 0);
create table if not exists messages(id integer primary key autoincrement, name text, phone text, message text, created_at text default (datetime('now')), is_read integer default 0);
create index if not exists idx_orders_created on orders(created_at);
`);

const DEFAULTS = {
  name: 'Ethiopian Restaurant',
  tagline_en: 'Authentic flavours of Ethiopia, served with love',
  tagline_am: 'የኢትዮጵያ እውነተኛ ጣዕም፣ በፍቅር የሚቀርብ',
  about_en: 'Born from a family kitchen in Addis Ababa, our restaurant celebrates the generous, communal spirit of Ethiopian dining. Every stew is slow-simmered, every spice blend is made in-house, and every injera is baked fresh each morning. Come hungry, share a plate, and stay for the coffee ceremony.',
  about_am: 'ከአዲስ አበባ የቤተሰብ ማዕድ ቤት የተወለደው ምግብ ቤታችን፣ የኢትዮጵያን የመጋራትና የመተሳሰብ የምግብ ባህል ያከብራል። እያንዳንዱ ወጥ በትዕግስት ይበስላል፣ ቅመማ ቅመሞቻችን በቤት ውስጥ ይዘጋጃሉ፣ እንጀራችንም በየማለዳው ትኩስ ይጋገራል። በርሃብ ይምጡ፣ ከአንድ ሳህን ይጋሩ፣ ለቡና ሥነ ሥርዓትም ይቆዩ።',
  phone: '+251 900 000 000',
  email: 'hello@ethiopianrestaurant.com',
  address: 'Bole Road, Addis Ababa, Ethiopia',
  hours_en: 'Monday – Saturday: 8:00 AM – 10:30 PM\nSunday: 9:00 AM – 10:00 PM',
  hours_am: 'ሰኞ – ቅዳሜ: 8:00 – 10:30\nእሁድ: 9:00 – 10:00',
  map_url: '',
  public_url: '',
  instagram: 'https://instagram.com', tiktok: 'https://tiktok.com', facebook: 'https://facebook.com',
  logo: '', hero_image: '',
  color_primary: '#2f6b3a', color_accent: '#e0a526', color_red: '#a8321f',
  ordering_enabled: '1', currency: 'ETB', default_lang: 'en',
  order_welcome_en: 'Welcome! Browse the menu and send your order straight to our kitchen.',
  order_welcome_am: 'እንኳን ደህና መጡ! ምናሌውን ይመልከቱ፣ ትዕዛዝዎንም በቀጥታ ወደ ማዕድ ቤት ይላኩ።'
};

function getSettings() {
  const out = { ...DEFAULTS };
  for (const r of db.prepare('select key,value from settings').all()) if (!r.key.startsWith('_') && r.key in DEFAULTS) out[r.key] = r.value;
  return out;
}
const hash = pw => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(pw, s, 64).toString('hex'); };
const verify = (pw, h) => { const [s, k] = String(h).split(':'); if (!s || !k) return false; const a = Buffer.from(k, 'hex'), b = crypto.scryptSync(pw, s, 64); return a.length === b.length && crypto.timingSafeEqual(a, b); };

/* ---------- Seed demo content on first run ---------- */
function seed() {
  const adminPw = process.env.ADMIN_PASSWORD || 'admin123';
  const iu = db.prepare('insert into users(username,name,password,role) values(?,?,?,?)');
  iu.run('admin', 'Owner', hash(adminPw), 'admin');
  iu.run('waiter', 'Selam (Waiter)', hash('waiter123'), 'waiter');
  iu.run('kitchen', 'Chef Dawit', hash('kitchen123'), 'kitchen');

  const cats = [
    ['Mains', 'ዋና ምግቦች', '🍖'], ['Fasting Dishes', 'የጾም ምግቦች', '🥬'], ['Breakfast', 'ቁርስ', '🍳'],
    ['Drinks', 'መጠጦች', '☕'], ['Desserts', 'ጣፋጮች', '🍯']
  ];
  const ic = db.prepare('insert into categories(name_en,name_am,icon,sort) values(?,?,?,?)');
  const cid = cats.map((c, i) => ic.run(c[0], c[1], c[2], i).lastInsertRowid);

  // [cat, en, am, desc_en, desc_am, price, emoji, tags, featured]
  const items = [
    [0, 'Doro Wat', 'ዶሮ ወጥ', 'Chicken slow-simmered in rich berbere sauce with a hard-boiled egg, served on injera.', 'በበርበሬ ወጥ የበሰለ ዶሮ ከእንቁላል ጋር በእንጀራ የሚቀርብ።', 520, '🍗', 'spicy,popular', 1],
    [0, 'Kitfo', 'ክትፎ', 'Hand-minced prime beef warmed with mitmita and niter kibbeh, with ayib cheese and gomen.', 'በሚጥሚጣና በንጥር ቅቤ የተቀመመ ክትፎ ከአይብና ከጎመን ጋር።', 480, '🥩', 'spicy,popular', 1],
    [0, 'Special Tibs', 'ልዩ ጥብስ', 'Sizzling beef cubes sautéed with onion, rosemary and green chili.', 'ከሽንኩርት፣ ከሮዝሜሪና ከቃሪያ ጋር የተጠበሰ የበሬ ጥብስ።', 450, '🔥', 'popular', 1],
    [0, 'Yebeg Tibs', 'የበግ ጥብስ', 'Tender lamb pan-fried with garlic, onion and a touch of berbere.', 'ከነጭ ሽንኩርትና ከበርበሬ ጋር የተጠበሰ ለስላሳ የበግ ጥብስ።', 520, '🐑', '', 0],
    [0, 'Gored Gored', 'ጎረድ ጎረድ', 'Cubed beef lightly seared and tossed in awaze and mitmita.', 'በአዋዜና በሚጥሚጣ የተለወሰ በትንሹ የተጠበሰ የበሬ ሥጋ።', 460, '🥘', 'spicy', 0],
    [0, 'Siga Wat', 'ሥጋ ወጥ', 'Slow-cooked beef stew in a deep red berbere sauce.', 'በጥልቅ ቀይ በርበሬ ወጥ የበሰለ የበሬ ሥጋ።', 430, '🍲', 'spicy', 0],
    [1, 'Beyaynetu', 'በያይነቱ', 'The classic fasting platter: shiro, misir, gomen, atakilt and salad on fresh injera.', 'ሽሮ፣ ምስር፣ ጎመን፣ አታክልትና ሰላጣ በትኩስ እንጀራ የሚቀርብ የጾም ምግብ።', 320, '🥗', 'fasting,vegan,popular', 1],
    [1, 'Shiro Wat', 'ሽሮ ወጥ', 'Silky chickpea stew simmered with garlic and berbere.', 'ከነጭ ሽንኩርትና ከበርበሬ ጋር የበሰለ ለስላሳ የሽምብራ ወጥ።', 220, '🫘', 'fasting,vegan', 0],
    [1, 'Misir Wat', 'ምስር ወጥ', 'Spicy red lentils cooked down with onion and berbere.', 'ከሽንኩርትና ከበርበሬ ጋር የበሰለ ቅመም ያለው ቀይ ምስር።', 200, '🌶️', 'fasting,vegan,spicy', 0],
    [1, 'Gomen', 'ጎመን', 'Tender collard greens with garlic, ginger and a little oil.', 'ከነጭ ሽንኩርትና ከዝንጅብል ጋር የበሰለ ለስላሳ ጎመን።', 180, '🥬', 'fasting,vegan', 0],
    [1, 'Atakilt Wat', 'አታክልት ወጥ', 'Cabbage, carrot and potato gently stewed with turmeric.', 'ከቅመም ጋር የበሰለ ጥቅል ጎመን፣ ካሮትና ድንች።', 190, '🥕', 'fasting,vegan', 0],
    [2, 'Firfir', 'ፍርፍር', 'Shredded injera tossed in spicy berbere sauce with niter kibbeh.', 'በበርበሬ ወጥና በንጥር ቅቤ የተለወሰ የተቆራረጠ እንጀራ።', 240, '🍛', 'spicy', 1],
    [2, 'Ful', 'ፉል', 'Warm fava beans with tomato, egg and fresh bread.', 'ከቲማቲም፣ ከእንቁላልና ከዳቦ ጋር የሚቀርብ ፉል።', 200, '🍳', '', 0],
    [2, 'Chechebsa', 'ጨጨብሳ', 'Pan-toasted flatbread crumbled in spiced butter, served with honey.', 'በቅመም ቅቤ የተለወሰ ጨጨብሳ ከማር ጋር።', 220, '🥞', '', 0],
    [2, 'Enkulal Firfir', 'እንቁላል ፍርፍር', 'Scrambled eggs with onion, tomato and green pepper.', 'ከሽንኩርት፣ ከቲማቲምና ከቃሪያ ጋር የተፈተለከ እንቁላል።', 180, '🍳', '', 0],
    [3, 'Buna (Coffee)', 'ቡና', 'Freshly roasted Ethiopian coffee, brewed in a jebena.', 'በጀበና የተፈላ አዲስ የተቆላ የኢትዮጵያ ቡና።', 80, '☕', 'popular', 1],
    [3, 'Macchiato', 'ማኪያቶ', 'Espresso marked with steamed milk, the Addis way.', 'በአዲስ አበባ ዘይቤ የተዘጋጀ ማኪያቶ።', 70, '🥛', '', 0],
    [3, 'Tej', 'ጠጅ', 'Traditional honey wine, lightly sweet and aromatic.', 'ባህላዊ የማር ጠጅ፣ ቀለል ያለ ጣፋጭና መዓዛ ያለው።', 180, '🍯', '', 0],
    [3, 'Tella', 'ጠላ', 'Home-brewed Ethiopian beer, earthy and refreshing.', 'በቤት የተጠመቀ ባህላዊ ጠላ።', 120, '🍺', '', 0],
    [3, 'Spris', 'ስፕሪስ', 'Layered avocado, mango and papaya juice.', 'የአቮካዶ፣ የማንጎና የፓፓያ ጭማቂ በንብርብር።', 110, '🥤', 'vegan', 0],
    [3, 'Spiced Tea', 'ሻይ ቅመም', 'Black tea infused with cinnamon, cloves and cardamom.', 'በቀረፋ፣ በቅርንፉድና በበሶቦላ የተፈላ ሻይ።', 50, '🍵', 'vegan', 0],
    [3, 'Ambo Water', 'አምቦ ውሃ', 'Naturally sparkling mineral water.', 'በተፈጥሮ ጋዝ ያለው የአምቦ ማዕድን ውሃ።', 50, '💧', 'vegan', 0],
    [4, 'Fruit Salad', 'የፍራፍሬ ሰላጣ', 'Seasonal fruit with a drizzle of honey and lime.', 'በማርና በሎሚ የተለወሰ ወቅታዊ ፍራፍሬ።', 140, '🍉', 'vegan', 0],
    [4, 'Himbasha & Honey', 'ሕምባሻ ከማር ጋር', 'Warm cardamom-scented bread served with local honey.', 'ከበሶቦላ ጋር የተጋገረ ሞቅ ያለ ሕምባሻ ከማር ጋር።', 130, '🍞', '', 0]
  ];
  const ii = db.prepare('insert into items(category_id,name_en,name_am,desc_en,desc_am,price,emoji,tags,featured,sort) values(?,?,?,?,?,?,?,?,?,?)');
  const itemIds = items.map((x, n) => ii.run(cid[x[0]], x[1], x[2], x[3], x[4], x[5], x[6], x[7], x[8], n).lastInsertRowid);

  const it = db.prepare('insert into tables(name,code) values(?,?)');
  for (let i = 1; i <= 8; i++) it.run('Table ' + i, crypto.randomBytes(5).toString('hex'));

  const g = db.prepare('insert into gallery(emoji,caption,sort) values(?,?,?)');
  [['🍽️', 'Shared platters, shared stories'], ['☕', 'The coffee ceremony'], ['🍗', 'Doro wat, slow-simmered'], ['🌶️', 'House-made berbere'],
   ['🥬', 'Fresh from the garden'], ['🍯', 'Honey wine & tej'], ['🥩', 'Kitfo, hand-minced'], ['🍞', 'Warm himbasha']].forEach((x, i) => g.run(x[0], x[1], i));

  if (process.env.SEED_DEMO_ORDERS === '0') return;
  // Demo order history so the reports look alive
  let s = 42; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const prices = items.map(x => x[5]); const tables = db.prepare('select id,name from tables').all();
  const io = db.prepare('insert into orders(table_id,table_name,customer_name,status,paid,total,token,created_at,updated_at) values(?,?,?,?,?,?,?,?,?)');
  const ioi = db.prepare('insert into order_items(order_id,item_id,name,price,qty) values(?,?,?,?,?)');
  const fmt = d => d.toISOString().slice(0, 19).replace('T', ' ');
  const make = (when, status, paid) => {
    const t = tables[Math.floor(rnd() * tables.length)], n = 1 + Math.floor(rnd() * 4), picked = new Set();
    while (picked.size < n) picked.add(Math.floor(rnd() * items.length));
    let total = 0; const lines = [...picked].map(k => { const q = 1 + Math.floor(rnd() * 3); total += prices[k] * q; return [k, q]; });
    const id = io.run(t.id, t.name, null, status, paid, total, crypto.randomBytes(8).toString('hex'), fmt(when), fmt(when)).lastInsertRowid;
    lines.forEach(([k, q]) => ioi.run(id, itemIds[k], items[k][1], prices[k], q));
  };
  db.transaction(() => {
    for (let d = 29; d >= 0; d--) {
      const count = 7 + Math.floor(rnd() * 9) + (d % 7 === 0 || d % 7 === 6 ? 5 : 0);
      for (let i = 0; i < count; i++) {
        const when = new Date(Date.now() - d * 864e5); when.setUTCHours(5 + Math.floor(rnd() * 14), Math.floor(rnd() * 60));
        if (when > new Date(Date.now() - 3 * 60000)) continue;
        make(when, rnd() < 0.04 ? 'cancelled' : 'served', 1);
      }
    }
    make(new Date(Date.now() - 2 * 60000), 'received', 0);
    make(new Date(Date.now() - 7 * 60000), 'preparing', 0);
    make(new Date(Date.now() - 12 * 60000), 'preparing', 0);
  })();
}
if (!db.prepare('select count(*) c from users').get().c) seed();

module.exports = { db, DATA_DIR, DEFAULTS, getSettings, hash, verify };
