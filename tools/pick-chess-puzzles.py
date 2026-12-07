"""Picks the chess puzzles that ship inside the app, from Lichess's puzzle database (CC0).

Run (needs the decompressed CSV from https://database.lichess.org/#puzzles):
    python3 tools/pick-chess-puzzles.py lichess_db_puzzle.csv > chess/puzzles.js

The same CSV always gives the same selection: puzzles are ordered by a hash of their id,
not by chance. Quality filter: Lichess players have rated and played them a lot
(rating deviation <= 80, popularity >= 90, at least 2000 plays) and the solution is at most
4 of your own moves. Each level is spread evenly across its rating range, and mate in 1
is capped so Easy isn't only that.
"""
import csv
import hashlib
import json
import sys
from collections import defaultdict

PER_LEVEL = 750
LEVELS = [  # (name, lowest rating, highest rating)
    ('easy', 700, 1199),
    ('medium', 1200, 1599),
    ('hard', 1600, 1999),
    ('expert', 2000, 2500),
]
BUCKET = 50          # rating steps the picks are spread across
MATE1_SHARE = 0.25   # at most this share of a level is mate in 1
KEEP_THEMES = {      # kept so the app can filter or explain later; the rest are dropped to save room
    'mate', 'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'backRankMate', 'smotheredMate',
    'fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'sacrifice', 'deflection',
    'attraction', 'interference', 'clearance', 'xRayAttack', 'zugzwang', 'quietMove',
    'hangingPiece', 'trappedPiece', 'promotion', 'underPromotion', 'enPassant', 'castling',
    'defensiveMove', 'intermezzo', 'advancedPawn', 'kingsideAttack', 'queensideAttack',
    'opening', 'middlegame', 'endgame', 'oneMove', 'short', 'long',
}


def h(s):
    return hashlib.sha256(s.encode()).hexdigest()


def main(path):
    pools = {name: defaultdict(list) for name, _, _ in LEVELS}
    with open(path, newline='') as f:
        for row in csv.DictReader(f):
            if int(row['RatingDeviation']) > 80 or int(row['Popularity']) < 90 or int(row['NbPlays']) < 2000:
                continue
            moves = row['Moves'].split()
            if len(moves) > 8 or len(moves) % 2:
                continue
            rating = int(row['Rating'])
            for name, lo, hi in LEVELS:
                if lo <= rating <= hi:
                    pools[name][(rating - lo) // BUCKET].append(row)
                    break

    out = []
    for name, lo, hi in LEVELS:
        buckets = pools[name]
        for b in buckets.values():
            b.sort(key=lambda r: h(r['PuzzleId']))
        picked, mate1 = [], 0
        idx = {k: 0 for k in buckets}
        keys = sorted(buckets)
        while len(picked) < PER_LEVEL:  # round-robin over rating steps, so the level is evenly spread
            progressed = False
            for k in keys:
                if len(picked) >= PER_LEVEL:
                    break
                b = buckets[k]
                while idx[k] < len(b):
                    r = b[idx[k]]
                    idx[k] += 1
                    is_m1 = 'mateIn1' in r['Themes'].split()
                    if is_m1 and mate1 >= PER_LEVEL * MATE1_SHARE:
                        continue
                    mate1 += is_m1
                    picked.append(r)
                    progressed = True
                    break
            if not progressed:
                sys.exit('not enough puzzles for ' + name)
        picked.sort(key=lambda r: int(r['Rating']))
        for r in picked:
            fen = ' '.join(r['FEN'].split()[:4])  # move counters aren't needed
            themes = ' '.join(t for t in r['Themes'].split() if t in KEEP_THEMES)
            out.append(';'.join([r['PuzzleId'], fen, r['Moves'], r['Rating'], themes]))
        print('%s: %d puzzles, ratings %s-%s, mate in 1: %d' % (name, len(picked), picked[0]['Rating'], picked[-1]['Rating'], mate1), file=sys.stderr)

    print('/* Chess puzzles from the Lichess puzzle database (https://database.lichess.org/#puzzles),')
    print('   released under CC0. Thank you, Lichess. Picked by tools/pick-chess-puzzles.py.')
    print('   One puzzle per line: id;FEN;moves (UCI, the first is the opponent\'s);rating;themes */')
    print('(function (list) {')
    print("  if (typeof module !== 'undefined' && module.exports) module.exports = list; else window.CHESS_PUZZLES = list;")
    print('})(' + json.dumps('\n'.join(out)) + ');')


if __name__ == '__main__':
    main(sys.argv[1])
