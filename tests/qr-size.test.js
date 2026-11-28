/* How big the QR code gets for a full link. Run: node tests/qr-size.test.js
   Phones scan up to about version 25 (117×117 modules) comfortably from a screen. */
'use strict';
var qrcode = require('../vendor/qrcode.js');
var assert = require('assert');
var T = require('../transfer.js');
function size(n) {
  var q = qrcode(0, 'L');
  q.addData('https://puzzles.ellenial.app/#import=1s' + 'MED4F7K0ab00kj2'.repeat(n));
  q.make();
  return q.getModuleCount();
}
var max = Math.floor((T.QR_MAX - 2) / 15);
[1, 20, 50, max].forEach(function (n) { console.log(n + ' puzzles → ' + size(n) + '×' + size(n) + ' modules'); });
assert.ok(size(max) <= 117, 'the largest QR we show stays easy to scan');
console.log('QR size checks passed');
