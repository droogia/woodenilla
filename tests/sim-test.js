// Headless physics test: node tests/sim-test.js
const WN = require('../js/pieces.js');
require('../js/physics.js');
require('../js/demo.js');

function run(model, drops, seconds, label) {
  const world = WN.buildWorld(model);
  const sim = new WN.Sim();
  sim.setWorld(world);
  const visits = {};
  drops.forEach((d, k) => {
    const m = sim.addMarble(d[0], d[1], d[2], 0, 0, 0);
    m.t0 = k * 0.6; m.p[1] = d[1];
  });
  // stagger: hold marbles until their t0
  const held = sim.marbles.slice(); sim.marbles = [];
  const dt = 1 / 480;
  let maxV = 0;
  for (let t = 0; t < seconds; t += dt) {
    for (const m of held) if (!m.added && t >= m.t0) { m.added = true; sim.marbles.push(m); }
    sim.step(dt);
    for (const e of sim.events) if (e.type === 'catch') { (visits[e.id] = visits[e.id] || []).push(model.elements[e.el].type + '#' + e.el); }
    sim.events.length = 0;
    for (const m of sim.marbles) { const s = m.mode === 'path' ? Math.abs(m.sv) : Math.hypot(...m.v); maxV = Math.max(maxV, s); }
  }
  console.log('== ' + label + ' ==');
  Object.keys(visits).forEach(id => console.log('  marble ' + id + ': ' + visits[id].join(' -> ')));
  console.log('  left in play:', sim.marbles.map(m => m.mode + '@' + m.p.map(v => v.toFixed(2)).join(',') + (m.still > 1 ? ' (still)' : '')).join(' | '));
  console.log('  stats', JSON.stringify(sim.stats), 'max speed', maxV.toFixed(1), 'u/s =', (maxV * WN.PHYS.SCALE).toFixed(2), 'm/s');
  return { visits, sim };
}

const demo = WN.DEMO_MODEL();
const drops = WN.DEMO_FEEDERS.map(f => [f.x, f.y, f.z]);
const all = [];
for (let k = 0; k < 6; k++) all.push(drops[k % drops.length]);
run(demo, all, 20, 'demo');
