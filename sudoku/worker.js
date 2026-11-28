/* Makes Sudoku puzzles off the main thread, so the screen never freezes on a slow phone. */
importScripts('brain.js');
self.onmessage = function (e) {
  var r;
  try { r = self.SudokuBrain.generate(e.data.code); } catch (err) { r = null; }
  self.postMessage(r);
};
