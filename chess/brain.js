/* Chess puzzle brain for Ellenial Puzzles: picks puzzles, checks your moves, gives hints, and
   keeps the history entry. No screen code, nothing sent anywhere, so it runs offline in the
   browser and can be tested in Node. Moves are checked with chess.js (vendor/chess.js).

   - Puzzles come from Lichess's puzzle database (CC0), 3000 of them in chess/puzzles.js,
     750 per level. Each has a Lichess id such as "NQBMO", which is also the share code.
   - The puzzle's FEN is the position BEFORE the opponent's move. The first move in the list is the
     opponent's; it is played for you, and then it's your turn. You play the side to move after it.
   - A move counts if it's the one in the solution, or if it gives checkmate (like Lichess:
     any mate wins). A wrong move is simply not played; you can try again as often as you like.

   Version 1 (7 Dec 2026). */
(function () {
  'use strict';

  var VERSION = 1;
  var LEVELS = ['easy', 'medium', 'hard', 'expert'];
  var RANGES = { easy: [700, 1199], medium: [1200, 1599], hard: [1600, 1999], expert: [2000, 2500] };

  var ChessJS, RAW;
  if (typeof module !== 'undefined' && module.exports) {
    ChessJS = require('../vendor/chess.js');
    RAW = require('./puzzles.js');
  } else {
    ChessJS = window.ChessJS;
    RAW = window.CHESS_PUZZLES;
  }

  function levelOf(rating) {
    for (var i = 0; i < LEVELS.length; i++) if (rating <= RANGES[LEVELS[i]][1]) return LEVELS[i];
    return 'expert';
  }

  // ---------- The puzzle set (read once, on first use) ----------
  var ALL = null, BY_ID = null, BY_LEVEL = null;
  function ready() {
    if (ALL) return;
    ALL = []; BY_ID = {}; BY_LEVEL = { easy: [], medium: [], hard: [], expert: [] };
    String(RAW || '').split('\n').forEach(function (line) {
      var f = line.split(';');
      if (f.length < 4) return;
      var rating = +f[3];
      var p = { id: f[0], fen: f[1] + ' 0 1', moves: f[2].split(' '), rating: rating, themes: f[4] ? f[4].split(' ') : [], level: levelOf(rating) };
      ALL.push(p); BY_ID[p.id] = p; BY_LEVEL[p.level].push(p);
    });
  }
  function byId(id) { ready(); return BY_ID[id] || null; }
  function count(level) { ready(); return level ? BY_LEVEL[level].length : ALL.length; }

  // Share codes are Lichess ids. Accepts "NQBMO", "#chess=NQBMO" or a Lichess training link.
  // Ids are case-sensitive, so the exact spelling is tried first, then a case-blind match.
  function parseCode(input) {
    var s = String(input || '').trim(), m = s.match(/(?:training\/|chess=)([0-9A-Za-z]{5})\b/);
    var id = m ? m[1] : (/^[0-9A-Za-z]{5}$/.test(s) ? s : null);
    if (!id) return null;
    if (byId(id)) return id;
    var low = id.toLowerCase();
    for (var i = 0; i < ALL.length; i++) if (ALL[i].id.toLowerCase() === low) return ALL[i].id;
    return null;
  }

  // An unplayed puzzle from a level, easiest-to-hardest spread kept random. done = ids already solved.
  // When every puzzle in the level is done, any puzzle in it can come back.
  function pick(level, done, rand) {
    ready();
    rand = rand || Math.random;
    var list = BY_LEVEL[level] || BY_LEVEL.easy, seen = {};
    (done || []).forEach(function (id) { seen[id] = 1; });
    var fresh = list.filter(function (p) { return !seen[p.id]; });
    var from = fresh.length ? fresh : list;
    return { puzzle: from[Math.floor(rand() * from.length)], allDone: !fresh.length };
  }

  // ---------- Playing one puzzle ----------
  function uciOf(m) { return m.from + m.to + (m.promotion || ''); }
  function moveOf(uci) { return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.charAt(4) || undefined }; }

  // step = how many of your moves are already done (to continue a puzzle after a reload).
  function start(puzzleOrId, step, hintsSoFar, shownSoFar) {
    var p = typeof puzzleOrId === 'string' ? byId(puzzleOrId) : puzzleOrId;
    if (!p) return null;
    var game = new ChessJS.Chess(p.fen);
    var last = game.move(moveOf(p.moves[0])); // the opponent's move that sets the puzzle
    var me = game.turn();                     // 'w' or 'b': the side you play, and how the board faces
    var at = 1;                               // index of the next solution move to play
    var hints = hintsSoFar || 0, hintStage = 0, shown = !!shownSoFar;

    for (var k = 0; k < (step || 0) && at < p.moves.length; k++) {
      last = game.move(moveOf(p.moves[at++]));
      if (at < p.moves.length) last = game.move(moveOf(p.moves[at++]));
    }

    function solved() { return at >= p.moves.length || game.isCheckmate(); }

    var S = {
      puzzle: p,
      side: me,
      fen: function () { return game.fen(); },
      board: function () { return game.board(); }, // 8×8, rank 8 first: { type, color, square } or null
      lastMove: function () { return last ? { from: last.from, to: last.to } : null; },
      inCheck: function () { return game.inCheck(); },
      myMovesTotal: p.moves.length / 2, // the list is opponent, you, opponent, you…
      step: function () { return Math.floor((at - 1) / 2); }, // your moves done so far
      isSolved: solved,
      hintsUsed: function () { return hints; },
      wasShown: function () { return shown; },

      // Squares the piece on `square` can move to (empty if it isn't yours or it isn't your turn).
      targets: function (square) {
        if (solved()) return [];
        var pc = game.get(square);
        if (!pc || pc.color !== me) return [];
        var seen = {};
        return game.moves({ square: square, verbose: true }).map(function (m) { return m.to; })
          .filter(function (t) { return seen[t] ? false : (seen[t] = true); });
      },
      // True if moving from → to is a pawn reaching the last rank (the screen asks which piece).
      isPromotion: function (from, to) {
        return game.moves({ square: from, verbose: true }).some(function (m) { return m.to === to && !!m.promotion; });
      },

      // Your move. Returns one of:
      //   { result: 'illegal' }                     not a legal move; nothing changes
      //   { result: 'wrong', move }                 legal but not the solution; nothing changes, try again
      //   { result: 'good', move, reply, fenAfterMove }  right; the opponent's reply is already played
      //   { result: 'solved', move, mate }          puzzle done
      // `move` and `reply` are { from, to, san }.
      play: function (from, to, promotion) {
        if (solved()) return { result: 'solved' };
        var tryGame = new ChessJS.Chess(game.fen()), m;
        try { m = tryGame.move({ from: from, to: to, promotion: promotion || 'q' }); } catch (e) { m = null; }
        if (!m) return { result: 'illegal' };
        var mine = { from: m.from, to: m.to, san: m.san };
        var mate = tryGame.isCheckmate();
        if (uciOf(m) !== p.moves[at] && !mate) return { result: 'wrong', move: mine };
        game.move({ from: m.from, to: m.to, promotion: m.promotion });
        last = m; at++; hintStage = 0;
        if (mate || at >= p.moves.length) { at = p.moves.length; return { result: 'solved', move: mine, mate: mate }; }
        var fenAfterMove = game.fen();
        var r = game.move(moveOf(p.moves[at++]));
        last = r;
        return { result: 'good', move: mine, reply: { from: r.from, to: r.to, san: r.san }, fenAfterMove: fenAfterMove };
      },

      // First hint: which piece to move. Second: where it goes too. Counted, never a penalty.
      hint: function () {
        if (solved()) return null;
        var mv = moveOf(p.moves[at]);
        hints++; hintStage = Math.min(hintStage + 1, 2);
        return hintStage === 1 ? { from: mv.from } : { from: mv.from, to: mv.to };
      },
      // "Show me": the rest of the solution, and the puzzle becomes learned rather than solved.
      reveal: function () { shown = true; return S.solution(); },
      // The rest of the solution in readable form (from the current position). Doesn't mark anything.
      solution: function () {
        var g = new ChessJS.Chess(game.fen()), out = [];
        for (var i = at; i < p.moves.length; i++) {
          var r = g.move(moveOf(p.moves[i]));
          out.push({ from: r.from, to: r.to, san: r.san, mine: (i - at) % 2 === 0 });
        }
        return out;
      },
      // What to keep while a puzzle is going, so it can continue after a reload.
      snapshot: function () { return { id: p.id, step: S.step(), hints: hints, shown: shown }; }
    };
    return S;
  }
  function resume(snap) { return snap ? start(snap.id, snap.step, snap.hints, snap.shown) : null; }

  // ---------- History ----------
  // The chess section of the shared store: { current, solved: [] }.
  // An entry: { id, level, rating, at, ms, timed, hints, learned }. learned = you saw the solution
  // ("Show me"): it's in history as learned, not as solved by yourself, and it can come back in pick().
  // Same puzzle + same day counts once; solving it yourself later that day turns learned into solved.
  function section(store) {
    store.games = store.games || {};
    var c = store.games.chess = store.games.chess || {};
    c.current = c.current || null;
    c.solved = c.solved || [];
    return c;
  }
  function record(store, session, ms, timed, when) {
    var c = section(store), p = session.puzzle, at = (when || new Date()).toISOString();
    var day = at.slice(0, 10);
    var e = { id: p.id, level: p.level, rating: p.rating, at: at, ms: Math.max(0, Math.round(ms || 0)), timed: !!timed, hints: session.hintsUsed(), learned: session.wasShown() };
    for (var i = 0; i < c.solved.length; i++) {
      var old = c.solved[i];
      if (old.id !== p.id || old.at.slice(0, 10) !== day) continue;
      if (old.learned && !e.learned) { c.solved[i] = e; c.current = null; return e; }
      c.current = null;
      return null;
    }
    c.solved.push(e);
    c.current = null;
    return e;
  }
  function solvedIds(store) {
    var c = store && store.games && store.games.chess;
    return c && c.solved ? c.solved.filter(function (e) { return !e.learned; }).map(function (e) { return e.id; }) : [];
  }

  var API = {
    VERSION: VERSION, LEVELS: LEVELS, RANGES: RANGES, levelOf: levelOf,
    count: count, byId: byId, parseCode: parseCode, pick: pick,
    start: start, resume: resume, section: section, record: record, solvedIds: solvedIds,
    lichessLink: function (id) { return 'https://lichess.org/training/' + id; }
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  window.ChessBrain = API;
})();
