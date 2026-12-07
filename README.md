# Ellenial Puzzles

Free puzzle games: **Sudoku** first, **chess puzzles** next, with room for more. Everything works offline. No account, no ads, nothing tracked.

Part of Ellenial: free tools made by people, for people.

Status: **Alpha, linked on ellenial.app** (7 Dec 2026). Sudoku MVP done (builds 1–3, 28 Nov 2026), live at https://puzzles.ellenial.app: Puzzles home, playable offline Sudoku, one history for all puzzle games, moving to a new phone by QR code or file.

## The plan

| Build | What | Status |
| --- | --- | --- |
| 1 | Sudoku brain: makes, solves and grades puzzles; codes; hints | Done 28 Nov 2026 |
| 2 | Puzzles home + Sudoku game (Play 2.1), installable, offline, light/dark, English and Swedish | Done 28 Nov 2026 |
| 3 | History screen for all puzzle games, stats, move to a new phone by QR code or file; play screen fits the visible screen | Done 28 Nov 2026 |
| 4 | Chess brain: 3000 Lichess puzzles in the app, move checking, hints, continuing after a reload, chess in History's moving and file | Done 7 Dec 2026 (branch `chess-brain`) |
| Next | Chess board and screens (Ellen's drawn pieces, mock-up first) | Waits for the pawn and knight |
| Later | Friendly chess race; optional sync key; Sudoku co-op (undecided) | |

Mock-ups: https://claude.ai/artifact/REs8JZfYC8HFDfuyvdvoPV (approved 28 Nov 2026: Puzzles home is new and waits for a look).

### Decided (7 Dec 2026)

- Chess brain built (branch `chess-brain`, not merged yet): 3000 puzzles, 750 per level.
- "Show me the solution" counts as **learned**, not solved by yourself. History labels: **Löst / Lärt** (English *Solved / Learned*), Ellen's word.
- Sudoku's "kollar" count on the Solved screen stays as it is.

- Linked on ellenial.app as Alpha, after Split. Tile title "Puzzles" in English and Swedish; description in Ellen's words: "Sudoku lokalt i din telefon, fler på väg!" / "Sudoku locally on your phone, more on the way!"
- App icon: Ellen's drawing, a puzzle piece split diagonally lavender / indigo, straight on the cream tile (no colour circle behind). In the drawings gallery as `puzzles`.
- The same drawing is the app's own icon (home screen, favicon, maskable), replacing the placeholder.
- Puzzles is in the ellenial.app feedback form and the ops site check (`ops.checks`, `site:puzzles`).

### Decided (28 Nov 2026)

- One app for every puzzle game, laid out like Party games: one card per game, room for more.
- Offline first. No accounts. History stays on the phone.
- **One "you" for the whole app**: one history store with a section per game, one QR code or file to move it, and later one optional sync key (no email, no name) that covers every game.
- Sudoku priority 1 is solo play with history; co-op, race and sync are bonuses.
- Play screen 2.1: grid nearly edge to edge and sized to the phone, 24 px digits, notes in fixed spots, thicker box lines.
- Human first: no mistake counter, no red for wrong numbers (Check shows a dotted underline), timer hidden by default, no streaks.

## How the app works (build 2)

Plain HTML, CSS and JavaScript, no build step, no frameworks, no server code. Hosted on Vercel (team The Ellenial Project, project `ellenial-puzzles`, deploys on every push to main) at **https://puzzles.ellenial.app**. One tiny server function: the daily visit +1.

- **Screens**: Puzzles home (one card per game: Sudoku, Chess puzzles marked *Coming later*, two dashed "Room for another puzzle" rows) → Sudoku home (Continue, four levels, play a friend's code) → Play → Solved.
- **Play (2.1)**: grid 4 px from the screen's edges and sized to the phone; given numbers in Fraunces, yours in Indigo; notes sit in fixed spots (1 top-left … 9 bottom-right); a placed number clears that note from its row, column and box; tapping the same number again takes it out; Undo, Notes, Check, Erase; the pad shows how many of each number are left. Check underlines squares that don't fit with dots, never red, and counts how often you looked (shown on the Solved screen, not as a penalty). The timer is hidden until you tap the clock; it only counts while the puzzle is on screen. Times are only kept as "timed" if the clock was shown.
- **Keyboard** on a computer: 1–9, 0/Backspace/Delete erase, arrows move, N notes, U undo.
- **Making puzzles** runs in a Web Worker (`sudoku/worker.js`), so the screen never freezes.
- **Sharing**: "Send this puzzle to a friend" uses the phone's share sheet (or copies) with a link like `https://…/#sudoku=MED-4F7K`. Opening it starts that puzzle; if you already have one going, the code waits in the code box instead.
- **One store for every puzzle game** (localStorage key `ellenial-puzzles`): `{ v: 1, lang, games: { sudoku: { current, solved: [] } } }`. Chess gets its own section beside `sudoku`; history, QR/file moving and the sync key will cover the whole store. `solved` entries: `{ code, level, at, ms, timed, checks }`.
- **Offline**: `sw.js` caches every file on the first visit. Bump `VERSION` in `sw.js` whenever any file changes.
- **Shared Ellenial pieces**, copied unchanged from Party games: `ellenial-theme.js` (Auto/Light/Dark), `ellenial-help.js` + `.css` (the "?" sheet), fonts (Fraunces, DM Sans, served from this site), the shared footer. English and Swedish in `copy.js`.
- **Visit counter** (28 Nov 2026), the same as the other apps: on puzzles.ellenial.app only, once per browser per day, `api/visit.js` adds 1 to today's number through `public.puzzles_count_visit()` in the shared Ellenial Supabase project (schema `ellenial_puzzles`, `supabase/migrations/`). Nothing about the visitor is sent or kept. The Watchtower shows it: `ops.dashboard()` lists `puzzles`.
- **Icons are placeholders** (a plain grid on the Bingo-like lilac tile) until Ellen's drawing.
- **Security headers** in `vercel.json`: nothing may be loaded from or sent to another site.

## History and moving to a new phone (build 3, `transfer.js`)

- **History** (from the Puzzles home, the Sudoku home or the Solved screen): total solved and since when, Sudoku per level as bars with the numbers beside them, the 12 most recent (Show all for the rest) with code, date, time or "untimed" and Play again. A Chess section waits for chess. If a puzzle is going, Play again puts the code in the code box instead of replacing it.
- **Move to a new phone** ("New phone?" on History), no account, no server:
  - **QR code**: a link `https://puzzles.ellenial.app/#import=1s…`. Everything after `#` stays on the phone that opens it (browsers never send it to the server). 15 characters per solved puzzle (code, day, seconds or untimed, checks), so one code holds up to 79 puzzles at most 117×117 modules, which phones scan from a screen. Bigger histories are told to use the file. Always dark on light, also in dark mode, so cameras read it.
  - **File**: the whole store as JSON (also a puzzle in progress), shared through the phone's share sheet (iPhone: Save to Files) or downloaded; Open a file on the other phone.
  - Importing **only adds**: it shows how many puzzles will be added and asks first; the same puzzle on the same day counts once; nothing here is removed; a puzzle in progress is only brought over if none is going here.
  - iPhone note in the app: a home-screen app keeps its own storage, separate from Safari, so home-screen players should use the file.
- **Sync key**: later, optional, no email, no name (one key for all puzzle games).
- **Play screen fits the visible screen** (Ellen's screenshot, 28 Nov 22:03: the number pad was cut off under Safari's bars): the play screen is exactly the visible height, and the grid takes the room that's left, as big as fits both ways (370 px on a 390×664 Safari view, 382 px when there's room). Smaller pad and tool buttons; the "saved on this phone" note moved into the status line. Notes button: shorter label, a tick replaces the pen when it's on.
- Chess moves are checked with [chess.js](https://github.com/jhlywa/chess.js) 1.4.0 by Jeff Hlywa (BSD-2-Clause), copied unchanged into `vendor/chess.js` with a small wrapper. Chess puzzles from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0), credited in the app as well.
- QR codes are drawn with [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT), copied unchanged into `vendor/qrcode.js`.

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

## How the chess brain works (`chess/brain.js`, build 4)

Plain JavaScript, no build step. Works in the browser (`window.ChessBrain`) and in Node. Not loaded by the app yet: `index.html` and `sw.js` add `vendor/chess.js`, `chess/puzzles.js` and `chess/brain.js` when the chess screens arrive, so nobody downloads them before then.

- **Puzzles**: 3000 from Lichess's puzzle database (CC0), in `chess/puzzles.js` (343 KB, 131 KB as sent by Vercel). Picked by `tools/pick-chess-puzzles.py` from the full database (6.2 million): well-tested ones only (rating deviation ≤ 80, popularity ≥ 90, at least 2000 plays), at most 4 of your own moves, spread evenly across each level's rating range, mate in 1 capped at a quarter of a level. The same database file always gives the same 3000. Getting more later is running the script with a bigger number.

| Level | Lichess puzzle rating | Puzzles |
| --- | --- | --- |
| Easy | 700–1199 | 750 |
| Medium | 1200–1599 | 750 |
| Hard | 1600–1999 | 750 |
| Expert | 2000–2500 | 750 |

- **Codes** are Lichess's own puzzle ids (5 letters and digits, such as `NQBMO`), so a share link is `#chess=NQBMO`, and "see it on Lichess" is `https://lichess.org/training/NQBMO`. Ids are case-sensitive, but typing in lower case still finds the puzzle.
- **Playing**: the puzzle's position is before the opponent's move; that move is played for you, and you play the side whose turn it is then (the board faces that way). A move counts if it's the solution's, or if it gives checkmate (Lichess's rule: any mate wins). A wrong move simply isn't played: try again as often as you like, nothing is counted. After a right move the opponent's answer comes back with it, so the screen can show it with a small pause.
- **Hints**: the first shows which piece to move, the second where it goes. Counted (`hints`), never a penalty.
- **Show me** (decided 7 Dec 2026, Ellen: counts as "learned", not as solved by yourself): `reveal()` gives the rest of the solution and marks the puzzle learned. History keeps it as learned, it doesn't count among the puzzles you solved, and it can come back when picking, so you can solve it yourself later. Solving it yourself the same day turns learned into solved; peeking again doesn't undo that.
- **Picking**: a random puzzle in the level you haven't solved yourself yet (learned ones count as not yet); once all 750 are done, they can come back.
- **Continuing**: `snapshot()` (`{ id, step, hints, shown }`) goes in the store; `resume()` rebuilds the same position.
- **History**: the store gets `games.chess = { current, solved: [] }` beside Sudoku. An entry: `{ id, level, rating, at, ms, timed, hints, learned }`; the same puzzle on the same day counts once.
- **Moving to a new phone** covers chess too: in the QR link a `c` section, 15 characters per puzzle (id, level, day, seconds or untimed, hints, learned); in the file, everything including a chess puzzle in progress. Importing still only adds.

API: `count(level)`, `byId(id)`, `parseCode(text)`, `pick(level, solvedIds)`, `start(idOrPuzzle)`, `resume(snapshot)`, `record(store, session, ms, timed)`, `solvedIds(store)`, `levelOf(rating)`, `lichessLink(id)`, `LEVELS`, `RANGES`, `VERSION`. A session has `fen()`, `board()`, `side`, `lastMove()`, `inCheck()`, `targets(square)`, `isPromotion(from, to)`, `play(from, to, promotion)`, `hint()`, `reveal()`, `solution()`, `wasShown()`, `step()`, `myMovesTotal`, `isSolved()`, `hintsUsed()`, `snapshot()`.

## Tests

```
node tests/sudoku.test.js
node tests/transfer.test.js
node tests/qr-size.test.js
node tests/chess.test.js
```

`chess.test.js` plays all 3000 puzzles through with their own solutions (7403 of your moves, 73 promotions), tries over 400 wrong moves and checks nothing changes, checks a different mate also wins, hints, "show me" as learned, continuing after a reload, codes, picking, history, and chess in the QR link and the file. Last run 7 Dec 2026: all passed in 12.5 s.

Build 2 was also played through in a headless phone-sized browser (390×844, light and dark, English and Swedish): new puzzle, notes, a wrong number with Check, timer, reload and Continue, solving to the Solved screen, a bad code and a friend's code, the help sheet. No console errors. Build 3 the same way: the play screen at Safari's visible size (390×664) and at 320×568 with no scrolling, solving to History, the QR link opened on a fresh phone (adds 1, a second time adds nothing, a broken link is refused), and a file opened on a third phone.

Checks the locked codes, then 160 puzzles (40 per level): exactly one solution, level matches, and the human-style solver never places a wrong number or removes a true one on the way to the solution. Also code parsing, a well-known puzzle, clashing givens and the wrong-number hint. Last run 28 Nov 2026: all passed in 3.4 s.

## Licence

AGPL-3.0-only, the same as the other Ellenial apps. See `LICENSE`. The Ellenial name and logo aren't covered by the code licence, see [TRADEMARK.md](TRADEMARK.md).
