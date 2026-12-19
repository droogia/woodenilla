/* WOODENILLA - application: building UI, camera, simulation loop, persistence */
(function () {
  'use strict';
  const T = window.THREE, WN = window.WN;
  const VERSION = 'v001.0';
  const STORE_KEY = 'woodenilla.track';
  const MAX_H = 14;
  const DT = 1 / 480;

  const $ = id => document.getElementById(id);
  const app = {
    model: null, world: null, sim: new WN.Sim(), audio: new WN.Audio(), r: null,
    tool: 'orange', rot: 0, bend: 0, railStart: null,
    paused: false, speed: 1, feedersOn: true,
    undo: [], redo: [], hover: null
  };
  window.WOODENILLA = app; // handy for debugging from the console

  /* ---------- model helpers ---------- */
  function emptyModel(size) { return { app: 'woodenilla', version: 1, size: size || 12, elements: [], feeders: [] }; }
  function demoModel() { const m = WN.DEMO_MODEL(); m.app = 'woodenilla'; m.feeders = WN.DEMO_FEEDERS.map(f => Object.assign({}, f)); return m; }
  function snapshot() { return JSON.stringify(app.model); }
  function pushUndo() { app.undo.push(snapshot()); if (app.undo.length > 200) app.undo.shift(); app.redo.length = 0; }
  function change(fn) { pushUndo(); fn(); rebuild(); persist(); }
  function persist() { try { localStorage.setItem(STORE_KEY, snapshot()); } catch (e) { /* storage not available */ } }
  function cellTop(i, j) { return WN.cellTop(app.model.elements, i, j); }
  function inside(i, j) { return i >= 0 && j >= 0 && i < app.model.size && j < app.model.size; }

  function rebuild() {
    app.world = WN.buildWorld(app.model);
    app.sim.setWorld(app.world, true);
    app.r.buildWorld(app.model, app.world);
    syncFeeders();
    refreshGhost(true);
  }

  function setModel(m) {
    if (!m || !Array.isArray(m.elements)) throw new Error('Not a Woodenilla track');
    m.size = m.size || 12; m.feeders = m.feeders || [];
    m.elements = m.elements.filter(e => WN.PIECES[e.type]);
    app.model = m;
    app.sim.clearMarbles();
    app.sim.resetState();
    $('sizeSel').value = String(m.size);
    rebuild();
    frameCamera();
  }

  /* ---------- feeders ---------- */
  function syncFeeders() {
    app.sim.feeders = app.model.feeders.map((f, k) => {
      const old = app.sim.feeders && app.sim.feeders.find(o => o.src === f);
      return { src: f, x: f.x, y: f.y, z: f.z, interval: f.interval || 2, t: old ? old.t : 0.3 + k * 0.4, on: app.feedersOn };
    });
    const ov = app.r.overlay;
    if (app.feederGroup) ov.remove(app.feederGroup);
    const g = new T.Group();
    const mat = new T.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, roughness: 0.2, depthWrite: false });
    const ringMat = new T.MeshBasicMaterial({ color: app.feedersOn ? '#1f9d55' : '#888888' });
    for (const f of app.model.feeders) {
      const cone = new T.Mesh(new T.CylinderGeometry(0.22, 0.09, 0.3, 24, 1, true), mat);
      cone.position.set(f.x, f.y + 0.12, f.z); g.add(cone);
      const ring = new T.Mesh(new T.TorusGeometry(0.22, 0.02, 8, 32), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.set(f.x, f.y + 0.27, f.z); g.add(ring);
    }
    app.feederGroup = g; ov.add(g);
  }
  function feederAt(i, j) {
    const x = i + 0.5, z = j + 0.5;
    return app.model.feeders.findIndex(f => Math.abs(f.x - x) < 0.3 && Math.abs(f.z - z) < 0.3);
  }

  /* ---------- camera ---------- */
  const cam = { target: new T.Vector3(6, 1, 6), dist: 18, theta: -0.75, phi: 0.95 };
  function updateCamera() {
    cam.phi = Math.max(0.12, Math.min(1.52, cam.phi));
    cam.dist = Math.max(2.5, Math.min(70, cam.dist));
    const c = app.r.camera, sp = Math.sin(cam.phi);
    c.position.set(cam.target.x + cam.dist * sp * Math.sin(cam.theta), cam.target.y + cam.dist * Math.cos(cam.phi), cam.target.z + cam.dist * sp * Math.cos(cam.theta));
    c.lookAt(cam.target);
  }
  function frameCamera() {
    const N = app.model.size;
    cam.target.set(N / 2, 1, N / 2); cam.dist = N * 1.45; cam.theta = -0.75; cam.phi = 0.95;
    updateCamera();
  }

  /* ---------- picking ---------- */
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  function pick(ev) {
    const rect = app.r.renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, app.r.camera);
    const hits = ray.intersectObjects([app.r.world, app.r.plate], true);
    for (const h of hits) {
      const el = h.object.userData.el;
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new T.Vector3(0, 1, 0);
      if (el !== undefined) {
        const e = app.model.elements[el], def = WN.PIECES[e.type];
        let ci = e.i, cj = e.j;
        if (def.kind === 'rail') { ci = Math.floor(h.point.x); cj = Math.floor(h.point.z); }
        else if ((def.kind === 'block' || def.kind === 'spacer') && n.y < 0.5 && n.y > -0.5) {
          ci = Math.floor(h.point.x + n.x * 0.5); cj = Math.floor(h.point.z + n.z * 0.5);
        }
        return { el: el, i: ci, j: cj, point: h.point, normal: n };
      }
      if (h.object.userData.plate) return { el: -1, i: Math.floor(h.point.x), j: Math.floor(h.point.z), point: h.point, normal: n };
    }
    return null;
  }

  /* ---------- ghost / hover ---------- */
  const ghostOk = new T.MeshStandardMaterial({ color: '#4fd27a', transparent: true, opacity: 0.45, depthWrite: false, roughness: 0.4 });
  const ghostBad = new T.MeshStandardMaterial({ color: '#ff4d4d', transparent: true, opacity: 0.45, depthWrite: false, roughness: 0.4 });
  let ghost = null, cellMark = null, startMark = null;
  function clearGhost() { if (ghost) { app.r.overlay.remove(ghost); ghost = null; } }
  function makeCellMark() {
    const g = new T.EdgesGeometry(new T.BoxGeometry(1, 0.001, 1));
    const m = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#1a5fd0' }));
    app.r.overlay.add(m); return m;
  }
  function refreshGhost(force) {
    const h = app.hover;
    clearGhost();
    if (!cellMark) cellMark = makeCellMark();
    if (!startMark) { startMark = makeCellMark(); startMark.material = new T.LineBasicMaterial({ color: '#e0761a' }); }
    startMark.visible = !!app.railStart;
    if (app.railStart) startMark.position.set(app.railStart.i + 0.5, cellTop(app.railStart.i, app.railStart.j) + 0.01, app.railStart.j + 0.5);
    if (!h || !inside(h.i, h.j)) { cellMark.visible = false; setHint(); return; }
    const top = cellTop(h.i, h.j);
    cellMark.visible = true; cellMark.position.set(h.i + 0.5, top + 0.005, h.j + 0.5);
    const def = WN.PIECES[app.tool];
    if (app.tool === 'marble') {
      ghost = new T.Mesh(new T.SphereGeometry(WN.MARBLE_R, 16, 12), ghostOk);
      ghost.position.set(h.i + 0.5, top + 0.7, h.j + 0.5);
      app.r.overlay.add(ghost);
    } else if (def && def.kind === 'rail') {
      if (app.railStart) {
        const a = app.railStart, b = { i: h.i, j: h.j };
        const err = WN.railShapeError(app.tool, a, b);
        if (!err) {
          const tmp = { size: app.model.size, elements: app.model.elements.concat([{ type: app.tool, i: a.i, j: a.j, i2: b.i, j2: b.j, bend: app.bend }]) };
          const w = WN.buildWorld(tmp);
          const idx = tmp.elements.length - 1;
          const p = w.paths.find(pp => pp.el === idx);
          const ok = w.info[idx].valid;
          ghost = app.r.railMesh(p, ok ? ghostOk : ghostBad);
          app.r.overlay.add(ghost);
          setHint(ok ? 'Click to lay the rail' : 'The end tower must be lower than the start tower');
        } else setHint(err);
        return;
      }
    } else if (def) {
      const ok = top + (def.h || 0) <= MAX_H;
      ghost = app.r.pieceGroup(app.tool, { ghost: true, ghostMat: ok ? ghostOk : ghostBad });
      ghost.position.set(h.i + 0.5, top, h.j + 0.5);
      ghost.rotation.y = -app.rot * Math.PI / 2;
      app.r.overlay.add(ghost);
    }
    setHint();
  }

  function setHint(msg) {
    let t = msg;
    if (!t) {
      const h = app.hover;
      if (h && h.el >= 0) { const d = WN.PIECES[app.model.elements[h.el].type]; t = d.name + ' — ' + d.desc + '   (right-click: remove · Ctrl+click: rotate)'; }
      else if (app.tool === 'marble') t = 'Click: drop a marble here · Shift+click: add/remove a marble feeder';
      else if (WN.PIECES[app.tool]) {
        const d = WN.PIECES[app.tool];
        t = d.kind === 'rail' ? (app.railStart ? 'Pick the end tower (Esc cancels, R flips curves)' : d.desc) : d.name + ' — ' + d.desc + '   (R: rotate)';
      }
    }
    $('hint').textContent = t || '';
  }

  /* ---------- editing ---------- */
  function placeAt(h) {
    const def = WN.PIECES[app.tool];
    if (!inside(h.i, h.j)) return;
    if (app.tool === 'marble') return;
    if (def.kind === 'rail') {
      if (!app.railStart) { app.railStart = { i: h.i, j: h.j }; refreshGhost(); return; }
      const a = app.railStart, b = { i: h.i, j: h.j };
      if (WN.railShapeError(app.tool, a, b)) return;
      if (!(cellTop(a.i, a.j) > cellTop(b.i, b.j) + 0.01)) return;
      change(() => app.model.elements.push({ type: app.tool, i: a.i, j: a.j, i2: b.i, j2: b.j, bend: app.bend }));
      app.railStart = null; refreshGhost();
      return;
    }
    const top = cellTop(h.i, h.j);
    if (top + def.h > MAX_H) return;
    change(() => app.model.elements.push({ type: app.tool, i: h.i, j: h.j, y: top, rot: app.rot }));
  }

  function removeEl(idx) {
    change(() => {
      const els = app.model.elements, e = els[idx], def = WN.PIECES[e.type];
      els.splice(idx, 1);
      if (def.kind !== 'rail') for (const o of els) {
        if (WN.PIECES[o.type].kind !== 'rail' && o.i === e.i && o.j === e.j && o.y > e.y - 1e-6) o.y = Math.round((o.y - def.h) * 1000) / 1000;
      }
    });
  }

  function rotateEl(idx) {
    change(() => {
      const e = app.model.elements[idx];
      if (WN.PIECES[e.type].kind === 'rail') e.bend = e.bend ? 0 : 1; else e.rot = ((e.rot || 0) + 1) % 4;
    });
  }

  function dropMarble(h, shift) {
    if (!inside(h.i, h.j)) return;
    const x = h.i + 0.5, z = h.j + 0.5, y = cellTop(h.i, h.j) + 0.7;
    if (shift) {
      const k = feederAt(h.i, h.j);
      change(() => { if (k >= 0) app.model.feeders.splice(k, 1); else app.model.feeders.push({ x: x, y: y, z: z, interval: 2 }); });
      return;
    }
    app.sim.addMarble(x + (Math.random() - 0.5) * 0.01, y, z + (Math.random() - 0.5) * 0.01, 0, 0, 0, null);
  }

  function undo() { if (!app.undo.length) return; app.redo.push(snapshot()); const s = app.undo.pop(); app.model = JSON.parse(s); rebuild(); persist(); }
  function redoFn() { if (!app.redo.length) return; app.undo.push(snapshot()); const s = app.redo.pop(); app.model = JSON.parse(s); rebuild(); persist(); }

  /* ---------- palette ---------- */
  function buildPalette() {
    const pal = $('palette');
    pal.innerHTML = '';
    const groups = [['Tools', ['marble']]];
    for (const id of WN.PIECE_ORDER) {
      const g = WN.PIECES[id].group;
      let gr = groups.find(x => x[0] === g); if (!gr) { gr = [g, []]; groups.push(gr); }
      gr[1].push(id);
    }
    for (const [name, ids] of groups) {
      const h = document.createElement('div'); h.className = 'pgroup'; h.textContent = name; pal.appendChild(h);
      for (const id of ids) {
        const b = document.createElement('button');
        b.className = 'piece'; b.dataset.tool = id;
        const def = WN.PIECES[id];
        const sw = document.createElement('span'); sw.className = 'swatch';
        sw.style.background = id === 'marble' ? 'radial-gradient(circle at 35% 35%, #fff, #2f7be0 60%, #1a3f80)' : def.color;
        if (id === 'marble') sw.style.borderRadius = '50%';
        if (def && def.kind === 'rail') sw.classList.add('rail');
        if (def && (def.kind === 'top')) sw.classList.add('funnel');
        const lb = document.createElement('span'); lb.className = 'plabel';
        lb.innerHTML = id === 'marble' ? '<b>Marble</b><small>drop · Shift: feeder</small>' : '<b>' + def.name + '</b>' + (def.group === 'Blocks' ? '<small>' + def.short + '</small>' : '');
        b.title = id === 'marble' ? 'Drop marbles (M)' : def.desc;
        b.appendChild(sw); b.appendChild(lb);
        b.onclick = () => selectTool(id);
        pal.appendChild(b);
      }
    }
    selectTool(app.tool);
  }
  function selectTool(id) {
    app.tool = id; app.railStart = null;
    document.querySelectorAll('#palette .piece').forEach(b => b.classList.toggle('active', b.dataset.tool === id));
    refreshGhost(true);
  }

  /* ---------- toolbar ---------- */
  function setPaused(p) { app.paused = p; $('btnRun').textContent = p ? '▶ Run' : '❚❚ Pause'; $('btnRun').classList.toggle('on', !p); }
  function setFeeders(on) { app.feedersOn = on; $('btnFeed').classList.toggle('on', on); syncFeeders(); }
  function bindToolbar() {
    $('ver').textContent = VERSION;
    $('btnRun').onclick = () => setPaused(!app.paused);
    $('speedSel').onchange = e => { app.speed = parseFloat(e.target.value); };
    $('btnFeed').onclick = () => setFeeders(!app.feedersOn);
    $('btnClear').onclick = () => app.sim.clearMarbles();
    $('btnReset').onclick = () => { app.sim.clearMarbles(); app.sim.resetState(); syncFeeders(); };
    $('btnXray').onclick = () => { app.r.xray = !app.r.xray; $('btnXray').classList.toggle('on', app.r.xray); rebuild(); };
    $('btnSound').onclick = () => { app.audio.on = !app.audio.on; if (app.audio.on) app.audio.ensure(); $('btnSound').classList.toggle('on', app.audio.on); $('btnSound').textContent = app.audio.on ? '🔊 Sound' : '🔇 Sound'; };
    $('qualSel').onchange = e => { app.r.setQuality(e.target.value); try { localStorage.setItem('woodenilla.quality', e.target.value); } catch (x) { /* ignore */ } };
    $('sizeSel').onchange = e => { const n = parseInt(e.target.value, 10); change(() => { app.model.size = n; app.model.elements = app.model.elements.filter(o => o.i < n && o.j < n && (o.i2 === undefined || (o.i2 < n && o.j2 < n))); app.model.feeders = app.model.feeders.filter(f => f.x < n && f.z < n); }); frameCamera(); };
    $('btnUndo').onclick = undo; $('btnRedo').onclick = redoFn;
    $('btnNew').onclick = () => { if (confirm('Start a new empty track? (Undo can bring it back)')) { pushUndo(); setModel(emptyModel(app.model.size)); persist(); } };
    $('btnDemo').onclick = () => { pushUndo(); setModel(demoModel()); persist(); };
    $('btnSave').onclick = () => {
      const blob = new Blob([JSON.stringify(app.model, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'woodenilla-track.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('btnLoad').onclick = () => $('fileIn').click();
    $('fileIn').onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(txt => { try { pushUndo(); setModel(JSON.parse(txt)); persist(); } catch (err) { alert('Could not load: ' + err.message); } });
      e.target.value = '';
    };
    $('btnHelp').onclick = () => $('help').classList.toggle('show');
    $('help').onclick = () => $('help').classList.remove('show');
    $('btnCam').onclick = frameCamera;
  }

  /* ---------- pointer / keyboard ---------- */
  function bindInput() {
    const el = app.r.renderer.domElement;
    let drag = null;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      app.audio.ensure();
      drag = { x: e.clientX, y: e.clientY, b: e.button, moved: false, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', e => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
        if (drag.moved && (drag.b === 2 || drag.b === 1)) {
          if (drag.b === 1 || drag.shift) { // pan
            const c = app.r.camera;
            const right = new T.Vector3().setFromMatrixColumn(c.matrix, 0);
            const fwd = new T.Vector3(Math.sin(cam.theta), 0, Math.cos(cam.theta));
            const k = cam.dist * 0.0016;
            cam.target.addScaledVector(right, -dx * k).addScaledVector(fwd, -dy * k);
          } else { cam.theta -= dx * 0.006; cam.phi -= dy * 0.006; }
          updateCamera();
          drag.x = e.clientX; drag.y = e.clientY;
          return;
        }
      }
      const h = pick(e);
      const key = h ? h.i + ',' + h.j + ',' + h.el : '';
      if (key !== (app.hoverKey || '')) { app.hover = h; app.hoverKey = key; refreshGhost(); }
    });
    el.addEventListener('pointerup', e => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.moved) return;
      const h = pick(e);
      if (!h) { if (d.b === 0 && app.railStart) { app.railStart = null; refreshGhost(); } return; }
      if (d.b === 2) { if (h.el >= 0) removeEl(h.el); return; }
      if (d.b !== 0) return;
      if (d.ctrl && h.el >= 0) { rotateEl(h.el); return; }
      if (app.tool === 'marble') dropMarble(h, d.shift); else placeAt(h);
    });
    el.addEventListener('wheel', e => { e.preventDefault(); cam.dist *= Math.pow(1.1, Math.sign(e.deltaY)); updateCamera(); }, { passive: false });
    window.addEventListener('keydown', e => {
      if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) redoFn(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redoFn(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === ' ') { e.preventDefault(); setPaused(!app.paused); }
      else if (k === 'r') { if (WN.PIECES[app.tool] && WN.PIECES[app.tool].kind === 'rail') app.bend = app.bend ? 0 : 1; else app.rot = (app.rot + 1) % 4; refreshGhost(); }
      else if (k === 'escape') { app.railStart = null; $('help').classList.remove('show'); refreshGhost(); }
      else if (k === 'm') selectTool('marble');
      else if (k === 'f') setFeeders(!app.feedersOn);
      else if (k === 'c') app.sim.clearMarbles();
      else if (k === 'x') $('btnXray').click();
      else if (k === 'h' || k === '?') $('help').classList.toggle('show');
      else if (k === 'home') frameCamera();
      else if (k === 'arrowleft') { cam.theta += 0.08; updateCamera(); }
      else if (k === 'arrowright') { cam.theta -= 0.08; updateCamera(); }
      else if (k === 'arrowup') { cam.phi -= 0.06; updateCamera(); }
      else if (k === 'arrowdown') { cam.phi += 0.06; updateCamera(); }
      else if (k >= '1' && k <= '9') { const ids = ['marble'].concat(WN.PIECE_ORDER); const id = ids[parseInt(k, 10) - 1]; if (id) selectTool(id); }
    });
    window.addEventListener('resize', () => app.r.resize());
  }

  /* ---------- main loop ---------- */
  let last = performance.now(), acc = 0, frame = 0;
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!app.paused) {
      acc += dt * app.speed;
      let n = 0;
      while (acc >= DT && n < 60) { app.sim.step(DT); acc -= DT; n++; }
      if (n >= 60) acc = 0;
    }
    if (app.sim.events.length) { app.audio.play(app.sim.events); app.sim.events.length = 0; }
    app.r.updateFlippers(app.sim.elState);
    app.r.syncMarbles(app.sim.marbles);
    app.r.render();
    if (++frame % 15 === 0) {
      const s = app.sim.stats;
      $('stats').textContent = 'Marbles in play ' + app.sim.marbles.length + '  ·  released ' + s.released + '  ·  came to rest ' + s.finished + '  ·  fell off ' + s.lost;
    }
    requestAnimationFrame(loop);
  }

  /* ---------- start ---------- */
  function start() {
    app.r = new WN.Renderer($('view'));
    let q = 'high'; try { q = localStorage.getItem('woodenilla.quality') || 'high'; } catch (e) { /* ignore */ }
    $('qualSel').value = q; app.r.setQuality(q);
    bindToolbar();
    let m = null;
    try { const s = localStorage.getItem(STORE_KEY); if (s) m = JSON.parse(s); } catch (e) { m = null; }
    try { setModel(m || demoModel()); } catch (e) { setModel(demoModel()); }
    buildPalette();
    bindInput();
    setPaused(false); setFeeders(true);
    $('btnSound').classList.add('on');
    requestAnimationFrame(loop);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
