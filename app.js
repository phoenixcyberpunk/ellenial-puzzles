/* Ellenial Puzzles: the app. Plain JavaScript, no build step, no tracking, nothing sent anywhere.
   Views: hub (all puzzles) → sudoku (levels, continue, code) → play → solved.
   Storage: ONE store for every puzzle game on this phone (localStorage "ellenial-puzzles"),
   with a section per game, so history, moving to a new phone and a future sync key cover all games. */
(function () {
  'use strict';

  var COPY = window.PUZZLE_COPY, Brain = window.SudokuBrain, Move = window.PuzzleTransfer;
  var app = document.getElementById('app');

  // ---------- Store: one "you" for all puzzle games ----------
  var KEY = 'ellenial-puzzles';
  function blank() { return { v: 1, lang: null, games: { sudoku: { current: null, solved: [] } } }; }
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY));
      if (d && d.v === 1 && d.games) { d.games.sudoku = d.games.sudoku || { current: null, solved: [] }; return d; }
    } catch (e) { /* blocked or broken: start fresh, the app still works */ }
    return blank();
  }
  var D = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { /* storage full or blocked */ } }
  var SU = function () { return D.games.sudoku; };

  // ---------- Words ----------
  function autoLang() { return (navigator.language || 'en').toLowerCase().indexOf('sv') === 0 ? 'sv' : 'en'; }
  var lang = D.lang || autoLang();
  function t(k, vars) {
    var s = k.split('.').reduce(function (o, p) { return o && o[p]; }, COPY[lang]);
    if (s == null) s = k.split('.').reduce(function (o, p) { return o && o[p]; }, COPY.en);
    if (typeof s === 'string' && vars) s = s.replace(/\{(\w+)\}/g, function (_, v) { return vars[v] != null ? vars[v] : ''; });
    return s;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function duration(ms) {
    var m = Math.round(ms / 60000);
    if (ms < 60000) return t('sec');
    return m < 60 ? t('min', { n: m }) : t('hmin', { h: Math.floor(m / 60), m: m % 60 });
  }
  function clock(ms) {
    var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
  }
  function timeOfDay(iso) {
    var d = new Date(iso), now = new Date();
    var hm = d.toLocaleTimeString(lang === 'sv' ? 'sv-SE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? hm : d.toLocaleDateString(lang === 'sv' ? 'sv-SE' : 'en-GB', { day: 'numeric', month: 'short' }) + ' ' + hm;
  }

  // ---------- Icons (inline stroke SVG, never emoji) ----------
  function ico(path, cls) { return '<svg class="ico ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg>'; }
  var I = {
    back: '<path d="m15 18-6-6 6-6"/>',
    grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
    pawn: '<path d="M8 21h8M9 18h6l-1-6h-4l-1 6ZM10 12c-2-1-2-4 0-5M12 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z"/>',
    tick: '<path d="M20 6 9 17l-5-5"/>',
    clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    look: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    erase: '<path d="M20 5H9l-6 7 6 7h11a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z"/><path d="m12 9 6 6M18 9l-6 6"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
    down: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    up: '<path d="M12 15V3M7 8l5-5 5 5M5 21h14"/>',
    next: '<path d="m9 18 6-6-6-6"/>'
  };

  // ---------- Making puzzles off the main thread, so a slow phone never freezes ----------
  var worker = null, pending = null;
  try {
    worker = new Worker('sudoku/worker.js');
    worker.onmessage = function (e) { var cb = pending; pending = null; if (cb) cb(e.data); };
    worker.onerror = function () { worker = null; };
  } catch (e) { worker = null; }
  function make(code, cb) {
    if (worker) { pending = cb; worker.postMessage({ code: code }); return; }
    setTimeout(function () { cb(Brain.generate(code)); }, 30);
  }

  // ---------- Navigation (the phone's back gesture works too) ----------
  var view = 'hub', toastTimer = null, codeDraft = '', codeError = false;
  var PARENT = { sudoku: 'hub', play: 'sudoku', solved: 'sudoku', making: 'sudoku', history: 'hub', transfer: 'history', 'import': 'history' };
  var pendingImport = null, showAllHistory = false;
  function go(v, replace) {
    view = v;
    try { history[replace ? 'replaceState' : 'pushState']({ v: v }, '', location.pathname + location.search); } catch (e) {}
    render();
    window.scrollTo(0, 0);
  }
  window.addEventListener('popstate', function (e) {
    var v = e.state && e.state.v;
    if (view === 'play') pauseClock();
    view = v && v !== 'making' ? v : (PARENT[view] || 'hub');
    if (view === 'play' && !SU().current) view = 'sudoku';
    render();
  });

  // ---------- Shared bits ----------
  // Two rows, the same in every Ellenial app (Ellen, 8–15 Dec 2026): icon, "Ellenial" and the app's name on
  // top with a thin line under it; then ☰ settings, Back (inner screens), the screen's own buttons, "?" last.
  function appHead(backLabel, isHome, extra) {
    var tag = isHome ? 'h1' : 'span';
    return '<header class="app-head"><div class="es-row1 brand-row"><img class="brand-icon" src="icons/icon-192.png" alt="" width="44" height="44">' +
      '<span class="brand-name"><span class="ellenial-eyebrow">Ellenial</span><' + tag + ' class="app-title">' + esc(t('appName')) + '</' + tag + '></span></div>' +
      '<div class="es-row2">' + menuBtn() +
      (backLabel ? '<button type="button" class="icon-btn" data-act="back" aria-label="' + esc(backLabel) + '">' + ico(I.back) + '</button>' : '') +
      '<span class="es-push"></span>' + (extra || '') + helpBtn() + '</div></header>';
  }
  function menuBtn() {
    return '<button type="button" class="es-menu" data-act="settings" aria-haspopup="dialog" aria-label="' + esc(t('settings.label')) + '">' +
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>';
  }
  function helpBtn() { return window.EllenialHelp ? '<button type="button" class="eh-q" data-act="help" aria-haspopup="dialog" aria-label="' + esc(t('help.label')) + '">?</button>' : ''; }
  function foot() {
    return '<div class="foot-wrap"><footer class="ell-foot"><div class="ell-shared">' +
      '<p><a href="https://ellenial.app/drawings">' + esc(t('footerDrawn')) + '</a>' + esc(t('footerRest')) + '</p>' +
      '<p>' + esc(t('footPromise')) + '</p>' +
      '<p>' + esc(t('footCounter')) + '</p>' +
      '<p><a href="https://ellenial.app">' + esc(t('footTool')) + '</a> · <a href="https://github.com/phoenixcyberpunk/ellenial-puzzles">' + esc(t('footSource')) + '</a> · <a href="https://ellenial.app/thanks">' + esc(t('footThanks')) + '</a> · <a href="' + esc(t('footFeedbackUrl')) + '">' + esc(t('footFeedback')) + '</a></p>' +
      '</div></footer></div>';
  }
  function toast(text) {
    var old = document.querySelector('.toast'); if (old) old.remove();
    var el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = text;
    document.body.appendChild(el);
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.remove(); }, 2600);
  }

  // ---------- Views ----------
  function viewHub() {
    return appHead(null, true) + '<p class="home-tagline">' + esc(t('tagline')) + '</p>' +
      '<div class="cards">' +
      '<button type="button" class="game-card" data-act="open-sudoku"><span class="game-icon gi-sudoku">' + ico(I.grid) + '</span>' +
      '<span class="game-text"><span class="game-name">' + esc(t('sudokuName')) + '</span><span class="game-desc">' + esc(t('sudokuDesc')) + '</span><span class="game-meta">' + esc(t('sudokuMeta')) + '</span></span></button>' +
      '<div class="game-card soon" aria-disabled="true"><span class="game-icon gi-chess">' + ico(I.pawn) + '</span>' +
      '<span class="game-text"><span class="game-name">' + esc(t('chessName')) + '</span><span class="game-desc">' + esc(t('chessDesc')) + '</span><span class="game-meta">' + esc(t('chessMeta')) + '</span><span class="pill">' + esc(t('chessSoon')) + '</span></span></div>' +
      '<div class="room"><span aria-hidden="true"></span><span>' + esc(t('roomForMore')) + '</span></div>' +
      '<div class="room"><span aria-hidden="true"></span><span>' + esc(t('roomForMore')) + '</span></div>' +
      '</div>' + historyCard() + foot();
  }

  function historyCard() {
    var n = SU().solved.length;
    return '<button type="button" class="link-card" data-act="history">' + ico(I.history, 'ico-acc') +
      '<span class="link-text"><b>' + esc(t('historyLink')) + '</b><span>' + esc(n ? t('historyMeta', { n: n }) : t('historyMetaNone')) + '</span></span>' + ico(I.next, 'ico-acc') + '</button>';
  }

  function filledCount(c) { var n = 0; for (var i = 0; i < 81; i++) if (c.puzzle[i] !== '0' || c.entries[i] !== '0') n++; return n; }
  function viewSudoku() {
    var c = SU().current, h = appHead(t('backToAll')) +
      '<div class="bar-titles"><span class="ellenial-eyebrow">' + esc(t('eyebrowPuzzles')) + '</span><h1>' + esc(t('sudokuName')) + '</h1></div>';
    if (c) {
      var n = filledCount(c);
      h += '<section class="panel"><div class="panel-head"><h2>' + esc(t('continueTitle')) + '</h2><span class="meta">' + esc(t('levels.' + c.level)) + ' · ' + esc(t('startedAt', { t: timeOfDay(c.startedAt) })) + '</span></div>' +
        '<div class="progress" role="img" aria-label="' + esc(t('filled', { n: n })) + '"><span style="width:' + Math.round(n / 81 * 100) + '%"></span></div>' +
        '<span class="meta">' + esc(t('filled', { n: n })) + '</span>' +
        '<button type="button" class="btn btn-primary" data-act="continue">' + esc(t('continueBtn')) + '</button></section>';
    }
    h += '<section class="section"><h2>' + esc(t('newPuzzle')) + '</h2>' + (c ? '<p class="meta" style="margin:0">' + esc(t('replaceWarn')) + '</p>' : '') + '<div class="levels">';
    Brain.LEVELS.forEach(function (l) {
      h += '<button type="button" class="level" data-act="new" data-arg="' + l + '"><b>' + esc(t('levels.' + l)) + '</b><span>' + esc(t('levelDesc.' + l)) + '</span></button>';
    });
    h += '</div></section>' +
      '<form class="section" data-form="code" novalidate><label class="label" for="code">' + esc(t('codeLabel')) + '</label>' +
      '<div class="code-row"><input id="code" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="' + esc(t('codePlaceholder')) + '" value="' + esc(codeDraft) + '"' + (codeError ? ' aria-invalid="true" aria-describedby="code-err"' : '') + '>' +
      '<button type="submit" class="btn btn-secondary">' + esc(t('playIt')) + '</button></div>' +
      (codeError ? '<p class="error" id="code-err" role="alert">' + esc(t('codeBad')) + '</p>' : '<p class="meta" style="margin:0">' + esc(t('codeHelp')) + '</p>') + '</form>' +
      '<div class="spacer-auto">' + historyCard() + '</div>' +
      '<p class="note-line">' + ico(I.tick, 'ico-acc') + esc(t('offline')) + '</p>';
    return h;
  }

  function viewMaking() {
    return '<div class="loading" role="status"><div class="spinner" aria-hidden="true"></div><p>' + esc(t('making')) + '</p></div>';
  }

  function viewSolved() {
    var r = lastResult, list = SU().solved;
    if (!r) return viewSudoku();
    var atLevel = list.filter(function (x) { return x.level === r.level; }).length;
    return '<div class="solved"><div class="solved-top"><div class="tick">' + ico(I.tick) + '</div>' +
      '<h1>' + esc(t('solvedTitle')) + '</h1><p>' + esc(t('solvedLine', { level: t('levels.' + r.level), code: r.code })) + '<br>' +
      esc(r.timed ? t('took', { t: duration(r.ms) }) : t('untimed')) + '</p></div>' +
      '<section class="panel stats"><div><b>' + list.length + '</b><span>' + esc(t('statAll')) + '</span></div><div><b>' + atLevel + '</b><span>' + esc(t('levels.' + r.level)) + '</span></div><div><b>' + r.checks + '</b><span>' + esc(t('statChecks')) + '</span></div></section>' +
      '<p class="note-line" style="justify-content:center">' + ico(I.tick, 'ico-acc') + esc(t('savedToHistory')) + ' <button type="button" class="text-btn" data-act="history">' + esc(t('seeHistory')) + '</button></p>' +
      '<div class="actions"><button type="button" class="btn btn-primary" data-act="back">' + esc(t('another')) + '</button>' +
      '<button type="button" class="btn btn-secondary" data-act="share">' + esc(t('share')) + '</button>' +
      '<p class="meta" style="text-align:center">' + esc(t('shareHelp')) + '</p></div></div>';
  }

  // ---------- History: every puzzle game in one place, stored on this phone ----------
  function dayLabel(iso) { return new Date(iso).toLocaleDateString(lang === 'sv' ? 'sv-SE' : 'en-GB', { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); }
  function bar(titleKey, extra) {
    return appHead(t('back'), false, extra) +
      '<div class="bar-titles"><span class="ellenial-eyebrow">' + esc(t('eyebrowPuzzles')) + '</span><h1>' + esc(t(titleKey)) + '</h1></div>';
  }
  function viewHistory() {
    var list = SU().solved.slice().sort(function (a, b) { return Date.parse(b.at) - Date.parse(a.at); });
    var h = bar('history', '<button type="button" class="chip-btn push-right" data-act="transfer">' + ico(I.phone) + esc(t('newPhone')) + '</button>');
    if (!list.length) return h + '<section class="panel"><p style="margin:0">' + esc(t('historyEmpty')) + '</p></section>' +
      '<section class="section"><h2>' + esc(t('chessName')) + '</h2><p class="meta" style="margin:0">' + esc(t('chessHistory')) + '</p></section>';
    var by = {}, maxN = 1;
    Brain.LEVELS.forEach(function (l) { by[l] = 0; });
    list.forEach(function (e) { by[e.level] = (by[e.level] || 0) + 1; });
    Brain.LEVELS.forEach(function (l) { maxN = Math.max(maxN, by[l]); });
    h += '<section class="panel"><div class="big-count"><b>' + list.length + '</b><span>' + esc(t('totalSolved')) + ' · ' + esc(t('since', { d: dayLabel(list[list.length - 1].at) })) + '</span></div></section>' +
      '<section class="section"><h2>' + esc(t('sudokuName')) + '</h2><div class="panel levels-chart">';
    Brain.LEVELS.forEach(function (l) {
      h += '<div class="lvl-row"><span>' + esc(t('levels.' + l)) + '</span><span class="lvl-bar"><span style="width:' + Math.round(by[l] / maxN * 100) + '%"></span></span><b>' + by[l] + '</b></div>';
    });
    h += '</div><h2 class="sub-h">' + esc(t('recent')) + '</h2><ul class="hist">';
    (showAllHistory ? list : list.slice(0, 12)).forEach(function (e) {
      h += '<li><span class="hist-text"><span class="hist-top"><b>' + esc(t('levels.' + e.level)) + '</b><span class="code-chip">' + esc(e.code) + '</span></span>' +
        '<span class="meta">' + esc(dayLabel(e.at)) + ' · ' + esc(e.timed ? duration(e.ms) : t('untimedShort')) + '</span></span>' +
        '<button type="button" class="text-btn" data-act="again" data-arg="' + esc(e.code) + '">' + esc(t('playAgain')) + '</button></li>';
    });
    h += '</ul>' + (!showAllHistory && list.length > 12 ? '<button type="button" class="btn btn-secondary" data-act="all">' + esc(t('showAll', { n: list.length })) + '</button>' : '') +
      '<p class="meta" style="margin:0;text-align:center">' + esc(t('timesNote')) + '</p></section>' +
      '<section class="section"><h2>' + esc(t('chessName')) + '</h2><p class="meta" style="margin:0">' + esc(t('chessHistory')) + '</p></section>';
    return h;
  }

  // ---------- Moving to a new phone: QR link or file, merge-only ----------
  function qrSvg(text) {
    if (!window.qrcode) return '';
    var q = window.qrcode(0, 'L'); q.addData(text); q.make();
    var n = q.getModuleCount(), d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + 4) + ' ' + (r + 4) + 'h1v1h-1z';
    // Always dark on light, in both themes: scanners need it.
    return '<svg class="qr" viewBox="0 0 ' + (n + 8) + ' ' + (n + 8) + '" role="img" aria-label="' + esc(t('qrLabel')) + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#FFFBF5"/><path fill="#1F1A2E" d="' + d + '"/></svg>';
  }
  function viewTransfer() {
    var n = SU().solved.length, text = Move.encode(D), h = bar('moveTitle') + '<p class="meta" style="margin:0;font-size:15px">' + esc(t('moveLead')) + '</p>';
    if (!n) h += '<section class="panel"><p style="margin:0">' + esc(t('nothingToMove')) + '</p></section>';
    else if (text.length <= Move.QR_MAX) {
      h += '<section class="panel qr-panel">' + qrSvg(location.origin + location.pathname + '#import=' + text) +
        '<b>' + esc(t('qrCount', { n: n })) + '</b><span class="meta">' + esc(t('qrHow')) + '</span><span class="meta">' + esc(t('qrIphone')) + '</span></section>';
    } else h += '<section class="panel"><p style="margin:0">' + esc(t('qrTooBig')) + '</p></section>';
    h += '<section class="section">' + (n || SU().current ? '<button type="button" class="btn btn-secondary" data-act="save-file">' + ico(I.down) + esc(t('saveFile')) + '</button>' : '') +
      '<label class="btn btn-secondary file-btn">' + ico(I.up) + esc(t('openFile')) + '<input type="file" accept=".json,application/json" data-file hidden></label>' +
      '<p class="meta" style="margin:0">' + esc(t('fileHow')) + '</p></section>' +
      '<p class="note-line spacer-auto">' + ico(I.tick, 'ico-acc') + esc(t('syncLater')) + '</p>';
    return h;
  }
  function viewImport() {
    var p = pendingImport; if (!p) return viewHistory();
    var cur = p.current && !SU().current;
    return '<div class="solved"><div class="solved-top"><div class="tick">' + ico(I.phone) + '</div><h1 style="font-size:30px">' + esc(t('importTitle')) + '</h1>' +
      '<p>' + esc(t('importLead', { n: p.sudoku.length })) + (cur ? ' ' + esc(t('importLeadCur')) : '') + '</p></div>' +
      '<div class="actions"><button type="button" class="btn btn-primary" data-act="import-yes">' + esc(t('importYes')) + '</button>' +
      '<button type="button" class="btn btn-secondary" data-act="import-no">' + esc(t('importNo')) + '</button></div></div>';
  }

  // ---------- Play: built once, then updated in place (keeps focus, no flicker) ----------
  var P = null, lastResult = null; // P = { sel, notesMode, checked, past }
  function cur() { return SU().current; }
  function valueAt(c, i) { return c.puzzle[i] !== '0' ? c.puzzle[i] : (c.entries[i] !== '0' ? c.entries[i] : ''); }

  function viewPlay() {
    var c = cur(), h = '<div class="bar play-bar"><button type="button" class="icon-btn" data-act="back" aria-label="' + esc(t('back')) + '">' + ico(I.back) + '</button>' +
      '<div class="play-title"><h1>' + esc(t('levels.' + c.level)) + '</h1><span>' + esc(t('code', { c: c.code })) + '</span></div>' +
      '<button type="button" class="timer-btn" data-act="timer">' + ico(I.clock) + '<b data-clock></b></button></div>' +
      '<div class="grid-wrap"><div class="grid" role="group" aria-label="' + esc(t('gridLabel')) + '">';
    for (var b = 0; b < 9; b++) {
      h += '<div class="box">';
      for (var k = 0; k < 9; k++) {
        var r = Math.floor(b / 3) * 3 + Math.floor(k / 3), col = (b % 3) * 3 + (k % 3), i = r * 9 + col;
        h += '<button type="button" class="cell" data-cell="' + i + '"><span class="v"></span><span class="notes" aria-hidden="true">' +
          '<span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></span><span class="flag" aria-hidden="true"></span></button>';
      }
      h += '</div>';
    }
    h += '</div></div><p class="msg" aria-live="polite" data-msg></p>' +
      '<button type="button" class="btn btn-primary" data-act="to-solved" data-solved hidden>' + esc(t('solvedBanner')) + '</button>' +
      '<div class="tools"><button type="button" class="tool" data-act="undo">' + ico(I.undo) + esc(t('undo')) + '</button>' +
      '<button type="button" class="tool" data-act="notes" aria-pressed="false">' + ico(I.pen, 'when-off') + ico(I.tick, 'when-on') + '<span data-notes-word></span></button>' +
      '<button type="button" class="tool" data-act="check" aria-pressed="false">' + ico(I.look) + esc(t('check')) + '</button></div><div class="pad">';
    for (var d = 1; d <= 9; d++) h += '<button type="button" class="num" data-act="num" data-arg="' + d + '"><b>' + d + '</b><small></small></button>';
    h += '<button type="button" class="num erase" data-act="erase" aria-label="' + esc(t('eraseLabel')) + '">' + ico(I.erase) + esc(t('erase')) + '</button></div>';
    return h;
  }

  function updatePlay() {
    var c = cur(); if (!c || view !== 'play') return;
    var sel = P.sel, sr = Math.floor(sel / 9), sc = sel % 9, sb = Math.floor(sr / 3) * 3 + Math.floor(sc / 3);
    var selVal = valueAt(c, sel), counts = {}, filled = 0, wrong = 0;
    for (var i = 0; i < 81; i++) {
      var v = valueAt(c, i);
      if (v) { counts[v] = (counts[v] || 0) + 1; filled++; if (v !== c.solution[i]) wrong++; }
    }
    var cells = app.querySelectorAll('[data-cell]');
    for (var k = 0; k < cells.length; k++) {
      var el = cells[k], j = +el.getAttribute('data-cell'), val = valueAt(c, j), given = c.puzzle[j] !== '0';
      var r = Math.floor(j / 9), col = j % 9, b = Math.floor(r / 3) * 3 + Math.floor(col / 3);
      el.className = 'cell' + (given ? ' given' : '') + (j === sel ? ' sel' : (val && val === selVal ? ' same' : (r === sr || col === sc || b === sb ? ' peer' : ''))) +
        (P.checked && !given && val && val !== c.solution[j] ? ' off' : '');
      el.querySelector('.v').textContent = val;
      var m = c.notes[j], spans = el.querySelectorAll('.notes span'), noteList = [];
      for (var d = 0; d < 9; d++) { var on = !val && (m & (1 << d)); spans[d].textContent = on ? d + 1 : ''; if (on) noteList.push(d + 1); }
      el.setAttribute('aria-label', t('cell', { r: r + 1, c: col + 1 }) + ', ' + (val || t('empty')) + (given ? ', ' + t('given') : '') + (noteList.length ? ', ' + t('notesOf', { n: noteList.join(' ') }) : ''));
      el.setAttribute('aria-current', j === sel ? 'true' : 'false');
    }
    var nums = app.querySelectorAll('.num[data-arg]');
    for (k = 0; k < nums.length; k++) {
      var dd = nums[k].getAttribute('data-arg'), left = 9 - (counts[dd] || 0);
      nums[k].classList.toggle('used', left <= 0);
      nums[k].querySelector('small').textContent = left <= 0 ? t('done') : t('left', { n: left });
      nums[k].setAttribute('aria-label', t(P.notesMode ? 'putNote' : 'put', { d: dd }));
    }
    var solved = filled === 81 && wrong === 0;
    var msg = solved ? t('everyFits') : filled === 81 ? t('fullButOff') :
      P.checked ? (wrong === 0 ? t('allFit') : wrong === 1 ? t('oneOff') : t('someOff', { n: wrong })) :
      P.notesMode ? t('notesLine') : t('filledLine', { n: filled });
    app.querySelector('[data-msg]').textContent = msg;
    app.querySelector('[data-solved]').hidden = !solved;
    var nb = app.querySelector('[data-act="notes"]');
    nb.setAttribute('aria-pressed', String(P.notesMode));
    app.querySelector('[data-notes-word]').textContent = t('notesWord'); // on = filled + a tick instead of the pen, never colour alone
    app.querySelector('[data-act="check"]').setAttribute('aria-pressed', String(P.checked));
    paintClock();
    if (solved) finish();
  }

  // Clock: counts only while the puzzle is on screen and the phone is awake; shown only if asked.
  var tick = null, since = 0;
  function startClock() { if (tick || !cur()) return; since = Date.now(); tick = setInterval(function () { flushClock(); paintClock(); }, 1000); }
  function flushClock() { var c = cur(); if (!c || !since) return; var now = Date.now(); c.ms += now - since; since = now; }
  function pauseClock() { flushClock(); clearInterval(tick); tick = null; since = 0; save(); }
  function paintClock() {
    var c = cur(), el = app.querySelector('[data-clock]'), btn = app.querySelector('[data-act="timer"]');
    if (!c || !el) return;
    el.textContent = c.timerShown ? clock(c.ms) : '';
    btn.setAttribute('aria-label', t(c.timerShown ? 'hideTimer' : 'showTimer') + (c.timerShown ? ', ' + clock(c.ms) : ''));
  }
  document.addEventListener('visibilitychange', function () {
    if (view !== 'play') return;
    if (document.hidden) pauseClock(); else startClock();
  });
  var saveTimer = setInterval(function () { if (view === 'play' && cur()) { flushClock(); save(); } }, 5000);
  void saveTimer;

  function snapshot() { var c = cur(); return { entries: c.entries, notes: c.notes.slice() }; }
  function setEntry(d) {
    var c = cur(), i = P.sel;
    if (c.puzzle[i] !== '0') return;
    P.past.push(snapshot()); if (P.past.length > 200) P.past.shift();
    var bit = 1 << (d - 1);
    if (P.notesMode) {
      if (c.entries[i] !== '0') return;
      c.notes[i] ^= bit;
    } else {
      var e = c.entries.split('');
      e[i] = e[i] === String(d) ? '0' : String(d);
      c.entries = e.join('');
      c.notes[i] = 0;
      if (e[i] !== '0') { // a placed number clears that note from its row, column and box
        var peers = Brain._internal.PEERS[i];
        for (var k = 0; k < peers.length; k++) c.notes[peers[k]] &= ~bit;
      }
    }
    P.checked = false;
    save(); updatePlay();
  }
  function erase() {
    var c = cur(), i = P.sel;
    if (c.puzzle[i] !== '0' || (c.entries[i] === '0' && !c.notes[i])) return;
    P.past.push(snapshot());
    var e = c.entries.split(''); e[i] = '0'; c.entries = e.join(''); c.notes[i] = 0;
    P.checked = false; save(); updatePlay();
  }
  function undo() {
    var c = cur(), last = P.past.pop(); if (!last) return;
    c.entries = last.entries; c.notes = last.notes; P.checked = false; save(); updatePlay();
  }

  function begin(code) {
    go('making');
    make(code, function (g) {
      if (!g || !g.puzzle) { go('sudoku', true); return; }
      SU().current = { code: g.code, level: g.level, puzzle: g.puzzle, solution: g.solution, entries: '0'.repeat(81), notes: new Array(81).fill(0), checks: 0, startedAt: new Date().toISOString(), ms: 0, timed: false, timerShown: false };
      save(); openPlay(true);
    });
  }
  function openPlay(replace) {
    var c = cur(), first = c.puzzle.indexOf('0');
    P = { sel: first < 0 ? 0 : first, notesMode: false, checked: false, past: [] };
    go('play', replace);
  }
  function finish() {
    var c = cur(); if (!c) return;
    pauseClock();
    lastResult = { code: c.code, level: c.level, at: new Date().toISOString(), ms: c.ms, timed: c.timed, checks: c.checks };
    SU().solved.push(lastResult);
    SU().current = null;
    save();
    // Stay on the board for a moment so the last number is seen, then show the result.
    setTimeout(function () { if (view === 'play') go('solved', true); }, 900);
  }

  // ---------- Render and events ----------
  function render() {
    document.documentElement.lang = lang;
    document.title = (view === 'hub' ? t('appName') : (view === 'history' || view === 'transfer' || view === 'import' ? t('history') : t('sudokuName')) + ' · ' + t('appName')) + ' · Ellenial';
    app.className = view === 'play' ? 'play' : '';
    if (view !== 'play') pauseClock();
    var html = view === 'sudoku' ? viewSudoku() : view === 'play' && cur() ? viewPlay() : view === 'making' ? viewMaking() : view === 'solved' ? viewSolved() :
      view === 'history' ? viewHistory() : view === 'transfer' ? viewTransfer() : view === 'import' ? viewImport() : (view = 'hub', viewHub());
    app.innerHTML = html;
    if (view === 'play') { updatePlay(); startClock(); }
  }

  var actions = {
    settings: function () {
      if (!window.EllenialSettings) return;
      var c = t('settings');
      window.EllenialSettings.open({
        title: c.title, done: c.done, close: c.close, saved: c.saved,
        lang: { label: c.lang, hint: c.langHint,
          get: function () { return D.lang === 'sv' || D.lang === 'en' ? D.lang : 'auto'; },
          set: function (v) { if (v === 'auto') delete D.lang; else D.lang = v; lang = D.lang || autoLang(); save(); render(); } },
        theme: { label: c.theme, hint: c.themeHint, labels: t('themeLabels') }
      });
    },
    help: function () { window.EllenialHelp.open(t('help')); },
    'open-sudoku': function () { go('sudoku'); },
    back: function () { history.length > 1 && history.state ? history.back() : go(PARENT[view] || 'hub', true); },
    'continue': function () { openPlay(); },
    'new': function (l) { begin(Brain.randomCode(l)); },
    num: function (d) { setEntry(+d); },
    erase: erase, undo: undo,
    notes: function () { P.notesMode = !P.notesMode; updatePlay(); },
    check: function () { P.checked = !P.checked; if (P.checked) { cur().checks++; save(); } updatePlay(); },
    timer: function () { var c = cur(); c.timerShown = !c.timerShown; if (c.timerShown) c.timed = true; save(); paintClock(); },
    history: function () { showAllHistory = false; go('history'); },
    transfer: function () { go('transfer'); },
    all: function () { showAllHistory = true; render(); },
    again: function (code) {
      if (cur() && cur().code !== code) { codeDraft = code; codeError = false; go('sudoku'); var f = app.querySelector('#code'); if (f) f.focus(); return; }
      if (cur()) { openPlay(); return; }
      begin(code);
    },
    'save-file': function () {
      var name = 'puzzles-history-' + new Date().toISOString().slice(0, 10) + '.json';
      var blob = new Blob([Move.toFile(D)], { type: 'application/json' });
      try {
        var file = new File([blob], name, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(function () {}); return; }
      } catch (e) { /* fall back to a download */ }
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    },
    'import-yes': function () {
      var added = Move.merge(D, pendingImport); pendingImport = null; save();
      toast(added ? t('imported', { n: added }) : t('importedNone'));
      showAllHistory = false; go('history', true);
    },
    'import-no': function () { pendingImport = null; go('hub', true); },
    'to-solved': function () { if (view === 'play' && !cur()) go('solved', true); },
    share: function () {
      var r = lastResult; if (!r) return;
      var text = t('shareText', { code: r.code }), url = location.origin + location.pathname + '#sudoku=' + r.code;
      if (navigator.share) { navigator.share({ text: text, url: url }).catch(function () {}); return; }
      var full = text + ' ' + url;
      (navigator.clipboard ? navigator.clipboard.writeText(full) : Promise.reject()).then(function () { toast(t('copied', { text: r.code })); }, function () { toast(full); });
    }
  };
  app.addEventListener('click', function (e) {
    var cell = e.target.closest('[data-cell]');
    if (cell) { P.sel = +cell.getAttribute('data-cell'); updatePlay(); return; }
    var b = e.target.closest('[data-act]');
    if (b && actions[b.getAttribute('data-act')]) actions[b.getAttribute('data-act')](b.getAttribute('data-arg'));
  });
  app.addEventListener('submit', function (e) {
    if (e.target.getAttribute('data-form') !== 'code') return;
    e.preventDefault();
    var raw = e.target.elements.code.value, p = Brain.parseCode(raw);
    codeDraft = raw;
    if (!p) { codeError = true; render(); var f = app.querySelector('#code'); if (f) f.focus(); return; }
    codeError = false; codeDraft = '';
    begin(p.code);
  });
  app.addEventListener('input', function (e) { if (e.target.id === 'code') codeDraft = e.target.value; });
  app.addEventListener('change', function (e) {
    if (!e.target.hasAttribute('data-file') || !e.target.files[0]) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data = Move.fromFile(String(reader.result));
      if (!data || (!data.sudoku.length && !data.current)) { toast(t('fileBad')); return; }
      pendingImport = data; go('import');
    };
    reader.readAsText(e.target.files[0]);
  });

  // Keyboard on a computer: 1–9 put a number, 0/Backspace/Delete erase, arrows move, N for notes, U undo.
  document.addEventListener('keydown', function (e) {
    if (view !== 'play' || !P || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    var k = e.key, r = Math.floor(P.sel / 9), c = P.sel % 9;
    if (/^[1-9]$/.test(k)) setEntry(+k);
    else if (k === '0' || k === 'Backspace' || k === 'Delete') erase();
    else if (k === 'n' || k === 'N') actions.notes();
    else if (k === 'u' || k === 'U') undo();
    else if (k === 'ArrowUp') P.sel = ((r + 8) % 9) * 9 + c;
    else if (k === 'ArrowDown') P.sel = ((r + 1) % 9) * 9 + c;
    else if (k === 'ArrowLeft') P.sel = r * 9 + (c + 8) % 9;
    else if (k === 'ArrowRight') P.sel = r * 9 + (c + 1) % 9;
    else return;
    e.preventDefault();
    if (k.indexOf('Arrow') === 0) { updatePlay(); var el = app.querySelector('[data-cell="' + P.sel + '"]'); if (el) el.focus(); }
  });

  // A shared link (…/#sudoku=MED-4F7K): open that puzzle, or put the code in the box if one is going.
  function fromHash() {
    var mi = /import=([^&]+)/.exec(location.hash);
    if (mi) {
      try { history.replaceState({ v: 'hub' }, '', location.pathname + location.search); } catch (e) {}
      var data = Move.decode(decodeURIComponent(mi[1]));
      if (!data || !data.sudoku.length) { render(); toast(t('linkBad')); return true; }
      pendingImport = data; go('import'); return true;
    }
    var m = /sudoku=([^&]+)/.exec(location.hash), p = m && Brain.parseCode(decodeURIComponent(m[1]));
    if (!p) return false;
    try { history.replaceState({ v: 'hub' }, '', location.pathname + location.search); } catch (e) {}
    if (cur() && cur().code !== p.code) { codeDraft = p.code; go('sudoku'); }
    else if (cur()) { go('sudoku'); openPlay(); }
    else { go('sudoku'); begin(p.code); }
    return true;
  }
  try { history.replaceState({ v: 'hub' }, '', location.pathname + location.search + location.hash); } catch (e) {}
  if (!fromHash()) render();
  window.addEventListener('hashchange', fromHash);

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});

  // Visit counter for Ellen's Watchtower: one count per browser per day, nothing else.
  // The date is remembered in this browser only (outside the puzzle store); the server just adds 1 to today's number.
  (function countVisit() {
    try {
      if (location.hostname !== 'puzzles.ellenial.app') return;
      var day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());
      if (localStorage.getItem('ellenial-puzzles:counted') === day) return;
      localStorage.setItem('ellenial-puzzles:counted', day);
      if (navigator.sendBeacon) navigator.sendBeacon('/api/visit');
      else fetch('/api/visit', { method: 'POST', keepalive: true }).catch(function () {});
    } catch (e) { /* private mode or storage off: skip counting rather than count every load */ }
  })();
})();
