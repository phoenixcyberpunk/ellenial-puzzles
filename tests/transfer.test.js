/* Checks moving history between phones. Run: node tests/transfer.test.js */
'use strict';
var T = require('../transfer.js');
var assert = require('assert');

function store(list, current) { return { v: 1, games: { sudoku: { current: current || null, solved: list } } }; }
var A = [
  { code: 'MED-4F7K', level: 'medium', at: '2026-11-28T19:52:00.000Z', ms: 14 * 60000 + 31000, timed: true, checks: 2 },
  { code: 'EAS-9Q2C', level: 'easy', at: '2026-11-28T07:10:00.000Z', ms: 400000, timed: false, checks: 0 },
  { code: 'EXP-1Z6R', level: 'expert', at: '2026-11-22T20:00:00.000Z', ms: 72 * 60000, timed: true, checks: 40 }
];

// Round trip through the link text.
var text = T.encode(store(A));
assert.strictEqual(text.length, 2 + 15 * 3);
assert.ok(/^[0-9A-Za-z~]+$/.test(text), 'link text is URL-safe');
var back = T.decode(text).sudoku;
assert.strictEqual(back.length, 3);
assert.deepStrictEqual(back.map(function (e) { return e.code; }), ['MED-4F7K', 'EAS-9Q2C', 'EXP-1Z6R']);
assert.strictEqual(back[0].ms, 871000); assert.strictEqual(back[0].timed, true); assert.strictEqual(back[0].level, 'medium');
assert.strictEqual(back[1].timed, false);
assert.strictEqual(back[2].checks, 35, 'checks cap at 35');
assert.strictEqual(back[0].at.slice(0, 10), '2026-11-28');

// Broken or foreign input is refused, an empty store gives nothing to move.
assert.strictEqual(T.decode('hello'), null);
assert.strictEqual(T.decode('1sABC'), null);
assert.strictEqual(T.decode('1sXXX4F7K00000001'), null);
assert.strictEqual(T.encode(store([])), '');
assert.deepStrictEqual(T.decode(text + '~zSOMETHINGNEW').sudoku.length, 3, 'unknown game sections are skipped');

// Merging only adds, never doubles.
var here = store([A[0]]);
assert.strictEqual(T.merge(here, T.decode(text)), 2);
assert.strictEqual(here.games.sudoku.solved.length, 3);
assert.strictEqual(T.merge(here, T.decode(text)), 0, 'importing twice adds nothing');
assert.ok(here.games.sudoku.solved.every(function (e, i, l) { return !i || Date.parse(l[i - 1].at) <= Date.parse(e.at); }), 'kept in date order');

// File round trip keeps exact times and a puzzle in progress, but never replaces one going here.
var cur = { code: 'HRD-7M3X', level: 'hard', puzzle: '4'.repeat(81), solution: '4'.repeat(81), entries: '0'.repeat(81), notes: new Array(81).fill(0), ms: 0 };
var f = T.fromFile(T.toFile(store(A, cur)));
assert.strictEqual(f.sudoku[0].at, A[0].at);
assert.strictEqual(f.current.code, 'HRD-7M3X');
var empty = store([]);
assert.strictEqual(T.merge(empty, f), 3);
assert.strictEqual(empty.games.sudoku.current.code, 'HRD-7M3X');
var busy = store([], { code: 'EAS-0001' });
T.merge(busy, f);
assert.strictEqual(busy.games.sudoku.current.code, 'EAS-0001', 'a puzzle in progress here stays');
assert.strictEqual(T.fromFile('{"app":"something-else"}'), null);
assert.strictEqual(T.fromFile('not json'), null);

// Capacity: how many puzzles fit in one QR link.
var many = [];
for (var i = 0; i < 400; i++) many.push({ code: 'MED-' + ('000' + i.toString(32).toUpperCase()).slice(-4), level: 'medium', at: '2026-11-28T10:00:00Z', ms: 600000, timed: true, checks: 1 });
var perQr = Math.floor((T.QR_MAX - 2) / 15);
console.log('One QR code holds up to ' + perQr + ' solved puzzles; more goes by file.');
console.log('All transfer checks passed');
