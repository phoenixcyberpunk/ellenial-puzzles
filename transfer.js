/* Moving your puzzle history to another phone, with no account and nothing stored on a server.
   - QR code: a link like https://puzzles.ellenial.app/#import=1s… . The part after # never leaves
     the phone that opens it (browsers don't send it to the server). Short records keep the code small.
   - File: the whole store as JSON, saved and opened by you.
   Importing only ever ADDS: solved puzzles from the other phone join the ones already here
   (the same puzzle solved on the same day counts once). Nothing here is overwritten.

   Link format, version 1:  "1" + sections joined by "~"; each section = game letter + records.
     s = Sudoku, 15 characters per solved puzzle:
         code without the dash (7) · day since 2026-01-01, base 36 (3) · seconds, base 36 (4, "zzzz" = untimed) · checks, base 36 (1)
     c = Chess, 15 characters per puzzle:
         Lichess id (5) · level e/m/h/x (1) · day (3) · seconds (4, "zzzz" = untimed) · hints, base 36 (1)
         · 1 if learned (solution shown), else 0 (1)
   Other games get their own letter when they arrive. */
(function () {
  'use strict';

  var EPOCH = Date.UTC(2026, 0, 1), DAY = 86400000, UNTIMED = 'zzzz';
  function pad(s, n) { while (s.length < n) s = '0' + s; return s; }
  function dayOf(iso) { return Math.max(0, Math.floor((Date.parse(iso) - EPOCH) / DAY)); }
  function isoOfDay(d) { return new Date(EPOCH + d * DAY + 12 * 3600000).toISOString(); }
  function key(e) { return (e.code || e.id) + '|' + new Date(e.at).toISOString().slice(0, 10); }
  function secsOf(e) { return e.timed ? pad(Math.min(Math.round((e.ms || 0) / 1000), 1679614).toString(36), 4) : UNTIMED; } // 1679614 = zzzy
  var CHESS_LEVEL = { easy: 'e', medium: 'm', hard: 'h', expert: 'x' }, CHESS_LEVEL_BACK = { e: 'easy', m: 'medium', h: 'hard', x: 'expert' };
  var CHESS_ID = /^[0-9A-Za-z]{5}$/;

  function encodeSudoku(list) {
    var out = '';
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var code = String(e.code || '').replace('-', '').toUpperCase();
      if (!/^[A-Z]{3}[0-9A-Z]{4}$/.test(code)) continue;
      var secs = secsOf(e);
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

  function encodeChess(list) {
    var out = '';
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!CHESS_ID.test(e.id) || !CHESS_LEVEL[e.level]) continue;
      out += e.id + CHESS_LEVEL[e.level] + pad(Math.min(dayOf(e.at), 46655).toString(36), 3) + secsOf(e) + Math.min(e.hints || 0, 35).toString(36) + (e.learned ? '1' : '0');
    }
    return out;
  }
  function decodeChess(s) {
    var list = [];
    if (s.length % 15) return null;
    for (var i = 0; i < s.length; i += 15) {
      var r = s.slice(i, i + 15), id = r.slice(0, 5), level = CHESS_LEVEL_BACK[r.charAt(5)];
      var day = parseInt(r.slice(6, 9), 36), secs = r.slice(9, 13), hints = parseInt(r.charAt(13), 36), learned = r.charAt(14);
      if (!CHESS_ID.test(id) || !level || isNaN(day) || isNaN(hints) || (learned !== '0' && learned !== '1')) return null;
      var timed = secs !== UNTIMED, ms = timed ? parseInt(secs, 36) * 1000 : 0;
      if (isNaN(ms)) return null;
      list.push({ id: id, level: level, at: isoOfDay(day), ms: ms, timed: timed, hints: hints, learned: learned === '1' });
    }
    return list;
  }
  function cleanChess(list) {
    return (list || []).filter(function (e) { return e && CHESS_ID.test(e.id) && CHESS_LEVEL[e.level] && !isNaN(Date.parse(e.at)); })
      .map(function (e) {
        var o = { id: e.id, level: e.level, at: e.at, ms: +e.ms || 0, timed: !!e.timed, hints: +e.hints || 0, learned: !!e.learned };
        if (+e.rating) o.rating = +e.rating;
        return o;
      });
  }

  // Store → short text for the link. Returns '' when there's nothing to move.
  function encode(store) {
    var g = (store && store.games) || {}, parts = [];
    var s = g.sudoku && g.sudoku.solved && g.sudoku.solved.length ? encodeSudoku(g.sudoku.solved) : '';
    var c = g.chess && g.chess.solved && g.chess.solved.length ? encodeChess(g.chess.solved) : '';
    if (s) parts.push('s' + s);
    if (c) parts.push('c' + c);
    return parts.length ? '1' + parts.join('~') : '';
  }
  // Short text → { sudoku: [...], chess: [...] }, or null if it isn't ours or is broken.
  function decode(text) {
    text = String(text || '').trim();
    if (text.charAt(0) !== '1') return null;
    var out = { sudoku: [], chess: [] }, parts = text.slice(1).split('~');
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) continue;
      if (p.charAt(0) === 's') { var l = decodeSudoku(p.slice(1)); if (!l) return null; out.sudoku = out.sudoku.concat(l); }
      else if (p.charAt(0) === 'c') { var cl = decodeChess(p.slice(1)); if (!cl) return null; out.chess = out.chess.concat(cl); }
      // unknown game letters are skipped, so an older app can still read a newer link
    }
    return out;
  }

  // The whole store as a file (everything, including a puzzle in progress).
  function toFile(store) {
    return JSON.stringify({ app: 'ellenial-puzzles', kind: 'history', version: 1, saved: new Date().toISOString(), store: store }, null, 1);
  }
  // A file → { sudoku: [...], current: {...}|null, chess: [...], chessCurrent: {...}|null }, or null.
  function fromFile(text) {
    var f;
    try { f = JSON.parse(text); } catch (e) { return null; }
    if (!f || f.app !== 'ellenial-puzzles' || !f.store || !f.store.games) return null;
    var su = f.store.games.sudoku || {};
    var list = (su.solved || []).filter(function (e) { return e && /^(EAS|MED|HRD|EXP)-[0-9A-Z]{4}$/.test(e.code) && !isNaN(Date.parse(e.at)); })
      .map(function (e) { return { code: e.code, level: e.level, at: e.at, ms: +e.ms || 0, timed: !!e.timed, checks: +e.checks || 0 }; });
    var cur = su.current && /^[0-9]{81}$/.test(su.current.puzzle) && /^[0-9]{81}$/.test(su.current.solution) && /^[0-9]{81}$/.test(su.current.entries) ? su.current : null;
    var ch = f.store.games.chess || {};
    var cc = ch.current && CHESS_ID.test(ch.current.id) ? { id: ch.current.id, step: +ch.current.step || 0, hints: +ch.current.hints || 0, shown: !!ch.current.shown, ms: +ch.current.ms || 0 } : null;
    return { sudoku: list, current: cur, chess: cleanChess(ch.solved), chessCurrent: cc };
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
    if ((incoming.chess && incoming.chess.length) || incoming.chessCurrent) {
      var ch = store.games.chess = store.games.chess || { current: null, solved: [] };
      ch.solved = ch.solved || [];
      ch.solved.forEach(function (e) { seen[key(e)] = 1; });
      (incoming.chess || []).forEach(function (e) {
        var k = key(e);
        if (seen[k]) return;
        seen[k] = 1; ch.solved.push(e); added++;
      });
      ch.solved.sort(function (a, b) { return Date.parse(a.at) - Date.parse(b.at); });
      if (incoming.chessCurrent && !ch.current) ch.current = incoming.chessCurrent;
    }
    return added;
  }

  var API = { encode: encode, decode: decode, toFile: toFile, fromFile: fromFile, merge: merge, QR_MAX: 1200 };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  window.PuzzleTransfer = API;
})();
