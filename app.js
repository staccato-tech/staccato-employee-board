/* Staccato Employee Board — static site
 * Data lives in data/employees.json and data/bulletins.json.
 * URL options:  ?tv=1 (kiosk mode, hides controls)   ?interval=20 (seconds per page)
 */
(() => {
  'use strict';

  const params = new URLSearchParams(location.search);
  const TV = params.get('tv') === '1';
  const INTERVAL = Math.max(5, Number(params.get('interval')) || 20) * 1000;
  const VALUE_INTERVAL = 8000;
  const TODAY = new Date();
  // Veterans Day week: from the Monday of the week of Nov 11 through Saturday (back to normal on Sunday),
  // the side panels give way to a list of our veterans. Preview any day with ?veteransday=1
  const VETERANS_DAY = (() => {
    const day = new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate());
    const nov11 = new Date(TODAY.getFullYear(), 10, 11);
    const monday = new Date(nov11); monday.setDate(nov11.getDate() - ((nov11.getDay() + 6) % 7));
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);
    return (day >= monday && day < sunday) || day.getTime() === nov11.getTime() || params.get('veteransday') === '1';
  })();

  // Veteran badges. Each branch has its own color (styles.css, .svc-*) and a white icon.
  // To use your own branch logo artwork, save it as an SVG or PNG and set `logo` to its path,
  // e.g. logo: 'assets/branches/army.png'. Logos are shown in full color as a round seal.
  const SERVICE = {
    'Army':               { label: 'Army Veteran',         icon: 'i-star',     cls: 'army',        logo: 'assets/branches/army.png' },
    'Navy':               { label: 'Navy Veteran',         icon: 'i-anchor',   cls: 'navy',        logo: 'assets/branches/navy.png' },
    'Air Force':          { label: 'Air Force Veteran',    icon: 'i-wings',    cls: 'airforce',    logo: 'assets/branches/airforce.png' },
    'Marines':            { label: 'Marine Veteran',       icon: 'i-globe',    cls: 'marines',     logo: 'assets/branches/marines.png' },
    'Coast Guard':        { label: 'Coast Guard',          icon: 'i-lifering', cls: 'coastguard',  logo: 'assets/branches/coastguard.png' },
    'Space Force':        { label: 'Space Force Veteran',  icon: 'i-star',     cls: 'other',       logo: null },
    'Military':           { label: 'Military Veteran',     icon: 'i-medal',    cls: 'other',       logo: null },
    'Law Enforcement':    { label: 'Law Enforcement',      icon: 'i-medal',    cls: 'other',       logo: null },
    'Emergency Services': { label: 'Emergency Services',   icon: 'i-medal',    cls: 'other',       logo: null },
  };

  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = id => `<svg><use href="#${id}"/></svg>`;

  if (TV) document.body.classList.add('tv');

  /* ---------- Dates & tenure ---------- */
  const parseDate = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  function tenure(hire) {
    const h = parseDate(hire); if (!h) return null;
    let months = (TODAY.getFullYear() - h.getFullYear()) * 12 + (TODAY.getMonth() - h.getMonth());
    if (TODAY.getDate() < h.getDate()) months--;
    months = Math.max(0, months);
    return { years: Math.floor(months / 12), months: months % 12, total: months };
  }
  function tenureLabel(t) {
    if (!t) return '';
    if (t.years === 0) return t.months <= 1 ? 'New' : `${t.months} mo`;
    return `${t.years} yr${t.years > 1 ? 's' : ''}`;
  }
  const band = t => !t ? '' : t.years < 1 ? 'new' : t.years >= 10 ? '10' : t.years >= 5 ? '5' : '1';
  const initials = n => n.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();

  /* ---------- Card ---------- */
  const MMDD = d => String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const isBirthdayToday = e => !!e.birthday && e.birthday === MMDD(TODAY);
  const bdayLabel = mmdd => new Date(2000, +mmdd.slice(0, 2) - 1, +mmdd.slice(3)).toLocaleDateString([], { month: 'short', day: 'numeric' });

  // Award badges, shown on the card just under the tenure badge.
  // In data/employees.json: "awards": {"ceo": 3, "chairman": 1}  (a list like ["ceo"] also works).
  // More than one win shows a "x3" tag on the shield.
  const AWARDS = {
    chairman: { label: "Chairman's Award", img: 'assets/awards/award-chairman.png' },
    ceo:      { label: 'CEO Award',        img: 'assets/awards/award-ceo.png' },
  };
  const awardsHTML = e => {
    let counts = e.awards || {};
    if (Array.isArray(counts)) counts = counts.reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});
    const list = Object.keys(AWARDS).filter(k => counts[k] > 0)
      .map(k => ({ ...AWARDS[k], n: Number(counts[k]) }));
    if (!list.length) return '';
    return `<div class="awards">${list.map(a => {
      const label = a.n > 1 ? `${a.label} x${a.n}` : a.label;
      return `<span class="award" title="${esc(label)}"><img src="${a.img}" alt="${esc(label)}">${a.n > 1 ? `<b>x${a.n}</b>` : ''}</span>`;
    }).join('')}</div>`;
  };

  function cardHTML(e, i, inDirectory = false) {
    const t = tenure(e.hireDate);
    const svc = e.service && (SERVICE[e.service] || { label: e.service, icon: 'i-medal', cls: 'other' });
    const media = e.photo
      ? `<img class="card-photo" src="${esc(e.photo)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'card-mono',innerHTML:''}))">`
      : `<div class="card-mono"></div>`;
    return `
      <article class="card${e.featured ? ' is-featured' : ''}" style="--i:${i}">
        ${media}
        <div class="badges">
          ${t ? `<span class="badge badge-tenure" data-band="${band(t)}">${esc(tenureLabel(t))}</span>` : ''}
          ${svc ? `<span class="badge badge-service svc-${svc.cls}">${svc.logo ? `<img class="badge-logo" src="${esc(svc.logo)}" alt="">` : icon(svc.icon)}${esc(svc.label)}</span>` : ''}
          ${isBirthdayToday(e) ? `<span class="badge badge-bday">${icon('i-cake')}Happy Birthday</span>` : ''}
          ${awardsHTML(e)}
        </div>
        <div class="card-body">
          <h3 class="card-name">${esc(e.name)}</h3>
          ${e.title ? `<p class="card-title">${esc(e.title)}</p>` : ''}
          ${inDirectory && e.birthday ? `<span class="card-bday">${icon('i-cake')}Birthday ${esc(bdayLabel(e.birthday))}</span>` : ''}
        </div>
      </article>`;
  }

  /* ---------- Clock ---------- */
  function tickClock() {
    const d = new Date();
    $('#clock-time').textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('#clock-date').textContent = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  }
  tickClock(); setInterval(tickClock, 10000);

  /* ---------- Board (rotating mosaic) ---------- */
  let employees = [], queue = [], page = 0, pages = 1, perPage = 10, timer = null, progressAnim = null;

  const byNewest = list => list.slice().sort((a, b) => (b.hireDate || '').localeCompare(a.hireDate || ''));
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function layout() {
    const mosaic = $('#mosaic');
    const w = mosaic.clientWidth || window.innerWidth;
    const cols = Math.min(7, Math.max(2, Math.round(w / 250)));
    const cardW = (w - (cols - 1) * 14) / cols;
    const idealH = cardW * 1.22;
    const top = mosaic.getBoundingClientRect().top + window.scrollY;
    const avail = window.innerHeight - top - parseInt(getComputedStyle(document.documentElement).getPropertyValue('--ticker-h')) - 44;
    const rows = Math.max(2, Math.round((avail + 14) / (idealH + 14)));
    const fitH = (avail - (rows - 1) * 14) / rows;
    const cardH = Math.round(window.innerWidth > 720 && fitH > idealH * 0.75 ? fitH : idealH);
    mosaic.style.setProperty('--cols', cols);
    mosaic.style.gridAutoRows = cardH + 'px';
    const next = cols * rows;
    const changed = next !== perPage;
    perPage = next;
    pages = Math.max(1, Math.ceil(queue.length / perPage));  // always recompute: page count was stuck at 1 when the screen fit exactly 10 cards
    page = Math.min(page, pages - 1);
    return changed;
  }

  function renderPage(animateOut = true) {
    const mosaic = $('#mosaic');
    const draw = () => {
      const slice = queue.slice(page * perPage, page * perPage + perPage);
      mosaic.innerHTML = slice.map((e, i) => cardHTML(e, i)).join('');
      $('#page-indicator').textContent = `${page + 1} / ${pages}`;
      restartProgress();
    };
    const old = mosaic.querySelectorAll('.card');
    if (animateOut && old.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      old.forEach(c => c.classList.add('leaving'));
      setTimeout(draw, 450 + Math.min(old.length, 20) * 30);
    } else draw();
  }

  function restartProgress() {
    const bar = $('#progress-bar');
    if (progressAnim) progressAnim.cancel();
    progressAnim = bar.animate([{ width: '0%' }, { width: '100%' }], { duration: INTERVAL, easing: 'linear', fill: 'forwards' });
  }

  function go(delta) {
    page = (page + delta + pages) % pages;
    renderPage();
    schedule();
  }
  function schedule() { clearInterval(timer); timer = setInterval(() => go(1), INTERVAL); }


  // Click the board to change page: right side = next, left side = previous. Arrow keys work too.
  $('#mosaic').addEventListener('click', ev => {
    const r = $('#mosaic').getBoundingClientRect();
    go(ev.clientX < r.left + r.width / 3 ? -1 : 1);
  });
  document.addEventListener('keydown', ev => {
    if (currentMode() !== 'board') return;
    if (ev.key === 'ArrowRight') go(1);
    if (ev.key === 'ArrowLeft') go(-1);
  });
  $('#btn-full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  let resizeT; window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (currentMode() === 'board' && layout()) renderPage(false); }, 200); });

  /* ---------- Rail ---------- */
  function renderMilestones() {
    const annivPanel = $('#anniv-list').closest('.panel'), welcomePanel = $('#new-list').closest('.panel');
    if (VETERANS_DAY) {
      annivPanel.hidden = true; welcomePanel.hidden = true; $('#vets-panel').hidden = false;
      renderVeterans();
      return;
    }
    const month = TODAY.getMonth();
    $('#anniv-month').textContent = TODAY.toLocaleDateString([], { month: 'long' });
    const anniv = employees
      .map(e => ({ e, d: parseDate(e.hireDate) }))
      .filter(x => x.d && x.d.getMonth() === month && x.d.getFullYear() < TODAY.getFullYear())
      .map(x => ({ ...x, yrs: TODAY.getFullYear() - x.d.getFullYear() }))
      .sort((a, b) => b.yrs - a.yrs || a.d.getDate() - b.d.getDate());
    const list = $('#anniv-list');
    if (!anniv.length) { list.innerHTML = '<li class="mini-empty">No work anniversaries this month.</li>'; }
    else {
      // More than 6 this month: rotate through them 6 at a time, on the same clock as the board
      const PER = 6, pagesA = Math.ceil(anniv.length / PER);
      let pa = 0;
      const sub = $('#anniv-month');
      const monthName = TODAY.toLocaleDateString([], { month: 'long' });
      const draw = () => {
        list.innerHTML = anniv.slice(pa * PER, pa * PER + PER).map(({ e, d, yrs }, i) => miniRow(e,
          `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${e.department || e.title}`,
          `${yrs} YR${yrs > 1 ? 'S' : ''}`, i)).join('');
        sub.textContent = pagesA > 1 ? `${monthName} · ${pa + 1}/${pagesA}` : monthName;
      };
      draw();
      if (pagesA > 1) {
        requestAnimationFrame(() => { list.style.minHeight = list.offsetHeight + 'px'; });  // keep panel height steady between pages
        setInterval(() => {
          list.querySelectorAll('li').forEach((li, i) => { li.style.setProperty('--i', i); li.classList.add('leaving'); });
          setTimeout(() => { pa = (pa + 1) % pagesA; draw(); }, 450);
        }, INTERVAL);
      }
    }

    // Welcome Aboard (hired in the last month) and Today's Birthdays share one panel.
    const cutoff = new Date(TODAY.getFullYear(), TODAY.getMonth() - 1, TODAY.getDate());
    const fresh = employees.filter(e => { const d = parseDate(e.hireDate); return d && d >= cutoff && d <= TODAY; })
      .sort((a, b) => b.hireDate.localeCompare(a.hireDate));
    const bdays = employees.filter(isBirthdayToday).sort((a, b) => a.name.localeCompare(b.name));
    fittedRotation($('#new-list'), $('#welcome-title'), [
      { title: 'Welcome Aboard', items: fresh, empty: 'No new hires in the last month.',
        row: (e, i) => miniRow(e, e.title || e.department, parseDate(e.hireDate).toLocaleDateString([], { month: 'short', day: 'numeric' }), i) },
      { title: "Today's Birthdays", items: bdays, cls: 'panel-bday',
        row: (e, i) => miniRow(e, e.title || e.department, '', i, icon('i-cake')) },
    ]);
  }

  // Veterans Day: everyone with a veteran status, with photo and branch.
  function renderVeterans() {
    const order = Object.keys(SERVICE);
    const vets = employees.filter(e => e.service)
      .sort((a, b) => order.indexOf(a.service) - order.indexOf(b.service) || a.name.localeCompare(b.name));
    fittedRotation($('#vets-list'), $('#vets-title'), [
      { title: 'Thank You, Veterans', items: vets, empty: 'Thank you to all who served.',
        row: (e, i) => {
          const svc = SERVICE[e.service] || { label: e.service };
          const label = /veteran|law|emergency/i.test(svc.label) ? svc.label : svc.label + ' Veteran';
          const seal = svc.logo ? `<img class="vet-seal" src="${esc(svc.logo)}" alt="">` : icon(svc.icon || 'i-medal');
          return miniRow(e, label, '', i, seal);
        } },
    ]);
  }

  // Shows one or more lists in a panel, sized to the number of people. When they don't all
  // fit above the ticker, they're split into pages that rotate on the board's timer.
  function fittedRotation(list, titleEl, sections) {
    const panel = list.closest('.panel');
    const rowsThatFit = () => {
      const stacked = getComputedStyle($('#view-board')).gridTemplateColumns.trim().split(/\s+/).length < 2;
      const top = list.getBoundingClientRect().top;
      if (stacked || !top) return Infinity;
      const ticker = $('#ticker').offsetHeight || 52;
      const pad = 18 + 16;  // panel bottom padding + gap above the ticker
      const row = list.querySelector('li')?.offsetHeight || 40, gap = 10;
      return Math.max(1, Math.floor((window.innerHeight - ticker - pad - top + gap) / (row + gap)));
    };
    const build = () => {
      const per = rowsThatFit(), out = [];
      for (const s of sections) {
        if (!s.items.length) { if (s.empty) out.push({ s, html: `<li class="mini-empty">${esc(s.empty)}</li>`, page: '' }); continue; }
        const pages = Math.ceil(s.items.length / per);
        for (let k = 0; k < pages; k++)
          out.push({ s, html: s.items.slice(k * per, (k + 1) * per).map(s.row).join(''), page: pages > 1 ? `${k + 1}/${pages}` : '' });
      }
      return out;
    };
    let i = 0, views = build();
    const draw = () => {
      const v = views[i];
      titleEl.innerHTML = esc(v.s.title) + (v.page ? ` <span class="panel-sub">${v.page}</span>` : '');
      sections.forEach(s => s.cls && panel.classList.toggle(s.cls, s === v.s));
      list.innerHTML = v.html;
    };
    draw();
    requestAnimationFrame(() => { views = build(); i = Math.min(i, views.length - 1); draw(); });  // re-measure once laid out
    setInterval(() => {
      const next = build();
      if (next.length < 2 && views.length < 2) { views = next; return; }
      list.querySelectorAll('li').forEach((li, n) => { li.style.setProperty('--i', n); li.classList.add('leaving'); });
      setTimeout(() => { views = next; i = (i + 1) % views.length; draw(); }, 450);
    }, INTERVAL);
  }
  function miniRow(e, meta, tag, i = 0, tagHTML = '') {
    const av = e.photo ? `<img class="mini-av" src="${esc(e.photo)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'mini-av',textContent:'${esc(initials(e.name))}'}))">` : `<span class="mini-av">${esc(initials(e.name))}</span>`;
    return `<li style="--i:${i}">${av}<div><div class="mini-name">${esc(e.name)}</div><div class="mini-meta">${esc(meta)}</div></div><span class="mini-tag">${tagHTML || esc(tag)}</span></li>`;
  }

  function cleanWP(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html.replace(/<!--[\s\S]*?-->/g, '');
    tpl.content.querySelectorAll('script, style, iframe').forEach(n => n.remove());
    tpl.content.querySelectorAll('[style]').forEach(n => n.removeAttribute('style'));
    tpl.content.querySelectorAll('p').forEach(p => { if (!p.textContent.trim() && !p.querySelector('img')) p.remove(); });
    return tpl.innerHTML;
  }

  function renderBulletins(bulletins) {
    const active = bulletins.filter(b => !b.expires || parseDate(b.expires) >= new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate()));

    // Core values: any bulletin whose body is a list of <h4>Heading</h4><p>text</p> pairs titled "Core Values"
    const valuesB = active.find(b => /core values/i.test(b.title));
    const values = [];
    if (valuesB) {
      const tpl = document.createElement('template'); tpl.innerHTML = valuesB.html;
      tpl.content.querySelectorAll('h4').forEach(h => values.push({ h: h.textContent.trim(), p: h.nextElementSibling?.textContent.trim() || '' }));
    }
    renderValues(values);

    // Alerts go to the ticker; everything else becomes a rail panel
    const alerts = active.filter(b => b.type === 'alert' && b !== valuesB);
    const panels = active.filter(b => b.type !== 'alert' && b !== valuesB)
      .sort((a, b) => (b.type === 'big') - (a.type === 'big'));
    $('#rail-bulletins').innerHTML = panels.map(b => `
      <section class="panel bulletin type-${esc(b.type)}">
        <h2 class="panel-title">${esc(b.title)}</h2>
        <div class="bulletin-body">${cleanWP(b.html)}</div>
      </section>`).join('');
    $('#rail-bulletins').style.display = panels.length ? 'contents' : 'none';

    const items = alerts.length
      ? alerts.map(b => `<span><b>${esc(b.title)}</b>${esc(stripTags(b.html))}</span>`)
      : values.map(v => `<span><b>${esc(v.h)}</b>${esc(v.p)}</span>`);
    items.push(`<span><b>${employees.length} strong</b>Thank you for everything you do.</span>`);
    const run = $('#ticker-run');
    run.innerHTML = items.join('') + items.join('');  // doubled for a seamless loop
    requestAnimationFrame(() => run.style.setProperty('--dur', Math.max(30, run.scrollWidth / 2 / 60) + 's'));
  }
  const stripTags = h => { const d = document.createElement('div'); d.innerHTML = h.replace(/<!--[\s\S]*?-->/g, ''); return d.textContent.replace(/\s+/g, ' ').trim(); };

  function renderValues(values) {
    const stage = $('#value-stage'), dots = $('#value-dots');
    if (!values.length) { stage.closest('.panel').hidden = true; return; }
    stage.innerHTML = values.map(v => `<div class="value"><h3>${esc(v.h)}</h3><p>${esc(v.p)}</p></div>`).join('');
    dots.innerHTML = values.map(() => '<i></i>').join('');
    let k = 0;
    const show = () => {
      stage.querySelectorAll('.value').forEach((n, i) => n.classList.toggle('on', i === k));
      dots.querySelectorAll('i').forEach((n, i) => n.classList.toggle('on', i === k));
      k = (k + 1) % values.length;
    };
    show(); setInterval(show, VALUE_INTERVAL);
  }

  /* ---------- Directory ---------- */
  function initDirectory() {
    const depts = [...new Set(employees.map(e => e.department).filter(Boolean))].sort();
    $('#dir-dept').innerHTML = `<option value="">All departments</option>` + depts.map(d => `<option>${esc(d)}</option>`).join('');
    ['#dir-search', '#dir-dept', '#dir-sort'].forEach(s => $(s).addEventListener('input', renderDirectory));
  }
  function renderDirectory() {
    const q = $('#dir-search').value.trim().toLowerCase();
    const dept = $('#dir-dept').value;
    const sort = $('#dir-sort').value;
    let list = employees.filter(e => (!dept || e.department === dept) &&
      (!q || e.name.toLowerCase().includes(q) || e.title.toLowerCase().includes(q) || e.department.toLowerCase().includes(q)));
    const last = n => n.split(/\s+/).slice(-1)[0];
    list = list.slice().sort(sort === 'tenure' ? (a, b) => (a.hireDate || '9').localeCompare(b.hireDate || '9')
      : sort === 'newest' ? (a, b) => (b.hireDate || '').localeCompare(a.hireDate || '')
      : (a, b) => a.name.localeCompare(b.name));
    $('#dir-count').textContent = `${list.length} of ${employees.length} teammates`;
    $('#dir-grid').innerHTML = list.map((e, i) => cardHTML(e, i, true)).join('');
  }

  /* ---------- Routing ---------- */
  const currentMode = () => (location.hash === '#directory' && !TV) ? 'directory' : 'board';
  function route() {
    const mode = currentMode();
    $('#view-board').hidden = mode !== 'board';
    $('#view-directory').hidden = mode !== 'directory';
    document.querySelectorAll('.modes a').forEach(a => a.classList.toggle('active', a.dataset.mode === mode));
    if (mode === 'board') { layout(); renderPage(false); schedule(); }
    else { clearInterval(timer); renderDirectory(); }
  }
  window.addEventListener('hashchange', route);

  /* ---------- Boot ---------- */
  Promise.all([
    fetch('data/employees.json').then(r => r.json()),
    fetch('data/bulletins.json').then(r => r.json()).catch(() => []),
    fetch('data/config.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
  ]).then(([emps, bulletins, config]) => {
    // Photos are archived as originals (assets/photos/<id>.<ext>). The board shows the optimized
    // WebP copy from Azure (see data/config.json). ?photos=local uses locally rendered copies instead.
    // If the config can't be loaded, cards fall back to the no-photo design instead of failing.
    const localPhotos = params.get('photos') === 'local';
    const base = (config.photoWebUrl || '').replace(/\/+$/, '');
    const prefix = (config.photoPrefix || 'assets/photos-rendered/').replace(/^\/+|\/+$/g, '');
    const ext = config.photoExtension || '.webp';
    employees = emps.map(e => {
      if (!e.photo || !e.photo.startsWith('assets/photos/')) return e;
      const file = e.photo.slice('assets/photos/'.length).replace(/\.[^.]+$/, ext);
      if (localPhotos) return { ...e, photo: (config.photoLocalPath || 'assets/photos-rendered/') + file };
      return { ...e, photo: base ? `${base}/${prefix}/${encodeURIComponent(file)}` : null };
    });
    queue = byNewest(employees);  // board order: newest hire first, longest tenure last
    $('#headcount').textContent = employees.length;
    renderMilestones();
    renderBulletins(bulletins);
    initDirectory();
    route();
  }).catch(err => {
    $('#mosaic').innerHTML = `<p class="mini-empty">Couldn't load employee data (${esc(err.message)}). If you opened index.html directly from disk, serve the folder instead — e.g. <code>python3 -m http.server</code>.</p>`;
  });
})();
