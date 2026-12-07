/* Checks the chess puzzle brain. Run: node tests/chess.test.js
   - The puzzle set: 3000 puzzles, 750 per level, ratings inside each level's range, no duplicates.
   - Every puzzle plays through start to finish with its own solution, every step answered right.
   - Wrong moves change nothing, illegal moves are refused, any checkmate counts.
   - Hints, continuing after a reload, share codes, picking, history and moving it to a new phone. */
'use strict';
var B = require('../chess/brain.js');
var T = require('../transfer.js');
var assert = require('assert');
var t0 = Date.now();

// 1. The set.
assert.strictEqual(B.count(), 3000);
var ids = {};
B.LEVELS.forEach(function (level) {
  assert.strictEqual(B.count(level), 750, level + ' has 750');
});
for (var n = 0; n < 4; n++) {
  B.LEVELS.forEach(function (level) {
    var r = B.RANGES[level];
    var p = B.pick(level, [], function () { return n / 4; }).puzzle;
    assert.ok(p.rating >= r[0] && p.rating <= r[1], p.id + ' rating fits ' + level);
  });
}

// 2. Every puzzle, played with its own solution.
var all = require('../chess/puzzles.js').split('\n'), steps = 0, earlyMates = 0, promos = 0, sides = { w: 0, b: 0 };
all.forEach(function (line) {
  var id = line.split(';')[0];
  assert.ok(!ids[id], 'duplicate ' + id); ids[id] = 1;
  var s = B.start(id), p = s.puzzle;
  assert.strictEqual(p.moves.length % 2, 0, id + ' alternates opponent / you');
  sides[s.side]++;
  assert.strictEqual(s.step(), 0);
  assert.ok(!s.isSolved());
  for (var i = 1; i < p.moves.length; i += 2) {
    var m = p.moves[i], from = m.slice(0, 2), to = m.slice(2, 4), promo = m.charAt(4) || undefined;
    assert.ok(s.targets(from).indexOf(to) >= 0, id + ' solution move ' + m + ' is offered as a target');
    if (promo) { promos++; assert.ok(s.isPromotion(from, to), id + ' promotion is spotted'); }
    var r = s.play(from, to, promo);
    steps++;
    if (i === p.moves.length - 1) assert.strictEqual(r.result, 'solved', id + ' ends solved');
    else if (r.result === 'solved') { assert.ok(r.mate, id + ' only ends early on mate'); earlyMates++; break; }
    else assert.strictEqual(r.result, 'good', id + ' step ' + i + ' is right');
  }
  assert.ok(s.isSolved(), id + ' solved');
  assert.deepStrictEqual(s.targets(from), [], 'no moves after solving');
});

// 3. Wrong, illegal and other mates.
var wrongTried = 0;
for (var k = 0; k < all.length; k += 7) {
  var s = B.start(all[k].split(';')[0]), sol = s.puzzle.moves[1], fen = s.fen(), done = false;
  s.board().forEach(function (row) {
    row.forEach(function (sq) {
      if (done || !sq || sq.color !== s.side) return;
      s.targets(sq.square).forEach(function (to) {
        if (done || sq.square + to === sol.slice(0, 4)) return;
        var r = s.play(sq.square, to);
        if (r.result === 'wrong') { assert.strictEqual(s.fen(), fen, 'a wrong move changes nothing'); wrongTried++; done = true; }
        else { assert.strictEqual(r.result, 'solved'); assert.ok(r.mate, 'another move only counts if it mates'); done = true; }
      });
    });
  });
  assert.strictEqual(s.play('a1', 'h8').result, 'illegal');
  assert.strictEqual(s.fen(), fen);
}
assert.ok(wrongTried > 400);

// A different mate than the one in the solution still wins (back-rank position with two mates).
var mateTwo = { id: 'TEST1', fen: '6k1/1p3ppp/8/8/8/8/8/R3R1K1 b - - 0 1', moves: ['b7b6', 'a1a8'], rating: 800, themes: [], level: 'easy' };
var sm = B.start(mateTwo);
assert.strictEqual(sm.side, 'w');
var rm = sm.play('e1', 'e8');
assert.strictEqual(rm.result, 'solved'); assert.ok(rm.mate, 'the other rook mate counts too');

// 4. Hints: first the piece, then where it goes. Counted, nothing else.
var hs = B.start(all[1500].split(';')[0]), want = hs.puzzle.moves[1];
assert.deepStrictEqual(hs.hint(), { from: want.slice(0, 2) });
assert.deepStrictEqual(hs.hint(), { from: want.slice(0, 2), to: want.slice(2, 4) });
assert.strictEqual(hs.hintsUsed(), 2);
assert.ok(hs.solution().length >= 1 && hs.solution()[0].mine);

// 5. Continuing after a reload, in the middle of a longer puzzle.
var longId = all.map(function (l) { return l.split(';'); }).filter(function (f) { return f[2].split(' ').length === 8; })[0][0];
var a = B.start(longId), pm = a.puzzle.moves;
a.play(pm[1].slice(0, 2), pm[1].slice(2, 4), pm[1].charAt(4) || undefined);
a.hint();
var snap = JSON.parse(JSON.stringify(a.snapshot()));
var b = B.resume(snap);
assert.strictEqual(b.fen(), a.fen(), 'same position after a reload');
assert.strictEqual(b.step(), 1); assert.strictEqual(b.hintsUsed(), 1);
assert.deepStrictEqual(b.lastMove(), a.lastMove());

// 6. Share codes.
assert.strictEqual(B.parseCode(longId), longId);
assert.strictEqual(B.parseCode('https://lichess.org/training/' + longId), longId);
assert.strictEqual(B.parseCode('https://puzzles.ellenial.app/#chess=' + longId), longId);
var mixed = all.map(function (l) { return l.split(';')[0]; }).filter(function (id) { return /[A-Z]/.test(id); })[0];
assert.strictEqual(B.parseCode(' ' + mixed.toLowerCase() + ' '), mixed, 'typed in lower case still finds it');
assert.strictEqual(B.parseCode('zzzzz!'), null);
assert.strictEqual(B.parseCode(''), null);

// 7. Picking skips solved puzzles until the level is done.
var easyIds = all.slice(0, 750).map(function (l) { return l.split(';')[0]; });
var got = B.pick('easy', easyIds.slice(1));
assert.strictEqual(got.puzzle.id, easyIds[0]); assert.strictEqual(got.allDone, false);
assert.strictEqual(B.pick('easy', easyIds).allDone, true);

// 8. History and moving it to a new phone.
var store = { v: 1, games: { sudoku: { current: null, solved: [{ code: 'MED-4F7K', level: 'medium', at: '2026-11-28T19:52:00.000Z', ms: 871000, timed: true, checks: 2 }] } } };
var e1 = B.record(store, hs, 95400, true, new Date('2026-12-07T10:00:00Z'));
assert.strictEqual(e1.id, hs.puzzle.id); assert.strictEqual(e1.hints, 2); assert.strictEqual(e1.level, 'hard');
assert.strictEqual(B.record(store, hs, 1000, true, new Date('2026-12-07T18:00:00Z')), null, 'same puzzle, same day counts once');
B.record(store, B.start(longId), 0, false, new Date('2026-12-08T09:00:00Z'));
assert.deepStrictEqual(B.solvedIds(store), [hs.puzzle.id, longId]);
var text = T.encode(store);
assert.strictEqual(text.length, 1 + 1 + 15 + 1 + 1 + 15 * 2, 'sudoku and chess in one link');
var dec = T.decode(text);
assert.strictEqual(dec.sudoku.length, 1); assert.strictEqual(dec.chess.length, 2);
assert.strictEqual(dec.chess[0].ms, 95000); assert.strictEqual(dec.chess[0].hints, 2); assert.strictEqual(dec.chess[1].timed, false);
var fresh = { v: 1, games: { sudoku: { current: null, solved: [] } } };
assert.strictEqual(T.merge(fresh, dec), 3);
assert.strictEqual(T.merge(fresh, dec), 0, 'importing twice adds nothing');
assert.strictEqual(fresh.games.chess.solved.length, 2);
store.games.chess.current = b.snapshot();
var file = T.fromFile(T.toFile(store));
assert.strictEqual(file.chess.length, 2); assert.strictEqual(file.chess[0].rating, e1.rating);
assert.strictEqual(file.chessCurrent.id, longId);
var other = { v: 1, games: { sudoku: { current: null, solved: [] } } };
T.merge(other, file);
assert.strictEqual(other.games.chess.current.id, longId, 'a chess puzzle in progress comes along');
assert.strictEqual(T.decode('1cABCDEq000zzzz00'), null, 'unknown level is refused');

// 9. "Show me": the puzzle is learned, not solved by yourself, and can come back.
var st2 = { v: 1, games: {} };
var lp = B.start(easyIds[5]);
assert.ok(lp.reveal().length >= 1); assert.ok(lp.wasShown());
var le = B.record(st2, lp, 30000, true, new Date('2026-12-07T10:00:00Z'));
assert.strictEqual(le.learned, true);
assert.deepStrictEqual(B.solvedIds(st2), [], 'learned puzzles are not counted as solved');
assert.strictEqual(B.pick('easy', B.solvedIds(st2).concat(easyIds.filter(function (id) { return id !== easyIds[5]; }))).puzzle.id, easyIds[5], 'a learned puzzle can come back');
var lback = B.resume(JSON.parse(JSON.stringify(lp.snapshot())));
assert.ok(lback.wasShown(), 'still learned after a reload');
var own = B.record(st2, B.start(easyIds[5]), 20000, true, new Date('2026-12-07T15:00:00Z'));
assert.strictEqual(own.learned, false, 'solving it yourself the same day turns learned into solved');
assert.strictEqual(st2.games.chess.solved.length, 1);
assert.strictEqual(B.record(st2, lp, 1, true, new Date('2026-12-07T16:00:00Z')), null, 'and peeking again that day does not undo it');
var dl = T.decode(T.encode({ games: { chess: { solved: [le, own] } } })).chess;
assert.strictEqual(dl[0].learned, true); assert.strictEqual(dl[1].learned, false);
assert.strictEqual(T.fromFile(T.toFile({ games: { chess: { solved: [le] } } })).chess[0].learned, true);
assert.strictEqual(T.decode('1cAB'), null, 'broken chess section is refused');

console.log('Puzzles: 3000 (750 per level). Played through: ' + steps + ' of your moves; ' + earlyMates + ' ended early on a different mate; ' + promos + ' promotions.');
console.log('You play white in ' + sides.w + ', black in ' + sides.b + '. Wrong moves tried: ' + wrongTried + '.');
console.log('All chess checks passed in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
