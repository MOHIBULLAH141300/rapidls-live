/* RapidLS live dashboard (static, read-only).
 * Reads data/index.json, data/status.json and data/events/<event>/<revision>/manifest.json (public_contract/CONTRACT.md v1)
 * with relative URLs only, so the site works under any sub-path of a static host. Visitors never trigger processing.
 * No external resources; every text from the data is inserted with textContent. */
(function () {
  'use strict';

  var CFG = {
    index: 'data/index.json',
    status: 'data/status.json',
    slowMs: 6000,            // show a "still loading" message after this
    timeoutMs: 30000,        // give up on a JSON file after this
    imgSlowMs: 8000,         // "still loading" for a map image
    refreshMs: 5 * 60000,    // re-read index.json and status.json while the page is open
    historyPage: 15,         // events shown before "Show all"
    defaultInterval: 10,
    defaultMinMag: 5.5
  };

  var S = {
    index: null, events: null, status: null, statusErr: null,
    view: { eventId: null, sig: null, rev: null, map: 'after' },
    notices: {}, noticeOrder: [], manifests: {}, texts: {}, token: 0, txtId: 0,
    levels: {}, showAll: false, lastRefresh: 0, loadedAt: 0, noFocus: false, busy: false,
    keepPlace: null          // 9 Dec 2026 (phone fix L3): where the revision menu was on the screen when it was changed
  };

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
  function magText(ev) { return num(ev.magnitude) ? 'M ' + ev.magnitude.toFixed(1) : 'M ?'; }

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
  /* small published text files (bulletin Markdown, notices), fetched once per page view */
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

  /* ---------------------------------------------------------------- data shaping */
  var STATUS = {
    ready: ['Maps ready', 'st-ready'],
    processing: ['Processing', 'st-processing'],
    no_map: ['No map', 'st-no_map'],
    failed: ['Failed', 'st-failed']
  };
  function statusBadge(s) {
    var d = STATUS[s] || ['Status unknown', 'st-unknown'];
    return el('span', { class: 'badge ' + d[1], text: d[0] });
  }
  var NEWER = { processing: ['Update processing', 'st-processing'], no_map: ['Update: no map', 'st-no_map'], failed: ['Update failed', 'st-failed'] };
  /* status of the newest revision when an older ready revision is the one shown (event status or the revision list) */
  function updateState(ev, revs) {
    revs = revs || revisionsOf(ev);
    var hasReady = idOK(ev.latest_ready_revision) || revs.some(function (r) { return r.status === 'ready'; });
    if (!hasReady) return null;
    if (revs.length && revs[0].status !== 'ready' && NEWER[revs[0].status]) return revs[0].status;
    if (ev.status !== 'ready' && NEWER[ev.status]) return ev.status;
    return null;
  }
  /* 29 Dec 2026 (v21 review): a map whose applicability level is "not reliable" is not labelled "Maps ready". The level stands in the
     manifest, not in the list file, so it is read from the manifest of the last ready revision */
  function readyBadge(ev, lvl) {      // lvl: level of the revision on the screen, when it is known
    return (typeof lvl === 'string' ? lvl : S.levels[ev.event_id]) === 'not reliable' ? el('span', { class: 'badge st-failed', text: 'Map not reliable' }) : statusBadge('ready');
  }
  function levelOf(man) {
    var s = man && isObj(man.summary) ? man.summary : {};
    return typeof s.applicability_level === 'string' ? s.applicability_level.toLowerCase().replace(/_/g, ' ') : '';
  }
  function paintHead(ev) {             // the label above the maps speaks of the revision on the screen
    var t = document.querySelector('#event-body .ev-head .tags');
    if (t) { clear(t); eventBadges(ev, S.view.lvl).forEach(function (b) { t.appendChild(b); }); }
  }
  function loadLevels() {
    (S.events || []).forEach(function (ev) {
      if (!idOK(ev.latest_ready_revision)) return;
      var r = revisionsOf(ev).filter(function (x) { return x.revision_key === ev.latest_ready_revision; })[0];
      getManifest(manifestURL(ev, r)).then(function (man) {
        if (findEvent(ev.event_id) !== ev) return;      // the list was read again meanwhile
        var l = levelOf(man), old = S.levels[ev.event_id];
        S.levels[ev.event_id] = l;
        if ((l === 'not reliable') === (old === 'not reliable')) return;
        var a = Array.prototype.filter.call(document.querySelectorAll('.hist-item'), function (n) { return n.getAttribute('data-id') === ev.event_id; })[0];
        var t = a && a.querySelector('.hist-tags');
        if (t) { clear(t); eventBadges(ev).forEach(function (b) { t.appendChild(b); }); }
        if (S.view.eventId === ev.event_id) paintHead(ev);
      }, function () { /* the label stays as it is; the event view says that the maps could not be loaded */ });
    });
  }
  /* 29 Dec 2026 (v23): what USGS changed after the earthquake was listed here (index.json usgs_change): withdrawn, renamed,
     no_shakemap, below_limit */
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
  function headFor(ev) {
    // 8 Dec 2026 (main session): a demonstration is not headed "Latest earthquake" (independent check, minor point)
    var demoEv = ev && ev.kind === 'historical_demonstration';
    $('event-h').textContent = (S.view.asked && ev !== firstEvent())
      ? (demoEv ? 'Selected example (historical demonstration)' : 'Selected earthquake')
      : (demoEv ? 'Latest example (historical demonstration)' : 'Latest earthquake');
  }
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
        (hasMaps ? 'Do not use the maps and bulletins that were made for it. ' : ''),
        hasMaps && !mapShown ? el('a', { href: hashFor(ev.event_id, ev.latest_ready_revision), text: 'Open the old maps all the same' }) : null]);
    }
    if (c.state === 'renamed') {
      var u = idOK(c.now_id) ? usgsFromId(c.now_id) : null, n = newEntry(ev, S.all);
      return notice('', ['USGS now lists this earthquake under another number: ', u ? el('a', { href: u, target: '_blank', rel: 'noopener', text: c.now_id }) : str(c.now_id, 40), '. New ShakeMaps are not followed under the old number' + when + '.',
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
  function eventBadges(ev, lvl) {
    var out = [];
    if (isWithdrawn(ev)) return [el('span', { class: 'badge st-failed', text: 'Withdrawn by USGS' })];
    var up = updateState(ev);
    if (up || (ev.status !== 'ready' && idOK(ev.latest_ready_revision))) {
      out.push(readyBadge(ev, lvl));
      var d = NEWER[up || ev.status];
      if (d) out.push(el('span', { class: 'badge ' + d[1], text: d[0] }));
    } else out.push(ev.status === 'ready' ? readyBadge(ev, lvl) : statusBadge(ev.status));
    if (ev.kind === 'historical_demonstration') out.push(demoTag());
    return out;
  }
  function demoTag() { return el('span', { class: 'badge tag-demo', text: 'Historical demonstration' }); }
  function placeOf(ev) {
    if (typeof ev.place === 'string' && ev.place) return ev.place;
    var t = str(ev.title || ev.event_id);
    return t.replace(/^M\s*\d+(\.\d+)?\s*[-–]\s*/, '');
  }
  function reasonOf(o) {
    var r = o && (o.status_reason || o.reason || o.status_note || o.note);
    return typeof r === 'string' && r ? str(r, 300) : null;
  }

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
  function revLabel(r) {
    var base = r && r.shakemap_version !== undefined && r.shakemap_version !== null && r.shakemap_version !== '' ? 'version ' + str(r.shakemap_version, 12) + (r._src ? ' (' + str(r._src, 12) + ')' : '') : 'revision ' + str(r && r.revision_key, 60);
    // 8 Dec 2026: two revisions can share a ShakeMap version and differ only in the bulletin version (b4, b5); name it
    var b = r && typeof r.revision_key === 'string' ? /__(b\d{1,3})$/.exec(r.revision_key) : null;
    return b && base.indexOf('version ') === 0 ? base + ', bulletin ' + b[1] : base;
  }
  /* 9 Dec 2026 (phone fix L4): the closed revision menu shows only its selected option, so the option text must fit a 320 px
     phone screen: ShakeMap version, bulletin version, the status when not ready, and "(newest)". The publication time of the
     shown revision is written under the menu instead. */
  function revOptionText(r, newest) {
    var t = revLabel(r);
    t = t.charAt(0).toUpperCase() + t.slice(1);
    if (r && r.status !== 'ready') t += ' – ' + (STATUS[r.status] ? STATUS[r.status][0].toLowerCase() : 'status unknown');
    return t + (newest ? ' (newest)' : '');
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

  /* ---------------------------------------------------------------- legends */
  var LEGENDS = {
    likelihood: {
      title: 'Relative likelihood that a 90 m cell is mostly landslide (not calibrated)',
      classes: [['low', 'below 0.005', 'sw-low'], ['moderate', '0.005 to 0.01', 'sw-moderate'],
                ['elevated', '0.01 to 0.02', 'sw-elevated'], ['high', '0.02 and above', 'sw-high']]
    },
    change: {
      title: 'Odds after divided by odds before (how many times the shaking raised the model’s odds)',
      classes: [['little or no change', 'below 1.5', 'sw-nochange'], ['raised', '1.5 to below 3', 'sw-raised'],
                ['strongly raised', '3 and above', 'sw-strong']]
    }
  };
  var COLOR_RE = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/;
  /* Optional change-map legend written by the worker in manifest.legend (CONTRACT.md). Accepted shapes:
     legend.change | legend.change_png = {title, classes: [{label, range|text, color} | [label, range, color] | "text"]} */
  function manifestLegend(man, key) {
    var L = man && isObj(man.legend) ? (man.legend[key] || man.legend[key + '_png']) : null;
    if (!isObj(L) || !Array.isArray(L.classes) || !L.classes.length) return null;
    var cls = [];
    L.classes.forEach(function (c) {
      if (typeof c === 'string') cls.push([str(c, 120), '', null]);
      else if (Array.isArray(c)) cls.push([str(c[0], 80), str(c[1], 80), COLOR_RE.test(c[2]) ? c[2] : null]);
      else if (isObj(c)) cls.push([str(c.label || c.name, 80), str(c.range || c.text || c.description, 80), COLOR_RE.test(c.color) ? c.color : null]);
    });
    var def = LEGENDS[key === 'change' ? 'change' : 'likelihood'];
    if (cls.length === def.classes.length) {          // no colour given: use the map's own class colour (same order as report.py)
      cls.forEach(function (c, i) { if (!c[2]) c[2] = def.classes[i][2]; });
    }
    return cls.length ? { title: typeof L.title === 'string' && L.title ? str(L.title, 160) : def.title, classes: cls, custom: true,
                          status: typeof L.change_label === 'string' && L.change_label ? str(L.change_label, 120) : '' } : null;
  }

  var MAPS = [
    { key: 'after', art: 'after_png', tab: 'After', legend: 'likelihood',
      label: 'After map: relative likelihood with this earthquake’s shaking',
      note: 'With this earthquake’s shaking. Read the classes as a ranking of places, not as the chance of a landslide.' },
    { key: 'baseline', art: 'baseline_png', tab: 'Before (baseline)', legend: 'likelihood',
      label: 'Before map: relative likelihood without this earthquake’s shaking',
      note: 'The same model with the same weak reference shaking everywhere: what terrain, rock, land cover and climate alone say. Not a map of rain-triggered landslides.' },
    { key: 'change', art: 'change_png', tab: 'Change', legend: 'change',
      label: 'Change map: after compared with before',
      note: 'Stronger shaking never lowers the value in this model, so a rise is partly built in; the bulletin says how far past earthquakes agree with it.' }
  ];
  function mapLabel(m, a) {
    var l = a && a.label;
    if (!l) return m.label;
    if (m.legend === 'likelihood' && !/relative likelihood/i.test(l)) return m.label;   // keep the wording rule
    return str(l, 200);
  }

  function legendData(m, man) { return (m.legend === 'change' && manifestLegend(man, 'change')) || LEGENDS[m.legend]; }
  function swatch(c) {
    var sw = el('span', { class: 'sw' + (c[2] && !COLOR_RE.test(c[2]) ? ' ' + c[2] : ''), 'aria-hidden': 'true' });
    if (c[2] && COLOR_RE.test(c[2])) sw.style.background = c[2];
    return sw;
  }
  function legendBox(m, man) {
    var L = legendData(m, man);
    var ul = el('ul');
    L.classes.forEach(function (c) {
      ul.appendChild(el('li', null, [swatch(c), el('span', null, [el('strong', { text: c[0] }), c[1] ? ': ' + c[1] : ''])]));
    });
    return el('aside', { class: 'legend', 'aria-label': 'Legend of the ' + m.tab.toLowerCase() + ' map' }, [
      el('h4', { text: 'Legend' }),
      el('p', { class: 'small', text: L.title }),
      ul,
      el('p', { class: 'legend-note' }, [el('strong', { text: 'Dark grey: not calculated' }), ' (shaking below intensity V, water, or no land-cover data). Neither dark grey nor ' + (m.legend === 'change' ? '“little or no change”' : '“low”') + ' means safe.']),
      L.status ? el('p', { class: 'legend-note' }, [el('strong', { text: 'Status of the change map: ' }), L.status + '.']) : null,
      el('p', { class: 'legend-note', text: m.note }),
      el('p', { class: 'legend-note', text: 'On the map: blue lines are ShakeMap intensity (MMI) contours, the yellow star is the epicentre, white squares are towns and thin dark lines are main roads. The legend is also printed on the image.' })
    ]);
  }

  /* ---------------------------------------------------------------- system status line */
  /* 9 Dec 2026 (phone fix L9): the words, not only the colour of the dot, say when the last check is late.
     A check reaches the public page about 5 to 20 minutes after it ran (monitor every 10 min, publisher 5 min later, page
     re-read every 5 min), so up to 2 intervals + 5 minutes counts as normal ("ok"). Older: "late", with the words
     "Late: ... later than the usual N minutes". Older than max(3 intervals, 30 min): "stale", the same words plus the
     warning notice that the worker may be off or offline (the stale threshold is unchanged; deploy/pages_config.json).
     v16 (25 Dec 2026, S6): a check that makes a map can take more than an hour. While the published status says that a check is
     running and that status is itself not older than the stale threshold: "running", with the words since when. */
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
  function renderStatus() {
    var p = clear($('system-line'));
    var st = S.status;
    var dot = function (k) { return el('span', { class: 'dot' + (k ? ' dot-' + k : ''), 'aria-hidden': 'true' }); };
    if (!isObj(st)) {
      add(p, [dot('stale'), 'System status is not available right now' + (S.statusErr ? ' (' + errText(S.statusErr) + ')' : '') +
        '. The maps shown are the latest that were published.']);
      return;
    }
    var M = statusModel(st, Date.now()), interval = M.interval, last = M.last;
    $('about-interval').textContent = String(interval);
    if (num(st.min_magnitude)) $('about-minmag').textContent = String(st.min_magnitude);
    var stale = M.level === 'stale' || M.level === 'none';
    p.appendChild(dot(M.dot));
    if (M.lateText) add(p, [el('strong', { class: 'late', text: M.lateText.replace(/\.$/, '') }), ' (', timeEl(last), '). ']);
    else if (last !== null) add(p, ['Last successful check for new earthquakes: ', el('strong', null, timeEl(last)), ' (' + ago(last) + '). ']);
    else add(p, 'No successful check for new earthquakes has been recorded yet. ');
    if (M.failed) add(p, M.failedText + ' ');
    if (!M.lateText) add(p, (M.runText || M.usualText) + ' ');
    add(p, 'Worker: ' + (st.worker_host ? str(st.worker_host, 200) : 'not stated') + '.');
    if (st.fixture === true) add(p, ' (Test data.)');
    if (stale && last !== null) {
      setNotice('stale', 'warn', [el('strong', { text: 'The automatic system has not checked for new earthquakes for ' + ago(last).replace(' ago', '') + '. ' }),
        'The worker may be off or offline, so maps of new earthquakes can be delayed. The maps shown here are the latest that were published.']);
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
  function activationText() {
    var st = S.status || {}, ix = S.index || {};
    var a = st.activated_utc || st.activation_utc || ix.activated_utc || ix.activation_utc;
    var t = fmtUTC(a);
    return t ? t : 'the system was switched on';
  }
  function intervalText() {
    var st = S.status || {};
    return num(st.monitor_interval_minutes) && st.monitor_interval_minutes > 0 ? st.monitor_interval_minutes : CFG.defaultInterval;
  }
  function noLiveSentence() {
    return 'No earthquake has met the criteria since ' + activationText() + '; the system checks every ' + intervalText() + ' minutes.';
  }

  /* ---------------------------------------------------------------- history list */
  function histItem(ev) {
    var a = el('a', { class: 'hist-item', href: hashFor(ev.event_id), 'data-id': ev.event_id }, [
      el('span', { class: 'hist-mag', text: magText(ev), title: num(ev.magnitude) ? 'Magnitude ' + ev.magnitude.toFixed(1) : 'Magnitude not stated' }),
      el('span', { class: 'hist-place', text: str(placeOf(ev), 160) }),
      el('span', { class: 'hist-time' }, timeEl(ev.origin_time_utc)),
      el('span', { class: 'hist-tags' }, eventBadges(ev))
    ]);
    a.addEventListener('click', function (e) {
      if (location.hash === a.getAttribute('href')) { e.preventDefault(); focusEvent(); }
    });
    return a;
  }
  function renderHistory() {
    var box = clear($('history-body'));
    if (!S.events) { box.appendChild(el('p', { class: 'muted', text: 'The list is not available right now.' })); return; }
    if (!S.events.length) { box.appendChild(el('p', { class: 'muted', text: 'No earthquake in the list yet.' })); return; }
    var nLive = S.events.filter(function (e) { return e.kind === 'live'; }).length, nTwice = S.events.filter(function (e) { return !!newEntry(e, S.all); }).length, nGone = S.events.filter(isWithdrawn).length;      // v23: an earthquake under two numbers counts once
    var nDemo = S.events.filter(function (e) { return e.kind === 'historical_demonstration'; }).length;
    var gen = parseTime(S.index && S.index.generated_utc);
    box.appendChild(el('p', { class: 'muted small' }, [
      (S.events.length - nTwice) + (S.events.length - nTwice === 1 ? ' earthquake' : ' earthquakes') + ' (' + (nLive - nTwice) + ' found by the live system, ' + nDemo +
      (nDemo === 1 ? ' historical demonstration' : ' historical demonstrations') + ').' + (nGone ? ' ' + nGone + (nGone === 1 ? ' was' : ' were') + ' withdrawn by USGS.' : ''),
      gen !== null ? [' List published ', timeEl(gen), '.'] : null
    ].reduce(function (acc, x) { return acc.concat(x); }, [])));
    var shown = S.showAll ? S.events : S.events.slice(0, CFG.historyPage);
    var ol = el('ol', { class: 'hist-list' });
    shown.forEach(function (ev) { ol.appendChild(el('li', null, histItem(ev))); });
    box.appendChild(ol);
    if (!S.showAll && S.events.length > CFG.historyPage) {
      box.appendChild(el('button', { type: 'button', class: 'btn more', text: 'Show all ' + S.events.length + ' earthquakes',
        onclick: function () { S.showAll = true; renderHistory(); } }));
    }
    markCurrent();
  }
  function markCurrent() {
    var items = document.querySelectorAll('.hist-item');
    for (var i = 0; i < items.length; i++) {
      if (items[i].getAttribute('data-id') === S.view.eventId) items[i].setAttribute('aria-current', 'true');
      else items[i].removeAttribute('aria-current');
    }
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
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    sec.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
  /* now (v23), only from loadIndex: null, or the new entry of the earthquake shown before, when USGS renamed it. The page then goes on also
     when the address names a part of the page, such as #rain */
  function route(userNav, now) {
    if (!S.events) return;
    var h = readHash();
    if (now === undefined && h === null && location.hash.length > 1 && S.view.eventId) return;   // an in-page anchor such as #about
    var ev = null, rev = null, asked;
    clearNotice('badhash'); clearNotice('renamed');
    if (h && h.e) {
      ev = idOK(h.e) ? findEvent(h.e) : null;
      var old = ev || !idOK(h.e) ? null : S.all.filter(function (e) { return e.event_id === h.e; })[0];
      if (old) {
        ev = successor(old, S.all); sayRenamed(old.event_id, ev);
      } else if (!ev) setNotice('badhash', 'warn', 'The earthquake asked for in the address is not in the published list; the latest earthquake is shown instead.');
      else rev = idOK(h.r) ? h.r : null;
    }
    asked = ev || (S.view.asked && now) || null;      // v23: the earthquake that the reader chose
    if (!ev) {
      ev = asked || firstEvent();
      if (now && ev === now) sayRenamed(S.view.eventId, now);
    }
    S.view.asked = !!asked;
    headFor(ev);
    if (!ev) { renderNoEvents(); return; }
    renderEvent(ev, rev);
    if (userNav && !S.noFocus) focusEvent();
    S.noFocus = false;
  }

  /* ---------------------------------------------------------------- event view */
  function renderNoEvents() {
    S.view.eventId = null; S.view.sig = null;
    var body = clear($('event-body'));
    body.appendChild(el('h3', { class: 'ev-title', text: 'No earthquake yet' }));
    body.appendChild(el('p', { text: noLiveSentence() }));
    body.appendChild(el('p', { class: 'muted', text: 'Maps appear here automatically when an earthquake of magnitude ' + $('about-minmag').textContent +
      ' or larger with a USGS ShakeMap has been processed.' }));
    clear($('about-event'));
    document.title = 'RapidLS: earthquake landslide maps';
  }

  function factRow(dl, term, value) {
    if (value === null || value === undefined || value === '') return;
    dl.appendChild(el('dt', { text: term }));
    dl.appendChild(el('dd', null, value));
  }
  function fillFacts(box, ev, man, rev) {
    clear(box);
    var dl = el('dl', { class: 'facts' }), more = el('dl', { class: 'facts' });
    box.appendChild(dl);
    var m = man || {};
    var origin = m.origin_time_utc || ev.origin_time_utc;
    factRow(dl, 'Origin time', origin ? timeEl(origin, true) : 'unknown');
    // 29 Dec 2026 (v23): the current USGS magnitude first; the one the shown maps were made with is named when it is another
    var mag = num(m.magnitude) ? m.magnitude : ev.magnitude, made = num(mag) ? mag.toFixed(1) + (m.magnitude_type ? ' (' + str(m.magnitude_type, 12) + ')' : '') : 'not stated';
    factRow(dl, 'Magnitude', num(mag) && num(ev.magnitude) && ev.magnitude.toFixed(1) !== mag.toFixed(1) ? ev.magnitude.toFixed(1) + ' at USGS now; these maps were made with ' + made : made);
    if (num(m.depth_km)) factRow(dl, 'Depth', fmtNum(m.depth_km) + ' km');
    var at = fmtLatLon(num(m.lat) ? m.lat : ev.lat, num(m.lon) ? m.lon : ev.lon);
    factRow(dl, 'Epicentre', movedKm(m, ev) > 5 ? fmtLatLon(ev.lat, ev.lon) + ' at USGS now; these maps were made with ' + at : at);
    if (isObj(m.shakemap)) {
      var sm = m.shakemap, bits = [];
      bits.push('version ' + str(sm.version !== undefined ? sm.version : '?', 12));
      if (sm.source) bits.push('source ' + str(sm.source, 20));
      if (sm.map_status) bits.push(str(sm.map_status, 20));
      var smt = fmtUTC(sm.process_timestamp);
      factRow(dl, 'ShakeMap revision', 'USGS ShakeMap ' + bits.join(', ') + (smt ? '; updated by USGS ' + smt : ''));
    } else if (rev) {
      factRow(dl, 'ShakeMap revision', 'USGS ShakeMap ' + revLabel(rev));
    }
    var link = usgsURL(m.usgs_event_page) || usgsFromId(ev.event_id);
    factRow(dl, 'Event ID', [str(ev.event_id, 80), link ? [' · ', el('a', { href: link, target: '_blank', rel: 'noopener', text: 'USGS event page' })] : null]
      .reduce(function (acc, x) { return acc.concat(x); }, []));
    if (isObj(m.model)) {
      var mb = [str(m.model.model_id || 'not stated', 20) + ' (frozen)'];
      if (m.model.tool_version) mb.push('rapidls ' + str(m.model.tool_version, 20));
      if (m.model.bulletin_version) mb.push('bulletin ' + str(m.model.bulletin_version, 20));
      factRow(more, 'Model', mb.join(', '));
    }
    if (isObj(m.processing) && parseTime(m.processing.finished_utc) !== null) {
      factRow(more, 'Maps made', [timeEl(m.processing.finished_utc), num(m.processing.seconds) ? ' (in ' + Math.round(m.processing.seconds) + ' s)' : '']);
    }
    if (parseTime(m.published_utc) !== null) factRow(more, 'Published', timeEl(m.published_utc));
    if (rev && rev.revision_key) factRow(more, 'Revision key', str(rev.revision_key, 80));
    if (more.firstChild && man) box.appendChild(el('details', { class: 'more-facts' }, [el('summary', { text: 'Model and processing details' }), more]));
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
    var st = ev.status, why = reasonOf(ev);
    var haveReady = !!(chosen && chosen.status === 'ready');
    if (haveReady && revs.length && revs[0].status !== 'ready' && NEWER[revs[0].status]) return;   // said above the map (updateNotice)
    var below = chosen && chosen.revision_key === ev.latest_ready_revision ? ' The maps below are from the last ready revision.' : '';
    var other = haveReady || st === 'ready' ? null : latestWithMaps(ev.event_id);
    if (st === 'processing') {
      box.appendChild(haveReady
        ? notice('', 'A newer ShakeMap revision of this earthquake is being processed.' + below)
        : notice('', 'Maps are being made for this earthquake. They appear here once the automatic system has published them; this page re-reads the list every ' +
          Math.round(CFG.refreshMs / 60000) + ' minutes.'));
    } else if (st === 'no_map' && !haveReady && why && why.indexOf('No map: USGS ') === 0) {
      box.appendChild(notice('', [why + ' ', el('strong', { text: 'This does not mean that the slopes there are safe.' })]));
    } else if (st === 'no_map') {
      box.appendChild(haveReady
        ? notice('warn', 'The newest ShakeMap revision gave no map' + (why ? ' (' + why + ')' : '') + '.' + below)
        : notice('', ['No map: the model does not apply to this earthquake' + (why ? ' (' + why + ')' : '') +
          ', for example because shaking stays below intensity V on land or the map extent is not supported. ', el('strong', { text: 'This does not mean that the slopes there are safe.' })]));
    } else if (st === 'failed') {
      box.appendChild(haveReady
        ? notice('warn', 'The newest ShakeMap revision could not be processed after repeated attempts.' + below)
        : notice('err', 'No map: map production failed after repeated attempts' + (why ? ' (' + why + ')' : '') + '. The system may try again later. This says nothing about the danger there.'));
    } else if (st !== 'ready') {
      box.appendChild(notice('', 'Status of this earthquake: ' + str(st || 'not stated', 40) + '.'));
    }
    if (other) {
      box.appendChild(notice('', ['The most recent earthquake with maps: ', el('a', { href: hashFor(other.event_id), text: str(other.title || other.event_id, 160) }),
        other.kind === 'historical_demonstration' ? ' (historical demonstration).' : '.']));
    }
  }

  /* 26 Dec 2026: which entry the closed revision menu shows: the revision on the page. Without any ready revision (current is null)
     every entry is disabled and the browser selects none, so the menu was empty (us7000u8jv); it then shows the newest revision,
     the same one that the facts above describe */
  function menuIndex(revs, current) {
    if (!current) return revs.length ? 0 : -1;
    for (var i = 0; i < revs.length; i++) if (revs[i].revision_key === current.revision_key) return i;
    return -1;
  }
  function revisionPicker(ev, revs, current) {
    var sel = el('select', { id: 'rev-select', 'aria-describedby': 'rev-note' }), shown = menuIndex(revs, current);
    revs.forEach(function (r, i) {
      var o = el('option', { value: r.revision_key, text: revOptionText(r, i === 0) });
      if (r.status !== 'ready') o.disabled = true;
      if (i === shown) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', function () {
      S.noFocus = true;
      // 9 Dec 2026 (phone fix L3): remember where the menu is on the screen; restorePlace() puts it back there and keeps focus on it
      S.keepPlace = { top: sel.getBoundingClientRect().top };
      location.replace(hashFor(ev.event_id, sel.value));
    });
    var pub = current && current._p ? 'This revision was published ' + fmtUTC(current._p) + '. ' : '';
    return el('div', { class: 'rev' }, [el('label', { for: 'rev-select', text: 'ShakeMap revision' }), sel,
      el('span', { class: 'muted small', id: 'rev-note', text: pub + revs.length + ' revisions' + (revs.some(function (r) { return r.status === 'ready'; }) ? '; earlier ones with maps stay available.' : ', none with maps.') +
        (revs.some(function (r) { return r._src; }) ? ' The letters in brackets name the network that made the ShakeMap.' : '') })]);
  }
  /* 9 Dec 2026 (phone fix L3): after another revision was chosen, scroll so that the menu is where it was and give it focus back */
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
    S.view.eventId = ev.event_id; S.view.sig = ev._sig; S.view.rev = reqRev || null; S.view.lvl = null;
    markCurrent();
    var title = str(ev.title || ev.event_id, 200);
    document.title = title + ' – RapidLS';
    var body = $('event-body');
    // phone fix L3: while another revision loads, keep the old height so the browser does not clamp the scroll position
    if (S.keepPlace) body.style.minHeight = body.offsetHeight + 'px';
    clear(body);
    body.appendChild(el('div', { class: 'ev-head' }, [
      el('h3', { class: 'ev-title', id: 'ev-title', text: title }),
      el('span', { class: 'tags' }, eventBadges(ev))
    ]));
    if (ev.kind === 'historical_demonstration') {
      body.appendChild(el('div', { class: 'notice notice-demo' }, el('p', null, [el('strong', { text: 'Historical demonstration. ' }),
        'This is a past earthquake replayed through the same automatic chain to show what the system publishes. It was not processed when it happened and it is not a live result.'])));
    }
    var facts = el('div', { class: 'facts-box' });
    body.appendChild(facts);
    var statusBox = el('div');
    body.appendChild(statusBox);
    var content = el('div', { class: 'ev-content' });
    body.appendChild(content);

    var revs = revisionsOf(ev);
    var chosen = null, i;
    if (reqRev) {
      for (i = 0; i < revs.length; i++) if (revs[i].revision_key === reqRev) chosen = revs[i];
      if (!chosen) statusBox.appendChild(notice('warn', 'The ShakeMap revision asked for in the address is not published; the last ready revision is shown.'));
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
    updateAbout(ev, null);
    if (!shown) { restorePlace(); return; }      // v23: the maps of a withdrawn earthquake open only by their own link

    if (!chosen) {
      if (ev.status === 'ready') content.appendChild(notice('warn', 'No published revision of this earthquake was found in the list.'));
      if (revs.length > 1) content.appendChild(revisionPicker(ev, revs, null));
      restorePlace();
      return;
    }
    if (chosen.status !== 'ready') {
      if (revs.length > 1) content.appendChild(revisionPicker(ev, revs, chosen));
      content.appendChild(notice('', 'This ShakeMap revision (' + revLabel(chosen) + ') is ' + (STATUS[chosen.status] ? STATUS[chosen.status][0].toLowerCase() : 'not ready') + ': it has no maps.'));
      restorePlace();
      return;
    }
    loadRevision(ev, revs, chosen, token, content, facts, []);
  }

  function loadRevision(ev, revs, rev, token, content, facts, notes) {
    clear(content).appendChild(loadingBox('Loading the maps for ShakeMap ' + revLabel(rev) + '…'));
    var slow = setTimeout(function () { setLoadingText(content, 'Still loading the maps… the connection seems slow.'); }, CFG.slowMs);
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
        var n2 = notes.concat(['The maps for ShakeMap ' + revLabel(rev) + ' could not be loaded right now (' + errText(e) + '). Showing the last ready revision, ShakeMap ' + revLabel(next) + '.']);
        n2.tried = tried;
        loadRevision(ev, revs, next, token, content, facts, n2);
      } else {
        clear(content);
        notes.forEach(function (t) { content.appendChild(notice('warn', t)); });
        content.appendChild(el('div', { class: 'notice notice-err' }, [
          el('p', { text: 'The maps for this earthquake could not be loaded right now (' + errText(e) + '). Please try again in a few minutes.' }),
          el('p', null, retryButton(function () { renderEvent(ev, S.view.rev); }))
        ]));
        restorePlace();
      }
    });
  }

  function renderManifest(ev, revs, rev, man, url, content, facts, notes) {
    var base = url.slice(0, url.lastIndexOf('/') + 1);
    clear(content);
    fillFacts(facts, ev, man, rev);
    notes.forEach(function (t) { content.appendChild(notice('warn', t)); });
    var latestReady = null;
    revs.forEach(function (r) { if (r.revision_key === ev.latest_ready_revision) latestReady = r; });
    if (!latestReady) latestReady = revs.filter(function (r) { return r.status === 'ready'; })[0] || null;
    var newest = revs[0];
    if (newest && newest.revision_key !== rev.revision_key && newest.status !== 'ready' && NEWER[newest.status]) {
      var shown = 'The maps below are from ShakeMap ' + revLabel(rev) + (latestReady && latestReady.revision_key === rev.revision_key ? ', the last ready revision.' : ', an earlier revision.');
      var why = reasonOf(newest);
      var t = {
        failed: ['warn', 'Newest ShakeMap revision failed. ', 'USGS ShakeMap ' + revLabel(newest) + ' could not be processed after repeated attempts' + (why ? ' (' + why + ')' : '') + '. '],
        processing: ['', 'Newer ShakeMap revision in progress. ', 'USGS ShakeMap ' + revLabel(newest) + ' is being processed; its maps appear here when they are published. '],
        no_map: ['warn', 'Newest ShakeMap revision gave no map. ', 'For USGS ShakeMap ' + revLabel(newest) + ' the model does not apply' + (why ? ' (' + why + ')' : '') + '. ']
      }[newest.status];
      var back = latestReady && latestReady.revision_key !== rev.revision_key && !notes.length;
      content.appendChild(notice(t[0], [el('strong', { text: t[1] }), t[2] + shown,
        back ? ' ' : null, back ? el('a', { href: hashFor(ev.event_id), text: 'Show the last ready revision (' + revLabel(latestReady) + ')' }) : null]));
    } else if (!notes.length && latestReady && latestReady.revision_key !== rev.revision_key) {
      content.appendChild(notice('', ['You are looking at an earlier ShakeMap revision (' + revLabel(rev) + '). ',
        el('a', { href: hashFor(ev.event_id, isWithdrawn(ev) ? latestReady.revision_key : null), text: 'Show the newest ready revision (' + revLabel(latestReady) + ')' }), '.']));
    }
    if (revs.length > 1) content.appendChild(revisionPicker(ev, revs, rev));
    if (man.status && man.status !== 'ready') content.appendChild(notice('warn', 'This revision is marked "' + str(man.status, 30) + '" in its manifest; some files may be missing.'));

    var s = isObj(man.summary) ? man.summary : {};
    var lvl = typeof s.applicability_level === 'string' ? s.applicability_level.toLowerCase().replace(/_/g, ' ') : '';
    S.view.lvl = lvl; paintHead(ev);
    if (lvl === 'warning' || lvl === 'not reliable') {
      content.appendChild(notice('warn', [el('strong', { text: lvl === 'warning' ? 'Applicability warning: ' : 'Do not use this map for decisions. Applicability: not reliable. ' }),
        (lvl === 'warning' ? 'part of the shaken land is outside the conditions of the training earthquakes; read the map there with extra caution.'
          : 'Half or more of the shaken land is outside the conditions of the training earthquakes.') +
        ' This check looks at each input on its own and is not a measure of the map’s skill; the bulletin gives the details.']));
    }
    var gaps = dataGaps(man);
    if (gaps) content.appendChild(gaps);

    content.appendChild(mapViewer(man, base, ev, rev));
    content.appendChild(bulletins(man, base, ev, rev));
    var files = otherDownloads(man, base, ev, rev);
    if (files) content.appendChild(files);
    var kf = keyFigures(s, lvl, rev);
    if (kf) content.appendChild(kf);
    if (Array.isArray(man.notes) && man.notes.length) {
      var ul = el('ul', { class: 'summary-list' });
      man.notes.forEach(function (t) { if (typeof t === 'string' && t) ul.appendChild(el('li', { text: str(t, 400) })); });
      if (ul.firstChild) content.appendChild(el('section', { 'aria-label': 'Notes' }, [el('h4', { text: 'Notes' }), ul]));
    }
    updateAbout(ev, man);
    restorePlace();
  }

  var GAP_NAMES = {
    roads: ['Road data (OpenStreetMap)', 'Road lines on the maps and the road lists in the bulletins may be missing or incomplete.'],
    settlements: ['Settlement data (GeoNames)', 'Towns on the maps and the town and village lists in the bulletins may be missing or incomplete.']
  };
  function dataGaps(man) {
    var g = isObj(man.data_gaps) ? man.data_gaps : null;
    if (!g) return null;
    var keys = Object.keys(g);
    var missing = keys.filter(function (k) { return str(g[k]).trim().toLowerCase() !== 'available'; });
    var names = function (k) { return GAP_NAMES[k] ? GAP_NAMES[k][0] : str(k, 40).replace(/_/g, ' '); };
    if (!missing.length) {
      var both = keys.length === 2 && g.roads !== undefined && g.settlements !== undefined;
      return el('p', { class: 'muted small gaps', text: both ? 'Road and settlement data were available for this map.'
        : keys.map(function (k) { return names(k); }).join('; ') + ': available for this map.' });
    }
    var ul = el('ul', { class: 'summary-list' });
    missing.forEach(function (k) {
      var raw = str(g[k], 200).trim(), why = raw.replace(/^unavailable\s*:?\s*/i, '');
      ul.appendChild(el('li', null, [el('strong', { text: names(k) + ': ' }),
        'not available' + (why && why.toLowerCase() !== 'unavailable' ? ' (' + why + ')' : '') + '. ' + (GAP_NAMES[k] ? GAP_NAMES[k][1] : '')]));
    });
    return el('div', { class: 'notice notice-warn gaps' }, [el('p', null, el('strong', { text: 'Missing data for this map' })), ul]);
  }

  function oldBulletin(rev) {          // b1 to b6: with a landslide total and "the only test"; a key that cannot be read counts as old
    var m = /__b(\d+)$/.exec(rev && rev.revision_key || '');
    return !m || +m[1] < 7;
  }
  function keyFigures(s, lvl, rev) {
    var items = [];
    if (num(s.area_mmi5_km2)) items.push('Land with shaking intensity MMI 5 or more: ' + fmtArea(s.area_mmi5_km2) + ' km².');
    // 29 Dec 2026 (v21 review): the estimated landslide area and its range are not shown any more (v10, test27)
    items.push('How much land slid: not known. This method cannot tell. On 27 past earthquakes its totals were higher than the area of the mapped landslides every time, about 20 times in the middle case (both counted as 90 m cells at least half landslide; large parts of the totals were approximated).');
    if (lvl && lvl !== 'warning' && lvl !== 'not reliable') {      // a warning is already shown above the maps
      items.push('Applicability check: ' + (lvl === 'within' ? 'within the conditions of the training earthquakes' : str(lvl, 40)) + '. Not a measure of the map’s skill.');
    }
    if (!items.length) return null;
    var ul = el('ul', { class: 'summary-list' });
    items.forEach(function (t) { ul.appendChild(el('li', { text: t })); });
    return el('section', { 'aria-labelledby': 'kf-h' }, [el('h4', { id: 'kf-h', text: 'Key figures (model estimates)' }), ul,
      el('p', { class: 'muted small', text: 'The bulletin explains the figures and their limits.' + (oldBulletin(rev) ? ' See also the corrections above the bulletins.' : '') })]);
  }

  /* ---------------------------------------------------------------- map viewer (tabs) */
  function mapViewer(man, base, ev, rev) {
    var maps = MAPS.filter(function (m) { return artifact(man, base, m.art); });
    var sec = el('section', { class: 'maps', 'aria-labelledby': 'maps-h' }, el('h4', { id: 'maps-h', text: 'Maps' }));
    if (!maps.length) { sec.appendChild(notice('warn', 'No map image is listed for this revision.')); return sec; }
    var mdArt = artifact(man, base, 'bulletin_en_md');    // phone fix L8: read early (18 kB), so the change-map sentence is ready
    if (mdArt && maps.some(function (m) { return m.key === 'change'; })) getText(mdArt.url).catch(function () {});
    var tablist = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Choose a map' });
    var panel = el('div', { class: 'map-area', role: 'tabpanel', id: 'map-panel' });
    var buttons = maps.map(function (m) {
      var b = el('button', { type: 'button', role: 'tab', class: 'tab', id: 'tab-' + m.key, 'aria-controls': 'map-panel', 'aria-selected': 'false', tabindex: '-1', text: m.tab });
      b.addEventListener('click', function () { select(m.key, false); });
      tablist.appendChild(b);
      return b;
    });
    tablist.addEventListener('keydown', function (e) {
      var i = buttons.indexOf(document.activeElement); if (i < 0) return;
      var j = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % buttons.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + buttons.length) % buttons.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = buttons.length - 1;
      if (j === null) return;
      e.preventDefault(); select(maps[j].key, true);
    });
    function select(key, focus) {
      S.view.map = key;
      maps.forEach(function (m, i) {
        var on = m.key === key;
        buttons[i].setAttribute('aria-selected', on ? 'true' : 'false');
        buttons[i].tabIndex = on ? 0 : -1;
        if (on && focus) buttons[i].focus();
        if (on) { panel.setAttribute('aria-labelledby', 'tab-' + m.key); showMap(panel, m, man, base, ev, rev); }
      });
    }
    sec.appendChild(tablist);
    sec.appendChild(panel);
    var first = maps.some(function (m) { return m.key === S.view.map; }) ? S.view.map : maps[0].key;
    select(first, false);
    return sec;
  }

  /* 9 Dec 2026 (phone fix L10): the legend is beside the map on wide screens and below it on phones; it always follows the map */
  function mapAlt(label, title, rev) {
    return label + ', ' + title + ', ShakeMap ' + revLabel(rev) + '. The classes are explained in the legend after the map.';
  }
  function showMap(panel, m, man, base, ev, rev) {
    clear(panel);
    var a = artifact(man, base, m.art);
    var label = mapLabel(m, a);
    var size = fmtBytes(a.bytes);
    var title = str(man.title || ev.title || ev.event_id, 160);
    var loading = loadingBox('Loading the map' + (size ? ' (' + size + ')' : '') + '…');
    var alt = mapAlt(label, title, rev);
    var img = el('img', { alt: alt, decoding: 'async', loading: 'lazy' });
    // phone fix L1: the map opens the full-size viewer (zoom and pan); the link still opens the PNG for a modified click or without the viewer
    var frame = el('a', { class: 'map-frame', href: a.url, target: '_blank', rel: 'noopener', title: 'Open the full-size map (zoom and pan)' }, [loading, img]);
    var zoomInfo = { url: a.url, alt: alt, title: m.tab === 'Before (baseline)' ? 'Before map (baseline)' : m.tab + ' map', legend: legendData(m, man) };
    var zoomBtn = el('button', { type: 'button', class: 'zoom-open', 'aria-haspopup': 'dialog', text: 'Open full-size map (zoom and pan)' });
    zoomBtn.addEventListener('click', function () { openZoom(zoomInfo, zoomBtn); });
    frame.addEventListener('click', function (e) {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); openZoom(zoomInfo, frame);
    });
    var slow = setTimeout(function () {
      setLoadingText(frame, 'Still loading the map' + (size ? ' (' + size + ')' : '') + '. It is a large image; on a slow connection this takes a while.');
    }, CFG.imgSlowMs);
    if (S.imgSize) { img.setAttribute('width', S.imgSize[0]); img.setAttribute('height', S.imgSize[1]); }   // reserve the space: less layout shift
    img.addEventListener('load', function () {
      clearTimeout(slow); frame.classList.add('loaded');
      if (img.naturalWidth && img.naturalHeight) S.imgSize = [img.naturalWidth, img.naturalHeight];
    });
    img.addEventListener('error', function () {
      clearTimeout(slow);
      var l = frame.querySelector('.loading');
      if (l) { clear(l).appendChild(el('span', { text: 'The map image could not be loaded. Try "Open the PNG file" below, or reload the page later.' })); }
    });
    img.src = a.url;
    var note = m.key === 'change' ? el('div', { class: 'map-note-slot' }) : null;
    panel.appendChild(el('div', { class: 'map-col' }, [
      note,
      el('figure', { class: 'map-figure' }, [
        frame,
        zoomBtn,
        el('figcaption', null, [mapCredit(), el('span', { class: 'map-caption', text: label + '. Tap or click the map to open it full size, with zoom and pan.' })])
      ]),
      el('div', { class: 'map-links' }, [
        el('a', { href: a.url, target: '_blank', rel: 'noopener', text: 'Open the PNG file' }),
        el('a', { href: a.url, download: dlName(ev, rev, a.path), text: 'Download PNG' + (size ? ' (' + size + ')' : '') })
      ])
    ]));
    panel.appendChild(legendBox(m, man));
    if (note) changeNote(note, man, base);
  }

  /* 9 Dec 2026 (phone fix L8): when the bulletin's change table puts 100 % of the area in "little or no change", say so in one
     sentence above the change map. Read from the published bulletin Markdown of this revision (bulletin_en_md); nothing is
     computed here, the share and the area are copied from the table as printed. */
  function mdCells(line) {
    var t = String(line).trim();
    if (t.charAt(0) !== '|') return null;
    return t.replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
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
  function changeNote(slot, man, base) {
    var md = artifact(man, base, 'bulletin_en_md');
    if (!md) return;
    getText(md.url).then(function (t) {
      var s = changeTableNote(t);
      if (s && slot.isConnected && !slot.firstChild) slot.appendChild(el('p', { class: 'map-note', text: s }));
    }, function () { /* no sentence when the bulletin text cannot be read */ });
  }
  /* one-line credit under every map image (deploy/LICENCE_CHECK.md section 5); the full block is in the footer (#credits) */
  function mapCredit() {
    var sep = function () { return el('span', { class: 'sep', 'aria-hidden': 'true', text: ' | ' }); };
    return el('span', { class: 'map-credit' }, [
      'Terrain © Copernicus WorldDEM-90 (DLR, Airbus DS)', sep(),
      'Land cover © ESA WorldCover 2021', sep(),
      'Roads © ', el('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener noreferrer', text: 'OpenStreetMap contributors' }), sep(),
      'Places: GeoNames', sep(),
      el('a', { href: '#credits', class: 'to-credits', text: 'Full credits' })
    ]);
  }

  /* ---------------------------------------------------------------- full-size map viewer (9 Dec 2026, phone fix L1)
     A full-screen layer with the full-resolution PNG (the same file as on the page, so it is already in the browser's cache).
     Drag or scroll to move; pinch, Ctrl + mouse wheel, the + and − buttons or the + and - keys to zoom; double-tap or
     double-click switches between the whole map and 100 %. Escape, "Close" or the phone's Back button closes it. No library. */
  var Z = null;
  /* new scroll offset along one axis that keeps the image point under position c of the view in place when the scale goes
     from s0 to s1 (size: image size in pixels; view: visible size; a smaller image is centred, so its offset is not scrollable) */
  function zoomScroll(scroll, c, s0, s1, size, view) {
    var off0 = Math.max(0, (view - size * s0) / 2), off1 = Math.max(0, (view - size * s1) / 2);
    var u = (scroll + c - off0) / s0;
    return Math.min(Math.max(0, size * s1 - view), Math.max(0, u * s1 + off1 - c));
  }
  function openZoom(o, opener) {
    if (Z) return;
    var img = el('img', { alt: o.alt, draggable: 'false', decoding: 'async', hidden: true });
    var msg = el('p', { class: 'zoom-msg', role: 'status', text: 'Loading the full-size map…' });
    var view = el('div', { class: 'zoom-view', tabindex: '0', role: 'group',
      'aria-label': 'Full-size map. Drag or use the arrow keys to move; pinch, the + and − buttons or the + and - keys to zoom.' }, [msg, img]);
    var zb = function (text, label, cls) { return el('button', { type: 'button', class: 'zbtn' + (cls ? ' ' + cls : ''), 'aria-label': label, text: text }); };
    var bOut = zb('−', 'Zoom out'), bIn = zb('+', 'Zoom in'), bFit = zb('Fit', 'Show the whole map'), b100 = zb('100 %', 'Actual size (100 %)');
    var bClose = zb('Close', 'Close the full-size map', 'zbtn-close');
    var pct = el('span', { class: 'zoom-pct', 'aria-hidden': 'true' });
    var L = o.legend, ul = el('ul');
    L.classes.forEach(function (c) { ul.appendChild(el('li', null, [swatch(c), el('span', { text: c[0] })])); });
    var box = el('div', { class: 'zoom', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'zoom-h' }, [
      el('div', { class: 'zoom-bar' }, [
        el('h2', { class: 'zoom-title', id: 'zoom-h', text: o.title + ', full size' }),
        el('div', { class: 'zoom-tools' }, [bOut, pct, bIn, bFit, b100]),
        bClose
      ]),
      view,
      el('div', { class: 'zoom-foot' }, [el('p', { class: 'zoom-legend-title', text: 'Legend: ' + L.title }), ul,
        el('p', { class: 'zoom-hint', text: 'Drag to move. Pinch, or use + and −, to zoom. Double-tap for the whole map or 100 %.' })])
    ]);
    var W = 0, H = 0, s = 1, minS = 1, maxS = 3;
    function fitScale() { return W && H ? Math.min(view.clientWidth / W, view.clientHeight / H) : 1; }
    function setScale(ns, cx, cy) {
      if (!W) return;
      ns = Math.max(minS, Math.min(maxS, ns));
      if (cx === undefined) { cx = view.clientWidth / 2; cy = view.clientHeight / 2; }
      var sl = zoomScroll(view.scrollLeft, cx, s, ns, W, view.clientWidth), st = zoomScroll(view.scrollTop, cy, s, ns, H, view.clientHeight);
      s = ns;
      img.style.width = Math.round(W * s) + 'px'; img.style.height = Math.round(H * s) + 'px';
      view.scrollLeft = sl; view.scrollTop = st;
      pct.textContent = Math.round(s * 100) + ' %';
      bOut.disabled = s <= minS + 1e-3; bIn.disabled = s >= maxS - 1e-3;
    }
    function toggle(cx, cy) { setScale(s < 0.999 ? 1 : minS, cx, cy); }
    img.addEventListener('load', function () {
      W = img.naturalWidth; H = img.naturalHeight;
      if (msg.parentNode) msg.parentNode.removeChild(msg);
      img.hidden = false;
      minS = Math.min(1, fitScale());
      s = 1; img.style.width = W + 'px'; img.style.height = H + 'px';
      view.scrollLeft = (W - view.clientWidth) / 2; view.scrollTop = (H - view.clientHeight) / 2;   // open at 100 %, centred
      setScale(1);
    });
    img.addEventListener('error', function () { msg.textContent = 'The full-size map could not be loaded. Use "Open the PNG file" below the map instead.'; });
    bIn.addEventListener('click', function () { setScale(s * 1.5); });
    bOut.addEventListener('click', function () { setScale(s / 1.5); });
    bFit.addEventListener('click', function () { setScale(minS); });
    b100.addEventListener('click', function () { setScale(1); });
    bClose.addEventListener('click', function () { closeZoom(false); });

    // touch and mouse: one pointer moves the map, two pointers pinch; a short tap twice switches whole map / 100 %
    var pts = {}, pinch = null, moved = 0, tapT = 0, tapX = 0, tapY = 0;
    function rel(x, y) { var r = view.getBoundingClientRect(); return [x - r.left - view.clientLeft, y - r.top - view.clientTop]; }
    function startPinch() {
      var k = Object.keys(pts); if (k.length !== 2) { pinch = null; return; }
      var a = pts[k[0]], b = pts[k[1]], m = rel((a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), s: s, mx: m[0], my: m[1] };
    }
    view.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (view.setPointerCapture) { try { view.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pts).length === 1) moved = 0;
      startPinch();
      view.classList.add('dragging');
    });
    view.addEventListener('pointermove', function (e) {
      var p = pts[e.pointerId]; if (!p) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (pinch) {
        var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]], m = rel((a.x + b.x) / 2, (a.y + b.y) / 2);
        view.scrollLeft -= m[0] - pinch.mx; view.scrollTop -= m[1] - pinch.my;
        pinch.mx = m[0]; pinch.my = m[1];
        setScale(pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, m[0], m[1]);
      } else if (Object.keys(pts).length === 1) {
        view.scrollLeft -= dx; view.scrollTop -= dy;
      }
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId];
      startPinch();
      if (Object.keys(pts).length) return;
      view.classList.remove('dragging');
      if (e.type !== 'pointerup' || moved > 12) return;
      var now = Date.now();
      if (now - tapT < 400 && Math.abs(e.clientX - tapX) < 30 && Math.abs(e.clientY - tapY) < 30) {
        var c = rel(e.clientX, e.clientY); toggle(c[0], c[1]); tapT = 0;
      } else { tapT = now; tapX = e.clientX; tapY = e.clientY; }
    }
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
    view.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;                        // a plain wheel scrolls; Ctrl + wheel (and a touchpad pinch) zooms
      e.preventDefault();
      var c = rel(e.clientX, e.clientY); setScale(s * Math.pow(1.0018, -e.deltaY), c[0], c[1]);
    }, { passive: false });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); closeZoom(false); return; }
      if (e.key === 'Tab') {                          // keep the focus inside the viewer
        var f = [bOut, bIn, bFit, b100, bClose, view].filter(function (x) { return !x.disabled; });
        var i = f.indexOf(document.activeElement);
        if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
        return;
      }
      if (e.target && e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); setScale(s * 1.5); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); setScale(s / 1.5); }
      else if (e.key === '0') { e.preventDefault(); setScale(minS); }
      else if (e.key === '1') { e.preventDefault(); setScale(1); }
    });
    function onResize() { if (!W) return; minS = Math.min(1, fitScale()); setScale(Math.max(s, minS)); }
    window.addEventListener('resize', onResize);

    Z = { box: box, opener: opener, onResize: onResize, pushed: false };
    document.body.appendChild(box);
    document.documentElement.classList.add('zoom-lock');
    try { history.pushState({ rlsZoom: 1 }, '', location.href); Z.pushed = true; } catch (x) { /* Back button then leaves the page */ }
    img.src = o.url;
    bClose.focus();
  }
  function closeZoom(fromHistory) {
    if (!Z) return;
    var z = Z; Z = null;
    window.removeEventListener('resize', z.onResize);
    if (z.box.parentNode) z.box.parentNode.removeChild(z.box);
    document.documentElement.classList.remove('zoom-lock');
    if (!fromHistory && z.pushed && history.state && history.state.rlsZoom) history.back();
    var f = z.opener && z.opener.isConnected ? z.opener : $('event');
    try { f.focus({ preventScroll: true }); } catch (x) { f.focus(); }
  }

  /* ---------------------------------------------------------------- object lists and any other published files */
  var SHOWN = { after_png: 1, baseline_png: 1, change_png: 1, bulletin_en_pdf: 1, bulletin_zh_pdf: 1, bulletin_en_md: 1, bulletin_zh_md: 1 };
  var LISTS = {
    villages: { title: 'Villages and other populated places, ranked', licence: 'Places: GeoNames, CC BY 4.0',
                href: 'https://creativecommons.org/licenses/by/4.0/' },
    road_segments: { title: 'Road segments, ranked', licence: '© OpenStreetMap contributors, Open Database License (ODbL) 1.0',
                     href: 'https://www.openstreetmap.org/copyright' },
    river_blockage_points: { title: 'Possible river-blockage points (model-implied; runout and damming are not modelled; not validated)',
                             licence: 'Derived from Copernicus WorldDEM-90 terrain (© DLR e.V., © Airbus DS)' }
  };
  var FORMATS = { csv: 'CSV', geojson: 'GeoJSON', json: 'JSON', txt: 'text', tif: 'GeoTIFF', tiff: 'GeoTIFF', zip: 'ZIP', md: 'text', pdf: 'PDF', png: 'PNG' };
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
  function otherDownloads(man, base, ev, rev) {
    var keys = Object.keys(man.artifacts || {}).filter(function (k) { return !SHOWN[k]; });
    var arts = keys.map(function (k) { return artifact(man, base, k); }).filter(function (a) { return a; });
    var notices = arts.filter(function (a) { return isNotice(a.key, a); });
    arts = arts.filter(function (a) { return !isNotice(a.key, a); });
    if (!arts.length && !notices.length) return null;
    var known = [], other = [];
    arts.forEach(function (a) {
      var m = /^(villages|road_segments|river_blockage_points)_[a-z0-9]+$/.exec(a.key);
      (m ? known : other).push({ a: a, def: m ? LISTS[m[1]] : null, fam: m ? m[1] : null });
    });
    var order = ['villages', 'road_segments', 'river_blockage_points'];
    known.sort(function (x, y) { return (order.indexOf(x.fam) - order.indexOf(y.fam)) || (x.a.key < y.a.key ? -1 : 1); });
    var item = function (o) {
      var a = o.a, ext = (a.path.split('.').pop() || '').toLowerCase(), fmt = FORMATS[ext] || ext.toUpperCase();
      var size = fmtBytes(a.bytes);
      var title = o.def ? o.def.title : (a.label ? str(a.label, 200) : a.path.split('/').pop());
      var lic = a.licence || (o.def ? o.def.licence : '');
      var licHref = !a.licence && o.def && o.def.href ? o.def.href : null;
      var noticeUrl = a.noticeUrl || (o.fam === 'road_segments' && notices.length ? notices[0].url : null);
      var li = el('li', null, el('span', { class: 'dl-title', text: title + (fmt ? ' (' + fmt + (size ? ', ' + size : '') + ')' : '') }));
      if (o.def && a.label) li.appendChild(el('span', { class: 'mt-note', text: str(a.label, 200) }));
      if (lic) li.appendChild(el('span', { class: 'mt-note' }, ['Licence: ', licHref ? el('a', { href: licHref, target: '_blank', rel: 'noopener noreferrer', text: lic }) : lic]));
      // phone fix L7: a plain-text file has no phone layout, so it can also be read here, in the page; the .txt link stays
      var reader = noticeUrl ? textReader(noticeUrl, 'Read the ODbL notice here', 'notice')
        : (ext === 'txt' && !(num(a.bytes) && a.bytes > 200000) ? textReader(a.url, 'Read it here', 'text') : null);
      li.appendChild(el('span', { class: 'dl-links' }, [
        el('a', { href: a.url, download: dlName(ev, rev, a.path), text: 'Download' }),
        reader ? reader.button : null,
        noticeUrl ? el('a', { href: noticeUrl, target: '_blank', rel: 'noopener', type: 'text/plain', text: 'ODbL notice (.txt)' }) : null
      ]));
      if (reader) li.appendChild(reader.panel);
      return li;
    };
    var sec = el('section', { 'aria-labelledby': 'files-h' }, el('h4', { id: 'files-h', text: 'Lists and other files' }));
    var ul = el('ul', { class: 'downloads' });
    known.concat(other).forEach(function (o) { ul.appendChild(item(o)); });
    if (!known.some(function (o) { return o.fam === 'road_segments'; })) {
      notices.forEach(function (n) { ul.appendChild(item({ a: n, def: null, fam: null })); });
    }
    sec.appendChild(ul);
    if (known.length) sec.appendChild(el('p', { class: 'muted small', text: 'Values in the lists are relative likelihoods (not calibrated): read them as a ranking. The bulletin explains how each list is made.' }));
    return sec;
  }

  /* ---------------------------------------------------------------- bulletins */
  function bulletins(man, base, ev, rev) {
    var sec = el('section', { 'aria-labelledby': 'bul-h' }, el('h4', { id: 'bul-h', text: 'Bulletins' }));
    /* 29 Dec 2026 (v21 review): both statements stand in the bulletins b4 to b6 (English and Chinese); corrected from b7 on (v22) */
    if (oldBulletin(rev)) sec.appendChild(el('div', { class: 'notice notice-warn' }, [el('p', null, el('strong', { text: 'Two corrections to the bulletins, English and Chinese (29 December 2026)' })), el('ul', { class: 'summary-list' }, [
      el('li', { text: 'Do not use the “Estimated total landslide area” or its range. On 27 past earthquakes such totals were higher than the area of the mapped landslides every time, about 20 times in the middle case. Both were counted as 90 m cells at least half landslide, and large parts of the totals were approximated. How complete the mapping is, is not known.' }),
      el('li', { text: 'A bulletin calls the test on 27 earthquakes the only test on earthquakes that played no part in the model’s development. A later test used 13 more. The median ranking score there (AUC: 0.5 is chance, 1 is perfect) was 0.73 for the model and 0.74 for slope alone. On the 27, both had 0.77.' })])]));
    else if (/__b7$/.test(rev.revision_key) && ((ev && ev.revisions) || []).some(function (r) { return r && r.revision_key !== rev.revision_key && oldBulletin(r) && String(r.revision_key).replace(/__b\d+$/, '') === rev.revision_key.replace(/__b\d+$/, ''); })) {
      sec.appendChild(el('p', { class: 'muted small', text: 'Corrected bulletin: it replaces an earlier one for the same ShakeMap. Only the text was changed (no total landslide area any more; a later test and a comparison with slope alone are named); maps, classes and lists are the same.' }));
    }
    var ul = el('ul', { class: 'downloads' });
    [
      { pdf: 'bulletin_en_pdf', md: 'bulletin_en_md', title: ['Bulletin in English'], lang: 'en' },
      { pdf: 'bulletin_zh_pdf', md: 'bulletin_zh_md', title: [el('span', { lang: 'zh-Hans', text: '中文简报' }), ' (bulletin in Chinese)'], lang: 'zh-Hans',
        note: 'Machine-written, not reviewed by a native speaker.' }
    ].forEach(function (b) {
      var pdf = artifact(man, base, b.pdf), md = artifact(man, base, b.md);
      var li = el('li', null, el('span', { class: 'dl-title' }, b.title));
      if (b.note) li.appendChild(el('span', { class: 'mt-note', text: b.note }));
      if (!pdf) {
        li.appendChild(el('span', { class: 'mt-note', text: 'Not available for this revision.' }));
      } else {
        var size = fmtBytes(pdf.bytes);
        li.appendChild(el('span', { class: 'dl-links' }, [
          el('a', { href: pdf.url, target: '_blank', rel: 'noopener', type: 'application/pdf', hreflang: b.lang, text: 'Open PDF' + (size ? ' (' + size + ')' : '') }),
          el('a', { href: pdf.url, download: dlName(ev, rev, pdf.path), type: 'application/pdf', hreflang: b.lang, text: 'Download PDF' }),
          md ? el('a', { href: md.url, target: '_blank', rel: 'noopener', type: 'text/plain', hreflang: b.lang, text: 'Plain text' }) : null
        ]));
      }
      ul.appendChild(li);
    });
    sec.appendChild(ul);
    sec.appendChild(el('p', { class: 'muted small', text: 'Bulletins are issued automatically, without human checking. Values in them are relative likelihoods, not calibrated probabilities.' }));
    return sec;
  }

  /* ---------------------------------------------------------------- about: event part */
  function updateAbout(ev, man) {
    var box = clear($('about-event'));
    if (!ev) return;
    var link = (man && usgsURL(man.usgs_event_page)) || usgsFromId(ev.event_id);
    var kids = [el('h3', { text: 'The earthquake shown' })];
    kids.push(el('p', null, link ? ['Earthquake details from USGS: ', el('a', { href: link, target: '_blank', rel: 'noopener', text: 'USGS event page for ' + str(ev.event_id, 80) }), '.']
      : 'No USGS event page is linked for this entry.'));
    if (man && Array.isArray(man.attribution) && man.attribution.length) {
      var ul = el('ul');
      man.attribution.forEach(function (t) { if (typeof t === 'string' && t) ul.appendChild(el('li', { text: str(t, 300) })); });
      kids.push(el('p', { text: 'Sources of these maps and bulletins (from the published manifest):' }));
      kids.push(ul);
    }
    add(box, kids);
  }

  /* ---------------------------------------------------------------- loading the index */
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
    var body = clear($('event-body'));
    body.appendChild(el('div', { class: 'notice notice-err' }, [
      el('p', { text: 'The list of earthquakes could not be loaded (' + errText(e) + '). The automatic system may not have published it yet, or the connection failed.' }),
      el('p', null, retryButton(function () { loadIndex(false); loadStatus(); }))
    ]));
    clear($('history-body')).appendChild(el('p', { class: 'muted', text: 'Not available right now.' }));
  }
  function loadIndex(isRefresh) {
    var body = $('event-body'), slow = null;
    if (!isRefresh) {
      clear(body).appendChild(loadingBox('Loading the latest earthquakes…'));
      slow = setTimeout(function () { setLoadingText(body, 'Still loading… the connection seems slow. The list appears when it arrives.'); }, CFG.slowMs);
    }
    S.busy = true;
    return fetchJSON(CFG.index).then(function (idx) {
      if (slow) clearTimeout(slow);
      S.busy = false;
      if (!isObj(idx) || !Array.isArray(idx.events)) { var e = new Error('unexpected content'); e.kind = 'parse'; throw e; }
      S.index = idx; S.loadedAt = Date.now(); clearNotice('refresh');
      S.all = normEvents(idx);
      S.events = S.all.filter(function (e) { return !successor(e, S.all); });      // v23: a renamed earthquake is listed once
      globalNotices();
      renderHistory();
      loadLevels();
      if (!isRefresh || !S.view.eventId) { route(false); return; }
      var cur = findEvent(S.view.eventId), h = readHash();
      if (!cur) {
        var was = S.all.filter(function (e) { return e.event_id === S.view.eventId; })[0];
        route(false, was ? successor(was, S.all) : null); return;
      }
      if (cur._sig !== S.view.sig) renderEvent(cur, S.view.rev);
      headFor(cur);      // a withdrawn earthquake is not the latest one any more
      var newest = firstEvent(), gone = S.view.gone && findEvent(S.view.gone);
      if (gone && !isWithdrawn(gone)) { S.view.gone = null; clearNotice('gone'); }      // USGS has it again
      if (!S.view.asked && isWithdrawn(cur) && newest !== cur) {      // v23 (A3, A6): a withdrawn earthquake that the reader did not choose does not stay the first one on the page
        clearNotice('newer'); route(false, null); S.view.gone = cur.event_id;
        setNotice('gone', '', ['USGS has withdrawn the earthquake that was shown here: ', el('a', { href: hashFor(cur.event_id), text: str(cur.title || cur.event_id, 160) }), '.']);
        return;
      }
      if (!h && !S.view.asked && newest && newest !== cur && newest !== newEntry(cur, S.all) && newest._t > (cur._t || 0)) {
        setNotice('newer', '', ['A newer earthquake has been added: ', el('a', { href: hashFor(newest.event_id), text: str(newest.title || newest.event_id, 160) }), '.']);
      } else clearNotice('newer');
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

  /* ---------------------------------------------------------------- start */
  function start() {
    var skip = document.querySelector('.skip');
    if (skip) skip.addEventListener('click', function (e) { e.preventDefault(); focusEvent(); });   // keep the #e=... address
    document.addEventListener('click', function (e) {          // "Full credits" under each map: scroll to the footer, keep the address
      var a = e.target && e.target.closest ? e.target.closest('a.to-credits') : null;
      var target = $('credits');
      if (!a || !target) return;
      e.preventDefault();
      try { target.focus({ preventScroll: true }); } catch (x) { target.focus(); }
      target.scrollIntoView({ block: 'start' });
    });
    window.addEventListener('hashchange', function () {
      if (/(^|&)e=/.test(location.hash.replace(/^#/, ''))) { clearNotice('newer'); clearNotice('gone'); }
      route(true);
    });
    window.addEventListener('popstate', function () { if (Z) closeZoom(true); });   // the phone's Back button closes the map viewer
    setInterval(function () { if (document.visibilityState !== 'hidden') refresh(); }, CFG.refreshMs);
    setInterval(function () { if (S.status) renderStatus(); }, 60000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && Date.now() - S.lastRefresh > CFG.refreshMs) refresh();
    });
    S.lastRefresh = Date.now();
    loadStatus();
    loadIndex(false);
  }
  /* deploy/site_unit_test.js loads this file in Node to test the helpers below; in a browser `module` does not exist and nothing
     is exported */
  if (typeof module === 'object' && module && module.exports) {
    module.exports = { statusModel: statusModel, changeTableNote: changeTableNote, revOptionText: revOptionText, revLabel: revLabel, menuIndex: menuIndex, revisionsOf: revisionsOf, successor: successor, twoMags: twoMags, movedKm: movedKm,
                       mapAlt: mapAlt, levelOf: levelOf, oldBulletin: oldBulletin, zoomScroll: zoomScroll, ago: ago };
  }
  if (typeof document === 'undefined') return;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
