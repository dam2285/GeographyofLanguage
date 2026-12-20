/* The Geography of Language in NYC: side-by-side Leaflet maps, dark theme */
(function () {
  'use strict';

  // ---------- config (the CARTO key lives in config.js) ----------
  const CARTO_KEY = (window.SITE_CONFIG && window.SITE_CONFIG.CARTO_KEY) || '';
  const KEY_MISSING = !CARTO_KEY || CARTO_KEY === 'PASTE_YOUR_KEY_HERE';
  if (KEY_MISSING) {
    console.warn('CARTO basemap key missing: add it to config.js (free at https://carto.com/basemaps/apikey)');
    const w = document.getElementById('keyWarn'); if (w) w.hidden = false;
  }

  const AREAS = { SP: { name: 'Sunset Park' }, RV: { name: 'Remsen Village' } };

  // Sign colors (Okabe-Ito, color-blind safe). Unchanged from the light version.
  const CLASSES = [
    { key: 'Spanish',  label: 'Spanish',                           color: '#E69F00' },
    { key: 'API',      label: 'Asian and Pacific Island languages', color: '#0072B2' },
    { key: 'Multiple', label: 'Multiple non-English',              color: '#CC79A7' },
    { key: 'Other IE', label: 'Other Indo-European languages',     color: '#009E73' },
    { key: 'English',  label: 'English only',                      color: '#8d949e' },
    { key: 'None',     label: 'No sign text',                      color: '#d0d4d9' }
  ];
  const COLOR = Object.fromEntries(CLASSES.map(c => [c.key, c.color]));
  const LANG_LABEL = { API: 'Asian and Pacific Island languages', 'Other IE': 'Other Indo-European languages' };
  const LANG_COLOR = { Spanish: COLOR.Spanish, API: COLOR.API, 'Other IE': COLOR['Other IE'], English: COLOR.English };
  const ORDER = Object.fromEntries(CLASSES.map((c, i) => [c.key, i]));
  const TRACT_COLOR = { SP: '#9fb3cc', RV: '#c9a66b' };

  let MAPS = {};      // code -> { map, markers, layers, bounds }
  let FACTS = {};     // sign id -> { kicker, text }  (single source for every sign description)

  // ---------- helpers ----------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const title = s => String(s || '').toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\bPs (\d+)/g, 'PS $1');
  const fmt = n => Number(n).toLocaleString('en-US');
  const pct = v => (v > 0 && v < 0.5) ? '&lt;1%' : Math.round(v) + '%';
  const isFormer = p => /^OLD\b/i.test(p.name || '');
  const dispName = p => String(p.name || '').replace(/^OLD\s+/i, '').replace(/^SP(?=Street)/, '').trim();
  const getJSON = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });

  function classify(p) {
    const l = p.langs || [];
    if (!l.length) return 'None';
    const ne = l.filter(x => x !== 'English');
    if (!ne.length) return 'English';
    if (ne.length > 1) return 'Multiple';
    return ne[0] === 'Spanish' ? 'Spanish' : ne[0] === 'API' ? 'API' : 'Other IE';
  }

  function centroid(geom) {
    if (geom.type === 'Point') return geom.coordinates;
    const ring = geom.type === 'Polygon' ? geom.coordinates[0] : geom.coordinates[0][0];
    let x = 0, y = 0;
    ring.forEach(c => { x += c[0]; y += c[1]; });
    return [x / ring.length, y / ring.length];
  }

  // ---------- images: tolerate filename quirks (&, .., old_, hyphens, jpg/png) ----------
  function imgCandidates(name) {
    if (!name) return [];
    const stem = name.replace(/\.[A-Za-z]+$/, '').replace(/\.+$/, '');
    const forms = [
      stem,
      stem.replace(/&/g, 'and'),
      stem.replace(/&/g, ''),
      stem.replace(/_old_/, '_'),
      stem.replace(/-/g, '_'),
      stem.replace(/-/g, ''),
      stem.replace(/_old_/, '_').replace(/&/g, 'and'),
      stem.replace(/_+/g, '_')
    ].map(f => f.replace(/_+/g, '_'));
    const list = [name.replace(/\.\.+/g, '.')];
    if (list[0] !== name) list.unshift(name);
    forms.forEach(f => ['png', 'jpg', 'jpeg'].forEach(ext => list.push(f + '.' + ext)));
    return Array.from(new Set(list));
  }

  function loadImg(img, name, onFail) {
    const c = imgCandidates(name);
    let i = 0;
    const next = () => {
      if (i >= c.length) { img.onerror = null; if (onFail) onFail(img); else img.remove(); return; }
      img.src = 'images/' + encodeURIComponent(c[i++]);
    };
    img.onerror = next;
    next();
  }

  function hydrate(root, onFail) {
    if (!root) return;
    root.querySelectorAll('img[data-img]').forEach(img => {
      loadImg(img, img.getAttribute('data-img'), onFail || (el => { const w = el.closest('.ph'); (w || el).remove(); }));
    });
  }

  const imgTag = (p, cls) => p.img ? `<img ${cls ? `class="${cls}" ` : ''}data-img="${esc(p.img)}" alt="Sign for ${esc(dispName(p))}">` : '';
  const factText = p => FACTS[p.id] ? FACTS[p.id].text : '';
  const popOpts = () => {
    const wide = window.innerWidth > 820;
    return { maxWidth: 280, autoPanPaddingTopLeft: wide ? [300, 20] : [20, 280], autoPanPaddingBottomRight: [20, 20] };
  };

  // ---------- popups / detail views (descriptions come only from data/facts.json) ----------
  function tagsHTML(p) {
    return (p.langs || []).map(l =>
      `<span class="tag ${l === 'English' ? 'en' : ''}" style="--c:${LANG_COLOR[l] || '#666'}">${esc(LANG_LABEL[l] || l)}</span>`).join('');
  }
  const badge = p => isFormer(p) ? '<span class="badge">Former business</span>' : '';

  function signPopup(p) {
    const img = p.img ? `<a class="ph" href="images/${encodeURIComponent(p.img)}" target="_blank" rel="noopener">${imgTag(p)}</a>` : '';
    const ft = factText(p);
    return `<div class="pp">${img}<h4>${esc(dispName(p))}${badge(p)}</h4>
      <div class="meta">${esc(p.cat || '')}${p.cat && p.addr ? ' · ' : ''}${esc(p.addr || '')}</div>
      <div class="tags">${tagsHTML(p) || '<span class="meta">No text on sign</span>'}</div>
      ${ft ? `<p class="note">${esc(ft)}</p>` : ''}</div>`;
  }

  function detailHTML(p) {
    const ft = factText(p);
    return `${p.img ? imgTag(p) : ''}<h4>${esc(dispName(p))}${badge(p)}</h4>
      <div class="meta">${esc(p.cat || '')}${p.addr ? ' · ' + esc(p.addr) : ''}</div>
      <div class="tags">${tagsHTML(p) || '<span class="meta">No text on sign</span>'}</div>
      ${ft ? `<p class="note">${esc(ft)}</p>` : ''}`;
  }

  function facilityPopup(group) {
    const first = group[0];
    const items = group.map(p => `<li><b>${esc(title(p.facname))}</b><br><span class="meta">${esc(title(p.factype))}</span></li>`).join('');
    return `<div class="pp"><h4>${esc(title(first.address) || 'Facility')}</h4>
      <div class="meta">${group.length} ${group.length > 1 ? 'facilities' : 'facility'} · NYC Planning Facilities Database</div><ul>${items}</ul></div>`;
  }

  function osmPopup(p) {
    const bits = [String(p.type || '').replace(/_/g, ' '), p.cuisine, p.religion].filter(Boolean);
    return `<div class="pp"><h4>${esc(p.name || 'Unnamed')}</h4><div class="meta">${esc(bits.join(' · '))} · OpenStreetMap</div></div>`;
  }

  // ---------- map construction ----------
  // Leave room for the info card (left on desktop, top on phones) when framing a tract.
  function fit(m) {
    const wide = window.innerWidth > 820;
    m.map.fitBounds(m.bounds, { paddingTopLeft: wide ? [250, 20] : [20, 150], paddingBottomRight: [20, 20] });
  }

  function makeMap(code, tractFeature) {
    // wheel zoom stays off until the map is clicked, so the page can still be scrolled
    const map = L.map('map-' + code, { zoomControl: false, maxZoom: 20, minZoom: 13, scrollWheelZoom: false });
    L.control.zoom({ position: 'topright' }).addTo(map);
    map.on('click', () => map.scrollWheelZoom.enable());
    map.on('mouseout', () => map.scrollWheelZoom.disable());
    map.on('popupopen', e => hydrate(e.popup.getElement()));

    // black basemap (CARTO Dark Matter, needs the free key in config.js)
    L.tileLayer('https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=' + encodeURIComponent(CARTO_KEY), {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
      maxZoom: 20, detectRetina: true
    }).addTo(map);

    ['osm', 'fac', 'signs'].forEach((n, i) => { map.createPane(n); map.getPane(n).style.zIndex = 410 + i * 10; });

    const tract = L.geoJSON(tractFeature, {
      style: { color: '#f2f2f2', weight: 2, dashArray: '6 5', fillColor: '#ffffff', fillOpacity: 0.04 },
      interactive: false
    }).addTo(map);
    const bounds = tract.getBounds();
    const m = { map, bounds, layers: {}, markers: {} };
    fit(m);
    map.setMaxBounds(bounds.pad(1.6));
    return m;
  }

  function addSigns(m, feats) {
    const byClass = {};
    CLASSES.forEach(c => byClass[c.key] = L.layerGroup());
    feats.forEach(f => {
      const p = f.properties, k = classify(p), c = f.geometry.coordinates;
      const mk = L.circleMarker([c[1], c[0]], {
        pane: 'signs', radius: 7.5, weight: 2, color: '#0b0b0e', fillColor: COLOR[k], fillOpacity: 0.97
      }).bindPopup(signPopup(p), popOpts()).addTo(byClass[k]);
      m.markers[p.id] = mk;
    });
    m.layers.signs = byClass;
    CLASSES.forEach(c => byClass[c.key].addTo(m.map));
  }

  function addFacilities(m, feats) {
    const groups = {};
    feats.forEach(f => {
      const key = f.geometry.coordinates.join(',');
      (groups[key] = groups[key] || { c: f.geometry.coordinates, items: [] }).items.push(f.properties);
    });
    const lg = L.layerGroup();
    Object.values(groups).forEach(g => {
      const icon = L.divIcon({ className: '', html: `<div class="fac">${g.items.length > 1 ? g.items.length : ''}</div>`, iconSize: [20, 20] });
      L.marker([g.c[1], g.c[0]], { icon, pane: 'fac' }).bindPopup(facilityPopup(g.items), popOpts()).addTo(lg);
    });
    m.layers.fac = lg;
    lg.addTo(m.map);
  }

  function addOsm(m, feats) {
    const lg = L.layerGroup();
    feats.forEach(f => {
      const c = centroid(f.geometry);
      const icon = L.divIcon({ className: '', html: '<div class="osm"></div>', iconSize: [10, 10] });
      L.marker([c[1], c[0]], { icon, pane: 'osm' }).bindPopup(osmPopup(f.properties), popOpts()).addTo(lg);
    });
    m.layers.osm = lg;   // off by default
  }

  // ---------- info cards (all numbers computed from the data; ACS category names) ----------
  function renderCard(code, P, signs, facs) {
    const total = P.S1601_C01_001E;
    const english = total - P.Spanish - P.Other_Indo_European - P.Asian_Pacific_Island - P.Other_Languages;
    const segs = [
      ['Spanish', P.Spanish, '#E69F00'],
      ['Other Indo-European languages', P.Other_Indo_European, '#009E73'],
      ['Asian and Pacific Island languages', P.Asian_Pacific_Island, '#0072B2'],
      ['Other languages', P.Other_Languages, '#F0E442'],
      ['English only', english, '#c3c8ce']
    ];
    const bar = segs.map(s => `<span style="width:${(s[1] / total * 100).toFixed(2)}%;background:${s[2]}"></span>`).join('');
    const key = segs.filter(s => s[1] > 0).map(s => `<span><i style="background:${s[2]}"></i><b>${pct(s[1] / total * 100)}</b> ${s[0]}</span>`).join('');

    const coded = signs.filter(f => (f.properties.langs || []).length);
    const nonEn = coded.filter(f => f.properties.nonEnglish).length;
    const cats = {};
    signs.forEach(f => { const c = f.properties.cat; if (c) cats[c] = (cats[c] || 0) + 1; });
    const top = Object.entries(cats).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    const tractNo = parseInt(P.geoid.slice(5), 10) / 100;
    const conc = P.Pct_Speak_Other_Than_English >= 50 ? 'High' : 'Low';

    document.getElementById('card-' + code).innerHTML = `
      <h2>${AREAS[code].name}</h2>
      <div class="sub">${conc} concentration · Census tract ${tractNo}</div>
      <div class="big">${pct(P.Pct_Speak_Other_Than_English)}<small>speak a language other than English at home</small></div>
      <details class="more">
        <summary><span class="when-closed">More stats</span><span class="when-open">Fewer stats</span></summary>
        <div class="bar">${bar}</div>
        <div class="bar-key">${key}</div>
        <dl class="stats">
          <dt>${fmt(total)}</dt><dd>residents age 5+</dd>
          <dt>${nonEn}</dt><dd>documented signs with non-English script (of ${coded.length} with text)</dd>
          <dt>${signs.length}</dt><dd>signs documented in Street View</dd>
          <dt>${top ? top[1] : 0}</dt><dd>${top ? esc(top[0]) + ', the most documented type' : 'no signs'}</dd>
          <dt>${facs.length}</dt><dd>facilities in NYC Planning database</dd>
        </dl>
      </details>`;
  }

  // ---------- controls ----------
  function buildLegend(maps) {
    const host = document.getElementById('signLegend');
    CLASSES.forEach(c => {
      const b = document.createElement('button');
      b.className = 'chip'; b.type = 'button'; b.style.setProperty('--c', c.color);
      b.innerHTML = `<i></i>${c.label}`;
      b.addEventListener('click', () => {
        const off = b.classList.toggle('off');
        maps.forEach(m => off ? m.map.removeLayer(m.layers.signs[c.key]) : m.layers.signs[c.key].addTo(m.map));
      });
      host.appendChild(b);
    });
  }

  function bindToggle(id, layerName, maps) {
    const cb = document.getElementById(id);
    cb.addEventListener('change', () => maps.forEach(m => cb.checked ? m.layers[layerName].addTo(m.map) : m.map.removeLayer(m.layers[layerName])));
  }

  // ---------- jump from the page to a sign on its map ----------
  function focusSign(id, code) {
    const m = MAPS[code], mk = m && m.markers[id];
    document.querySelector('.panes').scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!mk) return;
    setTimeout(() => {
      m.map.setView(mk.getLatLng(), 19);
      if (m.map.hasLayer(mk)) mk.openPopup();
    }, 450);
  }

  // ---------- lightbox (used by gallery and avenue chart) ----------
  function openSign(p) {
    const lb = document.getElementById('lightbox'), body = document.getElementById('lbBody');
    body.innerHTML = detailHTML(p) + `<p><button class="link" type="button">Show on map</button></p>`;
    hydrate(body);
    body.querySelector('.link').addEventListener('click', () => { lb.close(); focusSign(p.id, p.tract); });
    lb.showModal();
  }

  // ---------- story: dots, avenues, categories, gallery, notes ----------
  function dotButton(p, onClick) {
    const b = document.createElement('button');
    b.className = 'dot'; b.type = 'button';
    b.style.setProperty('--c', COLOR[classify(p)]);
    b.title = dispName(p) + ' · ' + (p.lang || 'no text');
    b.addEventListener('click', () => onClick(p, b));
    return b;
  }
  const byClassThenName = (a, b) => ORDER[classify(a)] - ORDER[classify(b)] || dispName(a).localeCompare(dispName(b));
  const avenueOf = p => { const m = /\b(\d+)(?:st|nd|rd|th)\s+Ave/i.exec(p.addr || ''); return m ? m[1] : null; };
  const ordinal = n => n + (n === '1' ? 'st' : n === '2' ? 'nd' : n === '3' ? 'rd' : 'th');

  function renderStory(signs, facts) {
    const all = signs.map(f => f.properties);
    const byId = Object.fromEntries(all.map(p => [p.id, p]));
    const detail = document.getElementById('detail');
    const show = (p, btn) => {
      document.querySelectorAll('#dots .dot.sel').forEach(d => d.classList.remove('sel'));
      if (btn) btn.classList.add('sel');
      detail.innerHTML = detailHTML(p) + `<p><button class="link" type="button">Show on map &uarr;</button></p>`;
      hydrate(detail);
      detail.querySelector('.link').addEventListener('click', () => focusSign(p.id, p.tract));
    };

    // 1. unit chart: one dot per sign, by tract
    const dots = document.getElementById('dots');
    ['SP', 'RV'].forEach(code => {
      const list = all.filter(p => p.tract === code).sort(byClassThenName);
      const row = document.createElement('div');
      row.className = 'dotrow';
      row.innerHTML = `<h4>${AREAS[code].name}<span>${list.length} signs documented</span></h4><div class="dotgrid"></div>`;
      list.forEach(p => row.querySelector('.dotgrid').appendChild(dotButton(p, show)));
      dots.appendChild(row);
    });
    const key = document.createElement('div');
    key.className = 'keyline';
    key.innerHTML = CLASSES.map(c => `<span><i style="background:${c.color};border-radius:50%"></i>${c.label}</span>`).join('');
    dots.appendChild(key);

    // 2. Sunset Park by avenue (5th, 6th, 7th)
    const aves = document.getElementById('aves');
    ['5', '6', '7'].forEach(n => {
      const list = all.filter(p => p.tract === 'SP' && avenueOf(p) === n).sort(byClassThenName);
      const sp = list.filter(p => (p.langs || []).includes('Spanish')).length;
      const api = list.filter(p => (p.langs || []).includes('API')).length;
      const row = document.createElement('div');
      row.className = 'avrow';
      row.innerHTML = `<h4>${ordinal(n)} Avenue</h4>
        <p class="cap">${list.length} signs · ${sp} include Spanish · ${api} include Asian and Pacific Island language script</p>
        <div class="dotgrid"></div>`;
      list.forEach(p => row.querySelector('.dotgrid').appendChild(dotButton(p, openSign)));
      aves.appendChild(row);
    });
    const akey = key.cloneNode(true);
    aves.appendChild(akey);

    // 3. business types, counts by tract
    const cats = {};
    all.forEach(p => { if (!p.cat) return; (cats[p.cat] = cats[p.cat] || { SP: 0, RV: 0 })[p.tract]++; });
    const rows = Object.entries(cats).sort((a, b) => (b[1].SP + b[1].RV) - (a[1].SP + a[1].RV) || a[0].localeCompare(b[0]));
    const max = Math.max(...rows.map(r => Math.max(r[1].SP, r[1].RV)));
    document.getElementById('cats').innerHTML =
      `<div class="keyline"><span><i style="background:${TRACT_COLOR.SP}"></i>Sunset Park</span><span><i style="background:${TRACT_COLOR.RV}"></i>Remsen Village</span></div>` +
      rows.map(([name, v]) => `<div class="catrow"><div class="nm">${esc(name)}</div><div class="bars">
        <div class="bar2 sp"><i style="width:${v.SP / max * 100}%"></i>${v.SP}</div>
        <div class="bar2 rv"><i style="width:${v.RV / max * 100}%"></i>${v.RV}</div></div></div>`).join('');

    // 4. gallery grouped by business type, outlined by language
    document.getElementById('gkey').innerHTML = CLASSES.map(c => `<span><i style="background:${c.color};border-radius:2px"></i>${c.label}</span>`).join('');
    const gHost = document.getElementById('gallery'), fHost = document.getElementById('gfilter');
    let filter = 'ALL';
    const draw = () => {
      gHost.innerHTML = '';
      const list = all.filter(p => p.cat && (filter === 'ALL' || p.tract === filter));
      const groups = {};
      list.forEach(p => (groups[p.cat] = groups[p.cat] || []).push(p));
      Object.entries(groups).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).forEach(([cat, items]) => {
        const sec = document.createElement('div'); sec.className = 'gcat';
        sec.innerHTML = `<h4>${esc(cat)}<span>${items.length}</span></h4><div class="ggrid"></div>`;
        const grid = sec.querySelector('.ggrid');
        items.sort(byClassThenName).forEach(p => {
          const b = document.createElement('button');
          b.className = 'tile'; b.type = 'button'; b.style.setProperty('--c', COLOR[classify(p)]);
          b.innerHTML = `<span class="frame">${imgTag(p)}</span><span class="tr">${p.tract}</span><span class="cap">${esc(dispName(p))}</span>`;
          const fallback = () => { b.querySelector('.frame').innerHTML = `<span class="ph-name">${esc(dispName(p))}</span>`; };
          if (p.img) loadImg(b.querySelector('img'), p.img, fallback); else fallback();
          b.addEventListener('click', () => openSign(p));
          grid.appendChild(b);
        });
        gHost.appendChild(sec);
      });
    };
    [['ALL', 'Both tracts'], ['SP', 'Sunset Park'], ['RV', 'Remsen Village']].forEach(([k, label]) => {
      const b = document.createElement('button');
      b.className = 'chip' + (k === 'ALL' ? ' on' : ''); b.type = 'button'; b.textContent = label;
      b.addEventListener('click', () => { filter = k; fHost.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b)); draw(); });
      fHost.appendChild(b);
    });
    draw();
    document.getElementById('lightbox').addEventListener('click', e => { if (e.target.id === 'lightbox') e.target.close(); });

    // 5. field notes (text lives in data/facts.json)
    const host = document.getElementById('notes');
    facts.forEach(fx => {
      const p = byId[fx.id]; if (!p) return;
      const cls = classify(p);
      const card = document.createElement('article');
      card.className = 'note-card';
      card.innerHTML = `${p.img ? imgTag(p) : ''}
        <div class="in" style="--c:${cls === 'English' || cls === 'None' ? '#9b9ba6' : COLOR[cls]}">
          <div class="kick">${esc(fx.kicker)}</div>
          <h4>${esc(dispName(p))}${badge(p)}</h4>
          <div class="meta">${esc(AREAS[p.tract].name)}${p.addr ? ' · ' + esc(p.addr) : ''}</div>
          <p>${esc(fx.text)}</p>
          <div><button class="link" type="button">Show on map &uarr;</button></div>
        </div>`;
      card.querySelector('.link').addEventListener('click', () => focusSign(p.id, p.tract));
      host.appendChild(card);
      hydrate(card);
    });
  }

  // ---------- about dialog ----------
  const dlg = document.getElementById('about');
  document.getElementById('aboutBtn').addEventListener('click', () => dlg.showModal());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  // ---------- go ----------
  Promise.all([
    getJSON('data/tracts.geojson'), getJSON('data/signs.geojson'), getJSON('data/facilities.geojson'),
    getJSON('data/osm.geojson'), getJSON('data/facts.json')
  ]).then(([tracts, signs, facs, osm, facts]) => {
    FACTS = Object.fromEntries(facts.map(f => [f.id, f]));
    const maps = [];
    Object.keys(AREAS).forEach(code => {
      const tf = tracts.features.find(f => f.properties.code === code);
      const m = makeMap(code, tf);
      const s = signs.features.filter(f => f.properties.tract === code);
      const fa = facs.features.filter(f => f.properties.tract === code);
      const o = osm.features.filter(f => f.properties.tract === code);
      addSigns(m, s); addFacilities(m, fa); addOsm(m, o);
      renderCard(code, tf.properties, s, fa);
      maps.push(m); MAPS[code] = m;
    });
    renderStory(signs.features, facts);
    buildLegend(maps);
    bindToggle('tFac', 'fac', maps);
    bindToggle('tOsm', 'osm', maps);
    // Leaflet needs a nudge once the layout has settled
    requestAnimationFrame(() => maps.forEach(m => { m.map.invalidateSize(); fit(m); }));
  }).catch(err => {
    document.querySelector('.panes').innerHTML =
      '<p style="padding:24px">Could not load map data. If you opened this file directly, serve it over http (for example <code>python3 -m http.server</code>) or view it on GitHub Pages.<br><small>' + esc(err.message) + '</small></p>';
  });
})();
