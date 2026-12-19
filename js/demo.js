/* WOODENILLA - built-in demo track */
(function (root) {
  'use strict';
  const WN = root.WN = root.WN || {};

  WN.DEMO_MODEL = function () {
    const E = [];
    const b = (type, i, j, y, rot) => E.push({ type: type, i: i, j: j, y: y, rot: rot || 0 });
    // start tower with a big funnel on top
    b('orange', 2, 5, 0); b('orange', 2, 5, 1); b('orange', 2, 5, 2); b('yellow', 2, 5, 3, 0); b('acc_l', 2, 5, 4);
    // alternating block splits the stream left/right
    b('orange', 3, 5, 0); b('orange', 3, 5, 1); b('red', 3, 5, 2, 1);
    // right branch: drop into a tower, out of a yellow, onto a straight rail
    b('yellow', 3, 6, 0, 0); b('orange', 3, 6, 1);
    b('blue', 4, 6, 0, 1); b('spacer_p', 4, 6, 1);
    // left branch: a big accelerator catches the long jump
    b('green', 3, 4, 0, 0); b('acc_l', 3, 4, 1);
    // helix tower fed from its own funnel
    b('yellow', 7, 4, 0, 1); b('helix', 7, 4, 1);
    // rail demo: tower -> straight rail -> lower tower
    b('orange', 7, 8, 0); b('orange', 7, 8, 1); b('orange', 7, 8, 2); b('yellow', 7, 8, 3, 3);
    b('yellow', 7, 6, 0, 1); b('orange', 7, 6, 1); b('orange', 7, 6, 2);
    E.push({ type: 'rail_s', i: 7, j: 8, i2: 7, j2: 6, bend: 0 });
    // curved rail from a tall tower
    b('orange', 9, 8, 0); b('orange', 9, 8, 1); b('orange', 9, 8, 2);
    b('teal', 10, 9, 0, 0); b('orange', 10, 9, 1);
    E.push({ type: 'rail_c', i: 9, j: 8, i2: 10, j2: 9, bend: 0 });
    return { version: 1, size: 12, elements: E };
  };

  // marble release points used by the demo (x, y, z): above funnels / rail starts
  WN.DEMO_FEEDERS = [
    { x: 2.5, y: 5.3, z: 5.5, interval: 1.6 },
    { x: 7.5, y: 4.0, z: 4.5, interval: 2.4 },
    { x: 7.5, y: 4.7, z: 8.5, interval: 2.0 },
    { x: 9.5, y: 3.8, z: 8.5, interval: 2.2 }
  ];

  if (typeof module !== 'undefined' && module.exports) module.exports = WN;
})(typeof window !== 'undefined' ? window : globalThis);
