/* RapidLS page: the heavy-rain part (v24, clearer page). Separate from app.js: if this file or its data fail, the earthquake part is
 * not touched. Reads data/rain/rain.json (schema rapidls-rain/2) and the pictures it names, relative URLs only. No external resources;
 * every text from the data is inserted as text, never as HTML. The sentences about the data are those of the page before (v18 to v22),
 * word for word; tests/kept.js compares them. New: the land map and the rain map are drawn by maps.js with a legend in words, from files
 * of their own (list: data/web/index.json), only if they were made from the published pictures (same SHA-256); else the finished pictures are shown. */
(function () {
  'use strict';
  var BASE = 'data/rain/', WEB = 'data/web/', WEB_MS = 5000, REFRESH_MS = 15 * 60000, LIST = 12, DAY = 86400000;
  var S = { data: null, web: null, err: null, shown: null, all: false, token: 0 };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var M = typeof window !== 'undefined' ? window.RLSMaps : null;

  function num(v) { return typeof v === 'number' && isFinite(v); }
  function txt(v, n) { var s = v === null || v === undefined ? '' : String(v); return s.length > n ? s.slice(0, n) + '…' : s; }
  function dayMs(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; }
  function fmtDay(s) { var t = dayMs(s); if (t === null) return 'unknown'; var d = new Date(t); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
  function fmtDays(a, b) { return a === b ? fmtDay(a) : fmtDay(a) + ' to ' + fmtDay(b); }
  function safe(p) { return typeof p === 'string' && /^maps\/[A-Za-z0-9_.-]{1,60}\/[A-Za-z0-9_-]{1,40}\.png$/.test(p) && p.indexOf('..') === -1 ? BASE + p : null; }
  function idOK(s) { return typeof s === 'string' && /^[A-Za-z0-9_.-]{1,60}$/.test(s); }
  function placeOf(e) {
    var p = txt(e.place, 120), c = null;
    try { if (/^[A-Z]{2}$/.test(e.country)) c = new Intl.DisplayNames(['en'], { type: 'region' }).of(e.country); } catch (x) { c = null; }
    return c && c !== e.country ? p.replace(/( \(|$)/, ', ' + c + '$1') : p;
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function freshness(d, now) {
    var n = dayMs(d && d.newest_rain_day), lim = d && num(d.stale_after_days) ? d.stale_after_days : 5;
    if (n === null) return { level: 'none', dot: 'err', text: 'No rain data have been read yet.' };
    var age = Math.floor((now - n) / DAY), old = age > lim;
    return { level: old ? 'stale' : 'ok', dot: old || d.state !== 'ok' || noAnswer(d, now) ? 'stale' : 'ok', age: age,
      text: 'Newest day of rain data: ' + fmtDay(d.newest_rain_day) + ' (' + (age <= 0 ? 'today' : age === 1 ? 'yesterday' : age + ' days ago') + '). ' +
        (old ? 'This part is out of date: storms since then are missing.' : 'The satellite data arrive 2 to 3 days late.') };
  }
  function gaps(d) {                            // days between the first and the last checked day that could not be checked, as ranges
    var g = (Array.isArray(d.not_checked_days) ? d.not_checked_days : []).filter(function (x) { return dayMs(x) !== null; }).sort(), r = [], s = [];
    g.forEach(function (x) { var l = r[r.length - 1]; if (l && dayMs(x) - dayMs(l[1]) === DAY) l[1] = x; else r.push([x, x]); });
    if (r.length) s.push('The list is incomplete: the 3-day rain of these days could not be checked: ' + r.map(function (q) { return fmtDays(q[0], q[1]); }).join(', ') + '.');
    if (num(d.cells_without_value) && d.cells_without_value >= 0.005) s.push('On at least one day the satellite gave no value for ' + (100 * d.cells_without_value).toFixed(1) + '% of the hilly land.');
    return s.length ? s.join(' ') : null;
  }
  function span(d) {                            // the days this list really covers
    return d && dayMs(d.checked_from) !== null && dayMs(d.checked_to) !== null ? fmtDays(d.checked_from, d.checked_to) : null;
  }
  function others(d) {                           // storms that are counted, not listed
    var o = d && d.satellite_only, a = o && num(o.not_confirmed) ? o.not_confirmed : 0, b = o && num(o.being_checked) ? o.being_checked : 0, s = [];
    if (a) s.push((a === 1 ? 'One more storm was' : a + ' more storms were') + ' seen by the satellite only and ' + (a === 1 ? 'is' : 'are') + ' not listed.');
    if (b) s.push((b === 1 ? 'One storm is' : b + ' storms are') + ' still being checked with the weather model.');
    if (o && num(o.no_answer) && o.no_answer) s.push((o.no_answer === 1 ? 'One storm' : o.no_answer + ' storms') + ' could not be checked with the weather model and ' + (o.no_answer === 1 ? 'is' : 'are') + ' not listed.');
    return s.length ? s.join(' ') : null;
  }
  function noAnswer(d, now) {                    // for how many days has the weather model been silent?
    var o = d && d.satellite_only, t = o && dayMs(o.waiting_since); if (!o || t === null || t === undefined) return null; var n = Math.floor((now - t) / DAY);
    return n >= 3 ? 'The weather model has given no answer for ' + n + ' days. New storms may be missing from the list.' : null;
  }
  function snow(e) {
    if (e.snow_share === null) return 'share of snow not known';
    if (!num(e.snow_share) || e.snow_share < 0.05) return null;
    return 'about ' + Math.round(100 * e.snow_share) + '% of the water fell as snow, by the weather model (mean over about 80 km)';
  }
  function title(e) { return e.snow_share === null || (num(e.snow_share) && e.snow_share >= 0.05) ? 'Heavy rain or snow ' : 'Heavy rain '; }
  function snowNote(e) {
    return num(e.snow_share) && e.snow_share >= 0.3 ? 'Much of this storm was snow by the weather model, as a mean over about 80 km. In the valleys it can still have been rain. Snow does not wet the ground until it melts.' : null;
  }
  function modelPlace(e) {                       // the model said yes for another part or day of the storm than the strongest one by satellite
    var m = e.model_place; if (!m || !num(m.km) || dayMs(m.day) === null) return null;
    return 'The value of the weather model is for ' + (m.km ? 'a place about ' + Math.round(m.km) + ' km away from the strongest part by satellite' : 'the same place on another day') + ' (' + fmtDay(m.day) + '). The model has not confirmed the strongest part.';
  }
  function outside(e) {                          // parts of the storm that the maps do not show
    var a = num(e.strongest_outside_km) ? Math.round(e.strongest_outside_km) : null, b = num(e.largest_outside_km) ? Math.round(e.largest_outside_km) : null, s = [];
    if (a !== null) s.push('The most unusual part of this storm by satellite lies outside the mapped area, about ' + a + ' km from its middle.');
    if (b !== null) s.push('The largest amount given above ' + (a !== null ? 'also ' : '') + 'lies outside the mapped area, about ' + b + ' km from its middle.');
    return s.length ? s.join(' ') : null;
  }
  /* 29 Dec 2026 (v21 review): entries that measurements have shown to be wrong. Bovec and Vogel: satellite 22 and 23 mm (17 to 20 Dec); 406 and 470 mm measured (ARSO, reported by 24ur.com on 21 Dec 2026) */
  var CHECKED = { '20261219_N46.2_E013.5': { head: 'The satellite missed most of the rain or snow in part of this area. ',
    text: 'At Bovec, in the mountains of Slovenia, the rain map shows less than 25 mm. The Slovenian weather service measured 406 mm there, and 470 mm at Vogel nearby, from the evening of 17 December to the end of 20 December',
    url: 'https://www.24ur.com/novice/slovenija/do-tri-metre-snega-razkrita-cerkev-drevo-na-avtomobilu-nasteli-70-dogodkov.html', link: 'news report, in Slovenian' } };
  function checkedNote(e) { return e && Object.prototype.hasOwnProperty.call(CHECKED, e.id) ? CHECKED[e.id] : null; }
  function compared(e) {               // the weather model first; the satellite only with its caution
    var a = num(e.model_times_usual) ? 'By the weather model, ' + e.model_times_usual.toFixed(1) + ' times the largest 3-day amount of an average year there.' : '', b = num(e.times_usual) ? 'The satellite says ' + e.times_usual.toFixed(1) + ' times, but it is often far too high.' : '';
    return a || b ? [a, b].filter(Boolean).join(' ') : null;
  }
  function badge(e) {
    if (e.status === 'mapped') return ['Maps ready', 'st-ready'];
    if (e.status === 'waiting') return ['Maps to follow', 'st-processing'];
    return ['No map', 'st-no_map'];
  }
  function testText(t) {
    if (!t || !num(t.known) || !num(t.confirmed) || t.known <= 0) return null;
    if (t.kind === 'gauges') return 'We tested nearly the same rule once, on 12 months of past data between 20 and 55 degrees north, against rain gauges. ' + t.with_gauges + ' storms seen by the satellite had enough gauges nearby. ' + t.known + ' of them were also shown by the weather model: at ' + (t.confirmed === t.known ? 'all ' + t.known : t.confirmed) +
      ' at least one gauge had an unusually large amount too. Of the ' + t.alone + ' others this was so for ' + t.alone_confirmed + '. This is little evidence: the ' + t.known + ' storms belong to only ' + t.spells + ' spells of bad weather' + (t.in_usa === t.known ? ', all in the United States between December and March' : '') +
      (num(t.mostly_snow) && t.mostly_snow ? '. By the weather model ' + t.mostly_snow + ' of them ' + (t.mostly_snow === 1 ? 'was' : 'were') + ' mostly snow' + (t.snow_not_known ? ' (for ' + t.snow_not_known + ' this is not known)' : '') + ', so for rain alone the test is too small to count' : '') + '. We know much less about other countries and seasons.';
    return 'We checked ' + t.known + ' storms of 2026 against a second source, the ERA5 weather record. It also showed unusually heavy rain for ' + t.confirmed + ' of them (' +
      Math.round(100 * t.confirmed / t.known) + ' in 100). On the same days of earlier years this was so for ' + Math.round(100 * t.chance) + ' in 100.';
  }
  function storms(d) { return (d && Array.isArray(d.storms) ? d.storms : []).filter(function (e) { return e && idOK(e.id) && dayMs(e.first_day) !== null && dayMs(e.last_day) !== null; }); }
  function pick(L, want) {                       // the storm asked for, else the newest one with maps, else the newest
    var i; for (i = 0; i < L.length; i++) if (L[i].id === want) return L[i];
    for (i = 0; i < L.length; i++) if (L[i].status === 'mapped') return L[i];
    return L[0] || null;
  }
  function pics(e) {                   // {land, rain}: the two files of this storm, only if they were made from the two published pictures
    var w = S.web && Object.prototype.hasOwnProperty.call(S.web.storms, e.id) ? S.web.storms[e.id] : null, m = e.maps || {}, hex = /^[0-9a-f]{64}$/;
    if (!w || !m.terrain || !m.rain || !hex.test(w.terrain) || !hex.test(w.rain) || w.terrain !== m.terrain.sha256 || w.rain !== m.rain.sha256 || !/^[0-9]{8}_[NS][0-9.]{4}_[EW][0-9.]{5}(_[0-9]+)?_[0-9a-f]{8}$/.test(w.dir)) return null;
    return { land: WEB + 'storms/' + w.dir + '/web_terrain.webp', rain: WEB + 'storms/' + w.dir + '/web_rain.json' };
  }
  function sigOf(e) { return JSON.stringify([e, pics(e)]); }
  function placeShort(e) { return placeOf(e).replace(/\s*\([^()]*\d[^()]*\)\s*$/, ''); }      // without the coordinates
  function kind(e) { return title(e).trim().toLowerCase(); }                                    // "heavy rain" or "heavy rain or snow"
  function stormDays(e) { return Array.isArray(e.rain_days) && dayMs(e.rain_days[0]) !== null && dayMs(e.rain_days[1]) !== null ? e.rain_days : [e.first_day, e.last_day]; }
  var MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function daysWords(a, b) {           // "17 to 20 December 2026"
    var x = dayMs(a), y = dayMs(b); if (x === null || y === null) return fmtDays(a, b);
    var p = new Date(x), q = new Date(y), end = q.getUTCDate() + ' ' + MONTH[q.getUTCMonth()] + ' ' + q.getUTCFullYear(); if (x === y) return end;
    var year = p.getUTCFullYear() !== q.getUTCFullYear(), month = year || p.getUTCMonth() !== q.getUTCMonth();
    return p.getUTCDate() + (month ? ' ' + MONTH[p.getUTCMonth()] : '') + (year ? ' ' + p.getUTCFullYear() : '') + ' to ' + end;
  }
  function answer(e) {
    var d = stormDays(e);
var when = (d[0] === d[1] ? 'on ' : 'from ') + daysWords(d[0], d[1]), end = ' This is not a report of landslides and not a warning.';
    if (modelPlace(e)) return { strong: 'A satellite shows unusually ' + kind(e) + ' ' + placeShort(e) + ', ' + when + '.', text: ' The weather model shows it too, but for another place or another day.' + end };
    return { strong: 'A satellite and a weather model both show unusually ' + kind(e) + ' ' + placeShort(e) + ', ' + when + '.', text: end };
  }
  var API = { fmtDay: fmtDay, fmtDays: fmtDays, safe: safe, freshness: freshness, gaps: gaps, badge: badge, testText: testText, others: others, span: span, noAnswer: noAnswer, snow: snow, snowNote: snowNote, title: title, modelPlace: modelPlace, outside: outside, compared: compared, checkedNote: checkedNote, storms: storms, pick: pick, placeOf: placeOf,
    placeShort: placeShort, daysWords: daysWords, answer: answer };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }

  /* ---------------------------------------------------------------- page */
  function $(id) { return document.getElementById(id); }
  function el(tag, at, kids) {
    var n = document.createElement(tag); at = at || {};
    Object.keys(at).forEach(function (k) { var v = at[k]; if (v === null || v === undefined || v === false) return; if (k === 'text') n.textContent = v; else if (k === 'onclick') n.addEventListener('click', v); else if (k === 'vars') Object.keys(v).forEach(function (p) { n.style.setProperty(p, v[p]); }); else n.setAttribute(k, v === true ? '' : v); });
    (Array.isArray(kids) ? kids : [kids]).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function warn(kids) { return el('div', { 'class': 'notice notice-warn' }, el('p', null, kids)); }
  function fact(dl, a, b, c) { if (b) dl.appendChild(el('div', null, [el('dt', { text: a }), el('dd', null, [b, c ? el('span', { 'class': 'fine', text: ' ' + c }) : null])])); }
  function strip(colours, names, words) { return el('ul', { 'class': 'classes', vars: { '--n': String(colours.length) } }, colours.map(function (c, i) { return el('li', { vars: { '--c': c } }, [el('b', { text: names[i] }), words && words[i] ? el('span', { text: words[i] }) : null]); })); }

  /* a finished picture with its legend inside, as on the page before */
  function figure(e, key, large, alt) {
    var m = e.maps && e.maps[key], u = m && safe(m.path), big = e.maps && e.maps[large] && safe(e.maps[large].path); if (!u) return null;
    var img = el('img', { src: u, alt: alt + ' The legend is in the picture.', loading: 'lazy' }), a = el('a', { href: big || u, 'class': 'rain-img' }, img);
    img.addEventListener('error', function () { if (a.parentNode) a.parentNode.replaceChild(el('p', { 'class': 'muted', text: 'This picture could not be loaded.' }), a); });
    return a;
  }
  var LAND = ['#eceeed', '#f6d27a', '#e58a2c', '#c23b22', '#6e1212'], LAND_NAMES = ['lower 75 of 100', 'next 15', 'next 5', 'next 4', 'top 1 of 100'], LAND_WORDS = ['least likely, but not safe', '', '', '', 'most likely in this area'];
  function bigger(text, o) { var b = el('button', { type: 'button', 'class': 'btn big', 'aria-haspopup': 'dialog', text: text }); b.addEventListener('click', function () { M.openZoom(o, b); }); return b; }
  function maps(e, place) {
    var W = e.maps || {}, P = M && pics(e), land = P && P.land, rain = P && P.rain, box = el('div', { 'class': 'rain-pair' }), token = ++S.token;
    var altL = 'Land map, ' + place + ': where landslides are more likely because of the land itself.', altR = 'Rain map, ' + place + ': all rain and snow by satellite.';
    var slotL = el('div', { 'class': 'rain-slot' }), slotR = el('div', { 'class': 'rain-slot' }), said = el('p', { 'class': 'fine readout', 'aria-live': 'off', text: 'Point at a square, or tap it, to read its amount.' });
    var d = stormDays(e), days = daysWords(d[0], d[1]);
    var legL = el('div', { 'class': 'legend' }, [el('p', { 'class': 'lg-t', text: 'The land inside this map, in order: of 100 parts' }), strip(LAND, LAND_NAMES, LAND_WORDS)]), legR = el('div', { 'class': 'legend' }, [el('p', { 'class': 'lg-t', text: 'Rain and snow in mm, ' + days }), M ? strip(M.RAIN.colours, M.RAIN.labels) : null]);
    var figL = W.terrain ? el('figure', { 'class': 'rain-fig' }, [el('h4', { text: 'Land map' }), land && rain ? legL : null, slotL,
      el('figcaption', null, [el('p', null, [el('strong', { text: 'Where landslides are more likely because of the land itself: ' }), 'its shape, rock, plants and yearly rain. The rain of this storm is not in it.']),
        el('p', { 'class': 'fine', text: 'The colours only put the land inside this map in order. Every such map has dark red places, so dark red alone does not mean danger, and pale does not mean safe. Blue-grey: water, or no value.' }), el('p', { 'class': 'fine squares', text: 'One square of the calculation is 30 m wide.' })])]) : null;
    var figR = W.rain ? el('figure', { 'class': 'rain-fig' }, [el('h4', { text: 'Rain map' }), land && rain ? legR : null, slotR,
      el('figcaption', null, [el('p', null, [el('strong', { text: 'All rain and snow by satellite, ' + days + '. ' }), 'The red box is the area of the land map.']),
        el('p', { 'class': 'fine', text: '“Below 25 mm” can also mean that the satellite missed the rain, above all in mountains. One square is about 28 km wide.' })])]) : null;
    if (e.no_terrain_map_reason) box.appendChild(el('p', { 'class': 'muted', text: 'No land map: ' + txt(e.no_terrain_map_reason, 200) + '.' }));
    [figL, figR].forEach(function (f) { if (f) box.appendChild(f); });
    function finished() { [legL, legR].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); var a = figure(e, 'terrain', 'terrain_large', altL), b = figure(e, 'rain', 'rain', altR); if (a) clear(slotL).appendChild(a); if (b) clear(slotR).appendChild(b); }
    function finishedLand() { if (legL.parentNode) legL.parentNode.removeChild(legL); var a = figure(e, 'terrain', 'terrain_large', altL), q = figL && figL.querySelector('.squares'); if (a) clear(slotL).appendChild(a); if (q) q.textContent = 'One square of the calculation is 30 m wide.'; }
    if (!land || !rain) { finished(); return box; }
    slotL.appendChild(el('p', { 'class': 'muted', text: 'Loading the map…' })); slotR.appendChild(el('p', { 'class': 'muted', text: 'Loading the map…' }));
    Promise.race([fetch(rain, { cache: 'no-cache', credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }), new Promise(function (ok, bad) { setTimeout(function () { bad(new Error('no answer')); }, 30000); })]).then(function (j) {
      if (token !== S.token) return;
      if (!M.goodRain(j) || !j.land || !Array.isArray(j.land.bounds) || !Array.isArray(j.land.size) || !Array.isArray(j.land.towns)) throw new Error('rain numbers');
      var most = 0; j.mm.forEach(function (r) { r.forEach(function (v) { if (num(v) && v > most) most = v; }); });
      var altN = altR + ' The largest amount on this map is about ' + Math.round(most) + ' mm.', say = function (t) { said.textContent = t || 'Point at a square, or tap it, to read its amount.'; };
      var sq = figL && figL.querySelector('.squares'), n = j.land.squares, top = j.land.top_share, look = num(top) ? 'the darkest colour covers about ' + Math.round(100 * top) + ' of 100 parts of the picture, not 1, and the palest fewer than 75' : null; if (sq && Array.isArray(n) && num(n[0]) && num(n[1]) && n[1] > 1) sq.textContent = 'One square of the calculation is 30 m wide. One point of this picture stands for ' + n[0] + ' to ' + n[1] + ' squares and has the colour of the highest one, so coloured places look larger than they are' + (look ? ': ' + look : '') + '.';
      var a = M.landMap(j, land, altL), b = M.rainMap(j, altN, say); a.ready.catch(function () { if (token === S.token) finishedLand(); });
      clear(slotL).appendChild(a.box); clear(slotR).appendChild(b.box); a.layout(); b.layout();
      slotL.appendChild(bigger('Make the land map bigger', { title: 'Land map ' + place, note: 'An order of places inside this map, not a chance. Pale does not mean safe.' + (look ? ' Coloured places look larger than they are: ' + look + '.' : '') + ' The rain of this storm is not in it. This is a computer estimate, not landslides that have happened.', legend: el('div', { 'class': 'legend mini' }, strip(LAND, LAND_NAMES, LAND_WORDS)), make: function () { return M.landMap(j, land, altL, true); } }));
      var full = W.terrain_large && safe(W.terrain_large.path); if (full) slotL.appendChild(el('p', { 'class': 'fine' }, el('a', { href: full, target: '_blank', rel: 'noopener', text: 'Open the finished picture (finer, large file)' })));
      var read = el('p', { 'class': 'zoom-read', text: 'Tap a square to read its amount.' });
      slotR.appendChild(said); slotR.appendChild(bigger('Make the rain map bigger', { title: 'Rain map ' + place, note: 'Rain and snow in mm by satellite, ' + days + '. “Below 25” can also mean that the satellite missed the rain. The red box is the area of the land map.', read: read, legend: el('div', { 'class': 'legend mini' }, strip(M.RAIN.colours, M.RAIN.labels)), make: function () { return M.rainMap(j, altN, function (t) { read.textContent = t || 'Tap a square to read its amount.'; }); } }));
    }).catch(function () { if (token === S.token) finished(); });
    return box;
  }
  function card(e) {
    var box = clear($('rain-body')); if (!e) return;
    var b = badge(e), place = placeShort(e), dl = el('dl', { 'class': 'figs' }), a = answer(e);
    box.appendChild(el('div', { 'class': 'ev-head' }, [el('h3', { 'class': 'ev-title', text: cap(place) }), el('div', { 'class': 'tags' }, [el('span', { 'class': 'badge ' + b[1], text: b[0] }), e.going_on === true ? el('span', { 'class': 'badge st-processing', text: 'Still heavy on the newest day' }) : null])]));
    box.appendChild(el('p', { 'class': 'answer' }, [el('strong', { text: a.strong }), a.text]));
    var c = checkedNote(e);
    if (c) box.appendChild(warn([el('strong', { text: c.head }), c.text + ' (', el('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer', text: c.link }), ').']));
    fact(dl, 'Days', (e.maybe_earlier ? 'on or before ' : '') + daysWords(e.first_day, e.last_day), '(on ' + (e.first_day === e.last_day ? 'this day' : 'each of these days') + ' the rain of the last 3 days together was unusually heavy; the wettest day can lie before them)');
    fact(dl, 'How unusual', compared(e));
    fact(dl, 'Largest amount', num(e.max_3day_mm) ? 'up to about ' + Math.round(e.max_3day_mm) + ' mm in 3 days by satellite' : null, 'in one square about 28 km wide. This is often far too high: where we could compare, 1.1 to 3.5 times as much as the wettest rain gauge nearby.');
    fact(dl, 'Snow', snow(e)); var xy = /\(([^()]*\d[^()]*)\)\s*$/.exec(placeOf(e)); fact(dl, 'Position', xy ? xy[1] : null);
    box.appendChild(dl);
    [modelPlace(e), outside(e), snowNote(e)].forEach(function (t) { if (t) box.appendChild(warn(t)); });
    if (e.caution) box.appendChild(warn([el('strong', { text: 'Caution: ' }), 'most of this area is unlike the places the method of the land map learned from, so its order is less certain here.']));
    if (e.status === 'mapped') {
      box.appendChild(maps(e, place));
      box.appendChild(el('p', { 'class': 'fine', text: 'Look at both maps. They are not combined: in our test, adding storm rain to the method of the land map showed no gain.' + (num(e.outside_share) ? ' About ' + Math.round(100 * e.outside_share) + ' % of this land differs, in one way or more, from the land the method learned from.' : '') }));
      box.appendChild(el('p', { 'class': 'map-credit' }, ['Rain: NOAA CMORPH. Terrain © Copernicus WorldDEM-30 (DLR, Airbus DS). Coast: Natural Earth. Places: GeoNames. ', el('a', { href: '#credits', 'class': 'to-credits', text: 'Full credits' })]));
    } else box.appendChild(el('p', { text: e.status === 'waiting' ? 'The maps of this storm have not been made yet. The strongest storms come first.' : 'There are no maps for this storm: ' + (e.reason ? txt(e.reason, 200) : 'the reason was not recorded') + '.' }));
  }
  function list(L) {
    var box = clear($('rain-list')), o = others(S.data), n = S.all ? L.length : Math.min(LIST, L.length), ol = el('ol', { 'class': 'hist-list storms' });
    if (!L.length) box.appendChild(el('p', { 'class': 'muted', text: span(S.data) ? 'Both sources together found no storm on the days checked.' : 'No days have been checked yet.' }));
    if (L.length > 1) {
      box.appendChild(el('h3', { text: 'Storms, newest first' }));
      L.slice(0, n).forEach(function (e) {
        var b = badge(e), a = el('a', { href: '#rain=' + encodeURIComponent(e.id), 'class': 'hist-item' + (e.status === 'mapped' ? ' has-map' : ''), 'aria-current': e.id === S.shown ? 'true' : null }, [
          el('span', { 'class': 'hist-main' }, [el('span', { 'class': 'hist-place', text: cap(placeShort(e)) }), el('span', { 'class': 'hist-time', text: (e.maybe_earlier ? 'on or before ' : '') + daysWords(e.first_day, e.last_day) })]), el('span', { 'class': 'hist-tags' }, el('span', { 'class': 'badge ' + b[1], text: b[0] }))]);
        ol.appendChild(el('li', null, a));
      });
      box.appendChild(ol);
      if (n < L.length) box.appendChild(el('button', { type: 'button', 'class': 'btn more', text: 'Show all ' + L.length + ' storms', onclick: function () { S.all = true; list(L); } }));
    }
    if (o) box.appendChild(el('p', { 'class': 'fine', text: o }));
  }
  function wanted() { var m = /^#rain=(.+)$/.exec(location.hash), v = null; if (!m) return null; try { v = decodeURIComponent(m[1]); } catch (x) { return null; } return idOK(v) ? v : null; }
  function onWorld(L) {
    var w = $('world'); if (!M || !w) return;
    M.pins(w, 'rain', L.map(function (e) { var p = placeShort(e), c = p.indexOf(',') > 0 ? p.slice(p.lastIndexOf(',') + 1).trim() : cap(p); return { lon: e.lon, lat: e.lat, cls: 'rain', d: 11, href: '#rain=' + encodeURIComponent(e.id), title: cap(kind(e)) + ' ' + p, label: c, small: 'heavy rain', rank: 1 }; })).catch(function () { /* the list is enough */ });
  }
  function render() {
    var d = S.data, line = clear($('rain-line')), notes = clear($('rain-notes'));
    if (!d) {
      line.appendChild(el('span', { 'class': 'dot dot-err', 'aria-hidden': 'true' })); line.appendChild(document.createTextNode('The rain data could not be loaded. The earthquake part does not depend on them.'));
      clear($('rain-body')).appendChild(el('button', { type: 'button', 'class': 'btn', text: 'Try again', onclick: load })); clear($('rain-list')); $('rain-span').textContent = ''; return;
    }
    var f = freshness(d, Date.now()), g = gaps(d), L = storms(d), e;
    line.appendChild(el('span', { 'class': 'dot dot-' + f.dot, 'aria-hidden': 'true' })); line.appendChild(document.createTextNode(f.text + (d.state === 'no_connection' ? ' The rain server did not answer fully in the last run.' : '')));
    if (f.level === 'stale') notes.appendChild(warn('The heavy-rain part is out of date. Do not take a missing entry as a sign that no heavy rain fell.'));
    if (g) notes.appendChild(warn(g));
    var w = noAnswer(d, Date.now()); if (w) notes.appendChild(warn(w));
    $('rain-span').textContent = span(d) ? 'Days checked: ' + span(d) + (g ? ', with gaps' : '') + '.' : '';
    var t = testText(d.test), tt = $('rain-test'); if (tt) { tt.textContent = t || ''; tt.hidden = !t; }
    var c = $('nav-rain-count'); if (c) c.textContent = L.length ? '\u00a0(' + L.length + ')' : '';
    var want = wanted(); e = pick(L, want || S.shown);
    if (want && !L.some(function (x) { return x.id === want; })) notes.appendChild(warn('The storm in this address is not in the list any more.' + (e ? ' Another one is shown.' : '')));
    var same = e && S.shown === e.id && S.sig === sigOf(e) && $('rain-body').querySelector('.ev-head'); S.shown = e ? e.id : null; S.sig = e ? sigOf(e) : null; list(L);
    if (e) { if (!same) card(e); } else clear($('rain-body'));
    onWorld(L);
  }
  function load() {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 30000) : null;
    function get(u) { return fetch(u, { cache: 'no-cache', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
    var web = get(WEB + 'index.json').then(function (w) { S.web = w && w.schema === 'rapidls-web-pictures/1' && w.storms && typeof w.storms === 'object' ? w : null; }, function () { /* the finished pictures */ });
    return Promise.all([get(BASE + 'rain.json'), Promise.race([web, new Promise(function (r) { setTimeout(r, WEB_MS); })])])
      .then(function (x) { var j = x[0]; if (!j || j.schema !== 'rapidls-rain/2') throw new Error('schema'); S.data = j; S.err = null; }, function (x) { S.err = x; })
      .then(function () { if (t) clearTimeout(t); render(); });
  }
  function go() {
    if (!/^#rain(=|$)/.test(location.hash)) return;
    if (S.data && wanted()) { S.shown = wanted(); S.sig = null; render(); }
    $('rain').scrollIntoView(); $('rain').focus({ preventScroll: true });
  }
  function start() { if (!$('rain')) return; load().then(go); window.addEventListener('hashchange', go); setInterval(load, REFRESH_MS); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
