/* The Geography of Language in NYC — side-by-side Leaflet maps */
(function () {
  'use strict';

  // ---------- config ----------
  const AREAS = {
    SP: { name: 'Sunset Park', el: 'SP' },
    RV: { name: 'Remsen Village', el: 'RV' }
  };

  // Color-blind-safe palette (Okabe–Ito), English recedes to gray.
  const CLASSES = [
    { key: 'Spanish',  label: 'Spanish',                color: '#E69F00' },
    { key: 'API',      label: 'Asian / Pacific Island', color: '#0072B2' },
    { key: 'Multiple', label: 'Multiple non-English',   color: '#CC79A7' },
    { key: 'Other IE', label: 'Other Indo-European',    color: '#009E73' },
    { key: 'English',  label: 'English only',           color: '#8d949e' },
    { key: 'None',     label: 'No sign text',           color: '#d0d4d9' }
  ];
  const COLOR = Object.fromEntries(CLASSES.map(c => [c.key, c.color]));
  const LANG_LABEL = { API: 'Asian / Pacific Island', 'Other IE': 'Other Indo-European' };
  const LANG_COLOR = { Spanish: COLOR.Spanish, API: COLOR.API, 'Other IE': COLOR['Other IE'], English: COLOR.English };

  // ---------- helpers ----------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const title = s => String(s || '').toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\bPs (\d+)/g, 'PS $1');
  const fmt = n => Number(n).toLocaleString('en-US');
  const pct = v => (v > 0 && v < 0.5) ? '<1%' : Math.round(v) + '%';

  const isFormer = p => /^OLD\b/i.test(p.name || '');
  const dispName = p => String(p.name || '').replace(/^OLD\s+/i, '').replace(/^SP(?=Street)/, '').trim();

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

  const getJSON = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });

  // keep auto-panned popups clear of the info card
  const popOpts = () => {
    const wide = window.innerWidth > 820;
    return { maxWidth: 280, autoPanPaddingTopLeft: wide ? [300, 20] : [20, 280], autoPanPaddingBottomRight: [20, 20] };
  };

  // ---------- popups ----------
  function signPopup(p) {
    const tags = (p.langs || []).map(l =>
      `<span class="tag ${l === 'English' ? 'en' : ''}" style="--c:${LANG_COLOR[l] || '#666'}">${esc(LANG_LABEL[l] || l)}</span>`).join('');
    const img = p.img
      ? `<a class="ph" href="images/${encodeURI(p.img)}" target="_blank" rel="noopener"><img src="images/${encodeURI(p.img)}" alt="Sign for ${esc(dispName(p))}" loading="lazy" onerror="this.closest('.ph').remove()"></a>` : '';
    return `<div class="pp">${img}<h4>${esc(dispName(p))}${isFormer(p) ? '<span class="badge">Former business</span>' : ''}</h4>
      <div class="meta">${esc(p.cat || '')}${p.cat && p.addr ? ' · ' : ''}${esc(p.addr || '')}</div>
      <div class="tags">${tags || '<span class="meta">No text on sign</span>'}</div>
      ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}</div>`;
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
    m.map.fitBounds(m.bounds, { paddingTopLeft: wide ? [300, 20] : [20, 270], paddingBottomRight: [20, 20] });
  }

  function makeMap(code, tractFeature) {
    const map = L.map('map-' + code, { zoomControl: false, maxZoom: 20, minZoom: 13 });
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: 'abcd', maxZoom: 20
    }).addTo(map);

    ['osm', 'fac', 'signs'].forEach((n, i) => { map.createPane(n); map.getPane(n).style.zIndex = 410 + i * 10; });

    const tract = L.geoJSON(tractFeature, {
      style: { color: '#1c2430', weight: 2, dashArray: '6 5', fillColor: '#1c2430', fillOpacity: 0.05 },
      interactive: false
    }).addTo(map);
    const bounds = tract.getBounds();
    const m = { map, bounds, layers: {} };
    fit(m);
    map.setMaxBounds(bounds.pad(1.6));
    return m;
  }

  function addSigns(m, feats) {
    const byClass = {};
    m.markers = {};
    CLASSES.forEach(c => byClass[c.key] = L.layerGroup());
    feats.forEach(f => {
      const p = f.properties, k = classify(p), c = f.geometry.coordinates;
      const mk = L.circleMarker([c[1], c[0]], {
        pane: 'signs', radius: 7.5, weight: 1.8, color: '#fff', fillColor: COLOR[k], fillOpacity: 0.95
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

  // ---------- info cards (all numbers computed from the data) ----------
  function renderCard(code, tractProps, signs, facs) {
    const P = tractProps;
    const total = P.S1601_C01_001E;
    const other = P.Other_Indo_European + P.Other_Languages;
    const english = total - P.Spanish - P.Asian_Pacific_Island - other;
    const segs = [
      ['Spanish', P.Spanish, COLOR.Spanish],
      ['Asian / Pacific Isl.', P.Asian_Pacific_Island, COLOR.API],
      ['Other', other, '#009E73'],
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

    document.getElementById('card-' + code).innerHTML = `
      <h2>${AREAS[code].name}</h2>
      <div class="sub">Census tract ${tractNo} · ${fmt(total)} residents age 5+</div>
      <div class="big">${pct(P.Pct_Speak_Other_Than_English)}<small>speak a language other than English at home</small></div>
      <div class="bar">${bar}</div>
      <div class="bar-key">${key}</div>
      <dl class="stats">
        <dt>${nonEn}</dt><dd>documented signs with non-English script (of ${coded.length} with text)</dd>
        <dt>${signs.length}</dt><dd>signs documented in Street View</dd>
        <dt>${top ? top[1] : 0}</dt><dd>${top ? esc(top[0]) + ', the most documented type' : 'no signs'}</dd>
        <dt>${facs.length}</dt><dd>facilities in NYC Planning database</dd>
      </dl>`;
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
    const apply = () => maps.forEach(m => cb.checked ? m.layers[layerName].addTo(m.map) : m.map.removeLayer(m.layers[layerName]));
    cb.addEventListener('change', apply);
  }


  // ---------- story section: dot chart, category bars, field notes ----------
  const TRACT_COLOR = { SP: '#3b4a5e', RV: '#c9a66b' };
  const ORDER = Object.fromEntries(CLASSES.map((c, i) => [c.key, i]));

  function focusSign(id, mapsByCode, code) {
    const m = mapsByCode[code], mk = m.markers[id];
    document.querySelector('.panes').scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!mk) return;
    setTimeout(() => {
      m.map.setView(mk.getLatLng(), 19);
      if (m.map.hasLayer(mk)) mk.openPopup();
    }, 450);
  }

  function detailHTML(p) {
    const tags = (p.langs || []).map(l => `<span class="tag ${l === 'English' ? 'en' : ''}" style="--c:${LANG_COLOR[l] || '#666'}">${esc(LANG_LABEL[l] || l)}</span>`).join('');
    const img = p.img ? `<img src="images/${encodeURI(p.img)}" alt="Sign for ${esc(dispName(p))}" onerror="this.remove()">` : '';
    return `${img}<h4>${esc(dispName(p))}${isFormer(p) ? '<span class="badge">Former business</span>' : ''}</h4>
      <div class="meta">${esc(p.cat || '')}${p.addr ? ' · ' + esc(p.addr) : ''}</div>
      <div class="tags">${tags || '<span class="meta">No text on sign</span>'}</div>`;
  }

  function renderStory(signs, mapsByCode, facts) {
    const byId = Object.fromEntries(signs.map(f => [f.properties.id, f.properties]));
    const detail = document.getElementById('detail');
    const show = (p, btn) => {
      document.querySelectorAll('.dot.sel').forEach(d => d.classList.remove('sel'));
      if (btn) btn.classList.add('sel');
      detail.innerHTML = detailHTML(p) + `<p><button class="link" type="button">Show on map &uarr;</button></p>`;
      detail.querySelector('.link').addEventListener('click', () => focusSign(p.id, mapsByCode, p.tract));
    };

    // 1. unit chart: one dot per sign
    const dots = document.getElementById('dots');
    ['SP', 'RV'].forEach(code => {
      const list = signs.map(f => f.properties).filter(p => p.tract === code)
        .sort((a, b) => ORDER[classify(a)] - ORDER[classify(b)] || dispName(a).localeCompare(dispName(b)));
      const row = document.createElement('div');
      row.className = 'dotrow';
      row.innerHTML = `<h4>${AREAS[code].name}<span>${list.length} signs documented</span></h4><div class="dotgrid"></div>`;
      const grid = row.querySelector('.dotgrid');
      list.forEach(p => {
        const b = document.createElement('button');
        b.className = 'dot'; b.type = 'button';
        b.style.setProperty('--c', COLOR[classify(p)]);
        b.title = dispName(p) + ' · ' + (p.lang || 'no text');
        b.addEventListener('click', () => show(p, b));
        grid.appendChild(b);
      });
      dots.appendChild(row);
    });
    const key = document.createElement('div');
    key.className = 'keyline';
    key.innerHTML = CLASSES.map(c => `<span><i style="background:${c.color};border-radius:50%"></i>${c.label}</span>`).join('');
    dots.appendChild(key);

    // 2. business types, counts by tract
    const cats = {};
    signs.forEach(f => { const p = f.properties; if (!p.cat) return; (cats[p.cat] = cats[p.cat] || { SP: 0, RV: 0 })[p.tract]++; });
    const rows = Object.entries(cats).sort((a, b) => (b[1].SP + b[1].RV) - (a[1].SP + a[1].RV) || a[0].localeCompare(b[0]));
    const max = Math.max(...rows.map(r => Math.max(r[1].SP, r[1].RV)));
    document.getElementById('cats').innerHTML =
      `<div class="keyline"><span><i style="background:${TRACT_COLOR.SP}"></i>Sunset Park</span><span><i style="background:${TRACT_COLOR.RV}"></i>Remsen Village</span></div>` +
      rows.map(([name, v]) => `<div class="catrow"><div class="nm">${esc(name)}</div><div class="bars">
        <div class="bar2 sp"><i style="width:${v.SP / max * 100}%"></i>${v.SP}</div>
        <div class="bar2 rv"><i style="width:${v.RV / max * 100}%"></i>${v.RV}</div></div></div>`).join('');

    // 3. field notes (text lives in data/facts.json so it is easy to edit)
    const host = document.getElementById('notes');
    facts.forEach(fx => {
      const p = byId[fx.id]; if (!p) return;
      const card = document.createElement('article');
      card.className = 'note-card';
      card.innerHTML = `${p.img ? `<img src="images/${encodeURI(p.img)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
        <div class="in" style="--c:${COLOR[classify(p)] === COLOR.English || classify(p) === 'None' ? '#5d6877' : COLOR[classify(p)]}">
          <div class="kick">${esc(fx.kicker)}</div>
          <h4>${esc(dispName(p))}${isFormer(p) ? '<span class="badge">Former business</span>' : ''}</h4>
          <div class="meta">${esc(AREAS[p.tract].name)}${p.addr ? ' · ' + esc(p.addr) : ''}</div>
          <p>${esc(fx.text)}</p>
          <div><button class="link" type="button">Show on map &uarr;</button></div>
        </div>`;
      card.querySelector('.link').addEventListener('click', () => focusSign(p.id, mapsByCode, p.tract));
      host.appendChild(card);
    });
  }


  // ---------- sign gallery: grid grouped by business type, outlined by language ----------
  function renderGallery(signs, mapsByCode, facts) {
    const factById = Object.fromEntries(facts.map(f => [f.id, f.text]));
    const host = document.getElementById('gallery'), fhost = document.getElementById('gfilter');
    const lb = document.getElementById('lightbox'), lbBody = document.getElementById('lbBody');
    document.getElementById('gkey').innerHTML = CLASSES.map(c => `<span><i style="background:${c.color};border-radius:2px"></i>${c.label}</span>`).join('');

    const open = p => {
      lbBody.innerHTML = detailHTML(p) + (factById[p.id] ? `<p class="note">${esc(factById[p.id])}</p>` : '') +
        `<p><button class="link" type="button">Show on map</button></p>`;
      lbBody.querySelector('.link').addEventListener('click', () => { lb.close(); focusSign(p.id, mapsByCode, p.tract); });
      lb.showModal();
    };
    lb.addEventListener('click', e => { if (e.target === lb) lb.close(); });

    let filter = 'ALL';
    const draw = () => {
      host.innerHTML = '';
      const list = signs.map(f => f.properties).filter(p => p.cat && (filter === 'ALL' || p.tract === filter));
      const groups = {};
      list.forEach(p => (groups[p.cat] = groups[p.cat] || []).push(p));
      Object.entries(groups).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).forEach(([cat, items]) => {
        const sec = document.createElement('div'); sec.className = 'gcat';
        sec.innerHTML = `<h4>${esc(cat)}<span>${items.length}</span></h4><div class="ggrid"></div>`;
        const grid = sec.querySelector('.ggrid');
        items.sort((a, b) => ORDER[classify(a)] - ORDER[classify(b)] || dispName(a).localeCompare(dispName(b))).forEach(p => {
          const b = document.createElement('button');
          b.className = 'tile'; b.type = 'button'; b.style.setProperty('--c', COLOR[classify(p)]);
          b.innerHTML = `<span class="frame">${p.img ? `<img src="images/${encodeURI(p.img)}" alt="Sign for ${esc(dispName(p))}" loading="lazy">` : ''}</span>
            <span class="tr">${p.tract}</span><span class="cap">${esc(dispName(p))}</span>`;
          const img = b.querySelector('img');
          const fallback = () => { b.querySelector('.frame').innerHTML = `<span class="ph-name">${esc(dispName(p))}</span>`; };
          if (img) img.addEventListener('error', fallback); else fallback();
          b.addEventListener('click', () => open(p));
          grid.appendChild(b);
        });
        host.appendChild(sec);
      });
    };
    [['ALL', 'Both tracts'], ['SP', 'Sunset Park'], ['RV', 'Remsen Village']].forEach(([k, label]) => {
      const b = document.createElement('button');
      b.className = 'chip' + (k === 'ALL' ? ' on' : ''); b.type = 'button'; b.textContent = label;
      b.addEventListener('click', () => { filter = k; fhost.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b)); draw(); });
      fhost.appendChild(b);
    });
    draw();
  }

  // ---------- about dialog ----------
  const dlg = document.getElementById('about');
  document.getElementById('aboutBtn').addEventListener('click', () => dlg.showModal());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  // ---------- go ----------
  Promise.all(['tracts', 'signs', 'facilities', 'osm'].map(n => getJSON('data/' + n + '.geojson')).concat(getJSON('data/facts.json')))
    .then(([tracts, signs, facs, osm, facts]) => {
      const maps = [], mapsByCode = {};
      Object.keys(AREAS).forEach(code => {
        const tf = tracts.features.find(f => f.properties.code === code);
        const m = makeMap(code, tf);
        const s = signs.features.filter(f => f.properties.tract === code);
        const fa = facs.features.filter(f => f.properties.tract === code);
        const o = osm.features.filter(f => f.properties.tract === code);
        addSigns(m, s); addFacilities(m, fa); addOsm(m, o);
        renderCard(code, tf.properties, s, fa);
        maps.push(m); mapsByCode[code] = m;
      });
      renderStory(signs.features, mapsByCode, facts);
      renderGallery(signs.features, mapsByCode, facts);
      buildLegend(maps);
      bindToggle('tFac', 'fac', maps);
      bindToggle('tOsm', 'osm', maps);
      // Leaflet needs a nudge once the flex/grid layout has settled
      requestAnimationFrame(() => maps.forEach(m => { m.map.invalidateSize(); fit(m); }));
    })
    .catch(err => {
      document.querySelector('.panes').innerHTML =
        '<p style="padding:24px">Could not load map data. If you opened this file directly, serve it over http (for example <code>python3 -m http.server</code>) or view it on GitHub Pages.<br><small>' + esc(err.message) + '</small></p>';
    });
})();
