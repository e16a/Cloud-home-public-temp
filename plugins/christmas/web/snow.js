/* Canvas tree, gifts and bounded snow height fields. MIT. */
export function createSnowScene(host, options = {}) {
  const namespace = options.namespace || 'home-christmas';
  const groundSnow = document.createElement('canvas'), snow = document.createElement('canvas');
  groundSnow.className = 'hc-canvas hc-ground'; snow.className = 'hc-canvas hc-layer';
  groundSnow.dataset.hcOwned = snow.dataset.hcOwned = 'true';
  groundSnow.hidden = snow.hidden = true;
  for (const canvas of [groundSnow, snow]) { canvas.setAttribute('aria-hidden', 'true'); host.append(canvas); }
  groundSnow.style.zIndex = String(options.layers?.ground ?? 1); snow.style.zIndex = String(options.layers?.foreground ?? 3);
  const ctx = snow.getContext('2d'), groundBrush = groundSnow.getContext('2d');
  const treeSprite = document.createElement('canvas'); treeSprite.width = 80; treeSprite.height = 104;
  const treeBrush = treeSprite.getContext('2d'); let brush = ctx;
  const snowFlights = [];
  let state = { year: 0, today: '', active: false, wishes: [], gifts: [] };
  let width = 1, height = 1, treeX = 0, treeY = 0, pixel = 1;
  let elapsed = 0, last = 0, frame = 0, seen = false, inView = true, suspended = false, paused = false, destroyed = false, lastSaved = 0;
  let snowFields = [], terrain = null, environment = {}, layoutKey = '', dirtySnow = false, restoredYear = null, restoredSnow = {};
  let reduced = !!options.reducedMotion; const motion = { get matches() { return reduced; } }; const postcard = false;
  const giftColors = [['#a45242', '#ddc18d'], ['#b58c4f', '#ede0bb'], ['#658075', '#dfcda0']];
  const random = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  function rect(x, y, w, h, color) {
    brush.fillStyle = color;
    brush.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }
  function polygon(points, color) {
    brush.fillStyle = color;
    brush.beginPath();
    points.forEach(([x, y], i) => i ? brush.lineTo(x, y) : brush.moveTo(x, y));
    brush.closePath();
    brush.fill();
  }
  function prepareTree() {
    brush = treeBrush;
    brush.clearRect(0, 0, 80, 104);
    brush.save();
    brush.translate(40, 96);
    rect(-4, -11, 8, 12, '#76523a');
    rect(-2, -11, 3, 12, '#a57b4f');
    const tiers = [[-77, 12, 21], [-64, 18, 24], [-48, 25, 27], [-29, 32, 27]];
    tiers.forEach(([y, spread, tall], i) => {
      polygon([[0, y - 10], [spread, y + tall - 9], [spread, y + tall - 6],
        [7, y + tall - 3], [-spread, y + tall - 6], [-spread, y + tall - 9]], '#244c40');
      polygon([[-3, y - 7], [spread - 4, y + tall - 9], [-spread + 3, y + tall - 8]], i % 2 ? '#3d6c51' : '#456e51');
      for (let fleck = 0; fleck < 34; fleck++) {
        const depth = random(fleck + i * 75 + 91);
        const x = (random(fleck + 38) * 2 - 1) * spread * depth;
        const fy = y - 6 + depth * (tall - 3);
        rect(x, fy, 2, 1, ['#507550', '#3c6247', '#284d3f'][fleck % 3]);
      }
    });
    const ornaments = [[-9,-57], [8,-51], [-14,-35], [15,-31], [-23,-15], [6,-13], [22,-9]];
    ornaments.forEach(([x, y], i) => {
      rect(x, y, 4, 4, i % 2 ? '#b76249' : '#cda863');
      rect(x, y, 1, 1, '#edd9a2');
    });
    [[0,-70], [-5,-43], [18,-22], [-19,-26], [3,-30], [-9,-14], [10,-49]].forEach(([x,y]) => {
      brush.shadowColor = '#f6d69d';
      brush.shadowBlur = 2;
      rect(x, y, 2, 2, '#ffe4aa');
      brush.shadowBlur = 0;
    });
    polygon([[0,-91],[2,-86],[7,-86],[3,-82],[4,-77],[0,-80],[-4,-77],[-3,-82],[-7,-86],[-2,-86]], '#e4bc6e');
    rect(-1, -86, 2, 3, '#fff0bd');
    brush.restore();
    brush = ctx;
  }
  // Bounded height fields retain actual impacts. Host adapters supply normalized
  // roof and branch coordinates; background art files remain untouched.
  function restoreSnow() {
    if (restoredYear === state.year) return;
    restoredYear = state.year;
    restoredSnow = {};
    try { restoredSnow = JSON.parse(localStorage.getItem(`home-christmas:${namespace}:snow-v1:${state.year}`)) || {}; } catch {}
    snowFields = []; layoutKey = '';
  }
  function saveSnow() {
    if (!dirtySnow || !state.active) return;
    const saved = Object.fromEntries(snowFields.map(field => [field.id, Array.from(field.depth)]));
    try { localStorage.setItem(`home-christmas:${namespace}:snow-v1:${state.year}`, JSON.stringify(saved)); dirtySnow = false; } catch {}
  }
  function buildSnowFields() {
    const previous = new Map(snowFields.map(field => [field.id, field.depth]));
    snowFields = [];
    function add(id, points, cap, kind, bins = 64) {
      const start = points[0][0], end = points.at(-1)[0];
      if (end <= 0 || start >= width || end <= start) return;
      const depth = previous.get(id) || Float32Array.from({ length: bins }, (_, i) => {
        const saved = restoredSnow[id]?.[i];
        return Number.isFinite(saved) ? Math.min(1, Math.max(0, saved)) :
          (motion.matches ? .4 : .06) * (.55 + random(i + id.length) * .8);
      });
      const base = Float32Array.from({ length: bins }, (_, i) => {
        const x = start + i / (bins - 1) * (end - start);
        let j = 1;
        while (j < points.length - 1 && x > points[j][0]) j++;
        const [ax, ay] = points[j - 1], [bx, by] = points[j];
        return ay + (by - ay) * (x - ax) / Math.max(.001, bx - ax);
      });
      snowFields.push({ id, start, end, cap, kind, base, depth });
    }
    const rows = environment.groundRows || [.70, .85, .98];
    for (let layer = 0; layer < 3; layer++) {
      const y = rows[layer] * height;
      const points = Array.from({ length: 49 }, (_, i) => [i / 48 * width,
        y + Math.sin(i * .49 + layer) * height * .013 + Math.cos(i * .94) * height * .006]);
      add(`lawn-${layer}`, points, height * .049, 'ground', 96);
    }
    for (const surface of environment.surfaces || []) {
      if (!Array.isArray(surface.points) || surface.points.length < 2) throw new TypeError('A snow surface needs at least two points.');
      const points = surface.points.map(([x,y]) => [x * width, y * height]);
      if (points.some(point => point.some(value => !Number.isFinite(value)))) throw new TypeError('Snow surface points must be finite.');
      add(surface.id, points, Math.min(.1, Math.max(0, surface.depth ?? .025)) * height, 'roof');
    }
    if (options.tree !== false) [[-77,12,21],[-64,18,24],[-48,25,27],[-29,32,27]].forEach(([y, spread, tall], i) => {
      add(`christmas-tree-${i}`, [[treeX - spread * pixel, treeY + (y + tall - 9) * pixel],
        [treeX, treeY + (y - 10) * pixel], [treeX + spread * pixel, treeY + (y + tall - 9) * pixel]],
        4.5 * pixel, 'christmas-tree', 40);
    });
    terrain = { horizon: environment.horizon ?? .58, occluders: environment.occluders || [] };
  }
  function deposit(field, at) {
    for (let i = Math.max(0, at - 3); i <= Math.min(field.depth.length - 1, at + 3); i++) {
      field.depth[i] = Math.min(1, field.depth[i] + .085 * (1 - Math.abs(i - at) / 4));
    }
    // Let a steep little heap settle sideways without losing its accumulated mass.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = Math.max(0, at - 5); i < Math.min(field.depth.length - 1, at + 5); i++) {
        const difference = field.depth[i] - field.depth[i + 1];
        if (Math.abs(difference) > .16) {
          const slide = (Math.abs(difference) - .16) / 2 * Math.sign(difference);
          field.depth[i] -= slide;
          field.depth[i + 1] += slide;
        }
      }
    }
    dirtySnow = true;
  }
  function catchSnow(x, previousY, y, layer) {
    let caught = null;
    for (const field of snowFields) {
      if (field.kind === 'ground' && field.id !== `lawn-${layer}`) continue;
      if (x < field.start || x > field.end) continue;
      const at = Math.min(field.depth.length - 1, Math.max(0,
        Math.round((x - field.start) / (field.end - field.start) * (field.depth.length - 1))));
      const top = field.base[at] - field.depth[at] * field.cap;
      if (previousY < top && y >= top && (!caught || top < caught.y)) caught = { field, at, x, y: top };
    }
    if (caught) deposit(caught.field, caught.at);
    return caught;
  }
  function snowPalette() {
    const theme = options.theme?.() || 'light';
    return theme === 'dark' ? ['#cbd5cf', '#91a59f', '#b0bfb7'] : ['#f2f0df', '#b8ccca', '#dce4da'];
  }
  function drawField(field, colors) {
    const step = (field.end - field.start) / (field.depth.length - 1);
    for (let i = 0; i < field.depth.length - 1; i++) {
      const depth = field.depth[i] * field.cap;
      if (depth < .7) continue;
      const x = field.start + i * step, top = field.base[i] - depth;
      rect(x, top, step + 1, depth + 1, colors[2]);
      rect(x, top, step + 1, Math.min(depth, Math.max(1, pixel)), colors[0]);
      if (depth > 4) rect(x, field.base[i] - 1, step + 1, 1, colors[1]);
    }
  }
  function drawGround(colors) {
    if (!terrain) return;
    brush = groundBrush;
    brush.clearRect(0, 0, width, height);
    brush.save();
    brush.beginPath();
    brush.rect(0, terrain.horizon * height, width, height);
    for (const bounds of terrain.occluders) brush.rect(bounds.x * width, bounds.y * height, bounds.width * width, bounds.height * height);
    brush.clip('evenodd');
    const lawn = snowFields.filter(field => field.kind === 'ground');
    const coverage = lawn.reduce((sum, field) => sum + field.depth.reduce((a,b) => a+b, 0) / field.depth.length, 0) / Math.max(1, lawn.length);
    const start = Math.max(0, terrain.horizon * height);
    for (let i = 0; i < 85; i++) {
      const x = random(i + 600) * width, y = start + random(i + 700) * (height - start);
      const rx = width * (.014 + random(i + 800) * .023) * (.25 + coverage * 2.2);
      const ry = height * (.008 + random(i + 900) * .016) * (.3 + coverage * 1.7);
      for (let row = -Math.ceil(ry); row <= ry; row += 3) {
        const reach = rx * Math.sqrt(Math.max(0, 1 - row * row / (ry * ry)));
        rect(x - reach, y + row, reach * 2, 3, colors[i % 4 === 0 ? 2 : 0]);
      }
    }
    // Each impact thickens a local bank. Avoid drawing the collision rows as
    // continuous white lines across the lawn.
    lawn.forEach((field, layer) => {
      for (let i = 0; i < 22; i++) {
        const x = (i + .2 + random(i + layer * 31) * .6) / 22 * width;
        const at = Math.min(field.depth.length - 1, Math.round(x / width * (field.depth.length - 1)));
        const depth = field.depth[at] * field.cap;
        if (depth < 2) continue;
        const radius = width / 28 * (.35 + field.depth[at] * 1.8);
        const base = field.base[at];
        for (let row = -Math.ceil(depth); row <= 1; row += 2) {
          const reach = radius * Math.sqrt(Math.max(0, 1 - row * row / (depth * depth)));
          if (reach > 0) rect(x - reach, base + row, reach * 2, 2, row >= 0 ? colors[1] : colors[0]);
        }
      }
    });
    brush.restore();
    brush = ctx;
  }
  function gift(x, y, size, slot, tag) {
    const [paper, ribbon] = giftColors[slot % 3];
    rect(x - size / 2, y - size, size, size, paper);
    rect(x - size / 2 - 1, y - size, size + 2, size * .2, ribbon);
    rect(x - size * .08, y - size, size * .16, size, ribbon);
    rect(x - size * .22, y - size - 3, size * .2, 3, ribbon);
    rect(x + 1, y - size - 3, size * .2, 3, ribbon);
    if (tag) {
      rect(x + size * .28, y - size * .75, 1, size * .4, '#a98b63');
      rect(x + size * .14, y - size * .47, size * .62, size * .68, '#efd9ae');
      rect(x + size * .24, y - size * .32, size * .38, 1, '#88664c');
      rect(x + size * .24, y - size * .16, size * .29, 1, '#88664c');
    }
  }
  function giftPosition(slot) {
    const x = treeX + (slot - 1) * 23 * pixel;
    const ground = treeY + (slot === 1 ? 8 : 0) * pixel;
    const progress = motion.matches || seen || postcard ? 1 : Math.min(1, Math.max(0, (elapsed - slot * 1700) / 6500));
    return { x: x + Math.sin(progress * Math.PI * 3 + slot) * (1 - progress) * 11,
      y: -24 + (ground + 24) * (1 - (1 - progress) ** 2) };
  }
  function draw() {
    if (!ctx || !state.active) return;
    ctx.clearRect(0, 0, width, height);
    const colors = snowPalette();
    if (options.snow !== false) drawGround(colors);
    if (options.snow !== false) snowFields.filter(field => field.kind === 'roof').forEach(field => drawField(field, colors));
    if (options.tree !== false) ctx.drawImage(treeSprite, treeX - 40 * pixel, treeY - 96 * pixel, 80 * pixel, 104 * pixel);
    if (options.tree !== false && options.snow !== false) snowFields.filter(field => field.kind === 'christmas-tree').forEach(field => drawField(field, colors));
    const previous = options.gifts === false ? [] : state.wishes.filter(w => !w.gift.startsWith(state.today)).slice(-8);
    previous.forEach((wish, i) => gift(treeX + ((i % 5) - 2) * 13 * pixel,
      treeY + (Math.floor(i / 5) * 7 + 7) * pixel, 10 * pixel, i, true));
    const positions = [];
    for (let slot = 0; options.gifts !== false && slot < 3; slot++) {
      const {x, y} = giftPosition(slot);
      const g = state.gifts.find(g => g.day === state.today && g.slot === slot) || state.gifts.slice(-3)[slot];
      gift(x, y, 13 * pixel, slot, state.wishes.some(w => w.gift === g?.id));
      positions.push({ slot, gift: g, x, y, size: 13 * pixel });
    }
    options.onFrame?.({ gifts: positions, tree: { x: treeX - 34 * pixel, y: treeY - 92 * pixel, width: 68 * pixel, height: 88 * pixel },
      tag: { left: Math.min(width - 102, treeX + 34 * pixel + 6), bottom: 1 } });
    const count = options.snow === false ? 0 : width < 500 ? 52 : 100;
    for (let i = 0; i < count; i++) {
      const x = (random(i + 8) * width + Math.sin(elapsed / 5500 + i) * 12 + width) % width;
      const flight = random(i + 51) * (height + 20) + elapsed * (.014 + random(i + 93) * .018);
      const cycle = Math.floor(flight / (height + 20));
      const y = flight % (height + 20) - 10;
      let flake = snowFlights[i];
      if (!flake || flake.cycle !== cycle) flake = snowFlights[i] = { cycle, y, landed: null };
      if (!flake.landed) {
        const caught = catchSnow(x, flake.y, y, i % 3);
        if (caught) flake.landed = { x, y: caught.y - 1, time: elapsed };
      }
      flake.y = y;
      const resting = flake.landed;
      const fade = resting ? Math.max(0, 1 - (elapsed - resting.time) / 700) : 1;
      ctx.globalAlpha = (.35 + random(i + 139) * .5) * fade;
      rect(resting?.x ?? x, resting?.y ?? y, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2, '#ede9d8');
    }
    ctx.globalAlpha = 1;
  }
  function layout() {
    if (destroyed) return;
    width = host.clientWidth; height = host.clientHeight;
    if (!width || !height) return;
    environment = { ...options, ...options.layout?.({ host, width, height }) };
    const key = JSON.stringify([width, height, environment.surfaces, environment.occluders, environment.groundRows, environment.treePosition]);
    if (key === layoutKey) { draw(); return; }
    layoutKey = key; snowFlights.length = 0;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    snow.width = Math.round(width * dpr); snow.height = Math.round(height * dpr);
    groundSnow.width = snow.width; groundSnow.height = snow.height;
    groundBrush.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = false;
    const place = { x: .23, foot: .87, height: .47, width: .31, ...environment.treePosition };
    pixel = Math.min(height * place.height / 96, width * place.width / 80, 2.45);
    treeX = width * place.x; treeY = height * place.foot;
    buildSnowFields(); draw();
  }
  function tick(time) {
    if (!last) last = time;
    if (time - last > 65) {
      elapsed += Math.min(time - last, 140);
      last = time;
      draw();
      if (elapsed - lastSaved > 8000) { saveSnow(); lastSaved = elapsed; }
    }
    if (options.snow === false && (options.gifts === false || seen || elapsed > 10500)) { frame = 0; host.dataset.christmasPlaying = 'false'; return; }
    frame = requestAnimationFrame(tick);
  }
  function reconcile() {
    const playing = !destroyed && state.active && !motion.matches && !document.hidden && inView && !suspended && !paused;
    if (playing && !frame && (options.snow !== false || options.gifts !== false && !seen && elapsed <= 10500)) { last = 0; frame = requestAnimationFrame(tick); }
    if (!playing && frame) { cancelAnimationFrame(frame); frame = 0; draw(); }
    host.dataset.christmasPlaying = String(playing && !!frame);
  }

  prepareTree();
  const resizeObserver = new ResizeObserver(layout); resizeObserver.observe(host);
  const loads = () => layout(); host.addEventListener('load', loads, true);
  return {
    canvases: [groundSnow, snow],
    setState(next) {
      if (destroyed) return;
      if (state.year !== next.year) saveSnow();
      if (state.today !== next.today) { elapsed = 0; seen = false; }
      state = next; restoreSnow();
      groundSnow.hidden = snow.hidden = !state.active;
      layout(); reconcile();
    },
    setVisible(value) { inView = value; reconcile(); },
    setReducedMotion(value) { reduced = value; draw(); reconcile(); },
    pause(value) { paused = value; reconcile(); },
    settleGifts() { seen = true; draw(); },
    resize: layout,
    save: saveSnow,
    destroy() {
      if (destroyed) return;
      saveSnow(); destroyed = true;
      if (frame) cancelAnimationFrame(frame);
      resizeObserver.disconnect(); host.removeEventListener('load', loads, true);
      groundSnow.remove(); snow.remove(); delete host.dataset.christmasPlaying;
    },
  };
}
