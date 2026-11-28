/* Moving your puzzle history to another phone, with no account and nothing stored on a server.
   - QR code: a link like https://puzzles.ellenial.app/#import=1s… . The part after # never leaves
     the phone that opens it (browsers don't send it to the server). Short records keep the code small.
   - File: the whole store as JSON, saved and opened by you.
   Importing only ever ADDS: solved puzzles from the other phone join the ones already here
   (the same puzzle solved on the same day counts once). Nothing here is overwritten.

   Link format, version 1:  "1" + sections joined by "~"; each section = game letter + records.
     s = Sudoku, 15 characters per solved puzzle:
         code without the dash (7) · day since 2026-01-01, base 36 (3) · seconds, base 36 (4, "zzzz" = untimed) · checks, base 36 (1)
   Other games get their own letter when they arrive (c = chess). */
(function () {
  'use strict';

  var EPOCH = Date.UTC(2026, 0, 1), DAY = 86400000, UNTIMED = 'zzzz';
  function pad(s, n) { while (s.length < n) s = '0' + s; return s; }
  function dayOf(iso) { return Math.max(0, Math.floor((Date.parse(iso) - EPOCH) / DAY)); }
  function isoOfDay(d) { return new Date(EPOCH + d * DAY + 12 * 3600000).toISOString(); }
  function key(e) { return e.code + '|' + new Date(e.at).toISOString().slice(0, 10); }

  function encodeSudoku(list) {
    var out = '';
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var code = String(e.code || '').replace('-', '').toUpperCase();
      if (!/^[A-Z]{3}[0-9A-Z]{4}$/.test(code)) continue;
      var secs = e.timed ? pad(Math.min(Math.round((e.ms || 0) / 1000), 1679614).toString(36), 4) : UNTIMED; // 1679614 = zzzy
      out += code + pad(Math.min(dayOf(e.at), 46655).toString(36), 3) + secs + Math.min(e.checks || 0, 35).toString(36);
    }
    return out;
  }
  function decodeSudoku(s) {
    var list = [];
    if (s.length % 15) return null;
    for (var i = 0; i < s.length; i += 15) {
      var r = s.slice(i, i + 15);
      var code = r.slice(0, 3).toUpperCase() + '-' + r.slice(3, 7).toUpperCase();
      if (!/^(EAS|MED|HRD|EXP)-[0-9A-Z]{4}$/.test(code)) return null;
      var day = parseInt(r.slice(7, 10), 36), secs = r.slice(10, 14), checks = parseInt(r.slice(14), 36);
      if (isNaN(day) || isNaN(checks)) return null;
      var timed = secs !== UNTIMED, ms = timed ? parseInt(secs, 36) * 1000 : 0;
      if (isNaN(ms)) return null;
      list.push({ code: code, level: { EAS: 'easy', MED: 'medium', HRD: 'hard', EXP: 'expert' }[code.slice(0, 3)], at: isoOfDay(day), ms: ms, timed: timed, checks: checks });
    }
    return list;
  }

  // Store → short text for the link. Returns '' when there's nothing to move.
  function encode(store) {
    var su = store && store.games && store.games.sudoku;
    var s = su && su.solved && su.solved.length ? encodeSudoku(su.solved) : '';
    return s ? '1s' + s : '';
  }
  // Short text → { sudoku: [...] }, or null if it isn't ours or is broken.
  function decode(text) {
    text = String(text || '').trim();
    if (text.charAt(0) !== '1') return null;
    var out = { sudoku: [] }, parts = text.slice(1).split('~');
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) continue;
      if (p.charAt(0) === 's') { var l = decodeSudoku(p.slice(1)); if (!l) return null; out.sudoku = out.sudoku.concat(l); }
      // unknown game letters are skipped, so an older app can still read a newer link
    }
    return out;
  }

  // The whole store as a file (everything, including a puzzle in progress).
  function toFile(store) {
    return JSON.stringify({ app: 'ellenial-puzzles', kind: 'history', version: 1, saved: new Date().toISOString(), store: store }, null, 1);
  }
  // A file → { sudoku: [...], current: {...}|null }, or null.
  function fromFile(text) {
    var f;
    try { f = JSON.parse(text); } catch (e) { return null; }
    if (!f || f.app !== 'ellenial-puzzles' || !f.store || !f.store.games) return null;
    var su = f.store.games.sudoku || {};
    var list = (su.solved || []).filter(function (e) { return e && /^(EAS|MED|HRD|EXP)-[0-9A-Z]{4}$/.test(e.code) && !isNaN(Date.parse(e.at)); })
      .map(function (e) { return { code: e.code, level: e.level, at: e.at, ms: +e.ms || 0, timed: !!e.timed, checks: +e.checks || 0 }; });
    var cur = su.current && /^[0-9]{81}$/.test(su.current.puzzle) && /^[0-9]{81}$/.test(su.current.solution) && /^[0-9]{81}$/.test(su.current.entries) ? su.current : null;
    return { sudoku: list, current: cur };
  }

  // Adds what's new; never removes or replaces. Returns how many puzzles were added.
  function merge(store, incoming) {
    var su = store.games.sudoku, seen = {}, added = 0;
    su.solved.forEach(function (e) { seen[key(e)] = 1; });
    (incoming.sudoku || []).forEach(function (e) {
      var k = key(e);
      if (seen[k]) return;
      seen[k] = 1; su.solved.push(e); added++;
    });
    su.solved.sort(function (a, b) { return Date.parse(a.at) - Date.parse(b.at); });
    if (incoming.current && !su.current) su.current = incoming.current;
    return added;
  }

  var API = { encode: encode, decode: decode, toFile: toFile, fromFile: fromFile, merge: merge, QR_MAX: 1200 };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  window.PuzzleTransfer = API;
})();
