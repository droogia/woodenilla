/* WOODENILLA - three.js rendering */
(function (root) {
  'use strict';
  const WN = root.WN = root.WN || {};
  const T = root.THREE;
  const R = WN.MARBLE_R;
  if (T.ColorManagement) T.ColorManagement.legacyMode = false; // treat hex colours as sRGB

  /* ---------- procedural textures ---------- */
  function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function woodCanvas(size, seed, grid) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const nx = x / size, ny = y / size;
      const warp = vnoise(nx * 3 + seed, ny * 0.8) * 2.2 + vnoise(nx * 9, ny * 2 + seed) * 0.5;
      const ring = Math.pow(Math.abs(Math.sin((nx * 9 + warp) * Math.PI)), 6);
      const fine = vnoise(nx * 160, ny * 5 + seed) * 0.6 + vnoise(nx * 420, ny * 14) * 0.4;
      let v = 236 - ring * 26 - fine * 18 + vnoise(nx * 2 + seed * 2, ny * 2) * 10;
      v = Math.max(120, Math.min(255, v));
      const k = (y * size + x) * 4;
      img.data[k] = v; img.data[k + 1] = v * 0.97; img.data[k + 2] = v * 0.92; img.data[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    if (grid) {
      ctx.strokeStyle = 'rgba(90,60,30,0.35)'; ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, size - 2, size - 2);
      ctx.fillStyle = 'rgba(90,60,30,0.28)';
      ctx.beginPath(); ctx.arc(size / 2, size / 2, size * 0.035, 0, Math.PI * 2); ctx.fill();
    }
    return cv;
  }
  function marbleCanvas(color, seed) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#f4f7fb'; ctx.fillRect(0, 0, 256, 128);
    ctx.globalAlpha = 0.9;
    for (let k = 0; k < 3; k++) { // swirl bands
      ctx.strokeStyle = color; ctx.lineWidth = 14 + 8 * k;
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 4) {
        const y = 64 + Math.sin(x / 256 * Math.PI * 2 * (k + 1) + seed + k) * (28 - k * 6) + (k - 1) * 30;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    return cv;
  }

  const MARBLE_COLORS = ['#e23b3b', '#2f7be0', '#f2b81d', '#2fb35a', '#9b46d6', '#ff7a1a', '#18b8c9', '#e8458f'];
  WN.MARBLE_COLORS = MARBLE_COLORS;

  /* ---------- sweep a 2D profile along a polyline ---------- */
  function sweep(pts, profile, closed) {
    const pos = [], idx = [];
    const n = pts.length, m = profile.length;
    const up = new T.Vector3(0, 1, 0);
    let prevL = null;
    for (let k = 0; k < n; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
      const t = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      let L = new T.Vector3().crossVectors(t, up);
      if (L.lengthSq() < 1e-6) L = prevL ? prevL.clone() : new T.Vector3(1, 0, 0);
      L.normalize(); prevL = L;
      const U = new T.Vector3().crossVectors(L, t).normalize();
      for (let q = 0; q < m; q++) {
        const px = profile[q][0], py = profile[q][1];
        pos.push(pts[k][0] + L.x * px + U.x * py, pts[k][1] + L.y * px + U.y * py, pts[k][2] + L.z * px + U.z * py);
      }
    }
    const edges = closed ? m : m - 1;
    for (let k = 0; k < n - 1; k++) for (let q = 0; q < edges; q++) {
      const q2 = (q + 1) % m;
      const a = k * m + q, b = k * m + q2, c = (k + 1) * m + q, d = (k + 1) * m + q2;
      idx.push(a, c, b, b, c, d);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // simple uv along the path for the wood grain
    const uv = [];
    for (let k = 0; k < n; k++) for (let q = 0; q < m; q++) uv.push(q / m, k / n * 4);
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    return g;
  }
  WN.sweep = sweep;

  const TRACK_PROFILE = [[-0.15, -0.06], [-0.15, -0.23], [0.15, -0.23], [0.15, -0.06], [0.105, -0.06], [0.105, -0.165], [-0.105, -0.165], [-0.105, -0.06]];

  /* ---------- renderer ---------- */
  function Renderer(container) {
    this.container = container;
    this.quality = 'high';
    this.xray = false;
    this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.outputEncoding = T.sRGBEncoding;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    const sc = this.scene = new T.Scene();
    sc.background = new T.Color('#d8d1c4');
    this.camera = new T.PerspectiveCamera(38, 1, 0.05, 200);

    sc.add(new T.HemisphereLight('#fff6e8', '#8a7058', 0.35));
    const sun = this.sun = new T.DirectionalLight('#fff2df', 2.0);
    sun.position.set(-8, 18, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    sc.add(sun); sc.add(sun.target);
    const fill = new T.DirectionalLight('#dfe8ff', 0.35); fill.position.set(10, 6, -8); sc.add(fill);

    this.makeEnv();
    this.woodTex = new T.CanvasTexture(woodCanvas(512, 3.7));
    this.woodTex.encoding = T.sRGBEncoding;
    this.woodTex.wrapS = this.woodTex.wrapT = T.RepeatWrapping;
    this.matCache = {};
    this.geoCache = {};
    this.holeMat = new T.MeshBasicMaterial({ color: '#1e130b' });
    this.sinkMat = new T.MeshStandardMaterial({ color: '#7a5634', roughness: 0.8 });

    this.world = new T.Group(); sc.add(this.world);
    this.marbleGroup = new T.Group(); sc.add(this.marbleGroup);
    this.overlay = new T.Group(); sc.add(this.overlay);
    this.marbleMeshes = new Map();
    this.marbleGeo = new T.SphereGeometry(R, 28, 18);
    this.marbleMats = MARBLE_COLORS.map((c, k) => {
      const tx = new T.CanvasTexture(marbleCanvas(c, k * 1.7)); tx.encoding = T.sRGBEncoding;
      return new T.MeshPhysicalMaterial({ map: tx, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.3 });
    });
    this.size = 0;
    this.resize();
  }

  Renderer.prototype.makeEnv = function () {
    const pm = new T.PMREMGenerator(this.renderer);
    const es = new T.Scene();
    const g = new T.SphereGeometry(50, 32, 16);
    const col = [];
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k) / 50; const c = new T.Color().setHSL(0.09, 0.25, 0.45 + y * 0.4); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    es.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    const win = new T.Mesh(new T.PlaneGeometry(30, 14), new T.MeshBasicMaterial({ color: '#ffffff' }));
    win.position.set(-20, 18, 25); win.lookAt(0, 0, 0); es.add(win);
    const win2 = new T.Mesh(new T.PlaneGeometry(18, 10), new T.MeshBasicMaterial({ color: '#cfe0ff' }));
    win2.position.set(30, 12, -15); win2.lookAt(0, 0, 0); es.add(win2);
    this.scene.environment = pm.fromScene(es, 0.03).texture;
    pm.dispose();
  };

  Renderer.prototype.setQuality = function (q) {
    this.quality = q;
    const hi = q === 'high';
    this.renderer.shadowMap.enabled = hi;
    this.sun.castShadow = hi;
    this.renderer.setPixelRatio(hi ? Math.min(window.devicePixelRatio || 1, 2) : 1);
    this.scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { m.needsUpdate = true; }); } });
    this.resize();
  };

  Renderer.prototype.resize = function () {
    const w = this.container.clientWidth || 800, h = this.container.clientHeight || 600;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  };

  Renderer.prototype.mat = function (color, opts) {
    const key = color + (opts ? JSON.stringify(opts) : '') + (this.xray ? 'x' : '');
    if (this.matCache[key]) return this.matCache[key];
    const m = new T.MeshStandardMaterial(Object.assign({ color: color, map: this.woodTex, roughness: 0.5, metalness: 0, envMapIntensity: 0.3 }, opts || {}));
    if (this.xray) { m.transparent = true; m.opacity = 0.22; m.depthWrite = false; }
    this.matCache[key] = m;
    return m;
  };

  Renderer.prototype.blockGeo = function (h) {
    const key = 'b' + h;
    if (this.geoCache[key]) return this.geoCache[key];
    const s = 0.47, r = 0.05, bev = 0.025;
    const sh = new T.Shape();
    const a = s - r - bev;
    sh.moveTo(-a, -a - r); sh.lineTo(a, -a - r); sh.quadraticCurveTo(a + r, -a - r, a + r, -a); sh.lineTo(a + r, a);
    sh.quadraticCurveTo(a + r, a + r, a, a + r); sh.lineTo(-a, a + r); sh.quadraticCurveTo(-a - r, a + r, -a - r, a); sh.lineTo(-a - r, -a);
    sh.quadraticCurveTo(-a - r, -a - r, -a, -a - r);
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(0.01, h - 2 * bev), bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 4 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, bev, 0);
    // planar uvs from position so the grain runs vertically on the sides
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) + p.getZ(k)) * 0.5 + 0.5, p.getY(k) * 0.5);
    g.computeVertexNormals();
    this.geoCache[key] = g;
    return g;
  };

  Renderer.prototype.cyl = function (r0, r1, h, seg) {
    const key = 'c' + r0 + '_' + r1 + '_' + h;
    if (!this.geoCache[key]) { const g = new T.CylinderGeometry(r0, r1, h, seg || 32); g.translate(0, h / 2, 0); this.geoCache[key] = g; }
    return this.geoCache[key];
  };

  Renderer.prototype.holeOn = function (group, face, h, kind) {
    const rad = 0.13;
    const disc = new T.Mesh(this.cachedCircle(rad), this.holeMat);
    const sink = new T.Mesh(this.cachedRing(rad, rad + 0.07), this.sinkMat);
    const y = face === 'top' ? h + 0.002 : WN.PORT_Y;
    [disc, sink].forEach(o => {
      if (face === 'top') { o.rotation.x = -Math.PI / 2; o.position.set(0, y, 0); }
      else {
        const d = 0.472;
        const f = { '+x': [d, 0, Math.PI / 2], '-x': [-d, 0, -Math.PI / 2], '+z': [0, d, 0], '-z': [0, -d, Math.PI] }[face];
        o.position.set(f[0], y, f[1]); o.rotation.y = f[2];
      }
      group.add(o);
    });
  };
  Renderer.prototype.cachedCircle = function (r) { const k = 'ci' + r; if (!this.geoCache[k]) this.geoCache[k] = new T.CircleGeometry(r, 24); return this.geoCache[k]; };
  Renderer.prototype.cachedRing = function (a, b) { const k = 'ri' + a + b; if (!this.geoCache[k]) this.geoCache[k] = new T.RingGeometry(a, b, 24); return this.geoCache[k]; };

  /* builds the meshes of one placed element (not rails) in local space */
  Renderer.prototype.pieceGroup = function (type, opts) {
    const def = WN.PIECES[type];
    const g = new T.Group();
    const color = def.color;
    const add = (geo, mat) => { const m = new T.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    if (def.kind === 'block') {
      add(this.blockGeo(def.h), this.mat(color));
      const built = def.build();
      built.holes.forEach(f => this.holeOn(g, f, def.h));
      if (built.flipper) {
        const fl = new T.Mesh(new T.BoxGeometry(0.2, 0.03, 0.05), this.mat('#3b2414'));
        fl.position.set(0, def.h + 0.02, 0); g.add(fl); g.userData.flipper = fl;
      }
    } else if (def.kind === 'top') {
      const rim = def.rim, h = def.h;
      const prof = [new T.Vector2(0.1, 0.03), new T.Vector2(0.17, 0), new T.Vector2(0.24, 0)];
      for (let k = 0; k <= 10; k++) { const t = k / 10; prof.push(new T.Vector2(0.24 + (rim - 0.24) * Math.pow(t, 0.8), (h - 0.03) * t)); }
      prof.push(new T.Vector2(rim + 0.01, h), new T.Vector2(rim - 0.03, h));
      for (let k = 10; k >= 0; k--) { const t = k / 10, rr = 0.1 + (rim - 0.13) * t; prof.push(new T.Vector2(rr, WN.funnelSurface(rim, h, rr))); }
      prof.reverse();
      const lg = new T.LatheGeometry(prof, 48);
      add(lg, this.mat(color, { roughness: 0.35, map: null, side: T.DoubleSide }));
      const hole = new T.Mesh(this.cachedCircle(0.1), this.holeMat); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.032; g.add(hole);
    } else if (def.kind === 'helix') {
      const built = def.build();
      add(this.cyl(0.07, 0.07, def.h), this.mat(color));
      const pts = built.paths[0];
      // track: only the spiral part
      const spiral = pts.filter(p => Math.hypot(p[0], p[2]) > 0.3);
      add(sweep(spiral, TRACK_PROFILE, true), this.mat('#d8b98b', { side: T.DoubleSide }));
      add(this.cyl(0.24, 0.24, 0.06), this.mat(color)).position.y = def.h - 0.06;
      for (let k = 0; k < spiral.length; k += 45) { // spokes
        const p = spiral[k];
        const sp = new T.Mesh(new T.BoxGeometry(0.3, 0.04, 0.05), this.mat('#c9a676'));
        sp.position.set(p[0] / 2, p[1] - 0.2, p[2] / 2); sp.rotation.y = -Math.atan2(p[2], p[0]); sp.castShadow = true; g.add(sp);
      }
    } else if (def.kind === 'spacer' || def.kind === 'cover') {
      if (def.round) add(this.cyl(def.kind === 'cover' ? 0.2 : 0.36, def.kind === 'cover' ? 0.2 : 0.36, def.h), this.mat(color));
      else add(this.blockGeo(def.h), this.mat(color));
    }
    if (opts && opts.ghost) g.traverse(o => { if (o.isMesh) { o.material = opts.ghostMat; o.castShadow = false; o.receiveShadow = false; } });
    return g;
  };

  Renderer.prototype.railMesh = function (path, ghostMat) {
    // path: compiled world path; drop the final hole-drop segment
    const pts = [];
    for (let k = 0; k < path.n; k++) pts.push([path.xyz[k * 3], path.xyz[k * 3 + 1], path.xyz[k * 3 + 2]]);
    let cut = pts.length - 1;
    while (cut > 2 && Math.abs(pts[cut][0] - pts[cut - 1][0]) + Math.abs(pts[cut][2] - pts[cut - 1][2]) < 1e-6) cut--;
    const line = pts.slice(0, cut + 1);
    // extend a little past the cell centres so the rail rests on the towers
    const bot = -R - WN.RAIL_FLOOR, fl = -R - 0.005;
    const prof = [[-0.16, -0.08], [-0.16, bot], [0.16, bot], [0.16, -0.08], [0.1, -0.08], [0.1, fl], [-0.1, fl], [-0.1, -0.08]];
    const m = new T.Mesh(sweep(line, prof, true), ghostMat || this.mat('#e0c49a', { side: T.DoubleSide }));
    m.castShadow = !ghostMat; m.receiveShadow = !ghostMat;
    const grp = new T.Group(); grp.add(m);
    // drop holes at both ends
    [line[0], line[line.length - 1]].forEach(p => {
      const h = new T.Mesh(this.cachedCircle(0.1), this.holeMat); h.rotation.x = -Math.PI / 2; h.position.set(p[0], p[1] - R + 0.003, p[2]); grp.add(h);
    });
    return grp;
  };

  Renderer.prototype.buildPlate = function (N) {
    if (this.plate) { this.scene.remove(this.plate); }
    const tex = new T.CanvasTexture(woodCanvas(256, 9.1, true));
    tex.encoding = T.sRGBEncoding; tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(N, N);
    tex.anisotropy = 8;
    const top = new T.MeshStandardMaterial({ map: tex, color: '#efe0c6', roughness: 0.7 });
    const side = this.mat('#cfa877');
    const g = new T.BoxGeometry(N + 0.3, 0.25, N + 0.3);
    const m = new T.Mesh(g, [side, side, top, side, side, side]);
    m.position.set(N / 2, -0.125, N / 2);
    m.receiveShadow = true;
    m.userData.plate = true;
    this.plate = m;
    this.scene.add(m);
    // floor
    if (!this.floor) {
      const f = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshStandardMaterial({ color: '#d9d2c4', roughness: 0.95 }));
      f.rotation.x = -Math.PI / 2; f.position.y = -0.26; f.receiveShadow = true; this.scene.add(f); this.floor = f;
    }
    const sun = this.sun;
    sun.position.set(N / 2 - 8, 20, N / 2 + 10); sun.target.position.set(N / 2, 0, N / 2);
    const c = sun.shadow.camera; c.left = -N; c.right = N; c.top = N; c.bottom = -N; c.near = 1; c.far = 60; c.updateProjectionMatrix();
    this.size = N;
  };

  /* rebuild all element meshes */
  Renderer.prototype.buildWorld = function (model, world) {
    this.matCache = {};
    while (this.world.children.length) {
      const o = this.world.children.pop();
      o.traverse(c => { if (c.geometry && c.geometry.userData.own) c.geometry.dispose(); });
    }
    if (this.size !== model.size) this.buildPlate(model.size);
    this.elGroups = [];
    model.elements.forEach((e, idx) => {
      const def = WN.PIECES[e.type];
      let g;
      if (def.kind === 'rail') {
        const p = world.paths.find(pp => pp.el === idx);
        g = p ? this.railMesh(p) : new T.Group();
        if (world.info[idx] && !world.info[idx].valid) g.traverse(o => { if (o.isMesh && o.material !== this.holeMat) o.material = this.mat('#e06060', { side: T.DoubleSide }); });
      } else {
        g = this.pieceGroup(e.type);
        g.position.set(e.i + 0.5, e.y, e.j + 0.5);
        g.rotation.y = -(e.rot || 0) * Math.PI / 2;
      }
      g.userData.el = idx;
      g.traverse(o => { o.userData.el = idx; });
      this.world.add(g);
      this.elGroups[idx] = g;
    });
    this.pathLines = null;
    if (this.xray) this.showPaths(world);
  };

  Renderer.prototype.showPaths = function (world) {
    if (this.pathLines) { this.overlay.remove(this.pathLines); this.pathLines = null; }
    if (!this.xray || !world) return;
    const grp = new T.Group();
    const mat = new T.LineBasicMaterial({ color: '#1a5fd0' });
    for (const p of world.paths) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(Array.from(p.xyz), 3));
      grp.add(new T.Line(g, mat));
    }
    this.pathLines = grp; this.overlay.add(grp);
  };

  Renderer.prototype.updateFlippers = function (elState) {
    if (!this.elGroups) return;
    this.elGroups.forEach((g, idx) => {
      if (g && g.userData.flipper && elState[idx]) {
        const target = elState[idx].flip ? -0.5 : 0.5;
        const f = g.userData.flipper;
        f.rotation.y += (target - f.rotation.y) * 0.3;
      }
    });
  };

  /* ---------- marbles ---------- */
  const _q = new T.Quaternion(), _ax = new T.Vector3(), _up = new T.Vector3(0, 1, 0), _d = new T.Vector3();
  Renderer.prototype.syncMarbles = function (marbles) {
    const seen = new Set();
    for (const m of marbles) {
      let mesh = this.marbleMeshes.get(m.id);
      if (!mesh) {
        if (m.color == null) m.color = Math.floor(Math.random() * MARBLE_COLORS.length);
        mesh = new T.Mesh(this.marbleGeo, this.marbleMats[m.color % this.marbleMats.length]);
        mesh.castShadow = true;
        mesh.position.set(m.p[0], m.p[1], m.p[2]);
        mesh.quaternion.setFromEuler(new T.Euler(Math.random() * 6, Math.random() * 6, 0));
        this.marbleMeshes.set(m.id, mesh); this.marbleGroup.add(mesh);
      }
      _d.set(m.p[0] - mesh.position.x, m.p[1] - mesh.position.y, m.p[2] - mesh.position.z);
      const dist = _d.length();
      if (dist > 1e-5) {
        _ax.crossVectors(_up, _d);
        if (_ax.lengthSq() > 1e-10) { _ax.normalize(); _q.setFromAxisAngle(_ax, Math.min(dist, 2) / R); mesh.quaternion.premultiply(_q); }
      }
      mesh.position.set(m.p[0], m.p[1], m.p[2]);
      seen.add(m.id);
    }
    for (const [id, mesh] of this.marbleMeshes) if (!seen.has(id)) { this.marbleGroup.remove(mesh); this.marbleMeshes.delete(id); }
  };

  Renderer.prototype.render = function () { this.renderer.render(this.scene, this.camera); };

  WN.Renderer = Renderer;
})(window);
