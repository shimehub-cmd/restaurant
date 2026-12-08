let DATA = null;
const mark = '<svg class="mark" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="var(--gold)"/><circle cx="20" cy="20" r="14" fill="#1c1410"/><circle cx="14" cy="17" r="4" fill="var(--red)"/><circle cx="25" cy="16" r="4" fill="var(--gold)"/><circle cx="20" cy="25" r="4.5" fill="var(--green)"/></svg>';
function chrome() {
  const s = DATA.settings, page = location.pathname.replace(/\/$/, '').split('/').pop() || 'index';
  const nav = [['index', 'nav_home', '/'], ['about', 'nav_about', '/about'], ['menu', 'nav_menu', '/menu'], ['gallery', 'nav_gallery', '/gallery'], ['contact', 'nav_contact', '/contact']];
  $('#hdr').innerHTML = `<div class="wrap bar"><a class="brand" href="/">${s.logo ? `<img class="logo" src="${esc(s.logo)}" alt="">` : mark}<span>${esc(s.name)}</span></a>
    <nav id="nav">${nav.map(n => `<a href="${n[2]}" class="${page === n[0] || (page === 'index.html' && n[0] === 'index') ? 'on' : ''}">${t(n[1])}</a>`).join('')}</nav>
    <div class="bar-r"><button class="lang" id="langBtn" aria-label="Language">${LANG === 'en' ? 'አማ' : 'EN'}</button><button class="burger" id="burger" aria-label="Menu"><i></i><i></i><i></i></button></div></div><div class="flagline"></div>`;
  const soc = [['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['facebook', 'Facebook']].filter(x => s[x[0]]).map(x => `<a href="${esc(s[x[0]])}" target="_blank" rel="noopener">${x[1]}</a>`).join('');
  $('#ftr').innerHTML = `<div class="wrap fgrid"><div><div class="brand">${s.logo ? `<img class="logo" src="${esc(s.logo)}" alt="">` : mark}<span>${esc(s.name)}</span></div><p class="muted-d">${esc(L(s.tagline_en, s.tagline_am))}</p></div>
    <div><h4>${t('hours')}</h4><p class="pre">${esc(L(s.hours_en, s.hours_am))}</p></div>
    <div><h4>${t('find_us')}</h4><p>${esc(s.address)}</p><p><a href="tel:${esc(s.phone.replace(/\s/g, ''))}">${esc(s.phone)}</a><br><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></p></div>
    <div><h4>${t('follow')}</h4><p class="soc">${soc}</p></div></div>
    <div class="wrap copy">© ${new Date().getFullYear()} ${esc(s.name)}. ${t('rights')}.</div>`;
  $('#langBtn').onclick = () => { setLang(LANG === 'en' ? 'am' : 'en'); chrome(); render(); };
  $('#burger').onclick = () => $('#nav').classList.toggle('open');
  document.title = (document.body.dataset.title ? document.body.dataset.title + ' · ' : '') + s.name;
}
function render() { if (window.PAGE) window.PAGE(DATA); }
function dishCard(it, cur) {
  return `<article class="dish ${it.available ? '' : 'out'}"><div class="art" style="${artStyle(it)}">${artHtml(it)}${it.available ? '' : `<b class="so">${t('sold_out')}</b>`}</div>
  <div class="dish-b"><div class="dish-t"><h3>${esc(pick(it, 'name'))}</h3><span class="price">${money(it.price, cur)}</span></div>
  ${LANG === 'am' ? `<p class="alt">${esc(it.name_en)}</p>` : (it.name_am ? `<p class="alt">${esc(it.name_am)}</p>` : '')}
  <p class="desc">${esc(pick(it, 'desc') || '')}</p><div class="tags">${tagsHtml(it)}</div></div></article>`;
}
(async () => {
  try { DATA = await api('/api/public'); } catch (e) { document.body.innerHTML = '<p style="padding:2rem">Could not load the site. Please refresh.</p>'; return; }
  if (!localStorage.getItem('lang')) setLang(DATA.settings.default_lang || 'en'); else setLang(LANG);
  applyTheme(DATA.settings); chrome(); render(); document.body.classList.add('ready');
})();
