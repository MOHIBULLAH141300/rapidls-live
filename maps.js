/* RapidLS page: drawing of the maps (v24). Used by app.js (earthquakes) and rain.js (heavy rain). If this file or its data fail, both
 * show today's finished pictures instead. No library, no outside address; every text from the data is inserted as text.
 * The pictures have no letters inside: names, lines, star and scale are written here, so they keep their size on every screen. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg', SVG = { svg: 1, path: 1, g: 1, rect: 1, circle: 1 };
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function el(tag, at, kids) {
    var n = SVG[tag] ? document.createElementNS(NS, tag) : document.createElement(tag);
    Object.keys(at || {}).forEach(function (k) {
      var v = at[k]; if (v === null || v === undefined || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'css') Object.keys(v).forEach(function (p) { n.style.setProperty(p, v[p]); });
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : String(v));
    });
    (Array.isArray(kids) ? kids : [kids]).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function star(cls) {
    return el('svg', { viewBox: '0 0 24 24', 'class': cls || null, 'aria-hidden': 'true' }, el('path', { d: 'M12 2l2.9 6.6 7.1.7-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.300l7.1-.7z', fill: '#ffe11a', stroke: '#101816', 'stroke-width': '1.6', 'stroke-linejoin': 'round' }));
  }

  /* ---------------------------------------------------------------- pure parts (tested in Node) */
  /* new scroll offset along one axis that keeps the image point under position c of the view in place when the scale goes
     from s0 to s1 (size: image size in pixels; view: visible size; a smaller image is centred, so its offset is not scrollable) */
  function zoomScroll(scroll, c, s0, s1, size, view) {
    var off0 = Math.max(0, (view - size * s0) / 2), off1 = Math.max(0, (view - size * s1) / 2);
    var u = (scroll + c - off0) / s0;
    return Math.min(Math.max(0, size * s1 - view), Math.max(0, u * s1 + off1 - c));
  }
  function goodTown(t) { return !!t && typeof t.name === 'string' && num(t.lat) && num(t.lon); }
  function goodOverlay(v) {
    return !!v && v.schema === 'rapidls-web-overlay/1' && Array.isArray(v.bounds) && v.bounds.length === 4 && v.bounds.every(num) && v.bounds[2] > v.bounds[0] && v.bounds[3] > v.bounds[1] &&
      Array.isArray(v.size) && v.size.length === 2 && v.size.every(function (x) { return num(x) && x > 0; }) && Array.isArray(v.contours) && v.contours.every(function (c) { return !!c && typeof c === 'object'; }) && Array.isArray(v.towns) && v.towns.every(goodTown);
  }
  function place(b, lon, lat) { return [100 * (lon - b[0]) / (b[2] - b[0]), 100 * (b[3] - lat) / (b[3] - b[1])]; }   // in % of the picture
  function inside(b, lon, lat) { return num(lon) && num(lat) && lon > b[0] && lon < b[2] && lat > b[1] && lat < b[3]; }
  function scaleRound(km) { return [1, 2, 5, 10, 20, 50, 100, 200, 500].filter(function (v) { return v <= km * 0.26; }).pop() || 1; }
  function scaleKm(b) {               // a round length of at most about a quarter of the picture, and its share of the width
    var km = (b[2] - b[0]) * 111.32 * Math.cos((b[1] + b[3]) / 2 * Math.PI / 180);
    var s = scaleRound(km);
    return { km: s, share: 100 * s / km };
  }
  function project(w, lon, lat) {     // Equal Earth; the numbers of the projection come with the outline file; in % of the picture
    var d = lon - w.lon0; while (d < -180) d += 360; while (d > 180) d -= 360;
    var t = Math.asin(Math.sqrt(3) / 2 * Math.sin(lat * Math.PI / 180)), l = d * Math.PI / 180, a = [1.340264, -0.081106, 0.000893, 0.003796];
    var x = 2 * Math.sqrt(3) * l * Math.cos(t) / (3 * (9 * a[3] * Math.pow(t, 8) + 7 * a[2] * Math.pow(t, 6) + 3 * a[1] * t * t + a[0]));
    var y = a[3] * Math.pow(t, 9) + a[2] * Math.pow(t, 7) + a[1] * t * t * t + a[0] * t;
    return [100 * (x + w.xm) * w.k / w.w, 100 * (w.y1 - y) * w.k / w.h];
  }
  var RAIN = { limits: [25, 50, 100, 200, 300, 500], colours: ['#f7fbff', '#dbeafe', '#bfdbfe', '#7db3f0', '#3b82d6', '#1e53a8', '#0b2a63'],
    labels: ['below 25', '25 to 50', '50 to 100', '100 to 200', '200 to 300', '300 to 500', '500 or more'] };
  function rainClass(mm) { var i = 0; if (!num(mm)) return -1; while (i < RAIN.limits.length && mm >= RAIN.limits[i]) i++; return i; }
  function goodRain(j) {
    return !!j && j.schema === 'rapidls-web-rain/1' && Array.isArray(j.frame) && j.frame.length === 4 && j.frame.every(num) && Array.isArray(j.area) && j.area.length === 4 && j.area.every(num) &&
      Array.isArray(j.mm) && j.mm.length > 0 && j.mm.every(function (r) { return Array.isArray(r) && r.length === j.mm[0].length; }) && typeof j.coast === 'string' && Array.isArray(j.towns) && j.towns.every(goodTown);
  }

  /* ---------------------------------------------------------------- names on a map: only where they do not cover each other */
  function fitter(box) {
    var R = box.getBoundingClientRect(), taken = [];
    return function (n, always, at) {  // true: the name has a free place, and so has the square of its town (at)
      var r = n.getBoundingClientRect(), a = at ? at.getBoundingClientRect() : null;
      if (a) r = { left: Math.min(r.left, a.left - 5), right: Math.max(r.right, a.left + 5), top: Math.min(r.top, a.top - 5), bottom: Math.max(r.bottom, a.top + 5) };
      var q = { l: r.left - 3, r: r.right + 3, t: r.top - 2, b: r.bottom + 2 };
      if (!always && (q.l < R.left || q.r > R.right || q.t < R.top || q.b > R.bottom || taken.some(function (z) { return q.l < z.r && q.r > z.l && q.t < z.b && q.b > z.t; }))) return false;
      taken.push(q); return true;
    };
  }
  function putTowns(lay, b, towns, free, only) {
    towns.filter(function (t) { return !only || only(t); }).slice().sort(function (p, q) { return (q.must === true) - (p.must === true) || (q.in_area === true) - (p.in_area === true) || (q.pop || 0) - (p.pop || 0) || String(p.name).localeCompare(String(q.name)); }).forEach(function (t) {
      if (!inside(b, t.lon, t.lat)) return;
      var p = place(b, t.lon, t.lat), n = el('div', { 'class': 'town' + (t.in_area === false ? ' far' : ''), css: { left: p[0] + '%', top: p[1] + '%' } }, el('span', { text: String(t.name).slice(0, 60) }));
      lay.appendChild(n);
      if (free(n.firstChild, false, n)) return;
      n.className += ' left';
      if (!free(n.firstChild, false, n)) lay.removeChild(n);
    });
  }
  function scaleBar(b) { var s = scaleKm(b); return el('div', { 'class': 'scale', 'aria-hidden': 'true', css: { width: s.share + '%' } }, [s.km + ' km', el('i')]); }

  /* ---------------------------------------------------------------- one map: {box, W, H, ready, layout}
     o: overlay, pics {after, baseline, change}, key (after | baseline | change | compare), alt, epi {lon, lat}, tag, bad (the tag in red), marks [{lon, lat}]: the listed villages, refs [name]: the towns that this list names */
  function stage(o) {
    var v = o.overlay, b = v.bounds, W = v.size[0], H = v.size[1], cmp = o.key === 'compare', waits = [], marks = o.marks || [], refs = o.refs || [];
    var box = el('div', { 'class': 'map waiting', css: { 'aspect-ratio': W + ' / ' + H } }), wait = el('div', { 'class': 'wait', role: 'status', text: 'Loading the map…' });
    function pic(k, alt) {
      var im = el('img', { alt: alt, draggable: 'false', decoding: 'sync' });
      waits.push(new Promise(function (ok, bad) { im.addEventListener('load', ok); im.addEventListener('error', function () { bad(new Error('picture')); }); }));
      im.src = o.pics[k]; return im;
    }
    box.appendChild(pic(cmp ? 'after' : o.key, o.alt)); box.appendChild(wait);
    var slow = setTimeout(function () { wait.textContent = 'Still loading the map. On a slow connection this takes a while.'; }, 8000);
    if (cmp) { box.style.setProperty('--p', '50%'); box.appendChild(el('div', { 'class': 'over-img' }, pic('baseline', ''))); }
    box.appendChild(el('svg', { viewBox: '0 0 1000 1000', preserveAspectRatio: 'none', 'class': 'lines', 'aria-hidden': 'true' },
      v.contours.filter(function (c) { return typeof c.d === 'string' && /^[MLZ0-9 .,-]*$/i.test(c.d); }).map(function (c) { return el('path', { d: c.d, 'class': 'm' + Math.min(9, Math.max(5, Math.round(c.mmi))) }); })));
    if (o.key === 'baseline') box.removeChild(box.querySelector('.lines'));
    var lay = el('div', { 'class': 'names', 'aria-hidden': 'true' }); box.appendChild(lay);
    var bar = scaleBar(b); box.appendChild(bar);
    if (o.tag) box.appendChild(el('span', { 'class': 'tag demo-tag' + (o.bad ? ' bad' : ''), text: o.tag }));
    if (cmp) {
      box.appendChild(el('span', { 'class': 'tag l', text: 'Weak shaking' })); box.appendChild(el('span', { 'class': 'tag r', text: 'This earthquake' }));
      var range = el('input', { type: 'range', min: 0, max: 100, value: 50, 'aria-label': 'Move the line. Left of it: weak shaking everywhere. Right of it: this earthquake.' });
      range.addEventListener('input', function () { box.style.setProperty('--p', range.value + '%'); });
      box.appendChild(range); box.appendChild(el('div', { 'class': 'divider', 'aria-hidden': 'true' }));
    }
    function layout() {
      if (!box.isConnected || !box.clientWidth) return;
      clear(lay); var free = fitter(box);
      [].forEach.call(box.querySelectorAll('.scale, .tag'), function (n) { free(n, true); });
      if (o.epi && inside(b, o.epi.lon, o.epi.lat)) { var p = place(b, o.epi.lon, o.epi.lat), ep = el('div', { 'class': 'epi', css: { left: p[0] + '%', top: p[1] + '%' } }, star()); lay.appendChild(ep); free(ep, true); }
      var named = function (t) { return refs.indexOf(t.name) >= 0; }; putTowns(lay, b, v.towns, free, named);       // the towns that the list names
      marks.forEach(function (m, i) {       // the numbers of the list below the map
        if (!inside(b, m.lon, m.lat)) return;
        var p = place(b, m.lon, m.lat), n = el('div', { 'class': 'village', css: { left: p[0] + '%', top: p[1] + '%' }, text: String(i + 1) }); lay.appendChild(n); if (!free(n)) lay.removeChild(n);
      });
      putTowns(lay, b, v.towns, free, function (t) { return !named(t); });
      if (o.key === 'baseline') return;      // the same weak shaking everywhere: no levels
      var said = {};                         // at most two labels for one shaking level
      v.contours.slice().sort(function (x, y) { return y.len - x.len; }).forEach(function (c) {
        if ((said[c.mmi] || 0) >= 2) return;
        (Array.isArray(c.at) ? c.at : []).some(function (a) {
          if (!Array.isArray(a)) return false;
          var n = el('div', { 'class': 'mmi', css: { left: 100 * a[0] + '%', top: 100 * a[1] + '%' }, text: 'level ' + c.mmi }); lay.appendChild(n);
          if (free(n)) { said[c.mmi] = (said[c.mmi] || 0) + 1; return true; } lay.removeChild(n); return false;
        });
      });
    }
    var ready = Promise.all(waits).then(function () { clearTimeout(slow); seen(box, wait); layout(); }, function (e) { clearTimeout(slow); wait.textContent = 'The map picture could not be loaded.'; throw e; });
    follow(box, layout);
    var near = v.towns.filter(function (t) { return t.in_area === true && inside(b, t.lon, t.lat); }), e = o.epi && num(o.epi.lon) && num(o.epi.lat) ? o.epi : null;      // where the large map opens: the first village of the list, else the shaken town next to the centre
    if (e) near.sort(function (p, q) { return Math.hypot(p.lon - e.lon, p.lat - e.lat) - Math.hypot(q.lon - e.lon, q.lat - e.lat); });
    return { box: box, W: W, H: H, b: b, ready: ready, layout: layout, setMarks: function (l, r) { marks = l || []; refs = r || []; layout(); }, get focus() { var at = marks[0] || near[0]; return at && inside(b, at.lon, at.lat) ? place(b, at.lon, at.lat) : false; } };
  }
  function seen(box, wait) { box.className = box.className.replace(' waiting', ''); if (wait.parentNode) box.removeChild(wait); }      // names, lines, star and scale stand only on a picture that is there
  function follow(box, layout) {       // names are placed again when the map gets another width
    if (typeof ResizeObserver !== 'function') return;
    var w = 0, t = null;
    new ResizeObserver(function () { if (box.clientWidth === w) return; w = box.clientWidth; if (t) clearTimeout(t); t = setTimeout(layout, 60); }).observe(box);
  }
  function plain(url, alt) {           // a finished picture as one piece, for the large view
    var im = el('img', { alt: alt, draggable: 'false', decoding: 'async' }), m = { box: el('div', { 'class': 'map plainpic' }, im), W: 0, H: 0, layout: function () {}, focus: null };
    m.ready = new Promise(function (ok, bad) { im.addEventListener('load', function () { m.W = im.naturalWidth; m.H = im.naturalHeight; ok(); }); im.addEventListener('error', function () { bad(new Error('picture')); }); });
    im.src = url; return m;
  }

  /* land map of a storm: the picture with town names, the same shape as stage() */
  function landMap(j, url, alt, large) {      // large: at once (a picture that waits for its turn never comes in a window that is hidden until it is there)
    var L = j.land, box = el('div', { 'class': 'map waiting', css: { 'aspect-ratio': L.size.join(' / ') } }), wait = el('div', { 'class': 'wait', role: 'status', text: 'Loading the map…' });
    var im = el('img', large ? { alt: alt, draggable: 'false', decoding: 'sync' } : { alt: alt, draggable: 'false', decoding: 'sync', loading: 'lazy' }), lay = el('div', { 'class': 'names', 'aria-hidden': 'true' });
    [im, wait, lay, scaleBar(L.bounds)].forEach(function (n) { box.appendChild(n); });
    function layout() { if (!box.isConnected || !box.clientWidth) return; clear(lay); var free = fitter(box); free(box.querySelector('.scale'), true); putTowns(lay, L.bounds, L.towns, free); }
    var ready = new Promise(function (ok, bad) { im.addEventListener('load', function () { clearTimeout(slow); seen(box, wait); layout(); ok(); }); im.addEventListener('error', function () { clearTimeout(slow); wait.textContent = 'This picture could not be loaded.'; bad(new Error('picture')); }); });
    var slow = setTimeout(late, 8000);
    function late() {      // the small map is asked for only when the reader comes near: before that it is not the connection that is slow
      var r = box.getBoundingClientRect(), h = window.innerHeight || 0;
      if (!large && (r.top > h || r.bottom < 0)) { slow = setTimeout(late, 8000); return; }
      wait.textContent = 'Still loading the map. On a slow connection this takes a while.';
    }
    im.src = url; follow(box, layout);
    return { box: box, W: L.size[0], H: L.size[1], b: L.bounds, ready: ready, layout: layout, focus: null };
  }
  /* rain map of a storm, drawn from the numbers; say(text) gets the amount of the square under the finger or the mouse */
  function rainMap(j, alt, say) {
    var b = j.frame, R = j.mm.length, C = j.mm[0].length, ratio = (b[2] - b[0]) * Math.cos((b[1] + b[3]) / 2 * Math.PI / 180) / (b[3] - b[1]), W = Math.round(1000 * ratio);
    var X = function (lon) { return 1000 * (lon - b[0]) / (b[2] - b[0]); }, Y = function (lat) { return 1000 * (b[3] - lat) / (b[3] - b[1]); };
    var cells = []; j.mm.forEach(function (r, i) { r.forEach(function (v, k) { var c = rainClass(v); cells.push(el('rect', { x: (1000 * k / C).toFixed(2), y: (1000 * i / R).toFixed(2), width: (1000 / C + 0.6).toFixed(2), height: (1000 / R + 0.6).toFixed(2), fill: c < 0 ? '#9ca3af' : RAIN.colours[c] })); }); });
    var pick = el('rect', { 'class': 'pick', x: -10, y: -10, width: 0, height: 0 });      // the square whose amount is written
    var A = j.area, box = el('div', { 'class': 'map rainmap', role: 'img', 'aria-label': alt, css: { 'aspect-ratio': W + ' / 1000' } }), lay = el('div', { 'class': 'names', 'aria-hidden': 'true' });
    box.appendChild(el('svg', { viewBox: '0 0 1000 1000', preserveAspectRatio: 'none', 'class': 'rain-svg', 'aria-hidden': 'true' }, [el('g', { 'shape-rendering': 'crispEdges' }, cells),
      el('path', { 'class': 'coast', d: /^[ML0-9 .,-]*$/i.test(j.coast) ? j.coast : '' }), el('rect', { 'class': 'area', x: X(A[0]), y: Y(A[3]), width: X(A[2]) - X(A[0]), height: Y(A[1]) - Y(A[3]) }), pick]));
    box.appendChild(lay); box.appendChild(scaleBar(b));
    function layout() { if (!box.isConnected || !box.clientWidth) return; clear(lay); var free = fitter(box); free(box.querySelector('.scale'), true); putTowns(lay, b, j.towns, free); }
    function at(e) {
      var r = box.getBoundingClientRect(), i = Math.floor((e.clientY - r.top) / r.height * R), k = Math.floor((e.clientX - r.left) / r.width * C), v = j.mm[i] && j.mm[i][k];
      pick.setAttribute('x', v === undefined ? -10 : 1000 * k / C); pick.setAttribute('y', v === undefined ? -10 : 1000 * i / R); pick.setAttribute('width', v === undefined ? 0 : 1000 / C); pick.setAttribute('height', v === undefined ? 0 : 1000 / R);
      say(v === undefined ? '' : v === null ? 'This square: no value.' : 'This square: ' + (v < 25 ? 'less than 25 mm, or the satellite did not see it' : 'about ' + Math.round(v) + ' mm by satellite') + '.');
    }
    if (say) { box.addEventListener('pointermove', at); box.addEventListener('pointerdown', at); box.addEventListener('pointerleave', function (e) {
      var r = box.getBoundingClientRect(); if (e.pointerType !== 'mouse' || e.buttons || (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)) return;      // a click in the large map: the mouse is still there
      ['width', 'height'].forEach(function (k) { pick.setAttribute(k, 0); }); say(''); }); }
    follow(box, layout);
    return { box: box, W: W, H: 1000, b: b, ready: Promise.resolve().then(layout), layout: layout, focus: null };
  }

  /* ---------------------------------------------------------------- large map: drag, pinch, wheel, keys (the logic of 9 Dec 2026)
     o: title, make() -> {box, W, H, ready, layout, b}, legend: node; state: words above the map when it must not be used (bad) or is less certain; note: the caution under it; read: node with the amount of a square */
  var Z = null;
  function openZoom(o, opener) {
    if (Z) return;
    var m = o.make(), msg = el('p', { 'class': 'zoom-msg', role: 'status', text: 'Loading the large map…' }), board = el('div', { 'class': 'zoom-board', hidden: true }, m.box);
    var view = el('div', { 'class': 'zoom-view', tabindex: '0', role: 'group', 'aria-label': 'Large map. Drag or use the arrow keys to move; pinch, the + and − buttons or the + and - keys to zoom.' }, [msg, board]);
    var zb = function (text, label, cls) { return el('button', { type: 'button', 'class': 'zbtn' + (cls ? ' ' + cls : ''), 'aria-label': label, text: text }); };
    var bOut = zb('−', 'Zoom out'), bIn = zb('+', 'Zoom in'), bFit = zb('Whole map', 'Show the whole map'), bClose = zb('Close', 'Close the large map', 'zbtn-close');
    var pct = el('span', { 'class': 'zoom-pct', 'aria-hidden': 'true' }), ruler = el('div', { 'class': 'scale ruler', 'aria-hidden': 'true', hidden: true }, [el('span'), el('i')]);      // the scale stays in the corner while the map moves
    var box = el('div', { 'class': 'zoom', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'zoom-h' }, [
      el('div', { 'class': 'zoom-bar' }, [el('h2', { 'class': 'zoom-title', id: 'zoom-h', text: o.title }), el('div', { 'class': 'zoom-tools' }, [bOut, pct, bIn, bFit]), bClose, o.state ? el('p', { 'class': 'zoom-state' + (o.bad ? ' bad' : ''), role: 'note', text: o.state }) : null]),
      view, ruler, el('div', { 'class': 'zoom-foot' }, [o.legend || null, o.read || null, o.note ? el('p', { 'class': 'zoom-note', text: o.note }) : null, el('p', { 'class': 'zoom-hint', text: 'Drag to move. Pinch, or use + and −, to zoom. Tap twice for the whole map.' })])]);
    var W = 0, H = 0, s = 1, minS = 1, maxS = 4, raf = null;
    function fitScale() { return W && H ? Math.min((view.clientWidth - 1) / W, (view.clientHeight - 1) / H) : 1; }
    function names() { if (raf) return; raf = setTimeout(function () { raf = null; m.layout(); }, 90); }
    function setScale(ns, cx, cy) {
      if (!W) return;
      ns = Math.max(minS, Math.min(Math.max(maxS, minS), ns));
      if (cx === undefined) { cx = view.clientWidth / 2; cy = view.clientHeight / 2; }
      var sl = zoomScroll(view.scrollLeft, cx, s, ns, W, view.clientWidth), st = zoomScroll(view.scrollTop, cy, s, ns, H, view.clientHeight);
      s = ns;
      board.style.setProperty('width', Math.round(W * s) + 'px'); board.style.setProperty('height', Math.round(H * s) + 'px');
      view.scrollLeft = sl; view.scrollTop = st;
      pct.textContent = Math.round(s / minS * 100) + ' %';
      if (m.b) { var km = (m.b[2] - m.b[0]) * 111.32 * Math.cos((m.b[1] + m.b[3]) / 2 * Math.PI / 180) / (W * s), len = scaleRound(km * Math.min(view.clientWidth, W * s)); ruler.hidden = false; ruler.firstChild.textContent = len + ' km'; ruler.style.setProperty('width', len / km + 'px'); }
      bOut.disabled = s <= minS + 1e-3; bIn.disabled = s >= Math.max(maxS, minS) - 1e-3;
      names();
    }
    function toggle(cx, cy) { setScale(s < Math.max(1, 1.5 * minS) - 0.001 ? Math.max(1, 2 * minS) : minS, cx, cy); }
    m.ready.then(function () {
      if (!Z || Z.box !== box) return;
      W = m.W; H = m.H; if (msg.parentNode) msg.parentNode.removeChild(msg);
      board.hidden = false; minS = fitScale(); s = minS;      // the whole map first; on a phone, where that is no larger than before, twice as large around a town
      setScale(minS);
      if (view.clientWidth < 700 && m.focus !== false) { setScale(2 * minS); var f = m.focus || [50, 50]; view.scrollLeft = W * s * f[0] / 100 - view.clientWidth / 2; view.scrollTop = H * s * f[1] / 100 - view.clientHeight / 2; }
    }, function () { msg.textContent = 'The large map could not be loaded. Close it and try again.'; });
    bIn.addEventListener('click', function () { setScale(s * 1.5); });
    bOut.addEventListener('click', function () { setScale(s / 1.5); });
    bFit.addEventListener('click', function () { setScale(minS); });
    bClose.addEventListener('click', function () { closeZoom(false); });

    // touch and mouse: one pointer moves the map, two pointers pinch; a short tap twice switches whole map / larger
    var pts = {}, pinch = null, moved = 0, tapT = 0, tapX = 0, tapY = 0;
    function rel(x, y) { var r = view.getBoundingClientRect(); return [x - r.left - view.clientLeft, y - r.top - view.clientTop]; }
    function startPinch() {
      var k = Object.keys(pts); if (k.length !== 2) { pinch = null; return; }
      var a = pts[k[0]], b = pts[k[1]], c = rel((a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), s: s, mx: c[0], my: c[1] };
    }
    view.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (view.setPointerCapture) { try { view.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pts).length === 1) moved = 0;
      startPinch(); view.classList.add('dragging');
    });
    view.addEventListener('pointermove', function (e) {
      var p = pts[e.pointerId]; if (!p) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (pinch) {
        var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]], c = rel((a.x + b.x) / 2, (a.y + b.y) / 2);
        view.scrollLeft -= c[0] - pinch.mx; view.scrollTop -= c[1] - pinch.my; pinch.mx = c[0]; pinch.my = c[1];
        setScale(pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, c[0], c[1]);
      } else if (Object.keys(pts).length === 1) { view.scrollLeft -= dx; view.scrollTop -= dy; }
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId]; startPinch();
      if (Object.keys(pts).length) return;
      view.classList.remove('dragging');
      if (e.type !== 'pointerup' || moved > 12) return;
      var now = Date.now();
      if (now - tapT < 400 && Math.abs(e.clientX - tapX) < 30 && Math.abs(e.clientY - tapY) < 30) { var c = rel(e.clientX, e.clientY); toggle(c[0], c[1]); tapT = 0; }
      else { tapT = now; tapX = e.clientX; tapY = e.clientY; }
    }
    view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
    view.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;                        // a plain wheel scrolls; Ctrl + wheel (and a touchpad pinch) zooms
      e.preventDefault(); var c = rel(e.clientX, e.clientY); setScale(s * Math.pow(1.0018, -e.deltaY), c[0], c[1]);
    }, { passive: false });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); closeZoom(false); return; }
      if (e.key === 'Tab') {                          // keep the focus inside the viewer
        var f = [bOut, bIn, bFit, bClose, view].filter(function (x) { return !x.disabled; }), i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
        return;
      }
      if (e.target && e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); setScale(s * 1.5); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); setScale(s / 1.5); }
      else if (e.key === '0') { e.preventDefault(); setScale(minS); }
      else if (e.key === '1') { e.preventDefault(); setScale(1); }
    });
    function onResize() { if (!W) return; minS = fitScale(); setScale(Math.max(s, minS)); }
    window.addEventListener('resize', onResize);

    Z = { box: box, opener: opener, onResize: onResize, pushed: false, y: window.pageYOffset || 0 };
    document.body.appendChild(box); document.documentElement.classList.add('zoom-lock');
    own(true); try { history.pushState({ rlsZoom: 1 }, '', location.href); Z.pushed = true; } catch (x) { /* the Back button then leaves the page */ }
    bClose.focus();
  }
  /* going back in the history, the browser would scroll to the part named in the address (#rain) and take the focus there: while the large map is open the page keeps its place itself */
  function own(yes) { try { history.scrollRestoration = yes ? 'manual' : 'auto'; } catch (x) { /* an old browser */ } }
  function closeZoom(fromHistory) {
    if (!Z) return;
    var z = Z; Z = null;
    window.removeEventListener('resize', z.onResize);
    if (z.box.parentNode) z.box.parentNode.removeChild(z.box);
    document.documentElement.classList.remove('zoom-lock');
    if (!fromHistory && z.pushed && history.state && history.state.rlsZoom) history.back();
    var f = z.opener && z.opener.isConnected ? z.opener : document.getElementById('main');
    function back() { if (Z) return; if (f) try { f.focus({ preventScroll: true }); } catch (x) { f.focus(); } window.scrollTo(0, z.y); }
    back(); setTimeout(function () { if (!Z) own(false); }, 500);      // the step back in the history comes a moment later
  }

  /* ---------------------------------------------------------------- world overview: outline once, then one layer of pins per part */
  var outline = null, layers = {};
  function world(box) {
    if (!outline) outline = fetch('assets/world.json', { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    return outline.then(function (w) {
      if (!box.querySelector('svg')) box.insertBefore(el('svg', { viewBox: '0 0 ' + w.w + ' ' + w.h, 'aria-hidden': 'true' }, [el('path', { d: w.sphere, 'class': 'w-sea' }), el('path', { d: w.grid, 'class': 'w-grid' }), el('path', { d: w.land, 'class': 'w-land' })]), box.firstChild);
      return w;
    });
  }
  /* items: {lon, lat, cls, d, href, title, label, small, rank}; a pin is a shortcut for the mouse, the list below has the same links */
  function pins(box, layer, items) {
    layers[layer] = items;
    return world(box).then(function (w) {
      [].forEach.call(box.querySelectorAll('.pin, .pin-label'), function (n) { box.removeChild(n); });
      var all = []; Object.keys(layers).forEach(function (k) { all = all.concat(layers[k]); });
      all = all.filter(function (o) { return num(o.lon) && num(o.lat); });
      all.slice().sort(function (a, c) { return (a.rank || 0) - (c.rank || 0); }).forEach(function (o) {
        var p = project(w, o.lon, o.lat); o._p = p;
        box.appendChild(el('a', { href: o.href, 'class': 'pin ' + o.cls, tabindex: '-1', 'aria-hidden': 'true', title: o.title, css: { left: p[0] + '%', top: p[1] + '%', '--d': o.d + 'px' } }, el('i')));
      });
      var free = fitter(box); [].forEach.call(box.querySelectorAll('.pin.maps i, .pin.rain i'), function (n) { free(n, true); });      // no name on top of another point
      all.filter(function (o) { return o.label; }).sort(function (a, c) { return (c.rank || 0) - (a.rank || 0); }).forEach(function (o) {
        var n = el('span', { 'class': 'pin-label', 'aria-hidden': 'true', css: { left: o._p[0] + '%', top: o._p[1] + '%' } }, [o.label, o.small ? el('small', { text: o.small }) : null]); box.appendChild(n);
        var ok = (o._p[0] > 72 ? ['l', 'r', 'u', 'd'] : ['r', 'l', 'u', 'd']).some(function (side) { n.className = 'pin-label ' + side; return free(n); });
        if (!ok) box.removeChild(n);
      });
    });
  }

  var API = { zoomScroll: zoomScroll, goodOverlay: goodOverlay, goodRain: goodRain, place: place, inside: inside, scaleKm: scaleKm, project: project, rainClass: rainClass, RAIN: RAIN, el: el, star: star,
    stage: stage, plain: plain, landMap: landMap, rainMap: rainMap, openZoom: openZoom, closeZoom: closeZoom, zoomOpen: function () { return !!Z; }, pins: pins };
  if (typeof module === 'object' && module && module.exports) module.exports = API;
  if (typeof window !== 'undefined') window.RLSMaps = API;
})();
