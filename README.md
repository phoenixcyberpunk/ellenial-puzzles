# Ellenial Puzzles

Free puzzle games: **Sudoku** first, **chess puzzles** next, with room for more. Everything works offline. No account, no ads, nothing tracked.

Part of Ellenial: free tools made by people, for people.

Status: **build 1 of the Sudoku MVP** (28 Nov 2026), the puzzle brain only. No screens yet.

## The plan

| Build | What | Status |
| --- | --- | --- |
| 1 | Sudoku brain: makes, solves and grades puzzles; codes; hints | Done 28 Nov 2026 |
| 2 | Puzzles home + Sudoku game (Play 2.1), installable, offline, light/dark, English and Swedish | Next |
| 3 | One shared history for all puzzle games, stats, move to a new phone by QR code or file | After build 2 |
| Later | Chess puzzles (Lichess's CC0 set, Ellen's drawn pieces); friendly race; optional sync key; Sudoku co-op (undecided) | |

Mock-ups: https://claude.ai/artifact/REs8JZfYC8HFDfuyvdvoPV (approved 28 Nov 2026: Puzzles home is new and waits for a look).

### Decided (28 Nov 2026)

- One app for every puzzle game, laid out like Party games: one card per game, room for more.
- Offline first. No accounts. History stays on the phone.
- **One "you" for the whole app**: one history store with a section per game, one QR code or file to move it, and later one optional sync key (no email, no name) that covers every game.
- Sudoku priority 1 is solo play with history; co-op, race and sync are bonuses.
- Play screen 2.1: grid nearly edge to edge and sized to the phone, 24 px digits, notes in fixed spots, thicker box lines.
- Human first: no mistake counter, no red for wrong numbers (Check shows a dotted underline), timer hidden by default, no streaks.

## How the Sudoku brain works (`sudoku/brain.js`)

Plain JavaScript, no build step, no dependencies. Works in the browser (`window.SudokuBrain`) and in Node (`require`).

- **Puzzles** are 81-character strings, row by row, `0` for empty.
- **Codes** such as `MED-4F7K`: a level (`EAS`, `MED`, `HRD`, `EXP`) and 4 letters in Crockford base 32 (no I, L, O or U, so they're easy to read aloud), about a million puzzles per level. The same code makes the same puzzle on every phone, so friends can play the exact same puzzle with nothing sent between them. Typing is forgiving: `med 4f7k` works, and O/I/L are read as 0/1/1.
- **Making a puzzle**: the code seeds a random generator; it fills a full grid, then removes numbers in mirrored pairs as long as the puzzle keeps exactly one solution, then grades it. If the grade doesn't match the code's level it tries again, in a fixed order, so the result is still the same everywhere. Typical time on a PC: under 10 ms for Easy and Medium, about 40 ms for Hard and Expert (slowest seen: 150 ms). The app should run it in a Web Worker so a slow phone never freezes.
- **Grading** solves the puzzle the way a person would and notes the hardest technique needed:

| Level | Hardest technique needed | Numbers given |
| --- | --- | --- |
| Easy | Singles (only one number fits / only one place for it) | 36–41 |
| Medium | Singles with fewer numbers given, or box/line | 26–32 |
| Hard | Pairs and triples (naked and hidden) | 24–30 |
| Expert | X-wing, swordfish or XY-wing | 24–32 |

  A puzzle that needs guessing is never used.
- **Hints**: `hint(board, solution)` first points out a number that doesn't fit, otherwise returns the next step a person could take (technique name and squares), easiest first. Not in the mock-ups yet; it's there if Ellen wants hints.

API: `generate(codeOrLevel)`, `grade(puzzle)`, `hint(board, solution)`, `solve(puzzle)`, `countSolutions(puzzle, limit)`, `parseCode`, `makeCode`, `randomCode`, `LEVELS`, `TECH`, `VERSION`.

### Never change version 1

Codes get shared, so a code must make the same puzzle forever. `tests/sudoku.test.js` locks four codes to their puzzles. A better generator gets `VERSION = 2` and a new code format; version 1 stays in the file.

## Tests

```
node tests/sudoku.test.js
```

Checks the locked codes, then 160 puzzles (40 per level): exactly one solution, level matches, and the human-style solver never places a wrong number or removes a true one on the way to the solution. Also code parsing, a well-known puzzle, clashing givens and the wrong-number hint. Last run 28 Nov 2026: all passed in 3.4 s.

## Licence

AGPL-3.0-only, the same as the other Ellenial apps. See `LICENSE`. The Ellenial name and logo aren't covered by the code licence, see [TRADEMARK.md](TRADEMARK.md).
