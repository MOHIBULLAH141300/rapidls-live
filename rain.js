/* RapidLS live dashboard: the heavy-rain part (v18, 26 Dec 2026). Separate from app.js: if this file or its data fail, the
 * earthquake part is not touched. Reads data/rain/rain.json (schema rapidls-rain/2) and the pictures it names, relative URLs
 * only. No external resources; every text from the data is inserted as text, never as HTML. */
(function () {
  'use strict';
  var BASE = 'data/rain/', REFRESH_MS = 15 * 60000, LIST = 12, DAY = 86400000;
  var S = { data: null, err: null, shown: null, all: false };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function num(v) { return typeof v === 'number' && isFinite(v); }
  function txt(v, n) { var s = v === null || v === undefined ? '' : String(v); return s.length > n ? s.slice(0, n) + '…' : s; }
  function dayMs(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; }
  function fmtDay(s) { var t = dayMs(s); if (t === null) return 'unknown'; var d = new Date(t); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
  function fmtDays(a, b) { return a === b ? fmtDay(a) : fmtDay(a) + ' to ' + fmtDay(b); }
  function safe(p) { return typeof p === 'string' && /^maps\/[A-Za-z0-9_.-]{1,60}\/[A-Za-z0-9_-]{1,40}\.png$/.test(p) && p.indexOf('..') === -1 ? BASE + p : null; }
  function idOK(s) { return typeof s === 'string' && /^[A-Za-z0-9_.-]{1,60}$/.test(s); }
  /* the country's English name from the two-letter code in the data; the place alone where the browser cannot tell */
  function placeOf(e) {
    var p = txt(e.place, 120), c = null;
    try { if (/^[A-Z]{2}$/.test(e.country)) c = new Intl.DisplayNames(['en'], { type: 'region' }).of(e.country); } catch (x) { c = null; }
    return c && c !== e.country ? p.replace(/( \(|$)/, ', ' + c + '$1') : p;
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  /* how old are the rain data, by the reader's own clock (also right when the watch no longer runs) */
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
    text: 'At Bovec, in the mountains of Slovenia, the storm rain map shows less than 25 mm. The Slovenian weather service measured 406 mm there, and 470 mm at Vogel nearby, from the evening of 17 December to the end of 20 December',
    url: 'https://www.24ur.com/novice/slovenija/do-tri-metre-snega-razkrita-cerkev-drevo-na-avtomobilu-nasteli-70-dogodkov.html', link: 'news report, in Slovenian' } };
  function checkedNote(e) { return e && Object.prototype.hasOwnProperty.call(CHECKED, e.id) ? CHECKED[e.id] : null; }
  function compared(e) {
    var s = []; if (num(e.model_times_usual)) s.push(e.model_times_usual.toFixed(1) + ' times by the weather model'); if (num(e.times_usual)) s.push(e.times_usual.toFixed(1) + ' times by satellite (often far too high)');
    return s.length ? s.join(', ') + ', against the largest 3-day amount of an average year there' : null;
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
  var API = { fmtDay: fmtDay, fmtDays: fmtDays, safe: safe, freshness: freshness, gaps: gaps, badge: badge, testText: testText, others: others, span: span, noAnswer: noAnswer, snow: snow, snowNote: snowNote, title: title, modelPlace: modelPlace, outside: outside, compared: compared, checkedNote: checkedNote, storms: storms, pick: pick, placeOf: placeOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }

  /* ---------------------------------------------------------------- page */
  function $(id) { return document.getElementById(id); }
  function el(tag, at, kids) {
    var n = document.createElement(tag); at = at || {};
    Object.keys(at).forEach(function (k) { var v = at[k]; if (v === null || v === undefined || v === false) return; if (k === 'text') n.textContent = v; else if (k === 'onclick') n.addEventListener('click', v); else n.setAttribute(k, v); });
    (Array.isArray(kids) ? kids : [kids]).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function fact(dl, a, b) { if (b) { dl.appendChild(el('dt', { text: a })); dl.appendChild(el('dd', { text: b })); } }

  function figure(e, key, large, title, alt, note) {
    var m = e.maps && e.maps[key], u = m && safe(m.path), big = e.maps && e.maps[large] && safe(e.maps[large].path); if (!u) return null;
    var img = el('img', { src: u, alt: alt, loading: 'lazy' });
    var f = el('figure', { 'class': 'rain-fig' }, [el('h4', { text: title }), el('a', { href: big || u, 'class': 'rain-img' }, img), el('figcaption', null, [note, ' ', el('a', { href: big || u, text: 'Open the large picture' })])]);
    img.addEventListener('error', function () { var a = f.querySelector('.rain-img'); if (a) f.replaceChild(el('p', { 'class': 'muted', text: 'This picture could not be loaded.' }), a); });
    return f;
  }
  function card(e) {
    var box = clear($('rain-body')); if (!e) return;
    var b = badge(e), place = placeOf(e), dl = el('dl', { 'class': 'facts' });
    box.appendChild(el('div', { 'class': 'ev-head' }, [el('h3', { 'class': 'ev-title', text: title(e) + place }), el('div', { 'class': 'tags' }, [el('span', { 'class': 'badge ' + b[1], text: b[0] }), e.going_on === true ? el('span', { 'class': 'badge st-processing', text: 'Still heavy on the newest day' }) : null])]));
    fact(dl, 'Days', (e.maybe_earlier ? 'on or before ' : '') + fmtDays(e.first_day, e.last_day) + ' (days whose 3-day amount is unusually large)');
    fact(dl, 'Largest amount', num(e.max_3day_mm) ? 'about ' + Math.round(e.max_3day_mm) + ' mm in 3 days by satellite, in one cell about 28 km wide (often far too high, see below)' : null);
    fact(dl, 'Compared', compared(e)); fact(dl, 'Snow', snow(e));
    box.appendChild(dl);
    var c = checkedNote(e);
    if (c) box.appendChild(el('div', { 'class': 'notice notice-warn' }, el('p', null, [el('strong', { text: c.head }), c.text + ' (', el('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer', text: c.link }), ').'])));
    [modelPlace(e), outside(e), snowNote(e)].forEach(function (t) { if (t) box.appendChild(el('div', { 'class': 'notice notice-warn' }, el('p', { text: t }))); });
    if (e.caution) box.appendChild(el('div', { 'class': 'notice notice-warn' }, el('p', null, [el('strong', { text: 'Caution: ' }), 'most of this area is unlike the places the terrain model learned from, so its ranking is less certain here.'])));
    var pair = el('div', { 'class': 'rain-pair' }, [
      figure(e, 'terrain', 'terrain_large', 'Terrain map', 'Terrain map, ' + place + ': land ranked by how likely landslides are from terrain, rock, plants and yearly rain. The legend is in the picture.',
        'Where landslides are relatively more likely by terrain, rock, plants and yearly rain. The rain of this storm is not used in it.'),
      figure(e, 'rain', 'rain', 'Storm rain map', 'Storm rain map, ' + place + ': total rain by satellite. The legend is in the picture.',
        'Total rain by satellite' + (Array.isArray(e.rain_days) ? ', ' + fmtDays(e.rain_days[0], e.rain_days[1]) : '') + '. The red square is the area of the terrain map. “Below 25 mm” can also mean that the satellite missed the rain, above all in mountains.')]);
    if (e.no_terrain_map_reason) pair.insertBefore(el('p', { 'class': 'muted', text: 'No terrain map: ' + txt(e.no_terrain_map_reason, 200) + '.' }), pair.firstChild);
    if (e.status === 'mapped') { box.appendChild(pair); box.appendChild(el('p', { 'class': 'muted small', text: 'Read the two maps side by side. They are not combined: in our test, adding storm rain to the terrain model showed no gain.' + (num(e.outside_share) ? ' ' + Math.round(100 * e.outside_share) + '% of the mapped land has at least one value outside the range the model learned from.' : '') })); }
    else box.appendChild(el('p', { text: e.status === 'waiting' ? 'The maps of this storm have not been made yet. The strongest storms come first.' : 'There are no maps for this storm: ' + (e.reason ? txt(e.reason, 200) : 'the reason was not recorded') + '.' }));
  }
  function list(L) {
    var box = clear($('rain-list')), o = others(S.data), ul = el('ul', { 'class': 'hist-list' }), n = S.all ? L.length : Math.min(LIST, L.length);
    if (!L.length) { box.appendChild(el('p', { 'class': 'muted', text: span(S.data) ? 'Both sources together found no storm on the days checked.' : 'No days have been checked yet.' })); if (o) box.appendChild(el('p', { 'class': 'muted small', text: o })); return; }
    L.slice(0, n).forEach(function (e) {
      var b = badge(e), a = el('a', { href: '#rain=' + encodeURIComponent(e.id), 'class': 'hist-item', 'aria-current': e.id === S.shown ? 'true' : null }, [
        el('span', { 'class': 'hist-mag', text: num(e.max_3day_mm) ? Math.round(e.max_3day_mm) + ' mm' : '?' }), el('span', { 'class': 'hist-place', text: cap(placeOf(e)) }),
        el('span', { 'class': 'hist-time', text: fmtDays(e.first_day, e.last_day) }), el('span', { 'class': 'hist-tags' }, el('span', { 'class': 'badge ' + b[1], text: b[0] }))]);
      ul.appendChild(el('li', null, a));
    });
    box.appendChild(ul);
    if (L.length > n) box.appendChild(el('p', { 'class': 'more' }, el('button', { type: 'button', 'class': 'btn', text: 'Show all ' + L.length + ' storms', onclick: function () { S.all = true; list(L); } })));
    if (o) box.appendChild(el('p', { 'class': 'muted small', text: o }));
  }
  function wanted() { var m = /^#rain=(.+)$/.exec(location.hash); try { return m ? decodeURIComponent(m[1]) : null; } catch (x) { return null; } }
  function render() {
    var line = clear($('rain-line')), d = S.data, notes = clear($('rain-notes'));
    if (!d) {
      line.appendChild(el('span', { 'class': 'dot dot-err', 'aria-hidden': 'true' })); line.appendChild(document.createTextNode('The rain data could not be loaded. The earthquake part does not depend on them.'));
      clear($('rain-body')).appendChild(el('button', { type: 'button', 'class': 'btn', text: 'Try again', onclick: load })); clear($('rain-list')); return;
    }
    var f = freshness(d, Date.now()), g = gaps(d), L = storms(d), e;
    line.appendChild(el('span', { 'class': 'dot dot-' + f.dot, 'aria-hidden': 'true' })); line.appendChild(document.createTextNode(f.text + (d.state === 'no_connection' ? ' The rain server did not answer fully in the last run.' : '')));
    if (f.level === 'stale') notes.appendChild(el('div', { 'class': 'notice notice-warn' }, el('p', { text: 'The heavy-rain part is out of date. Do not take a missing entry as a sign that no heavy rain fell.' })));
    if (g) notes.appendChild(el('div', { 'class': 'notice notice-warn' }, el('p', { text: g })));
    var w = noAnswer(d, Date.now()), sp = $('rain-span'); if (w) notes.appendChild(el('div', { 'class': 'notice notice-warn' }, el('p', { text: w })));
    if (sp) sp.textContent = span(d) ? 'Days checked: ' + span(d) + (g ? ', with gaps' : '') + '.' : '';
    var t = testText(d.test), tt = $('rain-test'); if (tt) { tt.textContent = t || ''; tt.hidden = !t; }
    var c = $('nav-rain-count'); if (c) c.textContent = L.length ? '\u00a0(' + L.length + ')' : '';
    e = pick(L, wanted() || S.shown); S.shown = e ? e.id : null; list(L);
    if (e) card(e); else clear($('rain-body')).appendChild(el('p', { 'class': 'muted', text: 'Nothing to show now.' }));
  }
  function load() {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 30000) : null;
    return fetch(BASE + 'rain.json', { cache: 'no-cache', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { if (!j || j.schema !== 'rapidls-rain/2') throw new Error('schema'); S.data = j; S.err = null; }, function (x) { S.err = x; })
      .then(function () { if (t) clearTimeout(t); render(); });
  }
  function go() {
    if (!/^#rain(=|$)/.test(location.hash)) return;
    if (S.data && wanted()) { S.shown = wanted(); render(); }
    $('rain').scrollIntoView(); $('rain').focus({ preventScroll: true });
  }
  function start() { if (!$('rain')) return; load().then(go); window.addEventListener('hashchange', go); setInterval(load, REFRESH_MS); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
