/* Checks the Sudoku brain. Run: node tests/sudoku.test.js
   - Known codes always make the same puzzle (shared codes must never change).
   - Every puzzle has exactly one solution and its level matches its code.
   - The human-style solver never makes a wrong move: solving step by step ends on the true solution.
   - Codes read back the way people type them. */
'use strict';
var S = require('../sudoku/brain.js');
var assert = require('assert');
var t0 = Date.now();

// 1. Locked codes (version 1). If one of these fails, shared codes would show a different puzzle.
var LOCKED = [
  ['EAS-0001', '049608013030000460000037800090006504007291600603500090002740000074000020910803740', '749658213538912467126437859291386574457291638683574192362745981874169325915823746'],
  ['MED-4F7K', '086005000700420600012003000000040001001908700200010000000500960009034007000100420', '386795214795421638412863579978246351631958742254317896147582963529634187863179425'],
  ['HRD-7M3X', '403000600000200005000003010000080109041702350906040000080500000200009000009000804', '413958627798216435625473918372685149841792356956341782187564293264839571539127864'],
  ['EXP-1Z6R', '000000005000029070030086910080200340700000006021003090014370020090640000800000000', '279134865168529473435786912986257341743891256521463798614378529392645187857912634']
];
LOCKED.forEach(function (x) {
  var r = S.generate(x[0]);
  assert.strictEqual(r.puzzle, x[1], x[0] + ' puzzle changed');
  assert.strictEqual(r.solution, x[2], x[0] + ' solution changed');
});

// 2 + 3. Many codes per level: one solution, right level, sound step-by-step solving.
var stats = {};
function valid(sol) {
  for (var u = 0; u < 27; u++) {
    var seen = {};
    S._internal.UNITS[u].forEach(function (i) { seen[sol[i]] = 1; });
    if (Object.keys(seen).length !== 9) return false;
  }
  return true;
}
S.LEVELS.forEach(function (level) {
  var st = stats[level] = { n: 0, clues: [], ms: 0, maxMs: 0 };
  for (var k = 0; k < 40; k++) {
    var a = Date.now();
    var r = S.generate(S.makeCode(level, k * 25013 + 11));
    var ms = Date.now() - a;
    st.n++; st.ms += ms; st.maxMs = Math.max(st.maxMs, ms); st.clues.push(r.clues);
    assert.strictEqual(r.level, level);
    assert.strictEqual(S.countSolutions(r.puzzle, 2), 1, r.code + ' must have one solution');
    assert.ok(valid(r.solution), r.code + ' solution breaks a rule');
    for (var i = 0; i < 81; i++) if (r.puzzle[i] !== '0') assert.strictEqual(r.puzzle[i], r.solution[i]);
    assert.ok(/^[A-Z]{3}-[0-9A-Z]{4}$/.test(r.code));

    // Step by step with the human-style solver: no step may remove the true number from a
    // square's candidates or place a wrong number, and it must end on the true solution.
    var B = new S._internal.Board(r.puzzle), guard = 0;
    while (!B.solved() && guard++ < 1000) {
      var step = S._internal.step(B);
      assert.ok(step, r.code + ' got stuck');
      assert.ok(!B.bad, r.code + ' a ' + step.tech + ' step broke the board');
      for (i = 0; i < 81; i++) {
        var truth = +r.solution[i];
        if (B.v[i]) assert.strictEqual(B.v[i], truth, r.code + ' wrong number placed by ' + step.tech);
        else assert.ok(B.c[i] & (1 << (truth - 1)), r.code + ' ' + step.tech + ' removed the true number');
      }
    }
    assert.strictEqual(B.string(), r.solution);
    var h = S.hint(r.puzzle, r.solution);
    assert.ok(h && h.level === 1, r.code + ' first hint should be a single');
  }
});

// 4. Codes as people type them.
assert.deepStrictEqual(S.parseCode('med-4f7k'), { level: 'medium', number: S.parseCode('MED-4F7K').number, code: 'MED-4F7K' });
assert.strictEqual(S.parseCode('MED 4F7K').code, 'MED-4F7K');
assert.strictEqual(S.parseCode('EASOOIL').code, 'EAS-0011'); // O → 0, I and L → 1
assert.strictEqual(S.parseCode('ABC-1234'), null);
assert.strictEqual(S.parseCode('MED-4F7'), null);
assert.strictEqual(S.parseCode('MED-4F7U'), null); // no U in the alphabet
assert.strictEqual(S.generate('MED-4F7K').puzzle, S.generate('med 4f7k').puzzle);

// 5. Grading a well-known puzzle, and broken input.
var classic = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
var g = S.grade(classic);
assert.ok(g.logical && g.hardest === 1, 'classic puzzle is singles only');
assert.strictEqual(S.countSolutions('550070000600195000098000060800060003400803001700020006060000280000419005000080079', 2), 0, 'clashing givens');
assert.strictEqual(S.countSolutions('0'.repeat(81), 2), 2, 'empty grid has many solutions');

// 6. A wrong number gets pointed out before any hint.
var r0 = S.generate('MED-4F7K'), cur = r0.puzzle.split(''), spot = cur.indexOf('0');
cur[spot] = r0.solution[spot] === '9' ? '1' : '9';
assert.strictEqual(S.hint(cur.join(''), r0.solution).tech, 'wrong');

Object.keys(stats).forEach(function (l) {
  var s = stats[l], c = s.clues.slice().sort(function (a, b) { return a - b; });
  console.log(l.padEnd(7), s.n + ' puzzles', 'clues ' + c[0] + '–' + c[c.length - 1], 'avg ' + Math.round(s.ms / s.n) + ' ms', 'slowest ' + s.maxMs + ' ms');
});
console.log('All Sudoku brain checks passed in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
