/* WOODENILLA - piece library
 * Pure data + geometry helpers, no three.js dependency (also loaded by the node tests).
 *
 * Units: 1 = one block width (about 5 cm). y is up. A cell (i,j) spans x in [i,i+1], z in [j,j+1].
 * Local piece coordinates: origin at the cell centre on the piece's base, x/z in [-0.5,0.5].
 * Rotation 0 means the main exit points to +X.
 */
(function (root) {
  'use strict';
  const WN = root.WN = root.WN || {};

  const R = 0.16;          // marble radius
  const PORT_Y = 0.19;     // centre height of side ports (just above the catch level of a block top)
  const TOP_R = 0.40;      // catch radius of a block's top hole (includes the countersink)
  const STEP = 0.02;       // path sampling step
  WN.MARBLE_R = R;
  WN.PORT_Y = PORT_Y;

  /* ---------- path builder ---------- */
  function PB() { this.pts = []; }
  PB.prototype.at = function (x, y, z) { this.pts.push([x, y, z]); return this; };
  PB.prototype.last = function () { return this.pts[this.pts.length - 1]; };
  PB.prototype.to = function (x, y, z) {
    const a = this.last();
    const d = Math.hypot(x - a[0], y - a[1], z - a[2]);
    const n = Math.max(1, Math.ceil(d / STEP));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      this.pts.push([a[0] + (x - a[0]) * t, a[1] + (y - a[1]) * t, a[2] + (z - a[2]) * t]);
    }
    return this;
  };
  // arc in the plane spanned by unit vectors u,v around centre c: p = c + r(cos t u + sin t v)
  PB.prototype.arc = function (c, u, v, r, t0, t1) {
    const n = Math.max(2, Math.ceil(Math.abs(t1 - t0) * r / STEP));
    for (let k = 1; k <= n; k++) {
      const t = t0 + (t1 - t0) * k / n;
      const ct = Math.cos(t), st = Math.sin(t);
      this.pts.push([c[0] + r * (ct * u[0] + st * v[0]), c[1] + r * (ct * u[1] + st * v[1]), c[2] + r * (ct * u[2] + st * v[2])]);
    }
    return this;
  };
  // horizontal spiral around (cx,cz): radius r0->r1, angle a0->a1, height y0->y1
  PB.prototype.spiral = function (cx, cz, r0, r1, a0, a1, y0, y1) {
    const len = Math.abs(a1 - a0) * (r0 + r1) / 2;
    const n = Math.max(2, Math.ceil(len / STEP));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const a = a0 + (a1 - a0) * t, r = r0 + (r1 - r0) * t;
      this.pts.push([cx + r * Math.cos(a), y0 + (y1 - y0) * t, cz + r * Math.sin(a)]);
    }
    return this;
  };
  PB.prototype.spiralStart = function (cx, cz, r, a, y) { return this.at(cx + r * Math.cos(a), y, cz + r * Math.sin(a)); };

  const TOPY = h => h + R + 0.01;          // centre height at which a marble touches a top surface of height h
  const EXITY = R + 0.03;                  // a bottom exit ends just above the catch level of the block below

  /* ---------- reusable internal channels (rotation 0) ---------- */
  function vertical(h) { return new PB().at(0, TOPY(h), 0).to(0, EXITY, 0).pts; }
  function angled(h, dir) { // top hole -> side exit at +X (dir=1) or -X (dir=-1)
    const s = dir;
    const r = 0.33;
    return new PB().at(0, TOPY(h), 0).to(0, 0.5, 0)
      .arc([0.33 * s, 0.5, 0], [-s, 0, 0], [0, -1, 0], r, 0, Math.PI / 2)
      .to(0.5 * s, PORT_Y - 0.005, 0).to(0.53 * s, PORT_Y - 0.006, 0).pts;
  }
  function angledZ(h, dir) { // same, exit towards +Z / -Z
    return angled(h, dir).map(p => [0, p[1], p[0]]);
  }
  function tunnelX(dir) { // straight through tunnel along X, entering at -dir side
    return new PB().at(-0.5 * dir, PORT_Y, 0).to(0.53 * dir, PORT_Y - 0.012, 0).pts;
  }
  function tunnelZ(dir) { return tunnelX(dir).map(p => [0, p[1], p[0]]); }
  function sideToFront(side) { // inlet on the -Z (side=-1) or +Z (side=1) face, curving to the +X exit
    const pb = new PB().at(0, PORT_Y, 0.5 * side);
    pb.spiral(0.5, 0.5 * side, 0.5, 0.5, side > 0 ? Math.PI : Math.PI, side > 0 ? 1.5 * Math.PI : 0.5 * Math.PI, PORT_Y, PORT_Y - 0.01);
    pb.to(0.53, PORT_Y - 0.012, 0);
    return pb.pts;
  }

  const topCatch = (h, path, extra) => Object.assign({ type: 'top', x: 0, z: 0, y: h, r: TOP_R, path: path }, extra || {});
  const sideCatch = (face, path) => { // face: '+x','-x','+z','-z' ; inward normal points into the block
    const f = { '+x': [0.5, 0, -1, 0], '-x': [-0.5, 0, 1, 0], '+z': [0, 0.5, 0, -1], '-z': [0, -0.5, 0, 1] }[face];
    return { type: 'side', x: f[0], y: PORT_Y, z: f[1], nx: f[2], nz: f[3], path: path };
  };

  /* ---------- the standard pieces ---------- */
  // holes: drawn as dark openings. 'top' or a face name.
  const P = {};

  P.orange = {
    name: 'Vertical chute', short: 'Orange', group: 'Blocks', color: '#e8782c', h: 1, kind: 'block',
    desc: 'Top hole straight down to the block below.',
    build() { return { paths: [vertical(1)], catches: [topCatch(1, 0)], holes: ['top'] }; }
  };
  P.natural = {
    name: 'Vertical chute + tunnel', short: 'Natural', group: 'Blocks', color: '#d8b98b', h: 1, kind: 'block',
    desc: 'Straight drop, plus a separate tunnel straight through (both ways).',
    build() {
      return {
        paths: [vertical(1), tunnelX(1), tunnelX(-1)],
        catches: [topCatch(1, 0), sideCatch('-x', 1), sideCatch('+x', 2)],
        holes: ['top', '+x', '-x']
      };
    }
  };
  P.yellow = {
    name: 'Angled chute', short: 'Yellow', group: 'Blocks', color: '#f1c232', h: 1, kind: 'block',
    desc: 'Top hole curving out to one side exit.',
    build() { return { paths: [angled(1, 1)], catches: [topCatch(1, 0)], holes: ['top', '+x'] }; }
  };
  P.red = {
    name: 'Alternating angled chute', short: 'Red', group: 'Blocks', color: '#d23b2e', h: 1, kind: 'block',
    desc: 'Sends marbles alternately to the two opposite exits.',
    build() {
      return {
        paths: [angled(1, 1), angled(1, -1)],
        catches: [topCatch(1, 0, { paths: [0, 1], alternate: true })],
        holes: ['top', '+x', '-x'], flipper: true
      };
    }
  };
  P.blue = {
    name: 'Angled chute + single tunnel', short: 'Blue', group: 'Blocks', color: '#2f6bd3', h: 1, kind: 'block',
    desc: 'Angled chute, plus a crossing tunnel (both ways) at right angles.',
    build() {
      return {
        paths: [angled(1, 1), tunnelZ(1), tunnelZ(-1)],
        catches: [topCatch(1, 0), sideCatch('-z', 1), sideCatch('+z', 2)],
        holes: ['top', '+x', '+z', '-z']
      };
    }
  };
  P.green = {
    name: 'Angled chute + drop-through tunnel', short: 'Green', group: 'Blocks', color: '#3c9f4b', h: 1, kind: 'block',
    desc: 'Angled chute; a marble entering the back tunnel joins the same exit.',
    build() {
      return {
        paths: [angled(1, 1), tunnelX(1)],
        catches: [topCatch(1, 0), sideCatch('-x', 1)],
        holes: ['top', '+x', '-x']
      };
    }
  };
  P.teal = {
    name: 'Angled chute + double tunnel', short: 'Teal', group: 'Blocks', color: '#1c9e9a', h: 1, kind: 'block',
    desc: 'Angled chute; both side tunnels also lead to the same exit.',
    build() {
      return {
        paths: [angled(1, 1), sideToFront(-1), sideToFront(1)],
        catches: [topCatch(1, 0), sideCatch('-z', 1), sideCatch('+z', 2)],
        holes: ['top', '+x', '-z', '+z']
      };
    }
  };

  // accelerators: funnels sitting on a block top, swirl the marble into the hole below
  // the marble rides on the bowl surface: y = surface(r) + R, the surface shape matches the drawn funnel
  WN.funnelSurface = function (rim, h, r) { return 0.03 + (h - 0.06) * Math.pow(Math.max(0, Math.min(1, (r - 0.1) / (rim - 0.13))), 1.4); };
  function funnel(rim, h, turns) {
    const r0 = rim * 0.88, pb = new PB();
    const n = Math.ceil(turns * 120);
    for (let k = 0; k <= n; k++) {
      const t = k / n, r = r0 + (0.08 - r0) * Math.pow(t, 0.75), a = t * turns * 2 * Math.PI;
      pb.at(r * Math.cos(a), WN.funnelSurface(rim, h, r) + R, r * Math.sin(a));
    }
    pb.to(0, EXITY, 0);
    return pb.pts;
  }
  P.acc_s = {
    name: 'Small accelerator', short: 'Small acc.', group: 'Funnels', color: '#d23b2e', h: 0.3, kind: 'top',
    desc: 'Red funnel on a block: wider catch, swirls the marble into the hole.',
    rim: 0.46,
    build() { return { paths: [funnel(0.46, 0.3, 1.5)], catches: [topCatch(0.3, 0, { r: 0.56, rotatable: true, startAngle: 0 })], holes: [] }; }
  };
  P.acc_l = {
    name: 'Large accelerator', short: 'Large acc.', group: 'Funnels', color: '#d23b2e', h: 0.5, kind: 'top',
    desc: 'Big red dish: catches marbles from far away and spins them longer.',
    rim: 0.95,
    build() { return { paths: [funnel(0.95, 0.5, 2.5)], catches: [topCatch(0.5, 0, { r: 1.0, rotatable: true, startAngle: 0 })], holes: [] }; }
  };
  P.helix = {
    name: 'Action helix', short: 'Helix', group: 'Funnels', color: '#d8b98b', h: 2.2, kind: 'helix',
    desc: 'Five-tier spiral; drops the marble into the block below.',
    build() {
      const h = 2.2, rr = 0.36, turns = 4.5;
      const pb = new PB().at(0, TOPY(h), 0).to(0, h - 0.12, 0).to(rr, h - 0.16, 0);
      pb.spiral(0, 0, rr, rr, 0, turns * 2 * Math.PI, h - 0.16, 0.42);
      pb.to(0, 0.32, 0).to(0, EXITY, 0);
      return { paths: [pb.pts], catches: [topCatch(h, 0, { r: 0.3 })], holes: [], frictionMul: 1.2 };
    }
  };

  P.spacer_p = {
    name: 'Purple spacer', short: 'Purple', group: 'Spacers', color: '#7c4db5', h: 0.25, kind: 'spacer', round: true,
    desc: 'Low round spacer to raise a tower by a quarter block.',
    build() { return { paths: [], catches: [], holes: [], solid: [0.36, 0.25] }; }
  };
  P.spacer_n = {
    name: 'Natural spacer', short: 'Spacer', group: 'Spacers', color: '#d8b98b', h: 0.5, kind: 'spacer',
    desc: 'Plain half-height spacer, no hole.',
    build() { return { paths: [], catches: [], holes: [], solid: [0.5, 0.5] }; }
  };
  P.cover = {
    name: 'Hole cover', short: 'Cover', group: 'Spacers', color: '#d8b98b', h: 0.08, kind: 'cover', round: true,
    desc: 'Closes the top hole of the block it sits on.',
    build() { return { paths: [], catches: [], holes: [], solid: [0.2, 0.08] }; }
  };

  /* ---------- rails (span two tower tops) ---------- */
  // offsets allowed from start to end cell; bend chooses between the two arcs for curves
  P.rail_s = { name: 'Straight rail', short: 'Straight', group: 'Rails', color: '#d8b98b', kind: 'rail', rail: 'straight', desc: 'Click the start tower, then a lower tower 1–4 cells away in line.' };
  P.rail_c = { name: 'Curved rail', short: 'Curved', group: 'Rails', color: '#d8b98b', kind: 'rail', rail: 'curve1', desc: 'Quarter circle to a lower tower one cell diagonally away. R flips the bend.' };
  P.rail_cl = { name: 'Large curved rail', short: 'Large curve', group: 'Rails', color: '#d8b98b', kind: 'rail', rail: 'curve2', desc: 'Quarter circle to a lower tower two cells diagonally away. R flips the bend.' };
  P.rail_ss = { name: 'S rail', short: 'S rail', group: 'Rails', color: '#d8b98b', kind: 'rail', rail: 's', desc: 'S curve to a lower tower 2 forward and 1 sideways (or vice versa).' };

  WN.PIECES = P;
  WN.PIECE_ORDER = ['orange', 'natural', 'yellow', 'red', 'blue', 'green', 'teal', 'acc_s', 'acc_l', 'helix', 'rail_s', 'rail_c', 'rail_cl', 'rail_ss', 'spacer_p', 'spacer_n', 'cover'];
  WN.RAIL_FLOOR = 0.06;

  /* checks whether a rail from cell a to cell b is a valid shape; returns null or a reason string */
  WN.railShapeError = function (type, a, b) {
    const dx = b.i - a.i, dz = b.j - a.j, ax = Math.abs(dx), az = Math.abs(dz);
    const kind = P[type].rail;
    if (kind === 'straight') return ((ax === 0) !== (az === 0)) && Math.max(ax, az) <= 4 ? null : 'Straight rails go 1–4 cells in a line';
    if (kind === 'curve1') return ax === 1 && az === 1 ? null : 'Curved rail ends one cell diagonally away';
    if (kind === 'curve2') return ax === 2 && az === 2 ? null : 'Large curved rail ends two cells diagonally away';
    if (kind === 's') return (ax === 2 && az === 1) || (ax === 1 && az === 2) ? null : 'S rail ends 2 forward and 1 sideways';
    return 'unknown rail';
  };

  /* horizontal centre line of a rail, as array of [x,z] points (cell centres in world coordinates) */
  WN.railLine = function (type, a, b, bend) {
    const x0 = a.i + 0.5, z0 = a.j + 0.5, x1 = b.i + 0.5, z1 = b.j + 0.5;
    const kind = P[type].rail;
    const out = [];
    if (kind === 'straight') {
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / STEP);
      for (let k = 0; k <= n; k++) out.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]);
    } else if (kind === 'curve1' || kind === 'curve2') {
      // centre at (x0,z1) or (x1,z0)
      const cx = bend ? x1 : x0, cz = bend ? z0 : z1;
      const a0 = Math.atan2(z0 - cz, x0 - cx), a1 = Math.atan2(z1 - cz, x1 - cx);
      let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      const r = Math.abs(x1 - x0);
      const n = Math.ceil(Math.abs(da) * r / STEP);
      for (let k = 0; k <= n; k++) { const t = a0 + da * k / n; out.push([cx + r * Math.cos(t), cz + r * Math.sin(t)]); }
    } else { // S: cubic bezier with tangents along the long axis
      const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const L = alongX ? (x1 - x0) : (z1 - z0);
      const c0 = alongX ? [x0 + L * 0.5, z0] : [x0, z0 + L * 0.5];
      const c1 = alongX ? [x1 - L * 0.5, z1] : [x1, z1 - L * 0.5];
      const n = 160;
      for (let k = 0; k <= n; k++) {
        const t = k / n, u = 1 - t;
        out.push([u * u * u * x0 + 3 * u * u * t * c0[0] + 3 * u * t * t * c1[0] + t * t * t * x1,
          u * u * u * z0 + 3 * u * u * t * c0[1] + 3 * u * t * t * c1[1] + t * t * t * z1]);
      }
    }
    return out;
  };

  /* ---------- world building ---------- */
  function rot(x, z, k) {
    switch (((k % 4) + 4) % 4) {
      case 0: return [x, z];
      case 1: return [-z, x];
      case 2: return [-x, -z];
      default: return [z, -x];
    }
  }
  WN.rotXZ = rot;

  // Heightmap of stacked (non-rail) pieces
  WN.cellTop = function (elements, i, j, ignore) {
    let top = 0;
    for (const e of elements) {
      if (e === ignore || P[e.type].kind === 'rail') continue;
      if (e.i === i && e.j === j) top = Math.max(top, e.y + P[e.type].h);
    }
    return top;
  };

  function compilePath(pts, meta) {
    const n = pts.length;
    const xyz = new Float64Array(n * 3);
    const cum = new Float64Array(n);
    for (let k = 0; k < n; k++) { xyz[k * 3] = pts[k][0]; xyz[k * 3 + 1] = pts[k][1]; xyz[k * 3 + 2] = pts[k][2]; }
    for (let k = 1; k < n; k++) cum[k] = cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]);
    // curvature per segment (turn angle / length), smoothed
    const kap = new Float64Array(n);
    for (let k = 1; k < n - 1; k++) {
      const ax = pts[k][0] - pts[k - 1][0], ay = pts[k][1] - pts[k - 1][1], az = pts[k][2] - pts[k - 1][2];
      const bx = pts[k + 1][0] - pts[k][0], by = pts[k + 1][1] - pts[k][1], bz = pts[k + 1][2] - pts[k][2];
      const la = Math.hypot(ax, ay, az) || 1e-9, lb = Math.hypot(bx, by, bz) || 1e-9;
      const c = Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb)));
      kap[k] = Math.acos(c) / ((la + lb) / 2);
    }
    return Object.assign({ xyz: xyz, cum: cum, kap: kap, len: cum[n - 1], n: n }, meta);
  }

  /*
   * Builds the physical world from the model.
   * model: { size: N, elements: [{type,i,j,y,rot} | {type:'rail_*', i,j,i2,j2,bend}] }
   * returns { paths, catches, solids, elements(info) }
   */
  WN.buildWorld = function (model) {
    const els = model.elements;
    const paths = [], catches = [], solids = [], info = [];
    els.forEach((e, idx) => {
      const def = P[e.type];
      if (!def) return;
      if (def.kind === 'rail') {
        const yA = WN.cellTop(els, e.i, e.j), yB = WN.cellTop(els, e.i2, e.j2);
        const line = WN.railLine(e.type, { i: e.i, j: e.j }, { i: e.i2, j: e.j2 }, e.bend);
        // horizontal length for the linear height profile
        let L = 0; const acc = [0];
        for (let k = 1; k < line.length; k++) { L += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]); acc.push(L); }
        const yc0 = yA + WN.RAIL_FLOOR + R, yc1 = yB + WN.RAIL_FLOOR + R;
        const pts = line.map((p, k) => [p[0], yc0 + (yc1 - yc0) * acc[k] / L, p[1]]);
        pts[0][1] = yA + WN.RAIL_FLOOR + R + 0.01;
        const end = pts[pts.length - 1];
        const pb = new PB(); pb.pts = pts; pb.to(end[0], yB + EXITY, end[2]);
        const pi = paths.length;
        paths.push(compilePath(pb.pts, { el: idx, frictionMul: 1.2 }));
        catches.push({ type: 'top', x: e.i + 0.5, z: e.j + 0.5, thr: yA + WN.RAIL_FLOOR + R + 0.01, r: 0.38, paths: [pi], el: idx, cell: [e.i, e.j] });
        info[idx] = { yA: yA, yB: yB, valid: yA > yB + 0.01, line: line };
        return;
      }
      const g = def.build();
      const bx = e.i + 0.5, bz = e.j + 0.5, by = e.y;
      const tf = p => { const r = rot(p[0], p[2], e.rot || 0); return [bx + r[0], by + p[1], bz + r[1]]; };
      const base = paths.length;
      g.paths.forEach(p => paths.push(compilePath(p.map(tf), { el: idx, frictionMul: g.frictionMul || 1 })));
      g.catches.forEach(c => {
        const pl = (c.paths || [c.path]).map(k => base + k);
        if (c.type === 'top') {
          const cxz = rot(c.x, c.z, e.rot || 0);
          catches.push({ type: 'top', x: bx + cxz[0], z: bz + cxz[1], top: by + c.y, thr: by + c.y + R + 0.01, r: c.r, paths: pl, alternate: !!c.alternate, rotatable: !!c.rotatable, startAngle: (c.startAngle || 0) + (e.rot || 0) * Math.PI / 2, el: idx, cell: [e.i, e.j] });
        } else {
          const cxz = rot(c.x, c.z, e.rot || 0), n = rot(c.nx, c.nz, e.rot || 0);
          catches.push({ type: 'side', x: bx + cxz[0], y: by + c.y, z: bz + cxz[1], nx: n[0], nz: n[1], paths: pl, el: idx, cell: [e.i, e.j] });
        }
      });
      if (def.kind === 'block') solids.push({ el: idx, min: [e.i, by, e.j], max: [e.i + 1, by + def.h, e.j + 1] });
      else if (g.solid) { const hw = g.solid[0]; solids.push({ el: idx, min: [bx - hw, by, bz - hw], max: [bx + hw, by + g.solid[1], bz + hw] }); }
      else if (def.kind === 'helix') solids.push({ el: idx, min: [bx - 0.07, by, bz - 0.07], max: [bx + 0.07, by + def.h, bz + 0.07] });
      info[idx] = { flipper: !!g.flipper };
    });
    // disable top catches that are covered by a piece sitting on them, or by the start of a rail
    for (const c of catches) {
      if (c.type !== 'top' || c.top === undefined) continue;
      // only plain pieces close a hole; chutes, funnels and the helix feed into it
      const covered = els.some((e, idx) => idx !== c.el && P[e.type] && (P[e.type].kind === 'spacer' || P[e.type].kind === 'cover') && e.i === c.cell[0] && e.j === c.cell[1] && Math.abs(e.y - c.top) < 1e-6);
      const railStart = els.some((e) => P[e.type] && P[e.type].kind === 'rail' && e.i === c.cell[0] && e.j === c.cell[1] && Math.abs(WN.cellTop(els, e.i, e.j) - c.top) < 1e-6);
      if (covered || railStart) c.disabled = true;
    }
    return { paths: paths, catches: catches.filter(c => !c.disabled), allCatches: catches, solids: solids, info: info, size: model.size };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = WN;
})(typeof window !== 'undefined' ? window : globalThis);
