/* Sudoku brain for Ellenial Puzzles: makes, solves and grades puzzles. No screen code, nothing
   sent anywhere, no dependencies, so it runs offline in the browser and can be tested in Node.

   - A puzzle is an 81-character string, row by row, with "0" for an empty square.
   - Every puzzle has a short code such as MED-4F7K. The same code makes the same puzzle on every
     phone, so a friend can play the exact puzzle you played, with nothing sent between you.
   - Difficulty comes from how a person would solve it (which techniques are needed), not from how
     many numbers are given.

   Version 1 (28 Nov 2026). Once codes are shared, never change how version 1 turns a code into a
   puzzle: tests/sudoku.test.js locks known codes to known puzzles. A new generator gets a new
   version and a new code format. */
(function () {
  'use strict';

  var VERSION = 1;
  var LEVELS = ['easy', 'medium', 'hard', 'expert'];
  var PREFIX = { easy: 'EAS', medium: 'MED', hard: 'HRD', expert: 'EXP' };
  var ALL = 0x1ff; // candidate bits: bit 0 = digit 1 … bit 8 = digit 9

  // ---------- Board geometry ----------
  var UNITS = [], CELL_UNITS = [], PEERS = [], ROW = [], COL = [], BOX = [];
  (function () {
    var r, c, i, b;
    for (i = 0; i < 81; i++) { ROW[i] = Math.floor(i / 9); COL[i] = i % 9; BOX[i] = Math.floor(ROW[i] / 3) * 3 + Math.floor(COL[i] / 3); }
    for (r = 0; r < 9; r++) { var u = []; for (c = 0; c < 9; c++) u.push(r * 9 + c); UNITS.push(u); }
    for (c = 0; c < 9; c++) { var v = []; for (r = 0; r < 9; r++) v.push(r * 9 + c); UNITS.push(v); }
    for (b = 0; b < 9; b++) { var w = []; for (i = 0; i < 81; i++) if (BOX[i] === b) w.push(i); UNITS.push(w); }
    for (i = 0; i < 81; i++) {
      CELL_UNITS[i] = [ROW[i], 9 + COL[i], 18 + BOX[i]];
      var p = [];
      for (var j = 0; j < 81; j++) if (j !== i && (ROW[j] === ROW[i] || COL[j] === COL[i] || BOX[j] === BOX[i])) p.push(j);
      PEERS[i] = p;
    }
  })();

  function bits(m) { var n = 0; while (m) { m &= m - 1; n++; } return n; }
  function digitsOf(m) { var out = []; for (var d = 0; d < 9; d++) if (m & (1 << d)) out.push(d + 1); return out; }
  function sees(a, b) { return a !== b && (ROW[a] === ROW[b] || COL[a] === COL[b] || BOX[a] === BOX[b]); }

  // ---------- Seeded randomness (same seed, same puzzle, on every device) ----------
  function mix(h) { // murmur3 finaliser
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function rng(seed) { // mulberry32
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rand) {
    for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }

  // ---------- Codes: level + 4 letters, e.g. MED-4F7K (about a million puzzles per level) ----------
  var ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base 32: no I, L, O or U
  function makeCode(level, number) {
    var s = '', n = number >>> 0;
    for (var k = 0; k < 4; k++) { s = ALPHABET[n & 31] + s; n >>>= 5; }
    return PREFIX[level] + '-' + s;
  }
  function randomCode(level, rand) {
    rand = rand || Math.random;
    return makeCode(level, Math.floor(rand() * 1048576));
  }
  function parseCode(code) {
    var m = /^\s*([A-Za-z]{3})\s*-?\s*([0-9A-Za-z]{4})\s*$/.exec(String(code || ''));
    if (!m) return null;
    var pre = m[1].toUpperCase(), level = null;
    for (var l in PREFIX) if (PREFIX[l] === pre) level = l;
    if (!level) return null;
    var tail = m[2].toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1'), n = 0;
    for (var k = 0; k < 4; k++) {
      var v = ALPHABET.indexOf(tail[k]);
      if (v < 0) return null;
      n = n * 32 + v;
    }
    return { level: level, number: n, code: makeCode(level, n) };
  }

  // ---------- Exact solver (counts solutions, stops at a limit) ----------
  function countSolutions(puzzle, limit, out) {
    limit = limit || 2;
    var g = new Array(81), rows = [0, 0, 0, 0, 0, 0, 0, 0, 0], cols = rows.slice(), boxes = rows.slice(), i;
    for (i = 0; i < 81; i++) {
      var d = puzzle.charCodeAt(i) - 48;
      g[i] = d;
      if (d) {
        var bit = 1 << (d - 1);
        if ((rows[ROW[i]] | cols[COL[i]] | boxes[BOX[i]]) & bit) return 0; // clash in the givens
        rows[ROW[i]] |= bit; cols[COL[i]] |= bit; boxes[BOX[i]] |= bit;
      }
    }
    var found = 0;
    (function search() {
      if (found >= limit) return;
      var best = -1, bestMask = 0, bestCount = 10;
      for (var j = 0; j < 81; j++) {
        if (g[j]) continue;
        var m = ALL & ~(rows[ROW[j]] | cols[COL[j]] | boxes[BOX[j]]);
        var n = bits(m);
        if (n < bestCount) { best = j; bestMask = m; bestCount = n; if (n <= 1) break; }
      }
      if (best < 0) { found++; if (out && found === 1) out.solution = g.join(''); return; }
      if (!bestCount) return;
      for (var dd = 0; dd < 9 && found < limit; dd++) {
        var b = 1 << dd;
        if (!(bestMask & b)) continue;
        g[best] = dd + 1; rows[ROW[best]] |= b; cols[COL[best]] |= b; boxes[BOX[best]] |= b;
        search();
        g[best] = 0; rows[ROW[best]] &= ~b; cols[COL[best]] &= ~b; boxes[BOX[best]] &= ~b;
      }
    })();
    return found;
  }
  function solve(puzzle) {
    var out = {};
    return countSolutions(puzzle, 2, out) === 1 ? out.solution : null;
  }

  // A full, valid grid filled in random order.
  function fullGrid(rand) {
    var g = new Array(81), rows = [0, 0, 0, 0, 0, 0, 0, 0, 0], cols = rows.slice(), boxes = rows.slice();
    for (var i = 0; i < 81; i++) g[i] = 0;
    var order = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    (function fill(i) {
      if (i === 81) return true;
      var used = rows[ROW[i]] | cols[COL[i]] | boxes[BOX[i]];
      var tryDigits = shuffle(order.slice(), rand);
      for (var k = 0; k < 9; k++) {
        var d = tryDigits[k], b = 1 << (d - 1);
        if (used & b) continue;
        g[i] = d; rows[ROW[i]] |= b; cols[COL[i]] |= b; boxes[BOX[i]] |= b;
        if (fill(i + 1)) return true;
        g[i] = 0; rows[ROW[i]] &= ~b; cols[COL[i]] &= ~b; boxes[BOX[i]] &= ~b;
      }
      return false;
    })(0);
    return g.join('');
  }

  // ---------- Human-style solver: grades a puzzle and can give a hint ----------
  // Techniques, easiest first. Level 1 = singles, 2 = box/line, 3 = pairs and triples,
  // 4 = fish and wings. Needing more than these means guessing, which we never ask of players.
  var TECH = [
    { id: 'nakedSingle', level: 1, name: 'Only one number fits this square' },
    { id: 'hiddenSingle', level: 1, name: 'Only one place for this number' },
    { id: 'pointing', level: 2, name: 'Box and line' },
    { id: 'nakedSubset', level: 3, name: 'Pairs and triples' },
    { id: 'hiddenSubset', level: 3, name: 'Hidden pairs and triples' },
    { id: 'fish', level: 4, name: 'X-wing and swordfish' },
    { id: 'xyWing', level: 4, name: 'XY-wing' }
  ];

  function Board(puzzle) {
    this.v = new Array(81); this.c = new Array(81); this.bad = false;
    for (var i = 0; i < 81; i++) { this.v[i] = 0; this.c[i] = ALL; }
    for (i = 0; i < 81; i++) { var d = puzzle.charCodeAt(i) - 48; if (d) this.place(i, d); }
  }
  Board.prototype.place = function (i, d) {
    var b = 1 << (d - 1);
    if (!(this.c[i] & b)) this.bad = true;
    this.v[i] = d; this.c[i] = 0;
    for (var k = 0; k < 20; k++) {
      var p = PEERS[i][k];
      if (this.c[p] & b) { this.c[p] &= ~b; if (!this.v[p] && !this.c[p]) this.bad = true; }
      else if (this.v[p] === d) this.bad = true;
    }
  };
  Board.prototype.remove = function (cells, mask) { // drop candidates; true if anything changed
    var changed = false;
    for (var k = 0; k < cells.length; k++) {
      var i = cells[k];
      if (!this.v[i] && (this.c[i] & mask)) { this.c[i] &= ~mask; changed = true; if (!this.c[i]) this.bad = true; }
    }
    return changed;
  };
  Board.prototype.solved = function () { for (var i = 0; i < 81; i++) if (!this.v[i]) return false; return true; };
  Board.prototype.string = function () { return this.v.join(''); };

  function combos(arr, size) {
    var out = [];
    (function rec(start, pick) {
      if (pick.length === size) { out.push(pick.slice()); return; }
      for (var i = start; i < arr.length; i++) { pick.push(arr[i]); rec(i + 1, pick); pick.pop(); }
    })(0, []);
    return out;
  }

  // Each step returns null, or { tech, cells, digit?, place?: [cell, digit] } after changing the board.
  var STEPS = {
    nakedSingle: function (B) {
      for (var i = 0; i < 81; i++) if (!B.v[i] && bits(B.c[i]) === 1) {
        var d = digitsOf(B.c[i])[0]; B.place(i, d); return { cells: [i], place: [i, d] };
      }
      return null;
    },
    hiddenSingle: function (B) {
      for (var u = 0; u < 27; u++) for (var d = 1; d <= 9; d++) {
        var b = 1 << (d - 1), spot = -1, n = 0;
        for (var k = 0; k < 9; k++) { var i = UNITS[u][k]; if (B.v[i] === d) { n = 9; break; } if (B.c[i] & b) { spot = i; n++; } }
        if (n === 1) { B.place(spot, d); return { cells: [spot], place: [spot, d], unit: u }; }
      }
      return null;
    },
    pointing: function (B) {
      for (var d = 1; d <= 9; d++) {
        var b = 1 << (d - 1);
        for (var u = 0; u < 27; u++) {
          var cells = UNITS[u].filter(function (i) { return B.c[i] & b; });
          if (cells.length < 2) continue;
          var others = [];
          if (u >= 18) { // a box whose candidates sit in one row or column
            var sameRow = cells.every(function (i) { return ROW[i] === ROW[cells[0]]; });
            var sameCol = cells.every(function (i) { return COL[i] === COL[cells[0]]; });
            if (sameRow) others = UNITS[ROW[cells[0]]];
            else if (sameCol) others = UNITS[9 + COL[cells[0]]];
          } else if (cells.every(function (i) { return BOX[i] === BOX[cells[0]]; })) { // a line inside one box
            others = UNITS[18 + BOX[cells[0]]];
          }
          if (!others.length) continue;
          var targets = others.filter(function (i) { return cells.indexOf(i) < 0; });
          if (B.remove(targets, b)) return { cells: cells, digit: d };
        }
      }
      return null;
    },
    nakedSubset: function (B) {
      for (var size = 2; size <= 3; size++) for (var u = 0; u < 27; u++) {
        var open = UNITS[u].filter(function (i) { return !B.v[i] && bits(B.c[i]) <= size; });
        var groups = combos(open, size);
        for (var g = 0; g < groups.length; g++) {
          var m = 0; for (var k = 0; k < size; k++) m |= B.c[groups[g][k]];
          if (bits(m) !== size) continue;
          var grp = groups[g];
          var rest = UNITS[u].filter(function (i) { return grp.indexOf(i) < 0; });
          if (B.remove(rest, m)) return { cells: grp, digits: digitsOf(m) };
        }
      }
      return null;
    },
    hiddenSubset: function (B) {
      for (var size = 2; size <= 3; size++) for (var u = 0; u < 27; u++) {
        var free = [];
        for (var d = 1; d <= 9; d++) {
          var b = 1 << (d - 1), n = 0;
          for (var k = 0; k < 9; k++) if (B.c[UNITS[u][k]] & b) n++;
          if (n >= 1 && n <= size) free.push(d);
        }
        var sets = combos(free, size);
        for (var s = 0; s < sets.length; s++) {
          var m = 0; for (k = 0; k < size; k++) m |= 1 << (sets[s][k] - 1);
          var cells = UNITS[u].filter(function (i) { return B.c[i] & m; });
          if (cells.length !== size) continue;
          var changed = false;
          for (k = 0; k < size; k++) if (B.c[cells[k]] & ~m) { B.c[cells[k]] &= m; changed = true; }
          if (changed) return { cells: cells, digits: sets[s] };
        }
      }
      return null;
    },
    fish: function (B) { // X-wing (2) and swordfish (3), on rows and on columns
      for (var size = 2; size <= 3; size++) for (var d = 1; d <= 9; d++) {
        var b = 1 << (d - 1);
        for (var dir = 0; dir < 2; dir++) {
          var base = dir ? 9 : 0, cross = dir ? 0 : 9, lines = [];
          for (var l = 0; l < 9; l++) {
            var pos = [];
            for (var k = 0; k < 9; k++) if (B.c[UNITS[base + l][k]] & b) pos.push(k);
            if (pos.length >= 2 && pos.length <= size) lines.push({ l: l, pos: pos });
          }
          var sets = combos(lines, size);
          for (var s = 0; s < sets.length; s++) {
            var span = {};
            sets[s].forEach(function (x) { x.pos.forEach(function (p) { span[p] = 1; }); });
            var spots = Object.keys(span).map(Number);
            if (spots.length !== size) continue;
            var keep = sets[s].map(function (x) { return x.l; }), targets = [];
            spots.forEach(function (p) {
              UNITS[cross + p].forEach(function (i) { if (keep.indexOf(dir ? COL[i] : ROW[i]) < 0) targets.push(i); });
            });
            if (B.remove(targets, b)) return { digit: d, lines: keep, size: size };
          }
        }
      }
      return null;
    },
    xyWing: function (B) {
      var pairs = [];
      for (var i = 0; i < 81; i++) if (!B.v[i] && bits(B.c[i]) === 2) pairs.push(i);
      for (var a = 0; a < pairs.length; a++) {
        var pivot = pairs[a], pm = B.c[pivot];
        var wings = pairs.filter(function (j) { return sees(pivot, j) && bits(B.c[j] & pm) === 1; });
        for (var x = 0; x < wings.length; x++) for (var y = x + 1; y < wings.length; y++) {
          var w1 = wings[x], w2 = wings[y];
          var z = B.c[w1] & B.c[w2] & ~pm;
          if (bits(z) !== 1 || (B.c[w1] & pm) === (B.c[w2] & pm)) continue;
          var targets = [];
          for (var t = 0; t < 81; t++) if (t !== pivot && sees(t, w1) && sees(t, w2)) targets.push(t);
          if (B.remove(targets, z)) return { cells: [pivot, w1, w2], digit: digitsOf(z)[0] };
        }
      }
      return null;
    }
  };

  // One step of the easiest technique that makes progress, or null if stuck.
  function step(B) {
    for (var t = 0; t < TECH.length; t++) {
      var r = STEPS[TECH[t].id](B);
      if (r) { r.tech = TECH[t].id; r.level = TECH[t].level; r.name = TECH[t].name; return r; }
    }
    return null;
  }

  // Grades a puzzle the way a person would solve it.
  function grade(puzzle) {
    var B = new Board(puzzle), hardest = 0, used = {}, steps = 0, clues = 0;
    for (var i = 0; i < 81; i++) if (puzzle[i] !== '0') clues++;
    while (!B.bad && !B.solved()) {
      var r = step(B);
      if (!r) break;
      steps++; used[r.tech] = (used[r.tech] || 0) + 1;
      if (r.level > hardest) hardest = r.level;
    }
    var logical = !B.bad && B.solved();
    return { level: logical ? levelFor(hardest, clues) : null, hardest: hardest, logical: logical, used: used, steps: steps, clues: clues };
  }
  function levelFor(hardest, clues) {
    if (hardest <= 1) return clues >= 34 ? 'easy' : 'medium';
    return hardest === 2 ? 'medium' : hardest === 3 ? 'hard' : 'expert';
  }

  // A hint for the player's current board (givens + their numbers): the next step a person could take.
  // Returns { tech, name, cells, place? } or null. The board is checked against the solution first,
  // so a hint never builds on a wrong number.
  function hint(current, solution) {
    for (var i = 0; i < 81; i++) if (current[i] !== '0' && current[i] !== solution[i]) return { tech: 'wrong', name: 'A number here doesn\'t fit', cells: [i] };
    var B = new Board(current);
    return B.solved() ? null : step(B);
  }

  // ---------- Making a puzzle from a code ----------
  // Removes numbers in mirrored pairs (looks tidy, as in printed puzzles) while the puzzle keeps
  // exactly one solution. Easy stops early to leave more numbers; the others dig as far as they can.
  function dig(solution, rand, minClues) {
    var p = solution.split(''), order = [], i;
    for (i = 0; i <= 40; i++) order.push(i);
    shuffle(order, rand);
    var clues = 81;
    for (var k = 0; k < order.length; k++) {
      var a = order[k], b = 80 - a, take = a === b ? 1 : 2;
      if (clues - take < minClues) continue;
      var keepA = p[a], keepB = p[b];
      p[a] = '0'; p[b] = '0';
      if (countSolutions(p.join(''), 2) !== 1) { p[a] = keepA; p[b] = keepB; } else clues -= take;
    }
    return p.join('');
  }

  var MAX_TRIES = 400;
  function generate(codeOrLevel) {
    var parsed = parseCode(codeOrLevel);
    if (!parsed) {
      if (LEVELS.indexOf(codeOrLevel) < 0) throw new Error('Unknown level or code: ' + codeOrLevel);
      parsed = parseCode(randomCode(codeOrLevel));
    }
    var level = parsed.level, li = LEVELS.indexOf(level);
    var seed = mix((VERSION << 24) ^ (li << 20) ^ parsed.number);
    for (var t = 0; t < MAX_TRIES; t++) {
      var rand = rng(mix(seed ^ Math.imul(t + 1, 0x9e3779b9)));
      var solution = fullGrid(rand);
      var minClues = level === 'easy' ? 36 + Math.floor(rand() * 5) : level === 'medium' ? 26 + Math.floor(rand() * 6) : 17;
      var puzzle = dig(solution, rand, minClues);
      var g = grade(puzzle);
      if (g.level === level) {
        return { version: VERSION, code: parsed.code, level: level, puzzle: puzzle, solution: solution, clues: g.clues, hardest: g.hardest, used: g.used, tries: t + 1 };
      }
    }
    throw new Error('No ' + level + ' puzzle found for ' + parsed.code); // never seen in tests
  }

  var API = {
    VERSION: VERSION, LEVELS: LEVELS, TECH: TECH,
    generate: generate, grade: grade, hint: hint, solve: solve, countSolutions: countSolutions,
    parseCode: parseCode, makeCode: makeCode, randomCode: randomCode,
    _internal: { rng: rng, mix: mix, fullGrid: fullGrid, dig: dig, Board: Board, step: step, UNITS: UNITS, PEERS: PEERS }
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  (typeof self !== 'undefined' ? self : window).SudokuBrain = API;
})();
