/* WOODENILLA - physics
 * Marbles are either on a path (1 degree of freedom: distance s and speed v along a fixed track)
 * or free (ballistic flight with simple sphere collisions). No three.js dependency.
 */
(function (root) {
  'use strict';
  const WN = root.WN = root.WN || {};

  const SCALE = 0.05;                 // metres per unit (one block is ~5 cm)
  const G = 9.81 / SCALE;             // gravity in units/s^2
  const ROLL = 5 / 7;                 // solid sphere rolling without slipping
  const MU_ROLL = 0.018;              // rolling resistance (wood)
  const C_CURVE = 0.25;               // extra loss in curves (wall rubbing and rattling), per unit curvature
  const K_AIR = 0.004;                // air/rattle drag
  const E_WOOD = 0.35;                // restitution marble-wood
  const E_MARBLE = 0.85;              // restitution marble-marble
  const SIDE_CATCH_R = 0.23;

  WN.PHYS = { SCALE: SCALE, G: G };

  function Sim() {
    this.world = null;
    this.marbles = [];
    this.events = [];
    this.feeders = [];
    this.elState = [];
    this.nextId = 1;
    this.time = 0;
    this.stats = { released: 0, finished: 0, lost: 0 };
    this.R = WN.MARBLE_R;
  }

  Sim.prototype.setWorld = function (world, keepState) {
    const old = this.world;
    this.world = world;
    if (!keepState || !this.elState) this.elState = [];
    this.elState.length = world.info.length;
    for (let k = 0; k < world.info.length; k++) if (!this.elState[k]) this.elState[k] = { flip: 0 };
    // spatial index (by cell) for catches and solids
    this.grid = new Map();
    const add = (i, j, kind, o) => {
      const key = i * 4096 + j;
      let c = this.grid.get(key); if (!c) { c = { catches: [], solids: [] }; this.grid.set(key, c); }
      if (c[kind].indexOf(o) < 0) c[kind].push(o);
    };
    for (const c of world.catches) {
      const rr = c.type === 'top' ? c.r : SIDE_CATCH_R;
      for (let i = Math.floor(c.x - rr); i <= Math.floor(c.x + rr); i++)
        for (let j = Math.floor(c.z - rr); j <= Math.floor(c.z + rr); j++) add(i, j, 'catches', c);
    }
    for (const s of world.solids)
      for (let i = Math.floor(s.min[0]); i <= Math.floor(s.max[0] - 1e-9); i++)
        for (let j = Math.floor(s.min[2]); j <= Math.floor(s.max[2] - 1e-9); j++) add(i, j, 'solids', s);
    // marbles on paths of the old world: drop them as free marbles where they are
    if (old) for (const m of this.marbles) if (m.mode === 'path') this.toFree(m, true);
  };

  Sim.prototype.cell = function (x, z) { return this.grid.get(Math.floor(x) * 4096 + Math.floor(z)); };

  Sim.prototype.addMarble = function (x, y, z, vx, vy, vz, color) {
    const m = {
      id: this.nextId++, mode: 'free', p: [x, y, z], v: [vx || 0, vy || 0, vz || 0],
      path: null, s: 0, sv: 0, seg: 0, rotOff: 0, rc: null,
      ignoreEl: -1, still: 0, age: 0, color: color, spin: [0, 0, 0, 1], lastP: [x, y, z], ground: false
    };
    this.marbles.push(m);
    this.stats.released++;
    return m;
  };

  Sim.prototype.clearMarbles = function () { this.marbles.length = 0; this.stats = { released: 0, finished: 0, lost: 0 }; };
  Sim.prototype.resetState = function () { for (const s of this.elState) if (s) s.flip = 0; };

  /* position on a path at distance s (with segment hint) */
  Sim.prototype.pathPoint = function (m, out) {
    const P = m.path, cum = P.cum, xyz = P.xyz;
    let k = m.seg;
    if (k > P.n - 2) k = P.n - 2;
    if (k < 0) k = 0;
    while (k < P.n - 2 && cum[k + 1] < m.s) k++;
    while (k > 0 && cum[k] > m.s) k--;
    m.seg = k;
    const L = cum[k + 1] - cum[k] || 1e-9;
    const t = Math.max(0, Math.min(1, (m.s - cum[k]) / L));
    let x = xyz[k * 3] + (xyz[k * 3 + 3] - xyz[k * 3]) * t;
    const y = xyz[k * 3 + 1] + (xyz[k * 3 + 4] - xyz[k * 3 + 1]) * t;
    let z = xyz[k * 3 + 2] + (xyz[k * 3 + 5] - xyz[k * 3 + 2]) * t;
    if (m.rotOff && m.rc) { // rotated around a vertical axis (funnels)
      const c = Math.cos(m.rotOff), s = Math.sin(m.rotOff);
      const dx = x - m.rc[0], dz = z - m.rc[1];
      x = m.rc[0] + dx * c - dz * s; z = m.rc[1] + dx * s + dz * c;
    }
    out[0] = x; out[1] = y; out[2] = z;
    return out;
  };

  Sim.prototype.segDir = function (m, k) {
    const xyz = m.path.xyz;
    let dx = xyz[k * 3 + 3] - xyz[k * 3], dy = xyz[k * 3 + 4] - xyz[k * 3 + 1], dz = xyz[k * 3 + 5] - xyz[k * 3 + 2];
    const L = Math.hypot(dx, dy, dz) || 1e-9;
    dx /= L; dy /= L; dz /= L;
    if (m.rotOff) { const c = Math.cos(m.rotOff), s = Math.sin(m.rotOff); const x = dx * c - dz * s; dz = dx * s + dz * c; dx = x; }
    return [dx, dy, dz];
  };

  Sim.prototype.toFree = function (m, keepIgnore) {
    const P = m.path;
    if (!P) { m.mode = 'free'; return; }
    const k = Math.min(m.seg, P.n - 2);
    const d = this.segDir(m, k);
    this.pathPoint(m, m.p);
    m.v[0] = d[0] * m.sv; m.v[1] = d[1] * m.sv; m.v[2] = d[2] * m.sv;
    m.ignoreEl = P.el;
    m.mode = 'free'; m.path = null; m.rotOff = 0; m.rc = null;
  };

  Sim.prototype.enter = function (m, c) {
    let pi = c.paths[0];
    if (c.alternate) {
      const st = this.elState[c.el];
      pi = c.paths[st.flip % c.paths.length];
      st.flip = (st.flip + 1) % c.paths.length;
      this.events.push({ type: 'switch', el: c.el, flip: st.flip, p: m.p.slice() });
    }
    const P = this.world.paths[pi];
    m.path = P; m.mode = 'path'; m.s = 0; m.seg = 0; m.rotOff = 0; m.rc = null;
    if (c.rotatable) { // funnel: start where the marble actually landed
      const ang = Math.atan2(m.p[2] - c.z, m.p[0] - c.x);
      const p0 = [P.xyz[0] - c.x, P.xyz[2] - c.z];
      m.rotOff = ang - Math.atan2(p0[1], p0[0]);
      m.rc = [c.x, c.z];
    }
    const d = this.segDir(m, 0);
    const sp = Math.hypot(m.v[0], m.v[1], m.v[2]);
    const along = m.v[0] * d[0] + m.v[1] * d[1] + m.v[2] * d[2];
    m.sv = Math.max(0, along) * (c.type === 'side' ? 0.97 : 0.6) + (c.type === 'side' ? 0 : 0.1 * sp);
    const impact = Math.sqrt(Math.max(0, sp * sp - m.sv * m.sv));
    this.events.push({ type: 'catch', v: impact, p: m.p.slice(), wood: true, el: c.el, id: m.id });
    m.still = 0;
  };

  Sim.prototype.step = function (dt) {
    const w = this.world; if (!w) return;
    this.time += dt;
    const R = this.R;
    const tmp = [0, 0, 0];
    // feeders
    for (const f of this.feeders) {
      if (!f.on) continue;
      f.t -= dt;
      if (f.t <= 0) {
        f.t += f.interval;
        const busy = this.marbles.some(m => Math.abs(m.p[0] - f.x) < 2 * R && Math.abs(m.p[2] - f.z) < 2 * R && Math.abs(m.p[1] - f.y) < 3 * R);
        if (!busy) this.addMarble(f.x, f.y, f.z, 0, 0, 0, null);
      }
    }
    const dead = [];
    for (const m of this.marbles) {
      m.age += dt;
      m.lastP[0] = m.p[0]; m.lastP[1] = m.p[1]; m.lastP[2] = m.p[2];
      if (m.mode === 'path') {
        const P = m.path;
        this.pathPoint(m, tmp);
        const k = m.seg;
        const segL = (P.cum[k + 1] - P.cum[k]) || 1e-9;
        const slope = (P.xyz[k * 3 + 4] - P.xyz[k * 3 + 1]) / segL; // dy/ds
        const kap = P.kap[k];
        const a = -ROLL * G * slope;
        const fric = (MU_ROLL * G * Math.sqrt(Math.max(0, 1 - slope * slope)) + C_CURVE * m.sv * m.sv * kap + K_AIR * m.sv * m.sv) * P.frictionMul;
        m.sv += a * dt;
        if (m.sv > 0) m.sv = Math.max(0, m.sv - fric * dt); else if (m.sv < 0) m.sv = Math.min(0, m.sv + fric * dt);
        m.s += m.sv * dt;
        if (m.s >= P.len) { m.s = P.len; m.seg = P.n - 2; this.toFree(m); }
        else if (m.s < 0) { // rolled back out of the entrance
          m.s = 0; m.seg = 0; this.pathPoint(m, m.p);
          const d = this.segDir(m, 0);
          m.v[0] = d[0] * m.sv; m.v[1] = d[1] * m.sv; m.v[2] = d[2] * m.sv;
          m.ignoreEl = P.el; m.mode = 'free'; m.path = null; m.rotOff = 0; m.rc = null;
        } else this.pathPoint(m, m.p);
        if (Math.abs(m.sv) < 0.05) m.still += dt; else m.still = 0;
        continue;
      }
      // ---- free flight ----
      const v = m.v, p = m.p;
      v[1] -= G * dt;
      const py = p[1];
      p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
      // catches
      let caught = false;
      const cell = this.cell(p[0], p[2]);
      if (cell) {
        for (const c of cell.catches) {
          if (c.type === 'top') {
            if (v[1] < 0 && py > c.thr && p[1] <= c.thr && Math.hypot(p[0] - c.x, p[2] - c.z) < c.r) { this.enter(m, c); caught = true; break; }
          } else {
            const dx = p[0] - c.x, dy = p[1] - c.y, dz = p[2] - c.z;
            if (dx * dx + dy * dy + dz * dz < SIDE_CATCH_R * SIDE_CATCH_R && v[0] * c.nx + v[2] * c.nz > 0 && c.el !== m.ignoreEl) { this.enter(m, c); caught = true; break; }
          }
        }
      }
      if (caught) continue;
      // solids
      let touching = false;
      if (m.ignoreEl >= 0) {
        // keep ignoring the piece we just left while we are still inside its box
        let inside = false;
        for (const s of w.solids) if (s.el === m.ignoreEl && p[0] > s.min[0] - R && p[0] < s.max[0] + R && p[1] > s.min[1] - R && p[1] < s.max[1] + R && p[2] > s.min[2] - R && p[2] < s.max[2] + R) { inside = true; break; }
        if (!inside) m.ignoreEl = -1;
      }
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const cc = this.grid.get((Math.floor(p[0]) + di) * 4096 + Math.floor(p[2]) + dj);
        if (!cc) continue;
        for (const s of cc.solids) {
          if (s.el === m.ignoreEl) continue;
          const qx = Math.max(s.min[0], Math.min(p[0], s.max[0]));
          const qy = Math.max(s.min[1], Math.min(p[1], s.max[1]));
          const qz = Math.max(s.min[2], Math.min(p[2], s.max[2]));
          let dx = p[0] - qx, dy = p[1] - qy, dz = p[2] - qz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= R * R) continue;
          let d = Math.sqrt(d2);
          let nx, ny, nz;
          if (d < 1e-6) { // centre inside the box: push out through the nearest face
            const o = [p[0] - s.min[0], s.max[0] - p[0], p[1] - s.min[1], s.max[1] - p[1], p[2] - s.min[2], s.max[2] - p[2]];
            let bi = 0; for (let q = 1; q < 6; q++) if (o[q] < o[bi]) bi = q;
            nx = bi === 0 ? -1 : bi === 1 ? 1 : 0; ny = bi === 2 ? -1 : bi === 3 ? 1 : 0; nz = bi === 4 ? -1 : bi === 5 ? 1 : 0;
            p[0] += nx * (o[bi] + R); p[1] += ny * (o[bi] + R); p[2] += nz * (o[bi] + R);
          } else {
            nx = dx / d; ny = dy / d; nz = dz / d;
            p[0] = qx + nx * R; p[1] = qy + ny * R; p[2] = qz + nz * R;
          }
          this.bounce(m, nx, ny, nz, dt);
          if (ny > 0.7) touching = true;
        }
      }
      // base plate
      const N = w.size;
      const onPlate = p[0] > 0 && p[0] < N && p[2] > 0 && p[2] < N;
      if (onPlate && p[1] < R) { p[1] = R; this.bounce(m, 0, 1, 0, dt); touching = true; }
      if (p[1] < -4) { dead.push(m); this.stats.lost++; continue; }
      m.ground = touching;
      const sp = Math.hypot(v[0], v[1], v[2]);
      if (sp < 0.08 && touching) m.still += dt; else m.still = 0;
      if (touching && m.still > 2.5) { // came to rest
        if (onPlate && p[1] < R + 0.01) { m.finished = true; }
      }
      if (m.finished && m.still > 6) { dead.push(m); this.stats.finished++; }
    }
    if (dead.length) this.marbles = this.marbles.filter(m => dead.indexOf(m) < 0);
    this.collideMarbles();
  };

  Sim.prototype.bounce = function (m, nx, ny, nz, dt) {
    const v = m.v;
    const vn = v[0] * nx + v[1] * ny + v[2] * nz;
    if (vn < 0) {
      if (vn < -1.2) this.events.push({ type: 'knock', v: -vn, p: m.p.slice(), wood: true });
      const e = vn < -1.5 ? E_WOOD : 0; // small impacts: stick to the surface
      v[0] -= (1 + e) * vn * nx; v[1] -= (1 + e) * vn * ny; v[2] -= (1 + e) * vn * nz;
    }
    // rolling resistance along the surface
    const vn2 = v[0] * nx + v[1] * ny + v[2] * nz;
    const tx = v[0] - vn2 * nx, ty = v[1] - vn2 * ny, tz = v[2] - vn2 * nz;
    const ts = Math.hypot(tx, ty, tz);
    if (ts > 1e-6) {
      const dec = (MU_ROLL * 1.5 * G * Math.max(0, ny) + 0.12 * ts) * dt;
      const f = Math.max(0, ts - dec) / ts;
      v[0] = vn2 * nx + tx * f; v[1] = vn2 * ny + ty * f; v[2] = vn2 * nz + tz * f;
    }
  };

  Sim.prototype.collideMarbles = function () {
    const ms = this.marbles, R = this.R, D = 2 * R;
    // same path: 1D collisions
    const byPath = new Map();
    for (const m of ms) if (m.mode === 'path') { let a = byPath.get(m.path); if (!a) { a = []; byPath.set(m.path, a); } a.push(m); }
    byPath.forEach(list => {
      if (list.length < 2) return;
      list.sort((a, b) => a.s - b.s);
      for (let k = 0; k < list.length - 1; k++) {
        const a = list[k], b = list[k + 1];
        if (b.s - a.s < D) {
          const mid = (a.s + b.s) / 2;
          a.s = Math.max(0, mid - R); b.s = mid + R;
          if (a.sv > b.sv) {
            const va = a.sv, vb = b.sv, avg = (va + vb) / 2, h = (va - vb) / 2;
            a.sv = avg - E_MARBLE * h; b.sv = avg + E_MARBLE * h;
            if (va - vb > 1) this.events.push({ type: 'clink', v: va - vb, p: b.p.slice() });
          }
          this.pathPoint(a, a.p); this.pathPoint(b, b.p);
        }
      }
    });
    // free vs anything
    for (let i = 0; i < ms.length; i++) {
      const a = ms[i];
      for (let j = i + 1; j < ms.length; j++) {
        const b = ms[j];
        if (a.mode === 'path' && b.mode === 'path') continue;
        const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], dz = b.p[2] - a.p[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= D * D || d2 < 1e-12) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = D - d;
        if (a.mode === 'free' && b.mode === 'free') {
          a.p[0] -= nx * pen / 2; a.p[1] -= ny * pen / 2; a.p[2] -= nz * pen / 2;
          b.p[0] += nx * pen / 2; b.p[1] += ny * pen / 2; b.p[2] += nz * pen / 2;
          const rv = (b.v[0] - a.v[0]) * nx + (b.v[1] - a.v[1]) * ny + (b.v[2] - a.v[2]) * nz;
          if (rv < 0) {
            const jimp = -(1 + E_MARBLE) * rv / 2;
            a.v[0] -= jimp * nx; a.v[1] -= jimp * ny; a.v[2] -= jimp * nz;
            b.v[0] += jimp * nx; b.v[1] += jimp * ny; b.v[2] += jimp * nz;
            if (-rv > 1) this.events.push({ type: 'clink', v: -rv, p: a.p.slice() });
          }
        } else { // one on a path: treat it as a fixed obstacle for the free one
          const f = a.mode === 'free' ? a : b, sgn = a.mode === 'free' ? -1 : 1;
          f.p[0] += sgn * nx * pen; f.p[1] += sgn * ny * pen; f.p[2] += sgn * nz * pen;
          const vn = (f.v[0] * nx + f.v[1] * ny + f.v[2] * nz) * sgn;
          if (vn < 0) {
            f.v[0] -= sgn * (1 + E_MARBLE) * vn * nx; f.v[1] -= sgn * (1 + E_MARBLE) * vn * ny; f.v[2] -= sgn * (1 + E_MARBLE) * vn * nz;
            if (-vn > 1) this.events.push({ type: 'clink', v: -vn, p: f.p.slice() });
          }
        }
      }
    }
  };

  WN.Sim = Sim;
  if (typeof module !== 'undefined' && module.exports) module.exports = WN;
})(typeof window !== 'undefined' ? window : globalThis);
