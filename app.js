/* RapidLS page (v24, clearer page; private version of 30 December 2026). Static, read-only.
 * Reads data/index.json, data/status.json and data/events/<event>/<revision>/manifest.json (public_contract/CONTRACT.md v1)
 * with relative URLs only, so the site works under any sub-path of a static host. Visitors never trigger processing.
 * No external resources; every text from the data is inserted with textContent.
 * The functions that read and judge the data are those of the page before (v23), word for word; tests/kept.js compares them.
 * New here: two views (start page; one earthquake), easier sentences, maps drawn by maps.js with names that keep their size.
 * The readable pictures have their own list, data/web/index.json; they are used only when they were drawn from the run of the record
 * on the page (same SHA-256 of the run's after map). Without them, or without maps.js, the finished PNG pictures are shown. */
(function () {
  'use strict';

  var CFG = {
    index: 'data/index.json',
    status: 'data/status.json',
    web: 'data/web/index.json',      // list of the readable pictures (publish/web_pictures.py)
    webMs: 5000,             // the page waits no longer than this for that list
    slowMs: 6000,            // show a "still loading" message after this
    timeoutMs: 30000,        // give up on a JSON file after this
    imgSlowMs: 8000,         // "still loading" for a map image
    refreshMs: 5 * 60000,    // re-read index.json and status.json while the page is open
    historyPage: 8,          // events shown before "Show all"
    defaultInterval: 10,
    defaultMinMag: 5.5
  };

  var S = {
    index: null, web: null, events: null, all: null, status: null, statusErr: null,
    view: { eventId: null, sig: null, rev: null, map: 'after', shown: false, lvl: null },
    notices: {}, noticeOrder: [], manifests: {}, texts: {}, token: 0, txtId: 0,
    levels: {}, levelRev: {}, showAll: false, only: false, lastRefresh: 0, loadedAt: 0, noFocus: false, busy: false,
    first: null, gone: null, homeY: 0, openFacts: false,
    keepPlace: null          // where the version menu was on the screen when it was changed
  };
  var M = typeof window !== 'undefined' ? window.RLSMaps : null;      // the drawing file; the page also works without it

  /* ---------------------------------------------------------------- helpers */
  function $(id) { return document.getElementById(id); }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function str(v, max) { var s = (v === null || v === undefined) ? '' : String(v); return max && s.length > max ? s.slice(0, max) + '…' : s; }
  function add(n, kids) {
    if (kids === null || kids === undefined || kids === false) return n;
    if (!Array.isArray(kids)) kids = [kids];
    kids.forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return n;
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : String(v));
      });
    }
    return add(n, kids);
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function part(n, attrs) { Object.keys(attrs).forEach(function (k) { n.style.setProperty(k, attrs[k]); }); return n; }

  var ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
  function idOK(v) { return typeof v === 'string' && ID_RE.test(v); }
  var REL_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/;
  function safeRel(p) { return (typeof p === 'string' && REL_RE.test(p) && p.indexOf('..') === -1) ? p : null; }
  function usgsURL(u) { return (typeof u === 'string' && /^https:\/\/earthquake\.usgs\.gov\/[A-Za-z0-9_\/.\-?=&#]*$/.test(u)) ? u : null; }
  function usgsFromId(id) { return /^[a-z]{2}[a-z0-9]{4,18}$/.test(id) ? 'https://earthquake.usgs.gov/earthquakes/eventpage/' + id : null; }

  var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;
  function parseTime(s) {
    if (typeof s !== 'string') return null;
    var m = ISO_RE.exec(s.trim());
    if (!m) return null;
    var ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), m[7] ? Math.floor(+('0.' + m[7]) * 1000) : 0);
    if (m[8] && m[8].toUpperCase() !== 'Z') {
      var sign = m[8].charAt(0) === '-' ? -1 : 1, hh = +m[8].slice(1, 3), mm = +m[8].slice(-2);
      ms -= sign * (hh * 60 + mm) * 60000;
    }
    return isNaN(ms) ? null : ms;
  }

  var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;
  function parseTime(s) {
    if (typeof s !== 'string') return null;
    var m = ISO_RE.exec(s.trim());
    if (!m) return null;
    var ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), m[7] ? Math.floor(+('0.' + m[7]) * 1000) : 0);
    if (m[8] && m[8].toUpperCase() !== 'Z') {
      var sign = m[8].charAt(0) === '-' ? -1 : 1, hh = +m[8].slice(1, 3), mm = +m[8].slice(-2);
      ms -= sign * (hh * 60 + mm) * 60000;
    }
    return isNaN(ms) ? null : ms;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtUTC(v, sec) {
    var ms = typeof v === 'number' ? v : parseTime(v);
    if (ms === null || ms === undefined) return null;
    var d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' +
      pad(d.getUTCMinutes()) + (sec ? ':' + pad(d.getUTCSeconds()) : '') + ' UTC';
  }
  function timeEl(v, sec) {
    var ms = typeof v === 'number' ? v : parseTime(v);
    if (ms === null) return document.createTextNode(v ? str(v, 40) : 'unknown');
    return el('time', { datetime: new Date(ms).toISOString() }, fmtUTC(ms, sec));
  }
  function ago(ms, now) {
    var s = ((num(now) ? now : Date.now()) - ms) / 1000;
    if (s < -300) return 'a time ahead of this device’s clock';
    if (s < 90) return 'just now';
    var m = Math.round(s / 60); if (m < 90) return m + ' minutes ago';
    var h = Math.round(m / 60); if (h < 48) return h + ' hours ago';
    return Math.round(h / 24) + ' days ago';
  }
  function fmtBytes(n) {
    if (!num(n) || n <= 0) return '';
    if (n >= 1e6) return (n / 1e6).toFixed(1) + ' MB';
    if (n >= 1e3) return Math.round(n / 1e3) + ' kB';
    return n + ' bytes';
  }
  function fmtNum(x) {
    var a = Math.abs(x), d = a >= 100 ? 0 : (a >= 10 ? 1 : 2);
    return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtArea(x) {             // as in the bulletins: whole km2 from 100, else one decimal (two below 0.1)
    var a = Math.abs(x), d = a >= 100 ? 0 : (a >= 0.1 || a === 0 ? 1 : 2);
    return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtLatLon(lat, lon) {
    if (!num(lat) || !num(lon)) return null;
    return Math.abs(lat).toFixed(3) + '° ' + (lat < 0 ? 'S' : 'N') + ', ' + Math.abs(lon).toFixed(3) + '° ' + (lon < 0 ? 'W' : 'E');
  }

  /* times in words: the reader's own time, and UTC */
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function dayWords(ms, utc) { var d = new Date(ms); return (utc ? d.getUTCDate() : d.getDate()) + ' ' + MON[utc ? d.getUTCMonth() : d.getMonth()] + ' ' + (utc ? d.getUTCFullYear() : d.getFullYear()); }
  function clockWords(ms, utc) { var d = new Date(ms); return pad(utc ? d.getUTCHours() : d.getHours()) + ':' + pad(utc ? d.getUTCMinutes() : d.getMinutes()); }
  function onUTC(ms) { return new Date(ms).getTimezoneOffset() === 0; }
  function ownTime(ms) { return dayWords(ms) + ', ' + clockWords(ms) + (onUTC(ms) ? ' UTC' : ' your time'); }
  function utcTime(ms) { return dayWords(ms, true) + ', ' + clockWords(ms, true) + ' UTC'; }
  function since(ms) {                 // "yesterday", "11 days ago": calendar days of the reader, so that one date has one number
    var now = Date.now(); if (now - ms < 86400000) return ago(ms);
    var a = new Date(ms), b = new Date(now), n = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
    return n === 1 ? 'yesterday' : n + ' days ago';
  }
  function whenEl(v) {                 // "20 December 2026, 02:36 your time (10 days ago)"
    var ms = typeof v === 'number' ? v : parseTime(v);
    if (ms === null) return document.createTextNode(v ? str(v, 40) : 'time not known');
    return el('span', null, [el('time', { datetime: new Date(ms).toISOString(), title: utcTime(ms), text: ownTime(ms) }), ' ', el('span', { class: 'nb', text: '(' + since(ms) + ')' })]);
  }

  function fetchText(url) {
    var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, CFG.timeoutMs) : null;
    function done() { if (timer) clearTimeout(timer); }
    return fetch(url, { cache: 'no-cache', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (!r.ok) { var e = new Error('HTTP ' + r.status); e.kind = r.status === 404 ? 'missing' : 'http'; e.status = r.status; throw e; }
        return r.text();
      })
      .then(function (v) { done(); return v; }, function (e) {
        done();
        if (e && e.name === 'AbortError') { var a = new Error('timed out'); a.kind = 'timeout'; throw a; }
        if (e && !e.kind) e.kind = 'network';
        throw e;
      });
  }
  function fetchJSON(url) {
    return fetchText(url).then(function (t) {
      try { return JSON.parse(t); } catch (x) { var e = new Error('not valid JSON'); e.kind = 'parse'; throw e; }
    });
  }
  function getText(url) {
    if (!S.texts[url]) {
      S.texts[url] = fetchText(url);
      S.texts[url].catch(function () { delete S.texts[url]; });
    }
    return S.texts[url];
  }
  function errText(e) {
    var k = e && e.kind;
    if (k === 'missing') return 'the file was not found';
    if (k === 'parse') return 'the file could not be read';
    if (k === 'timeout') return 'it took longer than ' + Math.round(CFG.timeoutMs / 1000) + ' seconds';
    if (k === 'http') return 'the server answered with error ' + e.status;
    return 'the connection failed';
  }
  function loadingBox(text) {
    return el('div', { class: 'loading', role: 'status' }, [el('span', { class: 'spinner', 'aria-hidden': 'true' }), el('span', { class: 'msg', text: text })]);
  }
  function setLoadingText(scope, text) { var m = scope && scope.querySelector('.loading .msg'); if (m) m.textContent = text; }
  function notice(kind, kids) { return el('div', { class: 'notice' + (kind ? ' notice-' + kind : '') }, el('p', null, kids)); }
  function retryButton(fn) { return el('button', { type: 'button', class: 'btn', text: 'Try again', onclick: fn }); }
  function setNotice(key, kind, kids) {
    if (S.noticeOrder.indexOf(key) === -1) S.noticeOrder.push(key);
    S.notices[key] = notice(kind, kids);
    renderNotices();
  }
  function clearNotice(key) { if (S.notices[key]) { delete S.notices[key]; renderNotices(); } }
  function renderNotices() {
    var box = clear($('notices'));
    S.noticeOrder.forEach(function (k) { if (S.notices[k]) box.appendChild(S.notices[k]); });
  }

  /* ---------------------------------------------------------------- data shaping (v23) */
  var NEWER = { processing: ['New version is being made', 'st-processing'], no_map: ['No map for the newest version', 'st-no_map'], failed: ['Newest version failed', 'st-failed'] };
  function updateState(ev, revs) {
    revs = revs || revisionsOf(ev);
    var hasReady = idOK(ev.latest_ready_revision) || revs.some(function (r) { return r.status === 'ready'; });
    if (!hasReady) return null;
    if (revs.length && revs[0].status !== 'ready' && NEWER[revs[0].status]) return revs[0].status;
    if (ev.status !== 'ready' && NEWER[ev.status]) return ev.status;
    return null;
  }
  function levelOf(man) {
    var s = man && isObj(man.summary) ? man.summary : {};
    return typeof s.applicability_level === 'string' ? s.applicability_level.toLowerCase().replace(/_/g, ' ') : '';
  }
  function paintHead(ev) {             // the label above the maps speaks of the revision on the screen
    var t = document.querySelector('#event-body .ev-head .tags');
    if (t) { clear(t); eventBadges(ev, S.view.lvl).forEach(function (b) { t.appendChild(b); }); }
  }
  function loadLevels() {              // the level of a map stands in the manifest, not in the list file (v21 review)
    (S.events || []).forEach(function (ev) {
      if (!idOK(ev.latest_ready_revision)) return;
      var r = revisionsOf(ev).filter(function (x) { return x.revision_key === ev.latest_ready_revision; })[0];
      getManifest(manifestURL(ev, r)).then(function (man) {
        if (findEvent(ev.event_id) !== ev) return;      // the list was read again meanwhile
        var l = levelOf(man), old = S.levels[ev.event_id];
        S.levels[ev.event_id] = l; S.levelRev[ev.event_id] = ev.latest_ready_revision;
        if (l === old) return;                          // v24: "less certain" has its own label too
        repaint(ev);
      }, function () { if (S.levelRev[ev.event_id] !== ev.latest_ready_revision && findEvent(ev.event_id) === ev) { S.levels[ev.event_id] = null; repaint(ev); } });      // the record cannot be read: never the plain label
    });
  }
  function otherBad(id) { return S.levels[id] === 'not reliable' ? ' (this map is not reliable: do not use it for decisions)' : ''; }
  function repaint(ev) {
    var o = document.querySelector('.other-bad'); if (o && o.getAttribute('data-id') === ev.event_id) o.textContent = otherBad(ev.event_id);
    var a = Array.prototype.filter.call(document.querySelectorAll('.hist-item'), function (n) { return n.getAttribute('data-id') === ev.event_id; })[0];
    var t = a && a.querySelector('.hist-tags');
    if (t) { clear(t); eventBadges(ev).forEach(function (b) { t.appendChild(b); }); }
    if (S.view.eventId === ev.event_id) paintHead(ev);
    if (S.view.shown && !S.view.eventId) renderHome();
  }
  function changeOf(ev) { return ev && isObj(ev.usgs_change) && typeof ev.usgs_change.state === 'string' ? ev.usgs_change : {}; }
  function isWithdrawn(ev) { return changeOf(ev).state === 'withdrawn'; }
  function newEntry(ev, list) {        // the entry of the new number, when USGS renamed the earthquake and the new entry is on the page
    var c = changeOf(ev);
    if (c.state !== 'renamed' || !idOK(c.now_id)) return null;
    return (list || []).filter(function (e) { return e.event_id === c.now_id && changeOf(e).state !== 'renamed'; })[0] || null;
  }
  function successor(ev, list) {       // the new entry, once it can take the place of the old one: it has maps, or the old one has none
    var n = newEntry(ev, list);
    return n && (idOK(n.latest_ready_revision) || !idOK(ev.latest_ready_revision)) ? n : null;
  }
  function oldEntry(ev, list) {        // the entry of the old number that still has the only maps of this earthquake
    return idOK(ev.latest_ready_revision) ? null : (list || []).filter(function (e) { return idOK(e.latest_ready_revision) && newEntry(e, list) === ev; })[0] || null;
  }
  function firstEvent() {              // the newest earthquake that USGS has not withdrawn
    var list = S.events || [];
    return list.filter(function (e) { return !isWithdrawn(e); })[0] || list[0] || null;
  }
  function sayRenamed(old, ev) { setNotice('renamed', '', 'USGS now lists the earthquake ' + old + ' under the number ' + ev.event_id + ', which is shown here.'); }
  function movedKm(a, b) {             // distance between two epicentres in km; 0 when one is not known
    if (![a.lat, a.lon, b.lat, b.lon].every(num)) return 0;
    var r = Math.PI / 180, h = Math.pow(Math.sin((b.lat - a.lat) * r / 2), 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.pow(Math.sin((b.lon - a.lon) * r / 2), 2);
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function twoMags(a, b) { var d = a.toFixed(1) === b.toFixed(1) ? 2 : 1; return [a.toFixed(d), b.toFixed(d)]; }
  function changeNotice(ev, hasMaps, mapShown) {
    var c = changeOf(ev), t = fmtUTC(c.noticed_utc), when = t ? ' (noticed here ' + t + ')' : '', to = num(ev.magnitude) ? ev.magnitude : null, m;
    if (c.state === 'withdrawn') {
      return notice('err', [el('strong', { text: 'USGS has withdrawn this earthquake. ' }), 'It is no longer in the USGS catalogue' + when + '. The report may have been wrong or a duplicate. ' +
        (hasMaps ? 'Do not use the maps and reports that were made for it. ' : ''),
        hasMaps && !mapShown ? el('a', { href: hashFor(ev.event_id, ev.latest_ready_revision), text: 'Open the old maps anyway' }) : null]);
    }
    if (c.state === 'renamed') {
      var u = idOK(c.now_id) ? usgsFromId(c.now_id) : null, n = newEntry(ev, S.all);
      return notice('', ['USGS now lists this earthquake under another number: ', u ? el('a', { href: u, target: '_blank', rel: 'noopener', text: c.now_id }) : str(c.now_id, 40), '. We follow new shaking maps only under the new number' + when + '.',
        !hasMaps || !n ? null : isWithdrawn(n) ? ' USGS has withdrawn that one too.' : ' The maps here were made under the old number; there are none under the new one yet.']);
    }
    if (c.state === 'no_shakemap') return notice('warn', 'USGS no longer offers a ShakeMap of this earthquake' + when + '.' + (hasMaps ? ' The maps here were made from an earlier one.' : ''));
    if (c.state === 'below_limit' && to !== null) {
      m = num(c.magnitude_when_listed) && c.magnitude_when_listed !== to ? twoMags(c.magnitude_when_listed, to) : null;
      return notice('', (m ? 'USGS has changed the magnitude of this earthquake from ' + m[0] + ' to ' + m[1] : 'USGS gives this earthquake magnitude ' + to.toFixed(1)) + when +
        '. New earthquakes are listed here from magnitude ' + (num(c.magnitude_limit) ? c.magnitude_limit.toFixed(1) : '5.5') + '; this one stays in the list.');
    }
    var o = c.state ? null : oldEntry(ev, S.all);
    if (o) return notice('', ['USGS listed this earthquake as ' + o.event_id + ' before. ', el('a', { href: hashFor(o.event_id), text: 'Maps made under the old number' }), '.']);
    return null;
  }
  function headFor(ev) {
    var demoEv = ev.kind === 'historical_demonstration';
    $('event-h').textContent = demoEv ? 'An example from the past' : ev === firstEvent() ? 'Newest earthquake' : 'The earthquake you chose';
  }

  /* the labels: what the reader finds behind an entry, in words. A map that is not reliable never gets the plain label "Map" */
  function badge(text, cls) { return el('span', { class: 'badge ' + cls, text: text }); }
  function mapBadge(ev, lvl) {         // lvl: level of the version on the screen, when it is known
    var l = lvl !== undefined && lvl !== false ? lvl : S.levels[ev.event_id];      // undefined: the record is still being read; null or a strange word: the level is not known
    return l === undefined || l === 'reading' ? badge('Map, being read', 'st-unknown') : l === 'not reliable' ? badge('Map, not reliable', 'st-failed') : l === 'within' ? badge('Map', 'st-ready') : badge('Map, less certain', 'st-care');
  }
  function tooWeak(o) { return /shaking is below intensity V|no land reaches shaking intensity V/i.test(reasonOf(o) || ''); }
  function plainBadge(ev) {
    if (ev.status === 'no_map') return tooWeak(ev) ? badge('No map: shaking too weak', 'st-no_map') : /^No map: USGS /.test(reasonOf(ev) || '') ? badge('No map', 'st-no_map') : badge('No map: not possible here', 'st-no_map');
    if (ev.status === 'processing') return badge('Map is being made', 'st-processing');
    if (ev.status === 'failed') return badge('No map: error', 'st-failed');
    return badge('Not known', 'st-unknown');
  }
  function demoTag() { return badge('Example from the past', 'tag-demo'); }
  function eventBadges(ev, lvl) {
    var out = [];
    if (isWithdrawn(ev)) return [badge('Withdrawn by USGS', 'st-failed')];
    var up = updateState(ev);
    if (up || (ev.status !== 'ready' && idOK(ev.latest_ready_revision))) {
      out.push(mapBadge(ev, lvl));
      var d = NEWER[up || ev.status];
      if (d) out.push(badge(d[0], d[1]));
    } else out.push(ev.status === 'ready' ? mapBadge(ev, lvl) : plainBadge(ev));
    if (ev.kind === 'historical_demonstration') out.push(demoTag());
    return out;
  }
  function placeOf(ev) {
    if (typeof ev.place === 'string' && ev.place) return ev.place;
    var t = str(ev.title || ev.event_id);
    return t.replace(/^M\s*\d+(\.\d+)?\s*[-–]\s*/, '');
  }
  function reasonOf(o) {
    var r = o && (o.status_reason || o.reason || o.status_note || o.note);
    return typeof r === 'string' && r ? str(r, 300) : null;
  }
  var DIR = { N: 'north', E: 'east', S: 'south', W: 'west' };
  function dirWords(c) {               // ESE -> east-southeast
    var q = c.split('').map(function (x) { return DIR[x]; });
    return q.length === 3 ? q[0] + '-' + q[1] + q[2] : q.join('');
  }
  function placeWords(ev) {            // "34 km ESE of Erciş, Turkey" -> "34 km east-southeast of Erciş, Turkey"
    var p = str(placeOf(ev), 160).replace(/^(\d[\d.,]*) km ([NESW]{1,3}) of /, function (m, km, c) { return km + ' km ' + dirWords(c) + ' of '; });
    return p.charAt(0).toUpperCase() + p.slice(1);
  }
  function shortPlace(ev) { var p = placeOf(ev); return str(p.indexOf(',') > 0 ? p.slice(p.lastIndexOf(',') + 1).trim().replace(/ region$/i, '') : p.charAt(0).toUpperCase() + p.slice(1), 40); }
  function titleWords(ev) { return 'Magnitude ' + (num(ev.magnitude) ? ev.magnitude.toFixed(1) : 'not known') + ', ' + placeWords(ev); }
  function magEl(ev) { return el('span', { class: 'mag', title: num(ev.magnitude) ? 'Magnitude ' + ev.magnitude.toFixed(1) : 'Magnitude not known' }, [el('small', { 'aria-hidden': 'true', text: 'M' }), el('span', { class: 'vh', text: 'Magnitude ' }), num(ev.magnitude) ? ev.magnitude.toFixed(1) : '?']); }

  function normEvents(idx) {
    var raw = Array.isArray(idx.events) ? idx.events : [];
    var list = [];
    raw.forEach(function (e, i) {
      if (!isObj(e) || !idOK(e.event_id)) return;
      list.push(Object.assign({}, e, { _sig: JSON.stringify(e), _t: parseTime(e.origin_time_utc), _i: i }));
    });
    list.sort(function (a, b) {
      var ta = a._t === null ? -Infinity : a._t, tb = b._t === null ? -Infinity : b._t;
      return (tb - ta) || (a._i - b._i);
    });
    return list;
  }
  function findEvent(id) {
    if (!S.events) return null;
    for (var i = 0; i < S.events.length; i++) if (S.events[i].event_id === id) return S.events[i];
    return null;
  }
  function revisionsOf(ev) {
    var revs = [], src = {};
    (Array.isArray(ev.revisions) ? ev.revisions : []).forEach(function (r, i) {
      if (!isObj(r) || !idOK(r.revision_key)) return;
      var s = /^sm_(.+?)_v/.exec(r.revision_key);
      revs.push(Object.assign({}, r, { _src: s ? s[1] : '', _p: parseTime(r.published_utc) || 0, _i: i }));
      src[s ? s[1] : ''] = true;
    });
    // 29 Dec 2026 (v23): the order of the list file is kept: the version that USGS prefers now, then the earlier ones. The version numbers
    // of two ShakeMap sources are not one series, so they are not compared; the source is named when there is more than one
    if (Object.keys(src).length < 2) revs.forEach(function (r) { r._src = ''; });
    var lr = ev.latest_ready_revision;
    if (idOK(lr) && !revs.some(function (r) { return r.revision_key === lr; })) {
      revs.push({ revision_key: lr, status: 'ready', _src: '', _p: 0, _i: 9999 });
    }
    return revs;
  }
  function manifestURL(ev, rev) {
    return safeRel(rev.manifest) || ('data/events/' + ev.event_id + '/' + rev.revision_key + '/manifest.json');
  }
  function getManifest(url) {
    if (!S.manifests[url]) {
      S.manifests[url] = fetchJSON(url).then(function (m) {
        if (!isObj(m) || !isObj(m.artifacts)) { var e = new Error('incomplete manifest'); e.kind = 'parse'; throw e; }
        return m;
      });
      S.manifests[url].catch(function () { delete S.manifests[url]; });
    }
    return S.manifests[url];
  }
  function artifact(man, base, key) {
    var a = man && isObj(man.artifacts) ? man.artifacts[key] : null;
    if (!isObj(a)) return null;
    var p = safeRel(a.path);
    if (!p) return null;
    var lic = a.licence || a.license;
    var nt = safeRel(a.notice || a.licence_notice || a.license_notice);
    return { key: key, url: base + p, path: p, bytes: a.bytes, label: typeof a.label === 'string' ? a.label : '',
             licence: typeof lic === 'string' && lic ? str(lic, 200) : '', noticeUrl: nt ? base + nt : null };
  }
  function dlName(ev, rev, path) {
    var b = path.split('/').pop();
    return (ev.event_id + '_' + rev.revision_key + '_' + b).replace(/[^A-Za-z0-9_.-]/g, '_');
  }
  var PICS = { web_after: 'web_after.webp', web_baseline: 'web_baseline.webp', web_change: 'web_change.webp', web_small: 'web_small.webp', web_overlay: 'web_overlay.json' };
  function goodWeb(w) { return isObj(w) && w.schema === 'rapidls-web-pictures/1' && isObj(w.maps) ? w : null; }
  function madeFrom(id) { var m = S.web && S.web.maps; return m && Object.prototype.hasOwnProperty.call(m, id) && /^[0-9a-f]{64}$/.test(m[id]) ? m[id] : null; }
  function pic(man, key) {             // the readable picture of this version, only if it was drawn from the same run as the record
    var a = man && isObj(man.artifacts) ? man.artifacts.after_png : null, id = man && idOK(man.event_id) && idOK(man.revision_key) ? man.event_id + '/' + man.revision_key : null, of = id && madeFrom(id);
    return of && isObj(a) && a.source_sha256 === of ? { url: CFG.web.replace('index.json', 'maps/') + id + '/' + PICS[key] } : null;
  }
  function loadWeb() {                 // never an error on the page, and never a long wait: without the list the finished pictures are shown
    var got = fetchJSON(CFG.web).then(function (w) { S.web = goodWeb(w); }, function (e) { if (e && e.kind === 'missing') S.web = null; });
    return Promise.race([got, new Promise(function (r) { setTimeout(r, CFG.webMs); })]);
  }
  function hasMap(ev) { return idOK(ev.latest_ready_revision) && !isWithdrawn(ev); }

  /* why there is no map: the two meanings are kept apart. Weak shaking is one thing; "our program cannot" says nothing about the danger */
  function noMapWords(o) {
    var r = reasonOf(o) || '', none = 'We made no map. ', dark = ' This says nothing about the danger there.';
    if (/shaking is below intensity V/i.test(r)) return [none, 'The shaking was too weak for our method: it stayed below level 5. This does not mean that every slope is safe.'];
    if (/no land reaches shaking intensity V/i.test(r)) return [none, 'On land, the shaking was too weak for our method: it stayed below level 5. This does not mean that every slope is safe.'];
    if (/^No map: USGS /.test(r)) return [none, r.replace(/^No map: /, '') + ' This does not mean that the slopes there are safe.'];
    if (/has no ShakeMap/i.test(r)) return [none, 'There is no shaking map for this earthquake, so we cannot make one.' + dark];
    if (/latitude band|larger than this version/i.test(r)) return [none, 'Our program cannot make a map of this area yet.' + dark];
    return [none, 'Our method cannot be used with the shaking map of this earthquake.' + (r && !/does not apply/i.test(r) ? ' (' + r + ')' : '') + dark];
  }
  function failWords(o) { var r = reasonOf(o); if (r === 'The finished map files did not pass the publication check.') return ': our own check found a fault in the map files'; return r ? ': ' + r.charAt(0).toLowerCase() + r.slice(1).replace(/\.$/, '') : ''; }      // the publisher's own fixed words
  function stateWords(ev) {            // what happened to an earthquake without a map
    if (isWithdrawn(ev)) return ['Withdrawn. ', 'USGS has taken this earthquake out of its catalogue. The report may have been wrong or a duplicate.'];
    if (ev.status === 'no_map') return noMapWords(ev);
    if (ev.status === 'processing') return ['We are making the maps now. ', 'They will appear here by themselves. This page looks for them every ' + Math.round(CFG.refreshMs / 60000) + ' minutes.'];
    if (ev.status === 'failed') return ['No map. ', 'Our program could not make one' + failWords(ev) + '. It may try again later. This says nothing about the danger there.'];
    return ['', 'Status of this earthquake: ' + str(ev.status || 'not stated', 40) + '.'];
  }

  /* ---------------------------------------------------------------- what the report's tables say */
  function mdCells(line) {
    var t = String(line).trim();
    if (t.charAt(0) !== '|') return null;
    return t.replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
  }
  /* the class table of the report: share (%) and area (km2) of the land after the earthquake, per class; null when it cannot be read */
  function classTable(md) {
    var L = String(md || '').split(/\r?\n/), names = ['low', 'moderate', 'elevated', 'high'];
    for (var i = 0; i < L.length; i++) {
      var h = mdCells(L[i]); if (!h || !/^class$/i.test(h[0])) continue;
      var a = -1, s = -1, b = -1, out = {}, n = 0;
      h.forEach(function (x, k) { if (/^area after \(km/i.test(x)) a = k; else if (/^area before \(km/i.test(x)) b = k; else if (/^share of the area after/i.test(x)) s = k; });
      if (a < 0 || s < 0) return null;
      for (var j = i + 1; j < L.length; j++) {
        var c = mdCells(L[j]); if (!c) break;
        var k = names.indexOf((c[0] || '').toLowerCase()); if (k < 0) continue;
        var ar = parseFloat((c[a] || '').replace(/,/g, '')), sh = parseFloat(c[s]);
        if (!num(ar) || !num(sh)) return null;
        var be = b < 0 ? NaN : parseFloat((c[b] || '').replace(/,/g, ''));
        out[names[k]] = { area: ar, share: sh, before: num(be) ? be : null }; n++;
      }
      return n === 4 ? out : null;
    }
    return null;
  }
  function topClass(t) { var m = null; ['low', 'moderate', 'elevated', 'high'].forEach(function (k) { if (t && (t[k].area > 0 || t[k].share > 0)) m = k; }); return m; }
  /* the first places of the village list in the report: only the first table with the columns Rank, Place, Value */
  function villageTable(md) {
    var L = String(md || '').split(/\r?\n/), out = [];
    for (var i = 0; i < L.length; i++) {
      var h = mdCells(L[i]); if (!h || !/^rank$/i.test(h[0]) || !/^place$/i.test(h[1] || '')) continue;
      var v = -1; h.forEach(function (x, k) { if (/^value$/i.test(x)) v = k; });
      if (v < 0) return [];
      for (var j = i + 1; j < L.length; j++) { var c = mdCells(L[j]); if (!c) break; var x = parseFloat(c[v]); if (/^\d+$/.test(c[0]) && c[1] && num(x)) out.push({ name: str(c[1], 80), value: x }); }
      return out;
    }
    return out;
  }
  /* the village file: names as they are written there, with positions; [] when it cannot be read */
  function csvCells(l) { var o = [], m, re = /("(?:[^"]|"")*"|[^,]*)(,|$)/g; while ((m = re.exec(l))) { o.push(m[1].charAt(0) === '"' ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]); if (!m[2]) break; } return o; }
  function villageFile(t) {
    var L = String(t || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(function (l) { return l && l.charAt(0) !== '#'; }), h = L.length ? csvCells(L[0]) : [], at = function (k) { return h.indexOf(k); };
    var iN = at('name'), iA = at('lat'), iO = at('lon'), iV = at('value_p90'), iR = at('rank'), iS = at('asciiname'); if (iN < 0 || iA < 0 || iO < 0 || iV < 0 || iR !== 0) return [];
    return L.slice(1, 11).map(csvCells).map(function (c) { return { name: str(c[iN], 80), lat: parseFloat(c[iA]), lon: parseFloat(c[iO]), value: parseFloat(c[iV]), ascii: iS < 0 ? '' : str(c[iS], 80) }; }).filter(function (v) { return v.name && num(v.lat) && num(v.lon) && num(v.value); });
  }
  function kmApart(a, b) { var q = Math.PI / 180, x = Math.sin((b.lat - a.lat) * q / 2), y = Math.sin((b.lon - a.lon) * q / 2); return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * q) * Math.cos(b.lat * q) * y * y)); }
  /* "12 km north-west of Muradiye": from the nearest town whose name can stand on the map */
  function whereTown(p, towns) { var w = whereWords(p, towns), t = towns.filter(function (x) { return w && w.slice(-x.name.length - 1) === ' ' + x.name; }); t.sort(function (x, y) { return y.name.length - x.name.length; }); return t.length ? t[0].name : null; }
  function whereWords(p, towns) {
    var best = null, d = 0; (towns || []).forEach(function (t) { if (!t || !num(t.lat) || !num(t.lon) || !t.name) return; var k = kmApart(t, p); if (!best || k < d) { best = t; d = k; } });
    if (!best) return ''; if (d < 1) return best.name === p.name ? '' : 'at ' + str(best.name, 60);
    var w = (Math.atan2((p.lon - best.lon) * Math.cos(p.lat * Math.PI / 180), p.lat - best.lat) * 180 / Math.PI + 360) % 360;
    return Math.round(d) + ' km ' + ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(w / 45) % 8] + ' of ' + str(best.name, 60);
  }
  /* one answer in words, from the published record and the report only. The order of the rules: DECISION_RECORD_v24 D4. care: the yellow box of a map that is less certain */
  function answerWords(lvl, share, table) {
    var end = ' This is a computer estimate. It does not show landslides that have happened.', far = ', in one way or more, from the places our method learned from.';
    if (lvl === 'not reliable') return { bad: true, strong: 'Do not use this map for decisions.', text: ' At least half of the shaken land differs' + far + end };
    var top = topClass(table), care = lvl === 'within' ? null : 'Take extra care with this map. ' + (lvl !== 'warning' ? 'We do not know how well our method fits this land.' : (num(share) && share >= 0.01 ? 'About ' + Math.round(100 * share) + ' % of the shaken land differs' : 'Part of the shaken land differs') + far);
    if (!top) return { strong: 'The colours show where landslides are more likely and where less.', text: end, care: care };
    if (top === 'low') return { strong: 'All land with a result is in the lowest group.', text: ' This does not mean that it is safe.' + end, care: care };
    var red = { high: 'red', elevated: 'orange', moderate: 'yellow' }[top], few = table[top].share < 1 && table[top].area <= 10 ? ' The ' + red + ' places are few and small here.' : '';
    var most = table.low.share >= 90 ? ' Most land with a result (' + Math.floor(table.low.share) + ' % or more) is in the lowest group. This does not mean that it is safe.' : '';
    return { strong: 'Landslides are more likely in the ' + red + ' places than in the pale places.', text: few + most + end, care: care };
  }
  /* most of the red land is red with weak shaking too (the areas of the report's table; the red of weak shaking lies inside the red of the earthquake in every published version) */
  function redBefore(t) { return !!t && t.high.area >= 10 && num(t.high.before) && t.high.before >= 0.5 * t.high.area; }

  /* ---------------------------------------------------------------- system status */
  /* 9 Dec 2026 (phone fix L9): the words, not only the colour of the dot, say when the last check is late.
     A check reaches the public page about 5 to 20 minutes after it ran, so up to 2 intervals + 5 minutes counts as normal ("ok").
     Older: "late"; older than max(3 intervals, 30 min): "stale", with a notice. While the published status says that a check is
     running and that status is itself not older than the stale threshold: "running" (v16). */
  function statusModel(st, now) {
    var interval = num(st.monitor_interval_minutes) && st.monitor_interval_minutes > 0 ? st.monitor_interval_minutes : CFG.defaultInterval;
    var last = parseTime(st.last_successful_check_utc);
    var staleMin = Math.max(3 * interval, 30), lateMin = Math.min(2 * interval + 5, staleMin);
    var age = last === null ? null : now - last;
    var level = last === null ? 'none' : (age > staleMin * 60000 ? 'stale' : (age > lateMin * 60000 ? 'late' : 'ok'));
    var failed = st.state === 'error';
    var made = parseTime(st.generated_utc), started = parseTime(st.last_check_started_utc);
    if ((level === 'late' || level === 'stale') && st.check_running === true && started !== null && made !== null && now - made <= staleMin * 60000) level = 'running';
    return {
      interval: interval, last: last, level: level, failed: failed, lateMin: lateMin, staleMin: staleMin,
      dot: last === null ? 'err' : ((level !== 'ok' && level !== 'running') || failed ? 'stale' : 'ok'),
      /* v16 (A4.4): while a check is running, last_check_started_utc is the start of that check, not of the one that failed */
      failedText: !failed ? null : (st.check_running === true ? 'The last finished check did not succeed.'
        : 'The most recent check' + (started !== null ? ' (started ' + fmtUTC(started) + ')' : '') + ' did not succeed.'),
      runText: level === 'running'
        ? 'A check is running now; it started ' + ago(started, now) + '. Making the map of a large earthquake can take more than an hour.' : null,
      lateText: level === 'late' || level === 'stale'
        ? 'Late: the last successful check for new earthquakes was ' + ago(last, now) + ', later than the usual ' + interval + ' minutes.' : null,
      usualText: 'The system checks about every ' + interval + ' minutes; each check reaches this page a few minutes later.'
    };
  }
  function statusWords(m, now) {       // the short words at the top
    if (m.last === null) return 'No check recorded yet';
    if (m.level === 'late' || m.level === 'stale') return 'Late: last check ' + ago(m.last, now);
    if (m.level === 'running') return 'Checking now; last one ' + ago(m.last, now);
    return (m.failed ? 'Last check failed; the one before: ' : 'Checked ') + ago(m.last, now);
  }
  function renderStatus() {
    var p = clear($('system-line')), c = clear($('check-line')), st = S.status;
    var dot = function (k) { return el('span', { class: 'dot dot-' + k, 'aria-hidden': 'true' }); };
    if (!isObj(st)) {
      add(p, [dot('stale'), 'Status not available']);
      add(c, 'We cannot see when the last check was' + (S.statusErr ? ' (' + errText(S.statusErr) + ')' : '') + '. The maps shown are the newest that were published.');
      return;
    }
    var now = Date.now(), m = statusModel(st, now);
    $('about-interval').textContent = String(m.interval);
    if (num(st.min_magnitude)) $('about-minmag').textContent = String(st.min_magnitude);
    add(p, [dot(m.dot), statusWords(m, now)]);
    if (m.lateText) add(c, [el('strong', { class: 'late', text: m.lateText.replace(/\.$/, '') }), ' (', timeEl(m.last), '). ']);
    else if (m.last !== null) add(c, ['Last successful check for new earthquakes: ', whenEl(m.last), '. ']);
    else add(c, 'No successful check for new earthquakes has been recorded yet. ');
    if (m.failed) add(c, m.failedText + ' ');
    if (!m.lateText) add(c, m.runText || m.usualText);
    if (st.fixture === true) add(c, ' (Test data.)');
    var more = clear($('system-more')), gen = parseTime(S.index && S.index.generated_utc);
    add(more, 'One computer does all the work. It must be on and online. Worker: ' + (st.worker_host ? str(st.worker_host, 200) : 'not stated') + '. ' + m.usualText + (gen !== null ? ' The list of earthquakes was published ' + fmtUTC(gen) + '.' : ''));
    if (m.level === 'stale') {
      setNotice('stale', 'warn', [el('strong', { text: 'We have not checked for new earthquakes for ' + ago(m.last, now).replace(' ago', '') + '. ' }),
        'Our computer may be off or offline. New earthquakes may be missing here. The maps shown are the newest that were published.']);
    } else clearNotice('stale');
  }
  function loadStatus() {
    return fetchJSON(CFG.status).then(function (j) {
      if (!isObj(j)) { var e = new Error('unexpected'); e.kind = 'parse'; throw e; }
      S.status = j; S.statusErr = null; renderStatus();
      if (S.events) { globalNotices(); if (!S.events.length) renderNoEvents(); }   // sentences that use the interval / activation time
    }, function (e) {
      if (!S.status) { S.statusErr = e; }
      renderStatus();
    });
  }
  function intervalText() {
    var st = S.status || {};
    return num(st.monitor_interval_minutes) && st.monitor_interval_minutes > 0 ? st.monitor_interval_minutes : CFG.defaultInterval;
  }
  function noLiveSentence() {
    var st = S.status || {}, ix = S.index || {}, t = parseTime(st.activated_utc || st.activation_utc || ix.activated_utc || ix.activation_utc);
    return 'We have found no earthquake to map since ' + (t === null ? 'the system was switched on' : ownTime(t)) + '. The system checks every ' + intervalText() + ' minutes.';
  }

  /* ---------------------------------------------------------------- the list */
  function histItem(ev) {
    var t = ev._t;
    var a = el('a', { class: 'hist-item' + (hasMap(ev) ? ' has-map' : ''), href: hashFor(ev.event_id), 'data-id': ev.event_id }, [
      magEl(ev),
      el('span', { class: 'hist-main' }, [el('span', { class: 'hist-place', text: placeWords(ev) }),
        el('span', { class: 'hist-time' }, t === null ? 'time not known' : [el('time', { datetime: new Date(t).toISOString(), title: utcTime(t), text: ownTime(t).replace(' your time', '') }), ' · ' + since(t)])]),
      el('span', { class: 'hist-tags' }, eventBadges(ev))
    ]);
    a.addEventListener('click', function (e) {
      if (location.hash === a.getAttribute('href')) { e.preventDefault(); focusEvent(); }
    });
    return a;
  }
  /* a part of the page is written again every 5 minutes: the reader who stands on a link or button in it keeps the place */
  function keepFocus(box, f) {
    var a = document.activeElement, on = a && a !== document.body && box.contains(a), h = on && a.getAttribute('href'), t = on && a.textContent; f(); if (!on) return;
    var c = Array.prototype.filter.call(box.querySelectorAll(h ? 'a' : 'button'), function (n) { return h ? n.getAttribute('href') === h && n.textContent === t : n.textContent === t; }), n = c[0] || (h ? Array.prototype.filter.call(box.querySelectorAll('a'), function (x) { return x.getAttribute('href') === h && x.getAttribute('tabindex') !== '-1'; })[0] : null);
    if (n && n.focus) n.focus({ preventScroll: true });
  }
  function renderHistory() { keepFocus($('filter'), function () { keepFocus($('history-body'), listAgain); }); }
  function listAgain() {
    var box = clear($('history-body')), f = clear($('filter'));
    if (!S.events) { box.appendChild(el('p', { class: 'muted', text: 'The list is not available right now.' })); return; }
    if (!S.events.length) { box.appendChild(el('p', { class: 'muted', text: 'No earthquake in the list yet.' })); return; }
    var maps = S.events.filter(hasMap), list = S.only ? maps : S.events;
    var btn = function (text, on, only) { return el('button', { type: 'button', 'aria-pressed': on ? 'true' : 'false', text: text, onclick: function () { S.only = only; renderHistory(); var b = $('filter').childNodes[only ? 1 : 0]; if (b && b.focus) b.focus(); } }); };
    add(f, [btn('All (' + S.events.length + ')', !S.only, false), btn('With a map (' + maps.length + ')', S.only, true)]);
    var page = S.view.eventId ? 4 : CFG.historyPage, shown = S.showAll || S.only ? list : list.slice(0, page), ol = el('ol', { class: 'hist-list' });
    var open = S.view.eventId && list.filter(function (e) { return e.event_id === S.view.eventId; })[0]; if (open && shown.indexOf(open) < 0) shown = shown.concat([open]);
    shown.forEach(function (ev) { ol.appendChild(el('li', null, histItem(ev))); });
    box.appendChild(ol);
    if (shown.length < list.length) {
      box.appendChild(el('button', { type: 'button', class: 'btn more', text: 'Show all ' + list.length + ' earthquakes',
        onclick: function () { S.showAll = true; renderHistory(); var n = $('history-body').querySelectorAll('.hist-item')[page]; if (n) n.focus(); } }));
    }
    var nTwice = S.events.filter(function (e) { return !!newEntry(e, S.all); }).length, nGone = S.events.filter(isWithdrawn).length;      // v23: an earthquake under two numbers counts once
    var nLive = S.events.filter(function (e) { return e.kind === 'live'; }).length - nTwice, nDemo = S.events.filter(function (e) { return e.kind === 'historical_demonstration'; }).length;
    box.appendChild(el('p', { class: 'fine', text: nLive + (nLive === 1 ? ' earthquake' : ' earthquakes') + ' found by the live system' + (nDemo ? ', ' + nDemo + (nDemo === 1 ? ' example' : ' examples') + ' from the past' : '') + '.' +
      (nGone ? ' ' + nGone + (nGone === 1 ? ' was' : ' were') + ' withdrawn by USGS and ' + (nGone === 1 ? 'is' : 'are') + ' not on the world map.' : '') + (nTwice ? ' ' + (nTwice === 1 ? 'One earthquake stands' : nTwice + ' earthquakes stand') + ' in the list twice, because USGS changed the number.' : '') + ' Times are your own time.' }));
    markCurrent();
  }
  function markCurrent() {
    var items = document.querySelectorAll('.hist-item');
    for (var i = 0; i < items.length; i++) {
      if (items[i].getAttribute('data-id') === S.view.eventId) items[i].setAttribute('aria-current', 'true');
      else items[i].removeAttribute('aria-current');
    }
  }

  /* ---------------------------------------------------------------- start page: newest earthquake, newest map, world map */
  function cardHead(ev, over) {
    return [el('p', { class: 'over', text: over }), el('div', { class: 'ev-line' }, [magEl(ev), el('div', null, [el('h2', null, el('a', { href: hashFor(ev.event_id), text: placeWords(ev) })), el('p', null, whenEl(ev.origin_time_utc))])]),
      ev.kind === 'historical_demonstration' ? el('p', { class: 'outcome', text: 'An example from the past, made later to show what this page gives.' }) : null];
  }
  function smallCard(ev, over) {
    var w = hasMap(ev) ? ['Do not use the map of this earthquake for decisions. ', 'At least half of the shaken land differs, in one way or more, from the places our method learned from.'] : stateWords(ev);
    return el('article', { class: 'card' }, el('div', { class: 'card-in' }, cardHead(ev, over).concat([el('p', { class: 'outcome' }, [w[0] ? el('strong', { text: w[0] }) : null, w[1]]),
      el('a', { class: 'txt-link', href: hashFor(ev.event_id), text: 'More about this earthquake' })])));
  }
  function mapCard(ev, over) {
    var lvl = S.levels[ev.event_id], up = updateState(ev), box = el('article', { class: 'card card-map' }), inner = el('div', { class: 'card-in' }, cardHead(ev, over));
    if (lvl !== undefined && lvl !== 'within') inner.appendChild(el('p', { class: 'outcome' }, [el('strong', { text: 'Take extra care with this map. ' }), lvl === 'warning' ? 'Part of the shaken land differs, in one way or more, from the places our method learned from.' : 'We do not know how well our method fits this land.']));
    if (up) inner.appendChild(el('p', { class: 'outcome', text: NEWER[up][0] + '. The map is from an earlier version.' }));
    inner.appendChild(el('a', { class: 'go', href: hashFor(ev.event_id), text: 'See the map' }));
    box.appendChild(inner);
    var r = revisionsOf(ev).filter(function (x) { return x.revision_key === ev.latest_ready_revision; })[0], url = manifestURL(ev, r);
    if (typeof lvl === 'string') getManifest(url).then(function (man) {
      var a = pic(man, 'web_small');
      if (!a || !inner.parentNode || inner.parentNode.firstChild !== inner) return;
      var cap = el('p', { class: 'thumb-cap', text: 'Computer estimate: the redder, the more likely. It does not show landslides that have happened.' }), img = el('img', { src: a.url, alt: '', decoding: 'async' }), th = el('a', { class: 'thumb', href: hashFor(ev.event_id), tabindex: '-1', 'aria-hidden': 'true' }, img);
      img.addEventListener('error', function () { [th, cap].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); });
      box.insertBefore(th, inner); box.insertBefore(cap, inner);
    }, function () { /* the card stays without a picture */ });
    return box;
  }
  /* the newest map that may be shown as a picture: live earthquakes first, then examples; maps that are not reliable are passed over */
  function pickMap() {
    var c = (S.events || []).filter(hasMap), live = c.filter(function (e) { return e.kind === 'live'; }), list = live.concat(c.filter(function (e) { return e.kind !== 'live'; }));
    for (var i = 0; i < list.length; i++) if (S.levels[list[i].event_id] !== 'not reliable') return { ev: list[i], passed: i > 0 };
    return null;
  }
  function renderHome() { keepFocus($('home-cards'), homeAgain); }
  function homeAgain() {
    var box = clear($('home-cards')), a = firstEvent(), p = pickMap();
    if (!a) { renderNoEvents(); return; }
    a = oldEntry(a, S.all) || a;        // USGS renumbered it and only the old number has maps: one earthquake, one card
    var first = a.kind === 'historical_demonstration' ? 'Newest example' : 'Newest earthquake', b = p && p.ev;
    if (b === a) box.appendChild(mapCard(a, first));
    else {
      box.appendChild(smallCard(a, first));
      if (b) box.appendChild(mapCard(b, b.kind === 'historical_demonstration' ? 'An example with a map' : p.passed ? 'Newest earthquake with a map (newer maps are not reliable)' : a.status === 'no_map' && tooWeak(a) ? 'Newest earthquake with a map' : 'Another earthquake, ' + (b._t === null ? 'earlier' : since(b._t)) + ', with a map'));
      else if ((S.events || []).some(hasMap)) box.appendChild(el('p', { class: 'fine', text: 'None of the maps in the list is reliable enough to be shown here.' }));
    }
    renderWorld();
  }
  function renderNoEvents() {
    S.view.eventId = null; S.view.sig = null;
    add(clear($('home-cards')), el('article', { class: 'card' }, el('div', { class: 'card-in' }, [el('h2', { text: 'No earthquake yet' }), el('p', { class: 'outcome', text: noLiveSentence() }),
      el('p', { class: 'fine', text: 'Maps appear here by themselves when an earthquake of magnitude ' + $('about-minmag').textContent + ' or larger with a USGS shaking map has been processed.' })])));
    renderWorld();
    document.title = 'RapidLS: landslide maps after earthquakes, and heavy rain';
  }
  function renderWorld() {
    var box = $('world'); if (!M || !box) return;
    var first = firstEvent(), list = (S.events || []).filter(function (e) { return !isWithdrawn(e) && !oldEntry(e, S.all); });      // two numbers of one earthquake: one point, the one with maps
    first = first && (oldEntry(first, S.all) || first);
    M.pins(box, 'quakes', list.map(function (e) {
      var m = hasMap(e);
      return { lon: e.lon, lat: e.lat, cls: (m ? S.levels[e.event_id] === 'not reliable' ? 'maps bad' : 'maps' : 'none') + (e === first ? ' newest' : ''), d: Math.max(8, Math.round(9 + 5 * ((num(e.magnitude) ? e.magnitude : 5.5) - 5.5))), href: hashFor(e.event_id), title: titleWords(e) + (m && S.levels[e.event_id] === 'not reliable' ? ' (map, not reliable)' : m && S.levels[e.event_id] && S.levels[e.event_id] !== 'within' ? ' (map, less certain)' : m ? ' (map)' : ' (no map)'), rank: (e === first ? 3 : 0) + (m ? 2 : 0),
        label: m || e === first ? shortPlace(e) + ' ' + (num(e.magnitude) ? e.magnitude.toFixed(1) : '') : null, small: e === first ? 'newest' + (m ? '' : ', no map') : e.kind === 'historical_demonstration' ? 'past example' : m && S.levels[e.event_id] === 'not reliable' ? 'not reliable' : m && S.levels[e.event_id] && S.levels[e.event_id] !== 'within' ? 'less certain' : null };
    })).then(function () {
      var k = function (cls, d, t) { return el('span', null, [part(el('span', { class: 'pin ' + cls }, el('i')), { '--d': d + 'px' }), t]); }, n = list.filter(hasMap).length, un = list.filter(function (e) { return hasMap(e) && S.levels[e.event_id] === 'not reliable'; }).length;
      add(clear($('world-key')), [k('maps', 10, list.length ? n + ' of ' + list.length + ' earthquakes with a map' : 'earthquake with a map'), un ? k('maps bad', 10, un + ' of these not reliable') : null, k('none', 10, 'checked, no map'), k('rain', 9, 'heavy rain or snow')]);
    }).catch(function () { var f = box.parentNode; if (f) f.hidden = true; });      // without the outline the list below is enough
  }

  /* ---------------------------------------------------------------- routing */
  function hashFor(id, rev) { return '#e=' + encodeURIComponent(id) + (rev ? '&r=' + encodeURIComponent(rev) : ''); }
  function readHash() {
    var h = location.hash.replace(/^#/, '');
    if (!/(^|&)e=/.test(h)) return null;
    var out = { e: null, r: null };
    h.split('&').forEach(function (kv) {
      var i = kv.indexOf('='); if (i < 0) return;
      var k = kv.slice(0, i), v;
      try { v = decodeURIComponent(kv.slice(i + 1)); } catch (x) { v = ''; }
      if (k === 'e') out.e = v; else if (k === 'r') out.r = v;
    });
    return out;
  }
  function focusEvent() {
    var sec = $('event');
    try { sec.focus({ preventScroll: true }); } catch (x) { sec.focus(); }
    sec.scrollIntoView({ behavior: 'auto', block: 'start' });
  }
  function toAnchor() {                // the page was opened with #rain, #about ...: go there once it has its height
    var m = /^#([a-z-]+)(=|$)/.exec(location.hash), n = m && m[1] !== 'e' ? $(m[1]) : null;
    if (n) n.scrollIntoView({ block: 'start' });
  }
  function showStart(userNav) {
    var was = S.view.eventId;
    ++S.token; S.view.eventId = null; S.view.sig = null; S.view.lvl = null; S.view.shown = true;
    $('event').hidden = true; clear($('event-body')); $('home').hidden = false;
    document.title = 'RapidLS: landslide maps after earthquakes, and heavy rain';
    renderHistory(); renderHome();
    if (userNav && was) window.scrollTo(0, S.homeY);
  }
  function showEvent(ev, rev, userNav) {
    if (!S.view.eventId) S.homeY = window.pageYOffset || 0;
    $('home').hidden = true; $('event').hidden = false; S.view.shown = true;
    headFor(ev); renderEvent(ev, rev);
    if (userNav && !S.noFocus) focusEvent();
    S.noFocus = false;
  }
  /* now, only from loadIndex: null, or the new entry of the earthquake shown before, when USGS renamed it (v23). The page then goes on also
     when the address names a part of the page, such as #rain */
  function route(userNav, now) {
    if (!S.events) return;
    var h = readHash();
    if (now === undefined && h === null && location.hash.length > 1 && S.view.shown) { if (/^#rain/.test(location.hash)) document.title = 'Heavy rain or snow · RapidLS'; return; }   // a part of the page such as #about: keep the view
    var ev = null, rev = null;
    clearNotice('badhash'); clearNotice('renamed');
    if (h && h.e) {
      ev = idOK(h.e) ? findEvent(h.e) : null;
      var old = ev || !idOK(h.e) ? null : S.all.filter(function (e) { return e.event_id === h.e; })[0];
      if (old) {
        ev = successor(old, S.all); sayRenamed(old.event_id, ev);
      } else if (!ev) setNotice('badhash', 'warn', 'The earthquake in this address is not in the published list. The start page is shown instead.');
      else rev = idOK(h.r) ? h.r : null;
    }
    if (!ev && now) { ev = now; sayRenamed(S.view.eventId, now); }
    if (ev) showEvent(ev, rev, userNav); else showStart(userNav);
  }

  /* ---------------------------------------------------------------- one earthquake */
  function factRow(dl, term, value) {
    if (value === null || value === undefined || value === '') return;
    dl.appendChild(el('div', null, [el('dt', { text: term }), el('dd', null, value)]));
  }
  /* every number and name of the record, closed below the map: nothing of today's page is left out */
  function fillFacts(box, ev, man, rev) {
    clear(box);
    var dl = el('dl', { class: 'facts' }), m = man || {}, origin = m.origin_time_utc || ev.origin_time_utc;
    factRow(dl, 'Origin time', origin ? timeEl(origin, true) : 'unknown');
    // the current USGS magnitude first; the one the shown maps were made with is named when it is another (v23)
    var mag = num(m.magnitude) ? m.magnitude : ev.magnitude, made = num(mag) ? mag.toFixed(1) + (m.magnitude_type ? ' (' + str(m.magnitude_type, 12) + ')' : '') : 'not stated';
    factRow(dl, 'Magnitude', num(mag) && num(ev.magnitude) && ev.magnitude.toFixed(1) !== mag.toFixed(1) ? ev.magnitude.toFixed(1) + ' at USGS now; these maps were made with ' + made : made);
    if (num(m.depth_km)) factRow(dl, 'Depth', fmtNum(m.depth_km) + ' km');
    var at = fmtLatLon(num(m.lat) ? m.lat : ev.lat, num(m.lon) ? m.lon : ev.lon);
    factRow(dl, 'Centre (epicentre)', movedKm(m, ev) > 5 ? fmtLatLon(ev.lat, ev.lon) + ' at USGS now; these maps were made with ' + at : at);
    var link = usgsURL(m.usgs_event_page) || usgsFromId(ev.event_id);
    factRow(dl, 'Event ID', add(el('span'), [str(ev.event_id, 80), link ? ' · ' : null, link ? el('a', { href: link, target: '_blank', rel: 'noopener', text: 'USGS event page' }) : null]));
    if (isObj(m.shakemap)) {
      var sm = m.shakemap, bits = ['version ' + str(sm.version !== undefined ? sm.version : '?', 12)];
      if (sm.source) bits.push('source ' + str(sm.source, 20));
      if (sm.map_status) bits.push(str(sm.map_status, 20));
      var smt = fmtUTC(sm.process_timestamp);
      factRow(dl, 'Shaking map (ShakeMap)', 'USGS ShakeMap ' + bits.join(', ') + (smt ? '; updated by USGS ' + smt : ''));
    } else if (rev) factRow(dl, 'Shaking map (ShakeMap)', 'USGS ShakeMap ' + revLabel(rev));
    if (man) mapFacts(dl, man, rev);
    var d = el('details', { class: 'more-facts' }, [el('summary', { text: 'Facts for specialists' }), el('div', { class: 'facts-in' }, dl)]);
    if (S.openFacts) d.open = true;
    d.addEventListener('toggle', function () { S.openFacts = d.open; });
    if (man) sourcesOf(d.lastChild, man);
    box.appendChild(d);
  }
  function mapFacts(dl, man, rev) {
    var s = isObj(man.summary) ? man.summary : {}, lvl = levelOf(man), L = isObj(man.legend) && isObj(man.legend.change) ? man.legend.change : {};
    factRow(dl, 'What a value is', 'Relative likelihood that a 90 m cell is mostly landslide (not calibrated). Read the classes as a ranking of places, not as the chance of a landslide.');
    factRow(dl, 'Class limits', 'low: below 0.005; moderate: 0.005 to 0.01; elevated: 0.01 to 0.02; high: 0.02 and above');
    factRow(dl, 'Class limits, difference map', 'odds after divided by odds before; little or no change: below 1.5; raised: 1.5 to below 3; strongly raised: 3 and above');
    if (typeof L.change_label === 'string' && L.change_label) factRow(dl, 'Status of the difference map', str(L.change_label, 200) + '.');
    if (num(s.area_mmi5_km2)) factRow(dl, 'Land with shaking level (MMI) 5 or more', fmtArea(s.area_mmi5_km2) + ' km²');
    if (num(s.max_mmi)) factRow(dl, 'Highest shaking level on the ShakeMap (MMI)', s.max_mmi.toFixed(1));
    factRow(dl, 'How much land slid', 'Not known. This method cannot tell. On 27 past earthquakes its totals were higher than the area of the mapped landslides every time, about 20 times in the middle case (both counted as 90 m cells at least half landslide; large parts of the totals were approximated).');
    if (lvl) factRow(dl, 'Applicability check', (lvl === 'within' ? 'within the conditions of the training earthquakes' : str(lvl, 40)) + (num(s.applicability_outside_share) ? '; ' + (100 * s.applicability_outside_share).toFixed(1) + ' % of the shaken land lies outside the training range in at least one input' : '') +
      '. This check looks at slope, rock, climate and the other inputs one by one. It does not say how good the map is; the report gives the details.');
    if (isObj(man.model)) {
      var mb = [str(man.model.model_id || 'not stated', 20) + ' (frozen)'];
      if (man.model.tool_version) mb.push('rapidls ' + str(man.model.tool_version, 20));
      if (man.model.bulletin_version) mb.push('bulletin ' + str(man.model.bulletin_version, 20));
      factRow(dl, 'Model', mb.join(', '));
    }
    if (isObj(man.processing) && parseTime(man.processing.finished_utc) !== null) factRow(dl, 'Maps made', add(el('span'), [timeEl(man.processing.finished_utc), num(man.processing.seconds) ? ' (in ' + Math.round(man.processing.seconds) + ' s)' : '']));
    if (parseTime(man.published_utc) !== null) factRow(dl, 'Published', timeEl(man.published_utc));
    if (rev && rev.revision_key) factRow(dl, 'Revision key', str(rev.revision_key, 80));
    var g = isObj(man.data_gaps) ? man.data_gaps : null;
    if (g) factRow(dl, 'Road and place data', Object.keys(g).map(function (k) { return (GAPS[k] ? GAPS[k][0] : str(k, 40).replace(/_/g, ' ')) + ': ' + str(g[k], 200); }).join('; '));
  }
  function sourcesOf(box, man) {
    [['Notes of the system', man.notes], ['Sources of these maps and reports (from the published record)', man.attribution]].forEach(function (x) {
      var t = (Array.isArray(x[1]) ? x[1] : []).filter(function (y) { return typeof y === 'string' && y; }); if (!t.length) return;
      box.appendChild(el('h3', { text: x[0] })); box.appendChild(el('ul', { class: 'summary-list' }, t.map(function (y) { return el('li', { text: str(y, 400) }); })));
    });
  }

  function latestWithMaps(except) {
    var list = S.events || [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.event_id !== except && !isWithdrawn(e) && (idOK(e.latest_ready_revision) || e.status === 'ready')) return e;
    }
    return null;
  }
  function eventStatusNotices(box, ev, chosen, revs) {
    var st = ev.status, haveReady = !!(chosen && chosen.status === 'ready'), why = reasonOf(ev);
    if (haveReady && revs.length && revs[0].status !== 'ready' && NEWER[revs[0].status]) return;   // said above the map (renderManifest)
    var below = chosen && chosen.revision_key === ev.latest_ready_revision ? ' The map below is from the last version that has one.' : '';
    var other = haveReady || st === 'ready' ? null : latestWithMaps(ev.event_id);
    if (haveReady) {
      if (st === 'processing') box.appendChild(notice('', 'We are making a new version of our map.' + below));
      else if (st === 'no_map') box.appendChild(notice('warn', 'The newest version gave no map' + (why ? ' (' + why.replace(/\.$/, '') + ')' : '') + '.' + below));
      else if (st === 'failed') box.appendChild(notice('warn', 'We could not make the newest version of our map' + failWords(ev) + '.' + below));
      else if (st !== 'ready') box.appendChild(notice('', 'Status of this earthquake: ' + str(st || 'not stated', 40) + '.'));
    } else if (st !== 'ready') {
      var w = stateWords(ev);
      box.appendChild(el('p', { class: 'answer' + (st === 'failed' ? ' bad' : '') }, [w[0] ? el('strong', { text: w[0] }) : null, w[1]]));
    }
    if (other) box.appendChild(el('p', { class: 'other' }, ['Newest earthquake with a map: ', el('a', { href: hashFor(other.event_id), text: titleWords(other) }), other._t === null || other._t === undefined ? '' : ', ' + since(other._t), el('span', { class: 'other-bad', 'data-id': other.event_id, text: otherBad(other.event_id) }),
      other.kind === 'historical_demonstration' ? ' (an example from the past).' : '.']));
  }

  /* 26 Dec 2026: which entry the closed version menu shows: the version on the page. Without any ready version (current is null)
     every entry is disabled and the browser selects none, so the menu was empty; it then shows the newest one */
  function menuIndex(revs, current) {
    if (!current) return revs.length ? 0 : -1;
    for (var i = 0; i < revs.length; i++) if (revs[i].revision_key === current.revision_key) return i;
    return -1;
  }
  function revLabel(r) {
    var base = r && r.shakemap_version !== undefined && r.shakemap_version !== null && r.shakemap_version !== '' ? 'version ' + str(r.shakemap_version, 12) + (r._src ? ' (' + str(r._src, 12) + ')' : '') : 'revision ' + str(r && r.revision_key, 60);
    // 8 Dec 2026: two revisions can share a ShakeMap version and differ only in the bulletin version (b4, b5); name it
    var b = r && typeof r.revision_key === 'string' ? /__(b\d{1,3})$/.exec(r.revision_key) : null;
    return b && base.indexOf('version ') === 0 ? base + ', bulletin ' + b[1] : base;
  }
  /* "Version 4 (newest)"; the report number only when two entries share a shaking map, the network only when there is more than one */
  function verText(r, newest, revs) {
    var b = /__(b\d{1,3})$/.exec(r.revision_key || ''), twin = (revs || []).some(function (x) { return x !== r && x.shakemap_version === r.shakemap_version && x._src === r._src; });
    var t = r.shakemap_version !== undefined && r.shakemap_version !== null && r.shakemap_version !== '' ? 'Version ' + str(r.shakemap_version, 12) + (r._src ? ' (' + str(r._src, 12) + ')' : '') + (twin && b ? ', report ' + b[1] : '') : 'Version ' + str(r.revision_key, 60);
    if (r.status !== 'ready') t += ': ' + ({ processing: 'being made', no_map: 'no map', failed: 'error' }[r.status] || 'status not known');
    return t + (newest ? ' (newest)' : '');
  }
  function triedVersions(revs) {       // finished shaking maps; a second report on the same shaking map does not count again
    var seen = {}; revs.forEach(function (r) { if (r.status !== 'processing') seen[(r._src || '') + '/' + r.shakemap_version] = 1; });
    revs.forEach(function (r) { if (r.status === 'processing') delete seen[(r._src || '') + '/' + r.shakemap_version]; });
    return Object.keys(seen).length;
  }
  function verName(r, revs) { var t = verText({ revision_key: r.revision_key, shakemap_version: r.shakemap_version, _src: r._src, status: 'ready' }, false, (revs || []).filter(function (x) { return x.revision_key !== r.revision_key; })); return t.charAt(0).toLowerCase() + t.slice(1); }
  function revisionPicker(ev, revs, current) {
    var sel = el('select', { id: 'rev-select', 'aria-describedby': 'rev-note' }), shown = menuIndex(revs, current);
    revs.forEach(function (r, i) {
      var o = el('option', { value: r.revision_key, text: verText(r, i === 0, revs) });
      if (r.status !== 'ready') o.disabled = true;
      if (i === shown) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', function () {
      S.noFocus = true;
      S.keepPlace = { top: sel.getBoundingClientRect().top };      // restorePlace() puts the menu back there and keeps focus on it
      location.replace(hashFor(ev.event_id, sel.value));
    });
    return el('div', { class: 'rev' }, [el('label', { for: 'rev-select', text: 'Map version' }), sel,
      el('p', { class: 'fine', id: 'rev-note', text: (current && current.status === 'ready' ? 'This page is about ' + verName(current, revs) + (current._p ? ', published on ' + dayWords(current._p) + (onUTC(current._p) ? '' : ' (your time)') : '') + '. ' : '') + 'When USGS changes its shaking map, we make our map again. The first maps of an earthquake can still change a lot.' +
        (revs.some(function (r) { return r._src; }) ? ' The letters in brackets name the network that made the shaking map.' : '') })]);
  }
  function restorePlace() {
    var k = S.keepPlace, body = $('event-body');
    if (!k) return;
    S.keepPlace = null;
    if (body) body.style.minHeight = '';
    var sel = $('rev-select');
    if (!sel) return;
    window.scrollBy(0, sel.getBoundingClientRect().top - k.top);
    try { sel.focus({ preventScroll: true }); } catch (x) { sel.focus(); }
  }

  function renderEvent(ev, reqRev) {
    var token = ++S.token;
    if (S.view.eventId !== ev.event_id) S.view.map = null;      // another earthquake: its first map again
    S.view.eventId = ev.event_id; S.view.sig = ev._sig; S.view.rev = reqRev || null; S.view.lvl = reqRev && reqRev !== ev.latest_ready_revision ? 'reading' : false;
    renderHistory();
    document.title = titleWords(ev) + ' – RapidLS';
    var body = $('event-body');
    if (S.keepPlace) body.style.minHeight = body.offsetHeight + 'px';      // while another version loads, keep the old height
    clear(body);
    body.appendChild(el('div', { class: 'ev-head' }, [
      el('h1', { class: 'ev-title', id: 'ev-title' }, [magEl(ev), el('span', { class: 'vh', text: ', ' }), el('span', { text: placeWords(ev) })]),
      el('span', { class: 'tags' }, eventBadges(ev))
    ]));
    var t = ev._t === undefined ? parseTime(ev.origin_time_utc) : ev._t, link = usgsURL(ev.usgs_event_page) || usgsFromId(ev.event_id);
    body.appendChild(el('p', { class: 'ev-meta' }, [el('span', { class: 'ev-when' }, whenEl(ev.origin_time_utc)), t !== null && !onUTC(t) ? el('span', { text: utcTime(t) }) : null, link ? el('a', { href: link, target: '_blank', rel: 'noopener', text: 'USGS page of this earthquake' }) : null]));
    if (ev.kind === 'historical_demonstration') body.appendChild(el('div', { class: 'notice notice-demo' }, el('p', null, [el('strong', { text: 'An example from the past. ' }),
      'We made these maps later, with the same automatic system, to show what this page gives. We did not make them when the earthquake happened. This is not a live result.'])));
    var statusBox = el('div'), content = el('div', { class: 'ev-content' }), facts = el('div', { class: 'facts-box' });
    [statusBox, content, facts].forEach(function (n) { body.appendChild(n); });

    var revs = revisionsOf(ev), chosen = null, i;
    if (reqRev) {
      for (i = 0; i < revs.length; i++) if (revs[i].revision_key === reqRev) chosen = revs[i];
      if (!chosen) statusBox.appendChild(notice('warn', 'The map version in this address is not published. The last version with a map is shown.'));
    }
    if (!chosen && idOK(ev.latest_ready_revision)) {
      for (i = 0; i < revs.length; i++) if (revs[i].revision_key === ev.latest_ready_revision) chosen = revs[i];
    }
    if (!chosen) chosen = revs.filter(function (r) { return r.status === 'ready'; })[0] || null;
    var gone = isWithdrawn(ev), hasMaps = !!(chosen && chosen.status === 'ready'), shown = !gone || !!(reqRev && chosen && chosen.revision_key === reqRev);
    fillFacts(facts, ev, null, chosen || revs[0]);
    var note = changeNotice(ev, hasMaps, shown);
    if (note) statusBox.appendChild(note);
    if (!gone) eventStatusNotices(statusBox, ev, chosen, revs);
    if (!shown) { restorePlace(); return; }      // v23: the maps of a withdrawn earthquake open only by their own link

    if (!chosen) {                       // no version has a map: no menu, only how many were looked at
      if (ev.status === 'ready') content.appendChild(notice('warn', 'No published version of this earthquake was found in the list.'));
      var n = triedVersions(revs);
      if (n > (ev.status === 'processing' ? 0 : 1)) content.appendChild(el('p', { class: 'fine tried', text: 'We looked at ' + n + (n === 1 ? ' version' : ' versions') + ' of the shaking map' + (ev.status === 'processing' ? ' before. ' + (n === 1 ? 'It gave no map.' : 'None gave a map.') : '. None gave a map.') }));
      restorePlace();
      return;
    }
    if (chosen.status !== 'ready') {
      content.appendChild(notice('', 'This version of the map (' + verName(chosen, revs) + ') is ' + ({ processing: 'being made', no_map: 'without a map', failed: 'without a map, because of an error' }[chosen.status] || 'not ready') + '.'));
      if (revs.length > 1) content.appendChild(revisionPicker(ev, revs, chosen));
      restorePlace();
      return;
    }
    loadRevision(ev, revs, chosen, token, content, facts, []);
  }

  function loadRevision(ev, revs, rev, token, content, facts, notes) {
    clear(content).appendChild(loadingBox('Loading the map…'));
    var slow = setTimeout(function () { setLoadingText(content, 'Still loading the map… the connection seems slow.'); }, CFG.slowMs);
    var url = manifestURL(ev, rev);
    getManifest(url).then(function (man) {
      clearTimeout(slow);
      if (token !== S.token) return;
      renderManifest(ev, revs, rev, man, url, content, facts, notes);
    }, function (e) {
      clearTimeout(slow);
      if (token !== S.token) return;
      var tried = notes.tried || [];
      tried = tried.concat([rev.revision_key]);
      var next = revs.filter(function (r) { return r.status === 'ready' && tried.indexOf(r.revision_key) === -1; })[0];
      if (next) {
        var n2 = notes.concat(['The map of ' + verName(rev, revs) + ' could not be loaded right now (' + errText(e) + '). You see ' + verName(next, revs) + ' instead.']);
        n2.tried = tried;
        loadRevision(ev, revs, next, token, content, facts, n2);
      } else {
        clear(content);
        notes.forEach(function (t) { content.appendChild(notice('warn', t)); });
        content.appendChild(el('div', { class: 'notice notice-err' }, [
          el('p', { text: 'The map of this earthquake could not be loaded right now (' + errText(e) + '). Please try again in a few minutes.' }),
          el('p', null, retryButton(function () { renderEvent(ev, S.view.rev); }))
        ]));
        restorePlace();
      }
    });
  }

  function renderManifest(ev, revs, rev, man, url, content, facts, notes) {
    var base = url.slice(0, url.lastIndexOf('/') + 1), token = S.token;
    clear(content);
    fillFacts(facts, ev, man, rev);
    notes.forEach(function (t) { content.appendChild(notice('warn', t)); });
    var latestReady = null;
    revs.forEach(function (r) { if (r.revision_key === ev.latest_ready_revision) latestReady = r; });
    if (!latestReady) latestReady = revs.filter(function (r) { return r.status === 'ready'; })[0] || null;
    var newest = revs[0], own = latestReady && latestReady.revision_key === rev.revision_key;
    if (newest && newest.revision_key !== rev.revision_key && newest.status !== 'ready' && NEWER[newest.status]) {
      var why = reasonOf(newest), tail = ' The map below is ' + verName(rev, revs) + (own ? ', the last one that worked.' : ', an earlier one.');
      var again = revs.some(function (x) { return x !== newest && x.status === 'ready' && x.shakemap_version === newest.shakemap_version && x._src === newest._src; });      // the same shaking map once more: only our report or method is new
      var t = {
        failed: ['warn', 'The newest version failed. ', (again ? 'We tried to make this map and its report again and could not' : 'We could not make a map from the newest shaking map') + failWords(newest) + '.'],
        processing: ['', 'A new version is being made. ', again ? 'We are making this map and its report again. They appear here when they are ready.' : 'There is a newer shaking map. Our new map appears here when it is ready.'],
        no_map: ['warn', 'The newest version has no map. ', noMapWords(newest)[1]]
      }[newest.status], back = latestReady && !own && !notes.length;
      content.appendChild(notice(t[0], [el('strong', { text: t[1] }), t[2] + tail, back ? ' ' : null, back ? el('a', { href: hashFor(ev.event_id), text: 'Show the last one that worked' }) : null]));
    } else if (!notes.length && latestReady && !own) {
      content.appendChild(notice('', ['You are looking at an earlier version (' + verName(rev, revs) + '). ', el('a', { href: hashFor(ev.event_id, isWithdrawn(ev) ? latestReady.revision_key : null), text: 'Show the newest version with a map' }), '.']));
    }
    if (man.status && man.status !== 'ready') content.appendChild(notice('warn', 'This version is marked "' + str(man.status, 30) + '" in its record; some files may be missing.'));

    var s = isObj(man.summary) ? man.summary : {}, lvl = levelOf(man), md = artifact(man, base, 'bulletin_en_md'), gone = isWithdrawn(ev), bad = gone || lvl === 'not reliable';
    S.view.lvl = lvl; paintHead(ev);
    var meta = $('event-body').querySelector('.ev-meta'); if (meta && num(man.depth_km) && !meta.querySelector('.depth')) meta.insertBefore(el('span', { class: 'depth', text: 'Depth ' + Math.round(man.depth_km) + ' km' }), meta.querySelector('a'));
    var table = null, flat = false, ans = el('p', { class: 'answer' }), care = el('div'), grid = el('div', { class: 'ev-grid' });
    var say = function (t) {
      if (t) table = t;
      var a = answerWords(lvl, s.applicability_outside_share, table); if (a.bad) ans.className = 'answer bad'; if (S.view.map === 'change' && !a.bad) a = { strong: flat ? 'On this map this earthquake raised the result little: less than 1.5 times.' : 'Purple marks the places where this earthquake raised the result.', text: (flat ? ' This does not mean safe: a place can be red on the first map because of the land itself.' : ' This does not mean that landslides are most likely there.') + ' This is a computer estimate. It does not show landslides that have happened.', care: a.care }; add(clear(ans), [el('strong', { text: a.strong }), a.text]); var red = grid.querySelector('.red-point'); if (red) red.hidden = S.view.map === 'change';
      if (a.bad || a.care) add(clear(care), el('div', { class: a.bad ? 'under-bad' : 'notice notice-warn care' }, [a.care ? el('p', null, [el('strong', { text: a.care.slice(0, a.care.indexOf('.') + 1) }), a.care.slice(a.care.indexOf('.') + 1)]) : null, el('p', { class: 'fine', text: 'This check looks at slope, rock, climate and the other inputs one by one. It does not say how good the map is; the report gives the details.' })]));
    };
    if (!gone) { content.appendChild(ans); content.appendChild(care); say(null); }      // a withdrawn earthquake: the note above says that these maps must not be used
    var text = md ? getText(md.url) : Promise.reject(new Error('no report text'));
    text.then(function (x) { if (token !== S.token) return; flat = !!changeTableNote(x); say(classTable(x)); }, function () { /* the general sentence stays */ });
    var gaps = dataGaps(man); if (gaps) content.appendChild(gaps);

    var viewer = null, show = function () { var v = viewer = mapViewer(man, base, ev, rev, text, function () { say(null); }); clear(grid); add(grid, [v.map, el('div', { class: 'ev-words' }, [v.words, trust(man, bad)])]); say(null); };
    if (lvl === 'not reliable') {        // the picture only after the reader asks for it (D4)
      add(grid, el('div', { class: 'ask' }, [el('p', { text: 'We hide this map at first, because its colours can mislead.' }), el('button', { type: 'button', class: 'btn', text: 'Show the map anyway', onclick: function () { show(); var b = grid.querySelector('[role="tab"][aria-selected="true"]'); if (b) b.focus(); } })]));
    } else show();
    content.appendChild(grid);

    var left = el('div', { class: 'ev-more' });
    var places = el('div'); left.appendChild(places);
    if (!bad) {
      var file = artifact(man, base, 'villages_csv'), ov = pic(man, 'web_overlay'), none = function () { return null; };
      Promise.all([text.then(villageTable, none), file ? getText(file.url).then(villageFile, none) : null, ov ? fetchJSON(ov.url).catch(none) : null]).then(function (x) {
        if (token !== S.token || !x[0]) return;      // no list without the report
        var f = x[1] || [], same = f.length === x[0].length && f.every(function (v, i) { return Math.abs(v.value - x[0][i].value) < 0.0002 && (v.name === x[0][i].name || v.ascii === x[0][i].name); });      // the file is used only when it says the same as the report
        var towns = same && x[2] && Array.isArray(x[2].towns) ? x[2].towns : null; if (placeList(places, same ? f : x[0], towns, viewer && viewer.web()) && same && viewer) viewer.villages(f, towns ? f.slice(0, 10).map(function (p) { return whereTown(p, towns); }).filter(Boolean) : []);
      });
    }
    left.appendChild(bulletins(man, base, ev, rev));
    if (revs.length > 1) left.appendChild(revisionPicker(ev, revs, rev));
    content.appendChild(left);
    var files = otherDownloads(man, base, ev, rev, lvl); if (files) content.appendChild(files);
    restorePlace();
  }

  /* only what is missing is said here; the full record is in the facts */
  var GAPS = { roads: ['Road data (OpenStreetMap)', 'Roads', 'on the map and in the lists'], settlements: ['Settlement data (GeoNames)', 'Towns and villages', 'on the map and in the lists'] };
  function dataGaps(man) {
    var g = isObj(man.data_gaps) ? man.data_gaps : null; if (!g) return null;
    var miss = Object.keys(g).filter(function (k) { return str(g[k]).trim().toLowerCase() !== 'available'; }); if (!miss.length) return null;
    return el('div', { class: 'notice notice-warn gaps' }, miss.map(function (k) {
      var why = str(g[k], 200).trim().replace(/^unavailable\s*:?\s*/i, '');
      return el('p', null, [el('strong', { text: GAPS[k] ? GAPS[k][1] + ' may be missing ' + GAPS[k][2] + '. ' : 'Missing for this map: ' + str(k, 40).replace(/_/g, ' ') + '. ' }), why && why.toLowerCase() !== 'unavailable' ? /OpenStreetMap road service did not answer/.test(why) ? 'The road service (OpenStreetMap) did not answer when this map was made.' : 'Reason: ' + why.replace(/\s*\([^()]*(Error|HTTP)[^()]*\)/, '') + '.' : 'These data were not available.']);
    }));
  }
  function oldBulletin(rev) {          // b1 to b6: with a landslide total and "the only test"; a key that cannot be read counts as old
    var m = /__b(\d+)$/.exec(rev && rev.revision_key || '');
    return !m || +m[1] < 7;
  }

  /* v31: what a re-made report changed, or '' when it is not one. Only when the report that it replaces is in the list and can be opened: b7 after b1 to b6, b8 after b7, for the same shaking map */
  function correctedWords(rev, all) {
    var of = function (r) { var m = /^(.+)__b(\d+)$/.exec(r && r.revision_key || ''); return m ? { base: m[1], n: +m[2] } : null; }, me = of(rev);
    var has = function (test) { return (all || []).some(function (r) { var o = of(r); return o && r.status === 'ready' && o.base === me.base && test(o.n); }); };
    if (me && me.n === 7 && has(function (n) { return n < 7; })) return ' This is a corrected report. It replaces an earlier one for the same shaking map. Only words were changed: the total landslide area was taken out, and a later test and a comparison with slope alone were added. Maps and lists are the same.';
    if (me && me.n === 8 && has(function (n) { return n === 7; })) return ' This is a corrected report. It replaces an earlier one for the same shaking map. Only words were added: a sentence on liability that the licence of the height data requires and, when a map is cut off, a note that says so. Maps and lists are the same.';
    return '';
  }

  /* how far to trust the map: the numbers of today's page and reports, only for the model they were measured with (D4) */
  function trust(man, bad) {           // bad: not reliable or withdrawn; then no word invites to use the colours (review A1, B2)
    var li = function (a, b, cls) { return el('li', cls ? { class: cls } : null, [el('strong', { text: a + ' ' }), b]); }, m2 = isObj(man.model) && man.model.model_id === 'm002';
    return el('section', { class: 'trust', 'aria-labelledby': 'tr-h' }, [el('h2', { id: 'tr-h', text: 'How far can you trust it?' }), el('ul', null, [
      bad ? li('Do not use the colours to choose where to check.', 'What we measured on past earthquakes may not hold for this map. It is a computer estimate and does not show landslides that have happened.') :
        li('Red means: check here first.', 'It does not mean that a landslide was found.' + (m2 ? ' In tests on 18 past earthquakes, landslides covered at least half of the square in about 3 of 100 red squares. In the pale squares it was about 3 of 1,000.' : ''), 'red-point'),
      m2 && !bad ? li('It puts places in order about as well as a map of steep slopes, not better.', 'Score on 27 past earthquakes: both 0.77. On 13 others: our map 0.73, steep slopes 0.74. (0.5 is chance, 1 is perfect.)') : null,
      li('It cannot tell how much land slid.', m2 ? 'On 27 past earthquakes its totals were higher than the mapped landslides every time, typically about 20 times as high.' : null),
      li('Do not compare the colours of two earthquakes.', 'They only put places inside one map in order.')]),
      el('p', { class: 'fine', text: 'We have tested the method only on past earthquakes.' })]);
  }

  /* ---------------------------------------------------------------- the maps */
  var TABS = [
    { key: 'after', art: 'after_png', web: 'web_after', tab: 'This earthquake', legend: 'likelihood', label: 'Map with the shaking of this earthquake: where landslides are more likely and where less',
      hint: 'Our result with the shaking of this earthquake.',
      cap: ['The colours put places in order.', ' They do not give the chance of a landslide.'] },
    { key: 'baseline', art: 'baseline_png', web: 'web_baseline', tab: 'Weak shaking', legend: 'likelihood', label: 'Map with the same weak shaking everywhere: what the land alone says',
      hint: 'The same weak shaking everywhere: this shows what the land alone says.',
      cap: ['What slope, rock, plants and climate say without this earthquake.', ' It is not a photo from before the earthquake, and not a map of landslides after rain.'] },
    { key: 'compare', art: null, web: null, tab: 'Compare', legend: 'likelihood', label: 'Two maps under one line that you can move: weak shaking on the left, this earthquake on the right',
      hint: 'Move the line. Left: the same weak shaking everywhere. Right: this earthquake.',
      cap: ['Both are calculations, not photos.', ' The colours put places in order. They do not give the chance of a landslide.'] },
    { key: 'change', art: 'change_png', web: 'web_change', tab: 'Difference', legend: 'change', label: 'Map of the difference: how much the shaking raised the result',
      hint: 'Purple: this earthquake raised the result. Pale: little change. A pale place here can be red on the first map.',
      cap: ['How much this earthquake raised the result.', ' In our method stronger shaking can never lower it, so a part of the rise comes from the method itself.'] }
  ];
  var FLAT = 'Nothing is purple here: this earthquake raised the result less than 1.5 times. A pale place here can be red on the first map.';
  var CLASSES = {                       // colour of the web picture; of the finished PNG (as printed on it); name; words
    likelihood: { title: 'Where are landslides more likely?', c: [['#efece4', '#f0f0f0', 'low', 'least likely, but not safe'], ['#f6d27a', '#fde68a', 'moderate', ''], ['#e07b28', '#f59e0b', 'elevated', ''], ['#8c1d18', '#b91c1c', 'high', 'more likely than the rest']] },
    change: { title: 'How much did the shaking raise the result?', c: [['#efece4', '#f0f0f0', 'little or no change', 'below 1.5 times; does not mean safe'], ['#b9a3e0', '#b39ddb', 'raised', '1.5 to 3 times'], ['#4a148c', '#4a148c', 'strongly raised', '3 times or more']] }
  };
  function villageSign(ul) { if (!ul.querySelector('.num')) ul.appendChild(el('li', null, [el('i', { class: 'num', 'aria-hidden': 'true', text: '1' }), 'number in the list of villages'])); }
  function legendBox(key, web, mini, bad) {
    var L = CLASSES[key], line = function (cls) { return el('i', { class: 'line ' + cls, 'aria-hidden': 'true' }); };
    var ul = part(el('ul', { class: 'classes' }, L.c.map(function (c) { var w = !bad || key === 'change' ? c[3] : c[2] === 'low' ? 'does not mean safe' : ''; return part(el('li', null, [el('b', { text: c[2] }), w && !mini ? el('span', { text: w }) : null]), { '--c': c[web ? 0 : 1] }); })), { '--n': String(L.c.length) });
    if (mini) return el('div', { class: 'legend mini', 'aria-label': 'What the colours mean' }, ul);
    return el('section', { class: 'legend', 'aria-labelledby': 'lg-h' }, [el('h2', { id: 'lg-h', text: bad ? 'What the colours would mean' : L.title }), ul,
      el('ul', { class: 'also' }, [
        el('li', null, [part(el('i', { 'aria-hidden': 'true' }), { '--c': web ? '#cbd3d1' : '#b4b4b4' }), el('span', null, [el('strong', { text: (web ? 'Grey' : 'Dark grey') + ': not calculated.' }), ' The shaking was below level 5, ' + (web ? '' : 'or it is water, ') + 'or land data are missing. ' + (web ? 'Grey' : 'Dark grey') + ' does not mean safe.'])]),
        web ? el('li', null, [part(el('i', { 'aria-hidden': 'true' }), { '--c': '#a9cbdc' }), 'Blue: water']) : null]),
      el('ul', { class: 'signs' }, [el('li', null, [M ? M.star() : null, M ? 'centre of the earthquake' : 'Yellow star: centre of the earthquake']), el('li', null, [el('i', { class: 'sq', 'aria-hidden': 'true' }), 'town']), el('li', { class: 'level-sign' }, [line('blue'), 'edge of shaking level 5 (nearly everyone feels it), 6, 7 …']), el('li', { class: 'road-sign' }, [line('road'), 'main road'])])]);
  }
  function changeTableNote(md) {
    var lines = String(md || '').split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var head = mdCells(lines[i]);
      if (!head || !/^change class$/i.test(head[0])) continue;
      var iShare = -1, iArea = -1, iOdds = -1;
      head.forEach(function (h, k) {
        if (/^share of the area/i.test(h)) iShare = k;
        else if (/^area \(km/i.test(h)) iArea = k;
        else if (/^odds after divided by odds before/i.test(h)) iOdds = k;
      });
      if (iShare < 0) return null;
      for (var j = i + 1; j < lines.length; j++) {
        var c = mdCells(lines[j]);
        if (!c) break;
        if ((c[0] || '').toLowerCase() !== 'little or no change') continue;
        var share = c[iShare] || '';
        if (!/^\d+(\.\d+)?$/.test(share) || parseFloat(share) !== 100) return null;
        var area = iArea >= 0 && /^\d[\d,]*(\.\d+)?$/.test(c[iArea] || '') ? c[iArea] : null;
        var range = iOdds >= 0 && /^[a-z0-9 .,]{1,40}$/i.test(c[iOdds] || '') ? c[iOdds] : null;
        var land = /counted on land where the ShakeMap intensity is MMI 5(\.0)? or higher/i.test(md);
        return 'In the bulletin’s change table, 100 % of ' + (land ? 'the land with shaking intensity MMI 5 or more' : 'the area it counts') +
          (area ? ' (' + area + ' km²)' : '') + ' is in the class “little or no change”' +
          (range ? ' (odds after divided by odds before ' + range + ')' : '') + '.';
      }
      return null;
    }
    return null;
  }
  /* deploy/LICENCE_CHECK.md section 5: a credit next to every map; the full block is at the end of the page */
  function mapCredit() {
    return el('p', { class: 'map-credit' }, ['Terrain © Copernicus WorldDEM-90 (DLR, Airbus DS). Land cover © ESA WorldCover 2021. Roads © ', el('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener noreferrer', text: 'OpenStreetMap contributors' }),
      '. Places: GeoNames. Map licence: CC BY-SA 4.0. ', el('a', { href: '#credits', class: 'to-credits', text: 'Full credits' })]);
  }
  /* v30: {strong, why, text} when the map ends on a side although the land beyond may have shaken as strongly; v.cut {west: 'shaking' | 'other'} is written by publish/web_draw_map.py */
  function cutWords(v) {
    var c = v && isObj(v.cut) ? v.cut : {}, L = ['north', 'east', 'south', 'west'].filter(function (k) { return c[k] === 'shaking' || c[k] === 'other'; });
    if (!L.length) return null;
    return { strong: 'This map is cut off ' + (L.length === 4 ? 'on all sides' : 'in the ' + (L.length > 1 ? L.slice(0, -1).join(', ') + ' and ' : '') + L[L.length - 1]) + '.',
      why: L.every(function (k) { return c[k] === 'shaking'; }) ? ' The USGS shaking map ends there.' : '', text: ' The land beyond may have shaken as strongly. It is not on this map. This does not mean that it is safe.' };
  }
  /* {map, words}: the map with its tabs, and what explains it */
  function mapViewer(man, base, ev, rev, text, chose) {       // chose: called when another map is chosen
    var W = {}; ['web_overlay', 'web_after', 'web_baseline', 'web_change'].forEach(function (k) { W[k] = pic(man, k); });
    var web = !!(M && W.web_overlay && W.web_after && W.web_baseline && W.web_change);
    var words = el('div', { class: 'map-words' }), sec = el('section', { class: 'ev-map', 'aria-label': 'Maps' }), panel = el('div', { class: 'map-area', role: 'tabpanel', id: 'map-panel' });
    var tabs = [], buttons = [], tablist = el('div', { class: 'seg tabs', role: 'tablist', 'aria-label': 'Choose a map' });
    var big = el('button', { type: 'button', class: 'btn big', 'aria-haspopup': 'dialog', text: 'Make the map bigger' }), marks = null, refs = null, live = null, unusable = isWithdrawn(ev) || levelOf(man) === 'not reliable';      // marks: the listed villages, with their numbers; refs: the towns that the list names
    var overlay = web ? fetchJSON(W.web_overlay.url).then(function (v) { if (!M.goodOverlay(v)) { var e = new Error('overlay'); e.kind = 'parse'; throw e; } return v; }) : null;
    var epi = { lon: num(man.lon) ? man.lon : ev.lon, lat: num(man.lat) ? man.lat : ev.lat }, lvl = levelOf(man), now = null, born = S.token, flat = false;
    var tag = isWithdrawn(ev) ? 'Withdrawn by USGS' : [ev.kind === 'historical_demonstration' ? 'Example from the past' : null, lvl === 'not reliable' ? 'Not reliable' : lvl === 'within' ? null : 'Less certain'].filter(Boolean).join(' · ') || null, hint = el('p', { class: 'tab-hint', id: 'map-hint' });
    text.then(function (x) { flat = !!changeTableNote(x); }, function () { /* the general words stay */ });      // nothing is purple on the difference map
    function hintOf(t) { return t.key === 'change' && flat ? FLAT : t.hint; }
    function finished() {      // names, lines or a picture cannot be read: the finished pictures, as on the page before
      if (!web || born !== S.token) return; web = false; live = null;      // the reader is already at another earthquake: nothing changes there
      var f = tablist.contains(document.activeElement), n = $('event-body').querySelector('.num-note'); if (n) n.parentNode.removeChild(n);
      sec.insertBefore(el('p', { class: 'fine fell', role: 'status', text: 'The new map did not load. The finished picture of the same map is used instead. Two maps cannot be compared now.' }), hint);
      build(); if (f) buttons.forEach(function (b) { if (b.tabIndex === 0) b.focus({ preventScroll: true }); });
    }
    function alt(t) { return t.label + '. ' + titleWords(ev) + ', ' + verName(rev) + '. The colours are explained in the legend after the map.'; }
    function make(t, v) { return M.stage({ overlay: v, pics: { after: W.web_after.url, baseline: W.web_baseline.url, change: W.web_change.url }, key: t.key, alt: alt(t), epi: epi, tag: tag, bad: unusable, marks: marks, refs: refs }); }
    function build() {
      clear(tablist); buttons = [];
      tabs = TABS.filter(function (t) { return web || (t.art && artifact(man, base, t.art)); });
      tabs.forEach(function (t) {
        var b = el('button', { type: 'button', role: 'tab', class: 'tab', id: 'tab-' + t.key, 'aria-controls': 'map-panel', 'aria-selected': 'false', tabindex: '-1', text: t.tab });
        b.addEventListener('click', function () { select(t.key, false); }); tablist.appendChild(b); buttons.push(b);
      });
      if (!tabs.length) { clear(panel).appendChild(notice('warn', 'No map picture is listed for this version.')); big.hidden = true; return; }
      select(tabs.some(function (t) { return t.key === S.view.map; }) ? S.view.map : tabs[0].key, false);
    }
    tablist.addEventListener('keydown', function (e) {
      var i = buttons.indexOf(document.activeElement); if (i < 0) return;
      var j = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % buttons.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + buttons.length) % buttons.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = buttons.length - 1;
      if (j === null) return;
      e.preventDefault(); select(tabs[j].key, true);
    });
    function select(key, focus) {
      S.view.map = key;
      tabs.forEach(function (t, i) {
        var on = t.key === key;
        buttons[i].setAttribute('aria-selected', on ? 'true' : 'false'); buttons[i].tabIndex = on ? 0 : -1;
        if (on && focus) buttons[i].focus();
        if (on) { panel.setAttribute('aria-labelledby', 'tab-' + t.key); now = t; draw(t); }
      });
      if (chose) chose();
    }
    function draw(t) {
      var mine = now;
      explain(t); hint.textContent = hintOf(t); big.textContent = t.key === 'compare' ? 'Make the map of this earthquake bigger' : 'Make the map bigger';
      if (!web) { showPNG(panel, t, artifact(man, base, t.art), alt(t)); return; }
      if (!panel.firstChild) panel.appendChild(loadingBox('Loading the map…'));
      overlay.then(function (v) {
        if (now !== mine || !web) return;
        var st = live = make(t, v); st.ready.catch(function () { if (now === mine) finished(); });
        part(sec.parentNode || sec, { '--ratio': String(st.W / st.H) });      // the grid: map and explanation side by side
        clear(panel).appendChild(st.box); st.layout();
        if (t.key !== 'compare') { st.box.className += ' can-zoom'; st.box.addEventListener('click', function () { zoom(); }); }
      }, finished);
    }
    function explain(t) {
      var L = isObj(man.legend) && isObj(man.legend.change) ? man.legend.change : {}, slot = el('div');
      add(clear(words), [legendBox(t.legend, web, false, unusable), el('p', { class: 'map-cap' }, unusable && t.legend === 'likelihood' ? [el('strong', { text: 'Do not use these colours.' }), ' They do not give the chance of a landslide.'] : [el('strong', { text: t.cap[0] }), t.cap[1]]), slot,
        t.key === 'change' && L.change_label ? el('p', { class: 'fine', text: 'Tests on past earthquakes support the order of the places. They do not confirm how big the difference is, or the steps of the colours.' }) : null, el('p', { class: 'fine squares' })]);
      if (t.key === 'after' && lvl !== 'not reliable' && !isWithdrawn(ev)) text.then(function (x) { if (redBefore(classTable(x)) && now === t && !slot.firstChild) slot.appendChild(el('p', { class: 'map-note', text: 'Most of this red land is red with weak shaking too. It is red because of the land itself, not only because of this earthquake.' })); }, function () { /* no sentence without the report */ });
      if (t.key === 'change' || t.key === 'compare') text.then(function (x) { if (!changeTableNote(x) || now !== t || slot.firstChild) return; hint.textContent = hintOf(t); slot.appendChild(el('p', { class: 'map-note', text: 'By the table in the report, the result changed little or not at all (less than 1.5 times) on all of this land.' })); }, function () { /* no sentence without the report */ });
      var q = words.querySelector('.squares');
      if (web) overlay.then(function (v) {
        if (now !== t || !q) return;
        var road = words.querySelector('.road-sign'); if (v.roads === false && road) road.parentNode.removeChild(road);
        var lines = words.querySelector('.level-sign'); if (t.key === 'baseline' && lines) lines.parentNode.removeChild(lines);
        var sg = words.querySelector('.signs'); if (marks && marks.length && sg) villageSign(sg);
        q.textContent = 'One square of the calculation is 90 m wide.' + (v.squares_per_point > 1 ? ' One point of this picture stands for ' + v.squares_per_point + ' squares and has the colour of the highest one, so coloured places look larger than they are.' : '') +
          (M.inside(v.bounds, epi.lon, epi.lat) ? '' : ' The centre of the earthquake lies outside this map.');
      }, function () { /* said nothing */ });
      else if (q) q.textContent = 'One square of the calculation is 90 m wide.';
    }
    function zoom() {
      var t = now.key === 'compare' ? TABS[0] : now, lg = legendBox(t.legend, web, true, unusable), title = t.tab + ': ' + placeWords(ev);
      var state = isWithdrawn(ev) ? 'USGS has withdrawn this earthquake. Do not use this map.' : lvl === 'not reliable' ? 'This map is not reliable. Do not use it for decisions.' : lvl === 'within' ? null : 'Take extra care: this map is less certain.';
      var note = (t.key === 'change' ? (flat ? 'This earthquake raised the result little: less than 1.5 times. ' : 'Purple: this earthquake raised the result. ') : unusable ? 'The colours do not give the chance of a landslide. ' : 'The colours put places in order. They do not give the chance of a landslide. ') + 'Pale and grey do not mean safe. This is a computer estimate, not landslides that have happened.';
      if (!M) { var a0 = artifact(man, base, t.art); if (a0) window.open(a0.url, '_blank', 'noopener'); return; }
      if (!web) { M.openZoom({ title: title, state: state, bad: isWithdrawn(ev) || lvl === 'not reliable', note: note, legend: lg, make: function () { return M.plain(artifact(man, base, t.art).url, alt(t)); } }, big); return; }
      overlay.then(function (v) { var c = unusable ? null : cutWords(v); if (born === S.token) M.openZoom({ title: title, state: [state, c ? c.strong + c.why : null].filter(Boolean).join(' ') || null, bad: isWithdrawn(ev) || lvl === 'not reliable', note: note, legend: lg, make: function () { return make(t, v); } }, big); }, function () { /* no large view */ });
    }
    big.addEventListener('click', zoom);
    [tablist, hint, panel, el('div', { class: 'map-under' }, [big, mapCredit()])].forEach(function (n) { sec.appendChild(n); });
    if (web && !unusable) overlay.then(function (v) { var c = cutWords(v); if (c) sec.insertBefore(el('div', { class: 'notice notice-warn cut-off', role: 'note' }, el('p', null, [el('strong', { text: c.strong }), c.why + c.text])), panel); }, function () { /* nothing is known about the edge */ });
    build();
    return { map: sec, words: words, web: function () { return web; }, villages: function (list, names) { if (!web) return; marks = list; refs = names; if (live) live.setMarks(list, names); var s = words.querySelector('.signs'); if (s && list.length) villageSign(s); } };
  }
  function showPNG(panel, t, a, alt) {   // a finished picture, as on the page before
    var size = fmtBytes(a.bytes), wait = loadingBox('Loading the map' + (size ? ' (' + size + ')' : '') + '…'), img = el('img', { alt: alt, decoding: 'async' });
    var frame = el('a', { class: 'map-frame', href: a.url, target: '_blank', rel: 'noopener' }, [wait, img]);
    var slow = setTimeout(function () { setLoadingText(frame, 'Still loading the map' + (size ? ' (' + size + ')' : '') + '. It is a large picture; on a slow connection this takes a while.'); }, CFG.imgSlowMs);
    img.addEventListener('load', function () { clearTimeout(slow); frame.className = 'map-frame loaded'; });
    img.addEventListener('error', function () { clearTimeout(slow); clear(wait).appendChild(el('span', { text: 'The map picture could not be loaded. Try again later.' })); });
    img.src = a.url; clear(panel).appendChild(frame);
  }

  /* ---------------------------------------------------------------- places, reports, lists */
  function placeList(box, v, towns, numbers) {           // only when the first place is in the highest class; a weak ranking is not shown as a list of places
    if (!v.length || v[0].value < 0.02 || box.firstChild) return false;
    add(box, el('section', { 'aria-labelledby': 'pl-h' }, [el('h2', { id: 'pl-h', text: 'Villages and towns with the strongest colours' }),
      el('ol', { class: 'places' }, v.slice(0, 10).map(function (p) { var w = num(p.lat) && towns ? whereWords(p, towns) : ''; return el('li', null, [p.name, w ? el('span', { class: 'fine', text: ', ' + w }) : null]); })),
      el('p', { class: 'fine', text: 'Strongest first; the land within 1 km of each place counts. This is an order, not a chance, and not a report of damage. A place that is not in the list can still be in danger. Two places can have the same name. The full list is below, under “Lists and files”.' + (towns ? ' Near some places only a small piece of land has a result.' : '') }, towns && numbers ? el('span', { class: 'num-note', text: ' Some numbers show only when you make the map bigger.' }) : null)]));
    return true;
  }
  var SHOWN = { after_png: 1, baseline_png: 1, change_png: 1, bulletin_en_pdf: 1, bulletin_zh_pdf: 1, bulletin_en_md: 1, bulletin_zh_md: 1 };
  var LISTS = {
    villages: { title: 'Villages and towns, strongest first', note: 'A place that is not in the list can still be in danger.', save: 'the list of villages', licence: 'Places: GeoNames, CC BY 4.0', href: 'https://creativecommons.org/licenses/by/4.0/' },
    road_segments: { title: 'Pieces of road next to the strongest colours, strongest first', note: null, save: 'the list of roads', licence: '© OpenStreetMap contributors, Open Database License (ODbL) 1.0', href: 'https://www.openstreetmap.org/copyright' },
    river_blockage_points: { title: 'Places where a landslide might reach a river', note: 'Model-implied and not validated. How far a landslide moves, and if it blocks the river, is not modelled.', save: 'the list of river places', licence: 'Derived from Copernicus WorldDEM-90 terrain (© DLR e.V., © Airbus DS)', href: null }
  };
  var FORMATS = { csv: 'table, CSV', geojson: 'GeoJSON', json: 'JSON', txt: 'text', tif: 'GeoTIFF', tiff: 'GeoTIFF', zip: 'ZIP', md: 'text', pdf: 'PDF', png: 'PNG' };
  /* 9 Dec 2026 (phone fix L7): a button that shows a published plain-text file inside the page, wrapped to the screen width
     (a .txt file opened on its own is laid out about 980 px wide on a phone). Loaded on first open; text inserted as text. */
  function textReader(url, label, what) {
    var id = 'txt-' + (++S.txtId);
    var panel = el('div', { class: 'txt-view', id: id, hidden: true });
    var btn = el('button', { type: 'button', class: 'linkbtn', 'aria-expanded': 'false', 'aria-controls': id, text: label });
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? 'Hide the ' + what : label;
      panel.hidden = !open;
      if (!open || panel.firstChild) return;
      panel.appendChild(el('p', { class: 'muted small', role: 'status', text: 'Loading the ' + what + '…' }));
      getText(url).then(function (t) {
        clear(panel).appendChild(el('pre', { class: 'txt', lang: 'en', text: str(t, 200000) }));
      }, function (e) {
        clear(panel).appendChild(el('p', { class: 'muted small', text: 'The ' + what + ' could not be loaded here (' + errText(e) + '); open or download the file instead.' }));
      });
    });
    return { button: btn, panel: panel };
  }
  function isNotice(key, a) { return /^odbl_notice/i.test(key) || /(^|\/)ODBL_NOTICE\.txt$/i.test(a.path); }
  function otherDownloads(man, base, ev, rev, lvl) {
    var arts = Object.keys(man.artifacts || {}).filter(function (k) { return !SHOWN[k]; }).map(function (k) { return artifact(man, base, k); }).filter(function (a) { return a; });
    var notices = arts.filter(function (a) { return isNotice(a.key, a); }), order = ['villages', 'road_segments', 'river_blockage_points'];
    arts = arts.filter(function (a) { return !isNotice(a.key, a); }).map(function (a) { var m = /^(villages|road_segments|river_blockage_points)_[a-z0-9]+$/.exec(a.key); return { a: a, def: m ? LISTS[m[1]] : null, fam: m ? m[1] : null }; });
    arts.sort(function (x, y) { var i = x.fam ? order.indexOf(x.fam) : 9, j = y.fam ? order.indexOf(y.fam) : 9; return i - j || (x.a.key < y.a.key ? -1 : 1); });
    var pics = TABS.filter(function (t) { return t.art; }).map(function (t) { return { t: t, a: artifact(man, base, t.art) }; }).filter(function (p) { return p.a; });
    if (!arts.length && !notices.length && !pics.length) return null;
    var ul = el('ul', { class: 'downloads' });
    if (arts.length && lvl === 'not reliable') ul.appendChild(el('li', null, el('p', { class: 'warn-line' }, [el('strong', { text: 'Do not use these lists for decisions. ' }), 'The map they come from is not reliable.'])));
    arts.forEach(function (o) {
      var a = o.a, ext = (a.path.split('.').pop() || '').toLowerCase(), fmt = FORMATS[ext] || ext.toUpperCase(), size = fmtBytes(a.bytes), raw = man.artifacts[a.key], lic = a.licence ? str(raw.licence || raw.license, 400) : o.def ? o.def.licence : '', licHref = !a.licence && o.def && o.def.href ? o.def.href : null;
      var noticeUrl = a.noticeUrl || (o.fam === 'road_segments' && notices.length ? notices[0].url : null);
      var reader = noticeUrl ? textReader(noticeUrl, 'Read the ODbL notice here', 'notice') : (ext === 'txt' && !(num(a.bytes) && a.bytes > 200000) ? textReader(a.url, 'Read it here', 'text') : null);
      var li = el('li', null, [el('span', { class: 'dl-title', text: o.def ? o.def.title : (a.label ? str(a.label, 200) : a.path.split('/').pop()) }), o.def && o.def.note ? el('span', { class: 'mt-note', text: o.def.note }) : null, o.def && a.label ? el('span', { class: 'mt-note', text: 'For specialists: ' + str(a.label, 200).replace(/^Full list named in the bulletin: /, '').replace('after-map relative likelihood', 'result with this earthquake (relative likelihood of the after map)') }) : null,
        lic ? el('span', { class: 'mt-note' }, ['Licence: ', licHref ? el('a', { href: licHref, target: '_blank', rel: 'noopener noreferrer', text: lic }) : lic]) : null,
        el('span', { class: 'dl-links' }, [el('a', { href: a.url, download: dlName(ev, rev, a.path), text: 'Save ' + (o.def ? o.def.save : 'this file') + ' (' + fmt + (size ? ', ' + size : '') + ')' }), reader ? reader.button : null,
          noticeUrl ? el('a', { href: noticeUrl, target: '_blank', rel: 'noopener', type: 'text/plain', text: 'ODbL notice (.txt)' }) : null]), reader ? reader.panel : null]);
      ul.appendChild(li);
    });
    if (!arts.some(function (o) { return o.fam === 'road_segments'; })) notices.forEach(function (n) { var r = textReader(n.url, 'Read the ODbL notice here', 'notice'); ul.appendChild(el('li', null, [el('span', { class: 'dl-title', text: 'Licence notice for road data (ODbL)' }), el('span', { class: 'dl-links' }, r.button), r.panel])); });
    if (pics.length) ul.appendChild(el('li', null, [el('span', { class: 'dl-title', text: 'The maps as finished pictures, with legend and credits inside' }), el('span', { class: 'dl-links' }, pics.map(function (p) { var z = fmtBytes(p.a.bytes); return el('a', { href: p.a.url, download: dlName(ev, rev, p.a.path), text: p.t.tab + ' (PNG' + (z ? ', ' + z : '') + ')' }); }))]));
    var fams = { villages: 'villages', road_segments: 'roads', river_blockage_points: 'places at rivers' }, got = arts.map(function (o) { return fams[o.fam]; }).filter(Boolean);
    return el('details', { class: 'files' }, [el('summary', { text: 'Lists and files' + (got.length ? ': ' + got.join(', ') : '') }), ul, arts.length ? el('p', { class: 'fine', text: 'The lists put places in order. They do not give the chance of a landslide (relative likelihoods, not calibrated). The report explains how each list is made.' }) : null]);
  }
  function bulletins(man, base, ev, rev) {
    var sec = el('section', { 'aria-labelledby': 'bul-h' }, el('h2', { id: 'bul-h', text: 'Full report' }));
    /* 29 Dec 2026 (v21 review): both statements stand in the reports b4 to b6 (English and Chinese); corrected from b7 on (v22) */
    if (oldBulletin(rev)) sec.appendChild(el('div', { class: 'notice notice-warn' }, [el('p', null, el('strong', { text: 'Two corrections to this report, English and Chinese (29 December 2026)' })), el('ul', { class: 'summary-list' }, [
      el('li', { text: 'Do not use the “Estimated total landslide area” or its range. On 27 past earthquakes such totals were higher than the area of the mapped landslides every time, about 20 times in the middle case. Both were counted as 90 m cells at least half landslide, and large parts of the totals were approximated. How complete the mapping is, is not known.' }),
      el('li', { text: 'A bulletin calls the test on 27 earthquakes the only test on earthquakes that played no part in the model’s development. A later test used 13 more. The median ranking score there (AUC: 0.5 is chance, 1 is perfect) was 0.73 for the model and 0.74 for slope alone. On the 27, both had 0.77.' })])]));
    var ul = el('ul', { class: 'downloads' });
    [{ pdf: 'bulletin_en_pdf', md: 'bulletin_en_md', title: ['Report in English'], lang: 'en', name: 'English report' },
      { pdf: 'bulletin_zh_pdf', md: 'bulletin_zh_md', title: [el('span', { lang: 'zh-Hans', text: '中文简报' }), ' (report in Chinese)'], lang: 'zh-Hans', name: 'Chinese report', note: 'Written by a computer. No native speaker has checked it.' }
    ].forEach(function (b) {
      var pdf = artifact(man, base, b.pdf), md = artifact(man, base, b.md), li = el('li', null, el('span', { class: 'dl-title' }, b.title));
      if (b.note) li.appendChild(el('span', { class: 'mt-note', text: b.note }));
      if (!pdf && !md) li.appendChild(el('span', { class: 'mt-note', text: 'Not available for this version.' }));
      var rd = md ? textReader(md.url, 'Read it here as text' + (fmtBytes(md.bytes) ? ' (' + fmtBytes(md.bytes) + ')' : ''), b.name) : null;
      li.appendChild(el('span', { class: 'dl-links' }, [pdf ? el('a', { href: pdf.url, target: '_blank', rel: 'noopener', type: 'application/pdf', hreflang: b.lang, text: 'Open the ' + b.name + ' (PDF' + (fmtBytes(pdf.bytes) ? ', ' + fmtBytes(pdf.bytes) : '') + ')' }) : null, rd ? rd.button : null]));
      if (rd) li.appendChild(rd.panel);
      ul.appendChild(li);
    });
    sec.appendChild(ul);
    sec.appendChild(el('p', { class: 'fine', text: 'No person checks a report before it appears. Its numbers put places in order; they do not give the chance of a landslide. A report does not replace a check on the ground or by satellite.' + correctedWords(rev, ev && ev.revisions) }));
    return sec;
  }

  /* ---------------------------------------------------------------- loading the list */
  function globalNotices() {
    if (S.index && S.index.fixture === true) setNotice('fixture', 'warn', [el('strong', { text: 'Test data. ' }), 'This page is showing a development fixture, not results of the live system.']);
    else clearNotice('fixture');
    var sch = S.index && S.index.schema;
    if (typeof sch === 'string' && !/^rapidls-live-index\/1(\.|$)/.test(sch)) setNotice('schema', 'warn', 'The list of earthquakes uses an unexpected format (' + str(sch, 40) + '); some details may be missing.');
    else clearNotice('schema');
    var live = S.events ? S.events.filter(function (e) { return e.kind === 'live'; }).length : 0;
    if (S.events && S.events.length && !live) setNotice('nolive', '', noLiveSentence() + ' The earthquakes listed are historical demonstrations.');
    else clearNotice('nolive');
  }
  function renderIndexError(e) {
    add(clear($('home-cards')), el('div', { class: 'notice notice-err' }, [
      el('p', { text: 'The list of earthquakes could not be loaded (' + errText(e) + '). The automatic system may not have published it yet, or the connection failed.' }),
      el('p', null, retryButton(function () { loadIndex(false); loadStatus(); }))
    ]));
    clear($('history-body')).appendChild(el('p', { class: 'muted', text: 'Not available right now.' }));
  }
  /* what changed on the start page since the list was read last: a newer earthquake, or the first one was withdrawn or renamed (v23) */
  function news() {
    var n = firstEvent(), id = n ? n.event_id : null, was = S.all.filter(function (e) { return e.event_id === S.first; })[0], g = S.gone && S.all.filter(function (e) { return e.event_id === S.gone; })[0];
    if (g && !isWithdrawn(g)) { S.gone = null; clearNotice('gone'); }      // USGS has it again
    if (S.view.eventId || !was || S.first === id) { S.first = id; return; }
    S.first = id;
    if (isWithdrawn(was)) {
      clearNotice('newer'); S.gone = was.event_id;
      setNotice('gone', '', ['USGS has withdrawn the earthquake that was shown here: ', el('a', { href: hashFor(was.event_id), text: titleWords(was) }), '.']);
    } else if (newEntry(was, S.all) === n) { clearNotice('newer'); if (successor(was, S.all) === n) sayRenamed(was.event_id, n); }
    else if (n && n._t > (was._t || 0)) setNotice('newer', '', ['A newer earthquake has been added: ', el('a', { href: hashFor(n.event_id), text: titleWords(n) }), '.']);
  }
  function loadIndex(isRefresh) {
    var box = $('home-cards'), slow = null;
    if (!isRefresh) {
      clear(box).appendChild(loadingBox('Loading the latest earthquakes…'));
      slow = setTimeout(function () { setLoadingText(box, 'Still loading… the connection seems slow. The list appears when it arrives.'); }, CFG.slowMs);
    }
    S.busy = true;
    return Promise.all([fetchJSON(CFG.index), loadWeb()]).then(function (x) {
      var idx = x[0];
      if (slow) clearTimeout(slow);
      S.busy = false;
      if (!isObj(idx) || !Array.isArray(idx.events)) { var e = new Error('unexpected content'); e.kind = 'parse'; throw e; }
      S.index = idx; S.loadedAt = Date.now(); clearNotice('refresh');
      S.all = normEvents(idx);
      S.all.forEach(function (e) { e._sig += revisionsOf(e).map(function (r) { return madeFrom(e.event_id + '/' + r.revision_key) ? 1 : 0; }).join(''); });      // new pictures: an open earthquake is shown again
      S.events = S.all.filter(function (e) { return !successor(e, S.all); });      // v23: a renamed earthquake is listed once
      globalNotices();
      renderHistory();
      if (S.status) renderStatus();
      if (!isRefresh || !S.view.shown) { S.first = firstEvent() ? firstEvent().event_id : null; route(false); loadLevels(); toAnchor(); return; }
      if (S.view.eventId) {
        var cur = findEvent(S.view.eventId);
        if (!cur) {
          var was = S.all.filter(function (e) { return e.event_id === S.view.eventId; })[0];
          route(false, was ? successor(was, S.all) : null);
        } else { if (cur._sig !== S.view.sig) renderEvent(cur, S.view.rev); headFor(cur); }
      } else renderHome();
      news();
      loadLevels();
    }).catch(function (e) {
      if (slow) clearTimeout(slow);
      S.busy = false;
      if (isRefresh && S.events) {
        setNotice('refresh', 'warn', 'The list could not be refreshed (' + errText(e) + '); it shows what was loaded at ' + fmtUTC(S.loadedAt) + '.');
        return;
      }
      renderIndexError(e);
    });
  }
  function refresh() {
    if (S.busy) return;
    S.lastRefresh = Date.now();
    loadStatus();
    loadIndex(true);
  }

  function ages() {                    // the open earthquake: "50 minutes ago" goes on
    var ev = S.view.eventId && findEvent(S.view.eventId), n = ev && $('event-body').querySelector('.ev-when'); if (n) add(clear(n), whenEl(ev.origin_time_utc));
  }

  /* ---------------------------------------------------------------- start */
  function start() {
    var skip = document.querySelector('.skip'), mark = document.querySelector('.mark');
    if (skip) skip.addEventListener('click', function (e) { e.preventDefault(); var m = $(S.view.eventId ? 'event' : 'main'); m.focus({ preventScroll: true }); m.scrollIntoView(); });   // keep the #e=... address
    if (mark) mark.addEventListener('click', function () { S.homeY = 0; if (!S.view.eventId) window.scrollTo(0, 0); });
    document.addEventListener('click', function (e) {          // "Full credits" under each map: go to the end of the page, keep the address
      var a = e.target && e.target.closest ? e.target.closest('a.to-credits') : null, target = $('credits');
      if (!a || !target) return;
      e.preventDefault();
      try { target.focus({ preventScroll: true }); } catch (x) { target.focus(); }
      target.scrollIntoView({ block: 'start' });
    });
    document.addEventListener('click', function (e) {          // "More about this test": opens the closed part, keeps the address
      var a = e.target && e.target.closest ? e.target.closest('a[href="#rain-part"]') : null, part = $('rain-part'); if (!a || !part) return;
      e.preventDefault(); part.open = true; var s = part.querySelector('summary'); if (s) s.focus({ preventScroll: true }); part.scrollIntoView({ block: 'start' });
    });
    window.addEventListener('hashchange', function () {
      if (/(^|&)e=/.test(location.hash.replace(/^#/, ''))) { clearNotice('newer'); clearNotice('gone'); }
      route(true);
    });
    window.addEventListener('popstate', function () { if (M && M.zoomOpen()) M.closeZoom(true); });   // the phone's Back button closes the large map
    setInterval(function () { if (document.visibilityState !== 'hidden') refresh(); }, CFG.refreshMs);
    setInterval(function () { if (S.status) renderStatus(); ages(); }, 60000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && Date.now() - S.lastRefresh > CFG.refreshMs) refresh();
    });
    S.lastRefresh = Date.now();
    loadStatus();
    loadIndex(false);
  }
  /* the tests load this file in Node; in a browser `module` does not exist and nothing is exported */
  if (typeof module === 'object' && module && module.exports) {
    module.exports = { cutWords: cutWords, statusModel: statusModel, statusWords: statusWords, changeTableNote: changeTableNote, revLabel: revLabel, verText: verText, verName: verName, triedVersions: triedVersions, menuIndex: menuIndex, revisionsOf: revisionsOf, successor: successor, twoMags: twoMags, movedKm: movedKm,
                       levelOf: levelOf, oldBulletin: oldBulletin, correctedWords: correctedWords, ago: ago, classTable: classTable, topClass: topClass, villageTable: villageTable, answerWords: answerWords, redBefore: redBefore, villageFile: villageFile, whereWords: whereWords, since: since, noMapWords: noMapWords, stateWords: stateWords, placeWords: placeWords, dirWords: dirWords, tooWeak: tooWeak };
  }
  if (typeof document === 'undefined') return;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
