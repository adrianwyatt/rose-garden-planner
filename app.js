/* Garden planner: a to-scale yard layout tool. 1 ft = 24 board units. */
(() => {
  'use strict';

  const PX = 24;            // board units per foot
  const SNAP = 0.5;         // snap step in feet
  const M = { l: 34, t: 24, r: 14, b: 14 }; // ruler margins in board units
  const STORE_KEY = 'garden-planner-v1';
  const NS = 'http://www.w3.org/2000/svg';
  const BIG_TREES = new Set(['tree']);
  const PEOPLE_UNDERLAYS = new Set(['lounging-blanket', 'sunbathing-towel']);

  // Default outlines for curved shapes, in feet around (0, 0).
  const BED_POINTS = [[-5, 0], [-2.5, -3], [2.5, -2.5], [5, 0], [2.5, 2.5], [0, 1], [-2.5, 3]];
  const PATH_POINTS = [[-8, 2], [-3, 2], [3, -2], [8, -2]];
  const SURFACES = { gravel: 'Gravel', pavers: 'Pavers', stones: 'Stepping stones', bark: 'Bark mulch' };

  // Piece catalog. Footprints come from the Figma component library (w, h in feet).
  // kind: 'image' (Figma art), 'custom' (generated rectangle art), 'shape' (curved, point-based).
  const CATEGORIES = [
    {
      index: '', name: 'Structures & hardscape', desc: 'Patios, paths, fences, and buildings. Drag the round handles to resize or reshape.',
      pieces: [
        { id: 'patio', name: 'Patio', w: 12, h: 10, resize: 'both', layer: 0, kind: 'custom' },
        { id: 'curved-path', name: 'Curved path', w: 16, h: 7, layer: 0, kind: 'shape' },
        { id: 'fence', name: 'Fence', w: 8, h: 0.5, resize: 'length', layer: 2, kind: 'custom' },
        { id: 'building', name: 'Building', w: 12, h: 10, resize: 'both', layer: 1, kind: 'custom' },
      ],
    },
    {
      index: 'A', name: 'Trees & shrubs', desc: 'Canopies and borders',
      pieces: [
        { id: 'tree', name: 'Tree', w: 10, h: 10, resize: 'uniform', kind: 'image',
          styles: { shade: ['Shade tree', 'shade-tree'], ornamental: ['Ornamental tree', 'ornamental-tree'], small: ['Small tree', 'small-tree'] } },
        { id: 'bush', name: 'Bush', w: 4, h: 4, resize: 'uniform', kind: 'image',
          styles: { leafy: ['Leafy bush', 'leafy-bush'], flowering: ['Flowering bush', 'flowering-bush'], compact: ['Compact shrub', 'compact-shrub'] } },
      ],
    },
    {
      index: 'B', name: 'Beds & garden', desc: 'Planting, growing and utilities',
      pieces: [
        { id: 'curved-bed', name: 'Curved bed', w: 10, h: 6, layer: 1, kind: 'shape' },
        ['short-hedge', 'Short hedge', 4, 2], ['long-hedge', 'Long hedge', 8, 2],
        { id: 'flowerbed', name: 'Flowerbed', w: 6, h: 3, resize: 'both', kind: 'bed',
          styles: { flowers: ['Flowers'], mixed: ['Mixed flowers'] } },
        { id: 'growing-bed', name: 'Growing bed', w: 6, h: 3, resize: 'both', kind: 'bed',
          styles: { inground: ['In-ground'], raised: ['Raised'] } },
        { id: 'greenhouse', name: 'Greenhouse', w: 7.5, h: 6, resize: 'both', layer: 1, kind: 'custom' },
        ['round-planter', 'Round planter', 2, 2], ['flower-pot', 'Flower pot', 2.5, 2.5],
        ['square-planter', 'Square planter', 3, 3], ['compost-bin', 'Compost bin', 3, 3],
        ['wheelie-bin', 'Wheelie bin', 2, 2.5], { id: 'water-feature', name: 'Water feature', w: 6, h: 4, resize: 'both', kind: 'image' },
        ['wheelbarrow', 'Wheelbarrow', 5, 2.5],
      ],
    },
    {
      index: 'C', name: 'Outdoor furniture', desc: 'Dining, lounging and gathering',
      pieces: [
        ['parasol', 'Parasol', 9, 9], ['sunlounger', 'Sunlounger', 6.5, 2.5],
        ['six-seat-dining-set', 'Six-seat dining set', 9, 6], ['picnic-dining-set', 'Picnic dining set', 7, 5],
        ['modular-sofa', 'Modular sofa', 8, 3], ['modular-corner', 'Modular corner', 8, 6],
        ['modular-single-seat', 'Modular single seat', 3, 3], ['lounge-chair', 'Lounge chair', 3, 3],
        ['round-lounge-table', 'Round lounge table', 3.5, 3.5], ['lounge-coffee-table', 'Lounge coffee table', 4.5, 2.5],
        ['garden-bench', 'Garden bench', 5, 2], ['long-bench', 'Long bench', 6, 2],
        ['gas-bbq', 'Gas BBQ', 5, 2.5], ['kettle-bbq', 'Kettle BBQ', 2.5, 2.5],
        ['jacuzzi', 'Jacuzzi', 7.5, 7.5], ['hammock', 'Hammock', 10, 4],
      ],
    },
    {
      index: 'D', name: 'Vehicles & playground', desc: 'Parking, riding and play',
      pieces: [
        ['compact-car', 'Compact car', 15.5, 6], ['suv', 'SUV', 17.5, 7],
        ['scooter', 'Scooter', 6, 2.5], ['motorbike', 'Motorbike', 7.5, 3],
        ['bicycle', 'Bicycle', 6, 2], ['cargo-bicycle', 'Cargo bicycle', 7.5, 2.5],
        ['trampoline', 'Trampoline', 10, 10], ['swing-set', 'Swing set', 8, 6],
        ['slide', 'Slide', 7, 3], ['sandbox', 'Sandbox', 5, 5],
      ],
    },
    {
      index: 'E', name: 'Outdoor people', desc: 'Place figures on their own or layer them over furniture, the blanket, or the towel.',
      pieces: [
        ['standing-adult', 'Standing adult', 2, 1.75], ['walking-adult', 'Walking adult', 2, 3.25],
        ['walking-child', 'Walking child', 1.5, 2.5], ['running-adult', 'Running adult', 2.5, 3.75],
        ['kneeling-gardener', 'Kneeling gardener', 2.25, 3], ['seated-upright', 'Seated upright', 2, 2.75],
        ['sitting-cross-legged', 'Sitting cross-legged', 2.75, 2.75], ['lounging', 'Lounging', 6, 2],
        ['reclining-in-hammock', 'Reclining in hammock', 5.5, 2.5], ['sunbathing', 'Sunbathing', 6, 2.75],
        ['floating', 'Floating', 6, 3.5], ['lounging-blanket', 'Lounging blanket', 7, 5],
        ['sunbathing-towel', 'Sunbathing towel', 6.5, 3],
      ],
    },
  ];

  // Normalize tuples into piece definitions and build a lookup.
  // Stacking groups: ground surfaces < plantings and objects < fences < parasol < people < large trees.
  const DEFS = {};
  for (const cat of CATEGORIES) {
    cat.pieces = cat.pieces.map(p => {
      const def = Array.isArray(p) ? { id: p[0], name: p[1], w: p[2], h: p[3], kind: 'image' } : p;
      if (def.layer === undefined) {
        if (BIG_TREES.has(def.id)) def.layer = 5;
        else if (cat.index === 'E' && !PEOPLE_UNDERLAYS.has(def.id)) def.layer = 4;
        else if (def.id === 'parasol') def.layer = 3;
        else def.layer = 1;
      }
      def.bigTree = BIG_TREES.has(def.id);
      DEFS[def.id] = def;
      return def;
    });
  }
  const isShape = it => DEFS[it.type].kind === 'shape';

  /* ---------- Fill patterns (shared by the board and thumbnails) ---------- */
  const PATTERNS =
    '<pattern id="pv" width="48" height="48" patternUnits="userSpaceOnUse">' +
      '<rect width="48" height="48" fill="#ece2cf"/>' +
      '<path d="M0 .5H48M0 24.5H48M24.5 0V24M12.5 24V48M36.5 24V48" stroke="#c9b393" stroke-width="1.2" fill="none"/></pattern>' +
    '<pattern id="gravel" width="16" height="16" patternUnits="userSpaceOnUse">' +
      '<rect width="16" height="16" fill="#e6dfcf"/>' +
      '<circle cx="3" cy="4" r="1.4" fill="#b9ad94"/><circle cx="11" cy="2" r="1" fill="#c8bda6"/>' +
      '<circle cx="8" cy="10" r="1.5" fill="#a99c82"/><circle cx="14" cy="13" r="1.1" fill="#b9ad94"/>' +
      '<circle cx="2" cy="13" r="0.9" fill="#c8bda6"/></pattern>' +
    '<pattern id="bark" width="20" height="20" patternUnits="userSpaceOnUse">' +
      '<rect width="20" height="20" fill="#b8916b"/>' +
      '<path d="M2 4l5 2M11 3l4 3M4 12l4-2M13 13l5 1M7 17l3 2" stroke="#8a6446" stroke-width="1.6" stroke-linecap="round"/></pattern>' +
    '<pattern id="bedfill" width="36" height="36" patternUnits="userSpaceOnUse">' +
      '<rect width="36" height="36" fill="#eff0dc"/>' +
      '<g fill="#dee5cd" stroke="#5f755a" stroke-width=".9">' +
      '<path d="M9 4c3 2 3 7 0 9c-3-2-3-7 0-9z"/><path d="M27 22c3 2 3 7 0 9c-3-2-3-7 0-9z"/></g>' +
      '<path d="M9 6v6M27 24v6" stroke="#829476" stroke-width=".8"/></pattern>';

  /* ---------- Curve math (points in feet) ---------- */
  // Catmull-Rom spline through the points, as cubic Bezier segments.
  function segments(pts, closed) {
    const n = pts.length, out = [];
    const get = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      out.push([p1,
        [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
        [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6],
        p2]);
    }
    return out;
  }
  function pathD(pts, closed, scale = PX) {
    const s = p => `${(p[0] * scale).toFixed(1)} ${(p[1] * scale).toFixed(1)}`;
    const segs = segments(pts, closed);
    return `M${s(pts[0])}` + segs.map(([, c1, c2, p2]) => `C${s(c1)} ${s(c2)} ${s(p2)}`).join('') + (closed ? 'Z' : '');
  }
  function cubic(seg, t) {
    const [a, b, c, d] = seg, u = 1 - t;
    return [0, 1].map(k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]);
  }
  // Points along the curve, each tagged with the segment it belongs to.
  function sample(pts, closed, steps = 16) {
    const out = [];
    segments(pts, closed).forEach((seg, i) => {
      for (let k = 0; k < steps; k++) out.push({ p: cubic(seg, k / steps), seg: i });
    });
    if (!closed) out.push({ p: pts[pts.length - 1], seg: pts.length - 2 });
    return out;
  }
  function curveLength(pts, closed) {
    const s = sample(pts, closed).map(o => o.p);
    if (closed) s.push(s[0]);
    let L = 0;
    for (let i = 1; i < s.length; i++) L += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
    return L;
  }
  function curveArea(pts) {
    const s = sample(pts, true).map(o => o.p);
    let A = 0;
    for (let i = 0; i < s.length; i++) {
      const [x1, y1] = s[i], [x2, y2] = s[(i + 1) % s.length];
      A += x1 * y2 - x2 * y1;
    }
    return Math.abs(A) / 2;
  }
  function ptsBox(pts) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }

  /* ---------- Generated art ---------- */
  function shapeInner(type, pts, width, surface) {
    if (type === 'curved-bed') {
      return `<path d="${pathD(pts, true)}" fill="url(#bedfill)" stroke="#9a775d" stroke-width="3" stroke-linejoin="round"/>`;
    }
    const d = pathD(pts, false), W = width * PX;
    const common = `d="${d}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
    const hit = `<path ${common} stroke="transparent" stroke-width="${W}" pointer-events="stroke"/>`;
    if (surface === 'stones') {
      const r = W * 0.78, dash = `0 ${(W * 1.3).toFixed(1)}`;
      return hit +
        `<path ${common} stroke="#a8977a" stroke-width="${r + 3}" stroke-dasharray="${dash}" pointer-events="none"/>` +
        `<path ${common} stroke="#ddd4c1" stroke-width="${r}" stroke-dasharray="${dash}" pointer-events="none"/>`;
    }
    const fill = { gravel: 'url(#gravel)', pavers: 'url(#pv)', bark: 'url(#bark)' }[surface] || 'url(#gravel)';
    const edge = { gravel: '#a8977a', pavers: '#a88d68', bark: '#7d5c41' }[surface] || '#a8977a';
    return `<path ${common} stroke="${edge}" stroke-width="${W + 3}"/><path ${common} stroke="${fill}" stroke-width="${W}"/>`;
  }

  // A standalone SVG of a curved shape, for library thumbnails and the drag ghost.
  function shapeSvg(type) {
    const pts = type === 'curved-bed' ? BED_POINTS : PATH_POINTS;
    const width = 3, pad = type === 'curved-bed' ? 0.3 : width / 2 + 0.3;
    const b = ptsBox(pts);
    const x = (b.x0 - pad) * PX, y = (b.y0 - pad) * PX, w = (b.x1 - b.x0 + 2 * pad) * PX, h = (b.y1 - b.y0 + 2 * pad) * PX;
    return `<svg xmlns="${NS}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><defs>${PATTERNS}</defs>${shapeInner(type, pts, width, 'gravel')}</svg>`;
  }

  function customSvg(type, wFt, hFt) {
    const W = wFt * PX, H = hFt * PX;
    const open = `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
    if (type === 'patio') {
      return open + `<defs>${PATTERNS}</defs>` +
        `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="url(#pv)" stroke="#a88d68" stroke-width="2"/></svg>`;
    }
    if (type === 'greenhouse') {
      // One bay per 2.5 ft, matching the Figma greenhouse pieces.
      const n = Math.max(1, Math.round(wFt / 2.5)), bw = W / n;
      let bays = '';
      for (let i = 0; i < n; i++) {
        const x = i * bw;
        bays += `<rect x="${x + 4}" y="4" width="${bw - 8}" height="${H - 8}" rx="1" fill="none" stroke="#567977" stroke-width=".9"/>`;
        for (const yy of [H * 0.25, H * 0.75]) {
          const gx = x + bw * 0.4, gy = yy;
          bays += `<path d="M${gx} ${gy + 4}l${bw * 0.22} -${bw * 0.22}M${gx + bw * 0.15} ${gy + 4}l${bw * 0.1} -${bw * 0.1}" stroke="#567977" stroke-linecap="round"/>`;
        }
      }
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#c4deda" stroke="#567977" stroke-width="1.5"/>` +
        `<path d="M2 ${H / 2}H${W - 2}" stroke="#567977" stroke-width="1.4"/>${bays}</svg>`;
    }
    if (type === 'building') {
      // Hip roof seen from above: four roof faces meet at a ridge on the long side.
      const a = Math.min(W, H) / 2, p = pts => pts.map(q => q.join(',')).join(' ');
      const faces = W >= H
        ? [[[0, 0], [W, 0], [W - a, a], [a, a]], [[0, H], [W, H], [W - a, a], [a, a]], [[0, 0], [a, a], [0, H]], [[W, 0], [W - a, a], [W, H]]]
        : [[[0, 0], [0, H], [a, H - a], [a, a]], [[W, 0], [W, H], [W - a, H - a], [W - a, a]], [[0, 0], [a, a], [W, 0]], [[0, H], [a, H - a], [W, H]]];
      const fills = ['#ddd3c0', '#cbbfa7', '#d4c9b3', '#c4b79e'];
      return open + faces.map((f, i) => `<polygon points="${p(f)}" fill="${fills[i]}" stroke="#6b5e4b" stroke-width="1"/>`).join('') +
        `<rect x="1.25" y="1.25" width="${W - 2.5}" height="${H - 2.5}" fill="none" stroke="#5a4e3d" stroke-width="2.5"/></svg>`;
    }
    // Fence: a rail with posts every 6 ft and at both ends.
    let posts = '';
    const step = 6 * PX, post = 10;
    for (let x = 0; x < W - post; x += step) posts += `<rect x="${x + 1}" y="1" width="${post}" height="${post}" rx="1.5" fill="#8b6a48"/>`;
    posts += `<rect x="${W - post - 1}" y="1" width="${post}" height="${post}" rx="1.5" fill="#8b6a48"/>`;
    return open + `<rect x="1" y="${H / 2 - 2.5}" width="${W - 2}" height="5" fill="#d9bf97" stroke="#8b6a48" stroke-width="1"/>${posts}</svg>`;
  }
  const dataUri = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const styleOf = (def, style) => (def.styles && def.styles[style] ? style : def.styles && Object.keys(def.styles)[0]);
  function hrefFor(type, w, h, style) {
    const def = DEFS[type];
    if (def.kind === 'shape') return dataUri(shapeSvg(type));
    if (def.kind === 'custom') return dataUri(customSvg(type, w, h));
    if (def.kind === 'bed') return dataUri(bedSvg(styleOf(def, style), w, h));
    if (def.styles) return `pieces/${def.styles[styleOf(def, style)][1]}.svg`;
    return `pieces/${type}.svg`;
  }

  // A rectangular bed at any size: the Figma frame and soil, with plants repeated every foot.
  function bedSvg(style, wFt, hFt) {
    const art = window.BED_ART[style], W = wFt * PX, H = hFt * PX;
    return `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<defs><pattern id="t" width="48" height="48" patternUnits="userSpaceOnUse">${art.tile}</pattern>` +
      `<clipPath id="c"><rect x="5" y="5" width="${W - 10}" height="${H - 10}" rx="2"/></clipPath></defs>` +
      `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="${art.frame}" stroke="${art.edge}" stroke-width="1.5"/>` +
      `<rect x="5" y="5" width="${W - 10}" height="${H - 10}" rx="2" fill="${art.soil}" stroke="${art.edge}" stroke-width=".8"/>` +
      `<rect x="5" y="5" width="${W - 10}" height="${H - 10}" fill="url(#t)" clip-path="url(#c)"/></svg>`;
  }

  // Older plans used one piece per variety. Map them to the merged pieces.
  const RENAMED = {
    'shade-tree': ['tree', 'shade'], 'ornamental-tree': ['tree', 'ornamental'], 'small-tree': ['tree', 'small'],
    'leafy-bush': ['bush', 'leafy'], 'flowering-bush': ['bush', 'flowering'], 'compact-shrub': ['bush', 'compact'],
    'mixed-flowerbed': ['flowerbed', 'mixed'], 'raised-growing-bed': ['growing-bed', 'raised'],
    'greenhouse-bay': ['greenhouse'], '3-bay-greenhouse': ['greenhouse'],
  };
  function migrate(it) {
    if (!it || typeof it !== 'object') return it;
    const r = RENAMED[it.type];
    if (r) { it.type = r[0]; if (r[1]) it.style = r[1]; }
    const def = DEFS[it.type];
    if (def && def.styles) it.style = styleOf(def, it.style);
    return it;
  }

  /* ---------- State ---------- */
  const newPlan = () => ({ w: 44, h: 30, items: [] });
  let state = load() || { active: 'A', fadeTrees: false, plans: { A: newPlan(), B: newPlan() } };
  let selected = null;      // uid of the selected item
  let selectedPt = null;    // index of the selected point on a curved shape
  const undoStack = [], redoStack = [];
  const plan = () => state.plans[state.active];
  const find = uid => plan().items.find(i => i.uid === uid);
  const uid = () => Math.random().toString(36).slice(2, 10);

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (!(s && s.plans && s.plans.A && s.plans.B)) return null;
      // Drop pieces that no longer exist in the catalog.
      for (const k of ['A', 'B']) s.plans[k].items = s.plans[k].items.map(migrate).filter(i => i && DEFS[i.type]);
      return s;
    } catch { return null; }
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ } }

  // Call before a change. The snapshot holds only the plans, not the view.
  function checkpoint(snapshot) {
    undoStack.push(snapshot || JSON.stringify(state.plans));
    if (undoStack.length > 100) undoStack.shift();
    redoStack.length = 0;
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(state.plans));
    state.plans = JSON.parse(undoStack.pop());
    afterHistory();
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(state.plans));
    state.plans = JSON.parse(redoStack.pop());
    afterHistory();
  }
  function afterHistory() {
    if (selected && !find(selected)) selected = null;
    selectedPt = null;
    save(); renderAll();
  }

  /* ---------- Geometry ---------- */
  const snap = v => Math.round(v / SNAP) * SNAP;
  const fmt = v => `${+v.toFixed(2)}′`;
  const bbox = it => (it.rot % 180 === 0 ? [it.w, it.h] : [it.h, it.w]);

  // The center of an item, in feet.
  function center(it) {
    if (!isShape(it)) return [it.cx, it.cy];
    const b = ptsBox(it.pts);
    return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  }

  // Shift a curved shape by (dx, dy), kept on the board.
  function shiftShape(it, dx, dy, from = it.pts) {
    const p = plan(), b = ptsBox(from);
    dx = Math.min(Math.max(dx, -b.x0), Math.max(p.w - b.x1, -b.x0));
    dy = Math.min(Math.max(dy, -b.y0), Math.max(p.h - b.y1, -b.y0));
    it.pts = from.map(([x, y]) => [x + dx, y + dy]);
  }

  // Move an item so its center is near (cx, cy), snapped to the grid and kept on the board.
  function place(it, cx, cy) {
    if (isShape(it)) {
      const [bx, by] = center(it);
      shiftShape(it, snap(cx - bx), snap(cy - by));
      return;
    }
    const p = plan(), [bw, bh] = bbox(it);
    let left = snap(cx - bw / 2), top = snap(cy - bh / 2);
    left = Math.min(Math.max(left, 0), Math.max(p.w - bw, 0));
    top = Math.min(Math.max(top, 0), Math.max(p.h - bh, 0));
    it.cx = left + bw / 2;
    it.cy = top + bh / 2;
  }

  // Rotation helpers for multiples of 90 degrees.
  function rotFns(deg) {
    const r = deg * Math.PI / 180, c = Math.round(Math.cos(r)), s = Math.round(Math.sin(r));
    return { fwd: (x, y) => [c * x - s * y, s * x + c * y], inv: (x, y) => [c * x + s * y, -s * x + c * y] };
  }

  // Resize from the item's local top-left corner toward the pointer (feet).
  function resizeTo(it, px, py) {
    const def = DEFS[it.type], { fwd, inv } = rotFns(it.rot);
    const [ox, oy] = fwd(-it.w / 2, -it.h / 2);
    const x0 = it.cx + ox, y0 = it.cy + oy;
    let [lw, lh] = inv(px - x0, py - y0);
    lw = Math.min(Math.max(snap(lw), 1), 200);
    lh = def.resize === 'both' ? Math.min(Math.max(snap(lh), 1), 200) : it.h;
    if (def.resize === 'uniform') lw = lh = Math.min(Math.max(snap(Math.max(lw, inv(px - x0, py - y0)[1])), 1), 200);
    it.w = lw; it.h = lh;
    const [hx, hy] = fwd(lw / 2, lh / 2);
    it.cx = x0 + hx; it.cy = y0 + hy;
  }

  const clampPt = (x, y) => [Math.min(Math.max(snap(x), 0), plan().w), Math.min(Math.max(snap(y), 0), plan().h)];

  /* ---------- DOM helpers ---------- */
  const $ = sel => document.querySelector(sel);
  function el(tag, attrs = {}, parent) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  }
  const board = $('#board');

  /* ---------- Library ---------- */
  function renderLibrary() {
    const q = $('#search').value.trim().toLowerCase();
    const host = $('#categories');
    host.textContent = '';
    for (const cat of CATEGORIES) {
      const pieces = cat.pieces.filter(p => !q || p.name.toLowerCase().includes(q));
      if (!pieces.length) continue;
      const det = document.createElement('details');
      det.open = true;
      det.innerHTML = `<summary><span class="cat-index">${cat.index}</span><span class="cat-name">${cat.name}</span></summary><p class="cat-desc">${cat.desc}</p>`;
      const grid = document.createElement('div');
      grid.className = 'cards';
      for (const p of pieces) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'card';
        b.dataset.type = p.id;
        let size = `${fmt(p.w)} × ${fmt(p.h)}${p.resize ? ', resizable' : ''}`;
        if (p.kind === 'shape') size = 'Reshape with points';
        b.setAttribute('aria-label', `Add ${p.name}`);
        const tw = p.id === 'fence' ? 8 : (p.kind === 'custom' || p.kind === 'bed' ? Math.min(p.w, 8) : p.w);
        const th = p.id === 'fence' ? 0.5 : (p.kind === 'custom' || p.kind === 'bed' ? Math.min(p.h, 6) : p.h);
        if (p.styles) size = `${Object.keys(p.styles).length} styles, resizable`;
        b.innerHTML = `<span class="thumb"><img alt="" draggable="false" src="${hrefFor(p.id, tw, th)}"></span>` +
          `<span class="name">${p.name}</span><span class="size">${size}</span>`;
        grid.appendChild(b);
      }
      det.appendChild(grid);
      host.appendChild(det);
    }
  }

  /* ---------- Board ---------- */
  function boardSize() {
    const p = plan();
    return [M.l + p.w * PX + M.r, M.t + p.h * PX + M.b];
  }

  function renderBoard() {
    const p = plan(), W = p.w * PX, H = p.h * PX, [vw, vh] = boardSize();
    board.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    board.textContent = '';
    document.body.classList.toggle('fade-trees', state.fadeTrees);

    const defs = el('defs', {}, board);
    defs.innerHTML = PATTERNS;
    const minor = el('pattern', { id: 'g1', width: PX, height: PX, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: `M${PX} 0V${PX}M0 ${PX}H${PX}`, stroke: '#d6dccd', 'stroke-width': 1, fill: 'none' }, minor);
    const major = el('pattern', { id: 'g5', width: PX * 5, height: PX * 5, patternUnits: 'userSpaceOnUse' }, defs);
    el('rect', { width: PX * 5, height: PX * 5, fill: 'url(#g1)' }, major);
    el('path', { d: `M${PX * 5} 0V${PX * 5}M0 ${PX * 5}H${PX * 5}`, stroke: '#9baf96', 'stroke-width': 1.3, fill: 'none' }, major);

    // Rulers every 5 ft.
    const rulers = el('g', { 'font-family': 'Inter, sans-serif', 'font-size': 11, fill: '#536857' }, board);
    for (let x = 0; x <= p.w; x += 5) {
      const t = el('text', { x: M.l + x * PX, y: M.t - 8, 'text-anchor': 'middle' }, rulers);
      t.textContent = `${x}′`;
    }
    for (let y = 0; y <= p.h; y += 5) {
      const t = el('text', { x: M.l - 6, y: M.t + y * PX + 4, 'text-anchor': 'end' }, rulers);
      t.textContent = `${y}′`;
    }

    const plotEl = el('g', { id: 'plot', transform: `translate(${M.l} ${M.t})` }, board);
    el('rect', { width: W, height: H, fill: '#f3f4e9' }, plotEl);
    el('rect', { width: W, height: H, fill: 'url(#g5)' }, plotEl);
    el('rect', { x: .8, y: .8, width: W - 1.6, height: H - 1.6, fill: 'none', stroke: '#687f6a', 'stroke-width': 1.6 }, plotEl);

    if (!p.items.length) {
      const t = el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'empty-hint' }, plotEl);
      t.textContent = 'Drag pieces here to start your plan';
    }

    const layer = el('g', { id: 'pieces' }, plotEl);
    const order = p.items.map((it, i) => [it, i])
      .sort((a, b) => (DEFS[a[0].type].layer - DEFS[b[0].type].layer) || (a[1] - b[1]));
    for (const [it] of order) layer.appendChild(pieceEl(it));

    el('g', { id: 'labels' }, plotEl);
    el('g', { id: 'selection' }, plotEl);
    renderLabels();
    renderSelection();
  }

  const transformFor = it => `translate(${it.cx * PX} ${it.cy * PX}) rotate(${it.rot}) translate(${-it.w * PX / 2} ${-it.h * PX / 2})`;

  function pieceEl(it) {
    const def = DEFS[it.type];
    const g = el('g', { class: 'piece' + (def.bigTree ? ' big-tree' : ''), 'data-uid': it.uid });
    if (isShape(it)) {
      g.innerHTML = shapeInner(it.type, it.pts, it.width, it.surface);
    } else {
      g.setAttribute('transform', transformFor(it));
      el('image', { href: hrefFor(it.type, it.w, it.h, it.style), width: it.w * PX, height: it.h * PX, preserveAspectRatio: 'none' }, g);
      el('rect', { width: it.w * PX, height: it.h * PX, fill: 'transparent' }, g);
    }
    const title = el('title', {}, g);
    title.textContent = it.label ? `${def.name}: ${it.label}` : def.name;
    return g;
  }

  // Update one piece in place (used while it moves, for smooth drags).
  function updatePiece(it, artChanged) {
    const g = board.querySelector(`[data-uid="${it.uid}"]`);
    if (!g) return renderBoard();
    if (isShape(it)) {
      const title = g.querySelector('title');
      g.innerHTML = shapeInner(it.type, it.pts, it.width, it.surface);
      if (title) g.appendChild(title);
    } else {
      g.setAttribute('transform', transformFor(it));
      if (artChanged) {
        const [img, hit] = g.children;
        img.setAttribute('href', hrefFor(it.type, it.w, it.h, it.style));
        for (const n of [img, hit]) { n.setAttribute('width', it.w * PX); n.setAttribute('height', it.h * PX); }
      }
    }
    renderLabels();
    renderSelection();
  }

  function renderLabels() {
    const host = board.querySelector('#labels');
    if (!host) return;
    host.textContent = '';
    for (const it of plan().items) {
      if (!it.label) continue;
      const [cx, cy] = center(it);
      const t = el('text', { x: cx * PX, y: cy * PX + 4, 'text-anchor': 'middle', class: 'piece-label' }, host);
      t.textContent = it.label;
    }
  }

  function renderSelection() {
    const host = board.querySelector('#selection');
    if (!host) return;
    host.textContent = '';
    const it = selected && find(selected);
    if (!it) return;
    if (isShape(it)) {
      const closed = it.type === 'curved-bed';
      el('path', { d: `M${it.pts.map(p => `${p[0] * PX} ${p[1] * PX}`).join('L')}${closed ? 'Z' : ''}`, class: 'sel-poly' }, host);
      it.pts.forEach((p, i) => {
        el('circle', { cx: p[0] * PX, cy: p[1] * PX, r: 7, class: 'handle pt' + (i === selectedPt ? ' active' : ''), 'data-pt': i }, host);
      });
      return;
    }
    const g = el('g', { transform: transformFor(it) }, host);
    const W = it.w * PX, H = it.h * PX;
    el('rect', { x: -3, y: -3, width: W + 6, height: H + 6, rx: 4, class: 'sel-box' }, g);
    const def = DEFS[it.type];
    if (def.resize === 'both' || def.resize === 'uniform') el('circle', { cx: W, cy: H, r: 7, class: 'handle', 'data-handle': '1' }, g);
    if (def.resize === 'length') el('circle', { cx: W, cy: H / 2, r: 7, class: 'handle ew', 'data-handle': '1' }, g);
  }

  /* ---------- Inspector ---------- */
  function renderInspector() {
    const box = $('#inspector');
    const it = selected && find(selected);
    if (!it) {
      box.innerHTML = '<h3>No piece selected</h3><p class="muted">Select a piece on the board to rotate, resize, label, or remove it.</p>';
      return;
    }
    const def = DEFS[it.type];
    let body = isShape(it) ? '' : `<p class="muted">${fmt(it.w)} × ${fmt(it.h)}</p>`;
    if (it.type === 'curved-bed') {
      body = `<p class="muted">Area: ${Math.round(curveArea(it.pts))} sq ft<br>Edge: ${Math.round(curveLength(it.pts, true))} ft</p>`;
    } else if (it.type === 'curved-path') {
      const L = curveLength(it.pts, false);
      body = `<p class="muted">Length: ${Math.round(L)} ft<br>Area: ${Math.round(L * it.width)} sq ft</p>` +
        `<label class="field">Width (ft)<input id="in-pw" type="number" min="1" max="20" step="0.5" value="${it.width}"></label>` +
        '<label class="field">Surface<select id="in-surface">' +
        Object.entries(SURFACES).map(([k, v]) => `<option value="${k}"${k === it.surface ? ' selected' : ''}>${v}</option>`).join('') +
        '</select></label>';
    } else if (def.resize === 'uniform') {
      body = `<label class="field">Spread (ft)<input id="in-w" type="number" min="1" max="200" step="0.5" value="${it.w}"></label>`;
    } else if (def.resize) {
      body = '<div class="pair">' +
        `<label class="field">${def.resize === 'length' ? 'Length' : 'Width'} (ft)<input id="in-w" type="number" min="1" max="200" step="0.5" value="${it.w}"></label>` +
        (def.resize === 'both' ? `<label class="field">Length (ft)<input id="in-h" type="number" min="1" max="200" step="0.5" value="${it.h}"></label>` : '') +
        '</div>';
    }
    if (def.styles) {
      body = '<label class="field">Style<select id="in-style">' +
        Object.entries(def.styles).map(([k, v]) => `<option value="${k}"${k === it.style ? ' selected' : ''}>${v[0]}</option>`).join('') +
        '</select></label>' + body;
    }
    const tip = isShape(it)
      ? '<p class="tip">Drag a point to reshape. Click the edge to add a point. Select a point and press Delete to remove it.</p>'
      : '';
    box.innerHTML = `<h3>${def.name}</h3>${body}` +
      `<label class="field">Label<input id="in-label" type="text" maxlength="40" placeholder="${it.type === 'building' ? 'For example: Garage' : 'For example: Tomatoes'}"></label>` +
      '<div class="actions">' +
      '<button id="act-rotate">Rotate 90°</button><button id="act-dup">Duplicate</button>' +
      '<button id="act-front">Bring forward</button><button id="act-back">Send back</button>' +
      '<button id="act-delete" class="danger">Delete</button></div>' + tip;
    $('#in-label').value = it.label || '';

    $('#in-label').addEventListener('change', e => edit(i => { i.label = e.target.value.trim(); }));
    for (const id of ['in-w', 'in-h']) {
      const input = $('#' + id);
      if (!input) continue;
      input.addEventListener('change', () => {
        const v = Math.min(Math.max(snap(+input.value || 1), 1), 200);
        edit(i => {
          if (id === 'in-w') i.w = v; else i.h = v;
          if (DEFS[i.type].resize === 'uniform') i.h = i.w;
          place(i, i.cx, i.cy);
        });
      });
    }
    $('#in-pw')?.addEventListener('change', e => {
      const v = Math.min(Math.max(snap(+e.target.value || 1), 1), 20);
      edit(i => { i.width = v; });
    });
    $('#in-style')?.addEventListener('change', e => edit(i => { i.style = e.target.value; }));
    $('#in-surface')?.addEventListener('change', e => edit(i => { i.surface = e.target.value; }));
    $('#act-rotate').onclick = () => rotateSelected();
    $('#act-dup').onclick = () => duplicateSelected();
    $('#act-front').onclick = () => reorder(1);
    $('#act-back').onclick = () => reorder(-1);
    $('#act-delete').onclick = () => deleteSelected();
  }

  /* ---------- Edits ---------- */
  function edit(fn) {
    const it = selected && find(selected);
    if (!it) return;
    checkpoint();
    fn(it);
    save(); renderAll();
  }
  function select(id) {
    if (selected !== id) selectedPt = null;
    selected = id;
  }
  const rotateSelected = () => edit(it => {
    if (isShape(it)) {
      const [cx, cy] = center(it);
      it.pts = it.pts.map(([x, y]) => [snap(cx - (y - cy)), snap(cy + (x - cx))]);
      place(it, cx, cy);
      return;
    }
    it.rot = (it.rot + 90) % 360;
    place(it, it.cx, it.cy);
  });
  function duplicateSelected() {
    const it = selected && find(selected);
    if (!it) return;
    checkpoint();
    const copy = JSON.parse(JSON.stringify(it));
    copy.uid = uid();
    const [cx, cy] = center(it);
    place(copy, cx + 1, cy + 1);
    plan().items.push(copy);
    select(copy.uid);
    save(); renderAll();
  }
  function deleteSelected() {
    const it = selected && find(selected);
    if (!it) return;
    checkpoint();
    plan().items = plan().items.filter(i => i !== it);
    select(null);
    save(); renderAll();
  }
  function deletePoint() {
    const it = selected && find(selected);
    const min = it && it.type === 'curved-bed' ? 3 : 2;
    if (!it || selectedPt === null || it.pts.length <= min) return false;
    checkpoint();
    it.pts.splice(selectedPt, 1);
    selectedPt = null;
    save(); renderAll();
    return true;
  }
  // Move an item one step in the stacking order (within its layer group).
  function reorder(dir) {
    const items = plan().items, i = items.findIndex(x => x.uid === selected);
    if (i < 0) return;
    const j = dir > 0 ? items.length - 1 : 0;
    if (i === j) return;
    checkpoint();
    const [it] = items.splice(i, 1);
    if (dir > 0) items.push(it); else items.unshift(it);
    save(); renderAll();
  }
  function addPiece(type, cx, cy) {
    const def = DEFS[type];
    checkpoint();
    let it;
    if (def.kind === 'shape') {
      const pts = type === 'curved-bed' ? BED_POINTS : PATH_POINTS;
      it = { uid: uid(), type, pts: pts.map(p => [...p]), label: '' };
      if (type === 'curved-path') { it.width = 3; it.surface = 'gravel'; }
    } else {
      it = { uid: uid(), type, cx: 0, cy: 0, w: def.w, h: def.h, rot: 0, label: '' };
      if (def.styles) it.style = styleOf(def);
    }
    place(it, cx, cy);
    plan().items.push(it);
    select(it.uid);
    save(); renderAll();
  }
  // Insert a point where the user clicked on the edge of a selected curved shape.
  function tryInsertPoint(it, f) {
    const closed = it.type === 'curved-bed';
    let best = null;
    for (const s of sample(it.pts, closed, 24)) {
      const d = Math.hypot(s.p[0] - f.x, s.p[1] - f.y);
      if (!best || d < best.d) best = { ...s, d };
    }
    const reach = closed ? 1 : it.width / 2 + 0.5;
    if (!best || best.d > reach) return false;
    const np = clampPt(best.p[0], best.p[1]);
    if (it.pts.some(p => p[0] === np[0] && p[1] === np[1])) return false;
    checkpoint();
    it.pts.splice(best.seg + 1, 0, np);
    selectedPt = best.seg + 1;
    save(); renderAll();
    return true;
  }

  /* ---------- Pointer handling ---------- */
  function toFeet(e) {
    const pt = board.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(board.getScreenCTM().inverse());
    return { x: (p.x - M.l) / PX, y: (p.y - M.t) / PX };
  }
  const screenPxPerFoot = () => board.getScreenCTM().a * PX;

  let drag = null;

  board.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const ptHandle = e.target.closest('[data-pt]');
    const handle = e.target.closest('[data-handle]');
    const g = e.target.closest('.piece');
    const before = JSON.stringify(state.plans);
    if (ptHandle && selected) {
      selectedPt = +ptHandle.dataset.pt;
      drag = { mode: 'point', it: find(selected), i: selectedPt, before, moved: false };
      renderSelection();
    } else if (handle && selected) {
      drag = { mode: 'resize', it: find(selected), before, moved: false };
    } else if (g) {
      const it = find(g.dataset.uid);
      const wasSelected = selected === it.uid;
      select(it.uid);
      selectedPt = null;
      const f = toFeet(e);
      drag = isShape(it)
        ? { mode: 'shape', it, start: f, from: it.pts.map(p => [...p]), before, moved: false, wasSelected }
        : { mode: 'move', it, dx: f.x - it.cx, dy: f.y - it.cy, before, moved: false };
      g.classList.add('dragging');
      renderSelection(); renderInspector();
    } else {
      select(null);
      renderSelection(); renderInspector();
      return;
    }
    board.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  board.addEventListener('pointermove', e => {
    if (!drag) return;
    const f = toFeet(e), it = drag.it;
    if (drag.mode === 'move') {
      const ox = it.cx, oy = it.cy;
      place(it, f.x - drag.dx, f.y - drag.dy);
      if (ox !== it.cx || oy !== it.cy) { drag.moved = true; updatePiece(it); }
    } else if (drag.mode === 'resize') {
      const ow = it.w, oh = it.h;
      resizeTo(it, f.x, f.y);
      if (ow !== it.w || oh !== it.h) { drag.moved = true; updatePiece(it, true); }
    } else if (drag.mode === 'shape') {
      const dx = snap(f.x - drag.start.x), dy = snap(f.y - drag.start.y);
      if (!dx && !dy && !drag.moved) return;
      shiftShape(it, dx, dy, drag.from);
      drag.moved = true;
      updatePiece(it);
    } else if (drag.mode === 'point') {
      const np = clampPt(f.x, f.y), old = it.pts[drag.i];
      if (np[0] !== old[0] || np[1] !== old[1]) { it.pts[drag.i] = np; drag.moved = true; updatePiece(it); }
    }
  });

  function endDrag(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    board.querySelectorAll('.dragging').forEach(n => n.classList.remove('dragging'));
    if (d.moved) { checkpoint(d.before); save(); }
    else if (d.mode === 'shape' && d.wasSelected && e && e.type === 'pointerup') {
      if (tryInsertPoint(d.it, toFeet(e))) return;
    }
    if (d.mode === 'resize') renderBoard();
    renderInspector(); renderToolbar();
  }
  board.addEventListener('pointerup', endDrag);
  board.addEventListener('pointercancel', endDrag);

  // Drag from the library onto the board. A click without movement adds to the middle.
  let libDrag = null;
  $('#categories').addEventListener('pointerdown', e => {
    const card = e.target.closest('.card');
    if (!card || e.button !== 0) return;
    libDrag = { type: card.dataset.type, x: e.clientX, y: e.clientY, ghost: null };
    e.preventDefault();
  });
  window.addEventListener('pointermove', e => {
    if (!libDrag) return;
    if (!libDrag.ghost && Math.hypot(e.clientX - libDrag.x, e.clientY - libDrag.y) > 5) {
      const def = DEFS[libDrag.type], s = screenPxPerFoot();
      let w = def.w, h = def.h;
      if (def.kind === 'shape') {
        const b = ptsBox(def.id === 'curved-bed' ? BED_POINTS : PATH_POINTS), pad = def.id === 'curved-bed' ? 0.3 : 1.8;
        w = b.x1 - b.x0 + 2 * pad; h = b.y1 - b.y0 + 2 * pad;
      }
      const img = document.createElement('img');
      img.className = 'ghost';
      img.src = hrefFor(def.id, def.w, def.h);
      img.style.width = `${w * s}px`;
      img.style.height = `${h * s}px`;
      document.body.appendChild(img);
      libDrag.ghost = img;
      libDrag.half = [w * s / 2, h * s / 2];
    }
    if (libDrag.ghost) {
      libDrag.ghost.style.transform = `translate(${e.clientX - libDrag.half[0]}px, ${e.clientY - libDrag.half[1]}px)`;
    }
  });
  window.addEventListener('pointerup', e => {
    if (!libDrag) return;
    const { type, ghost } = libDrag;
    libDrag = null;
    if (ghost) {
      ghost.remove();
      const r = board.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        const f = toFeet(e);
        addPiece(type, f.x, f.y);
      }
    } else {
      addPiece(type, plan().w / 2, plan().h / 2);
    }
  });
  // Keyboard users: Enter or Space on a card adds it to the middle.
  $('#categories').addEventListener('keydown', e => {
    const card = e.target.closest('.card');
    if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); addPiece(card.dataset.type, plan().w / 2, plan().h / 2); }
  });

  /* ---------- Keyboard ---------- */
  document.addEventListener('keydown', e => {
    if (e.target.matches && e.target.matches('input, textarea, select')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    const it = selected && find(selected);
    if (!it) return;
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (selectedPt !== null) deletePoint(); else deleteSelected();
      return;
    }
    if (e.key === 'Escape') {
      if (selectedPt !== null) selectedPt = null; else select(null);
      renderSelection(); renderInspector();
      return;
    }
    if (!mod && e.key.toLowerCase() === 'r') { rotateSelected(); return; }
    const step = e.shiftKey ? 5 : SNAP;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      const [mx, my] = moves[e.key];
      edit(i => {
        if (isShape(i) && selectedPt !== null) i.pts[selectedPt] = clampPt(i.pts[selectedPt][0] + mx, i.pts[selectedPt][1] + my);
        else { const [cx, cy] = center(i); place(i, cx + mx, cy + my); }
      });
    }
  });

  /* ---------- Toolbar ---------- */
  function renderToolbar() {
    document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.plan === state.active)));
    const other = state.active === 'A' ? 'B' : 'A';
    $('#copy').textContent = `Copy to Plan ${other}`;
    $('#trees').setAttribute('aria-pressed', String(state.fadeTrees));
    $('#trees').textContent = state.fadeTrees ? 'Show trees' : 'Fade trees';
    $('#undo').disabled = !undoStack.length;
    $('#redo').disabled = !redoStack.length;
    const p = plan();
    $('#board-title').innerHTML = `<span class="letter">${state.active}</span>Plan ${state.active}`;
    $('#dims-text').textContent = `${p.w}′ × ${p.h}′  /  ${(p.w * p.h).toLocaleString()} SQ FT`;
  }

  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    state.active = t.dataset.plan;
    select(null);
    save(); renderAll();
  }));
  $('#undo').onclick = undo;
  $('#redo').onclick = redo;
  $('#trees').onclick = () => {
    state.fadeTrees = !state.fadeTrees;
    if (state.fadeTrees && selected && DEFS[find(selected)?.type]?.bigTree) select(null);
    save(); renderAll();
  };
  $('#copy').onclick = () => {
    const other = state.active === 'A' ? 'B' : 'A';
    if (state.plans[other].items.length && !confirm(`Replace Plan ${other} with a copy of Plan ${state.active}? You can undo this.`)) return;
    checkpoint();
    state.plans[other] = JSON.parse(JSON.stringify(plan()));
    state.active = other;
    select(null);
    save(); renderAll();
  };
  $('#clear').onclick = () => {
    if (!plan().items.length) return;
    if (!confirm(`Remove every piece from Plan ${state.active}? You can undo this.`)) return;
    checkpoint();
    plan().items = [];
    select(null);
    save(); renderAll();
  };

  // Board size
  $('#edit-size').onclick = () => {
    $('#size-w').value = plan().w;
    $('#size-h').value = plan().h;
    $('#size-form').hidden = false;
    $('#edit-size').hidden = true;
    $('#size-w').focus();
  };
  const closeSize = () => { $('#size-form').hidden = true; $('#edit-size').hidden = false; };
  $('#size-cancel').onclick = closeSize;
  $('#size-form').addEventListener('submit', e => {
    e.preventDefault();
    const w = Math.round(+$('#size-w').value), h = Math.round(+$('#size-h').value);
    if (!(w >= 5 && w <= 200 && h >= 5 && h <= 200)) return;
    checkpoint();
    plan().w = w; plan().h = h;
    for (const it of plan().items) { const [cx, cy] = center(it); place(it, cx, cy); }
    closeSize();
    save(); renderAll();
  });

  // Export PNG: inline the piece art so the image is self-contained.
  const svgCache = {};
  $('#png').onclick = async () => {
    const clone = board.cloneNode(true);
    clone.querySelector('#selection')?.remove();
    clone.querySelector('.empty-hint')?.remove();
    if (state.fadeTrees) clone.querySelectorAll('.big-tree').forEach(n => n.setAttribute('opacity', '0.22'));
    for (const img of clone.querySelectorAll('image')) {
      const href = img.getAttribute('href');
      if (href.startsWith('data:')) continue;
      if (!svgCache[href]) svgCache[href] = await (await fetch(href)).text();
      img.setAttribute('href', dataUri(svgCache[href]));
    }
    clone.querySelectorAll('.piece-label').forEach(t => {
      t.setAttribute('style', 'font: 600 13px Inter, sans-serif; fill: #243c32; paint-order: stroke; stroke: #faf7ee; stroke-width: 4px');
    });
    const [vw, vh] = boardSize(), scale = 2;
    clone.setAttribute('width', vw * scale);
    clone.setAttribute('height', vh * scale);
    const img = new Image();
    img.src = dataUri(new XMLSerializer().serializeToString(clone));
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = vw * scale; canvas.height = vh * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#faf7ee';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    canvas.toBlob(blob => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `garden-plan-${state.active.toLowerCase()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  };

  // Print at true scale: 1 ft = 1/4 inch.
  window.addEventListener('beforeprint', () => {
    const [vw, vh] = boardSize();
    board.style.width = `${vw / PX / 4}in`;
    board.style.height = `${vh / PX / 4}in`;
  });
  window.addEventListener('afterprint', () => { board.style.width = ''; board.style.height = ''; });
  $('#print').onclick = () => {
    const [vw, vh] = boardSize();
    alert(`At ¼″ = 1′, this plan prints ${(vw / PX / 4).toFixed(1)} × ${(vh / PX / 4).toFixed(1)} in. In the print dialog, set the scale to 100%. Use larger paper if the plan does not fit.`);
    window.print();
  };

  /* ---------- Share links ---------- */
  // The plan travels in the URL fragment (after #), which browsers never send to the server.
  const toB64Url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const fromB64Url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  async function encodePlan(p) {
    const json = JSON.stringify({ v: 1, w: p.w, h: p.h, items: p.items.map(({ uid: _u, ...rest }) => rest) });
    return toB64Url(await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw')));
  }
  async function decodePlan(s) {
    const json = new TextDecoder().decode(await pipe(fromB64Url(s), new DecompressionStream('deflate-raw')));
    const d = JSON.parse(json);
    if (!(d && d.v === 1 && Array.isArray(d.items))) throw new Error('Not a plan');
    const w = Math.min(Math.max(Math.round(+d.w) || 44, 5), 200), h = Math.min(Math.max(Math.round(+d.h) || 30, 5), 200);
    // Rebuild each item from known fields only, with numbers checked.
    const num = (v, lo, hi, dflt) => (Number.isFinite(+v) ? Math.min(Math.max(+v, lo), hi) : dflt);
    const items = [];
    for (const raw of d.items.slice(0, 500)) {
      const i = migrate(raw);
      const def = i && DEFS[i.type];
      if (!def) continue;
      const base = { uid: uid(), type: i.type, label: String(i.label || '').slice(0, 40) };
      if (def.kind === 'shape') {
        if (!Array.isArray(i.pts)) continue;
        const pts = i.pts.filter(p => Array.isArray(p)).slice(0, 200).map(p => [num(p[0], 0, w, 0), num(p[1], 0, h, 0)]);
        if (pts.length < (i.type === 'curved-bed' ? 3 : 2)) continue;
        Object.assign(base, { pts });
        if (i.type === 'curved-path') Object.assign(base, { width: num(i.width, 1, 20, 3), surface: SURFACES[i.surface] ? i.surface : 'gravel' });
      } else {
        const rot = [0, 90, 180, 270].includes(+i.rot) ? +i.rot : 0;
        Object.assign(base, {
          cx: num(i.cx, 0, w, w / 2), cy: num(i.cy, 0, h, h / 2), rot,
          w: def.resize ? num(i.w, 1, 200, def.w) : def.w,
          h: def.resize === 'both' ? num(i.h, 1, 200, def.h) : def.h,
        });
        if (def.resize === 'uniform') base.h = base.w;
        if (def.styles) base.style = styleOf(def, i.style);
      }
      items.push(base);
    }
    return { w, h, items };
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, 3500);
  }

  $('#share').onclick = async () => {
    if (!plan().items.length) { toast('Add some pieces before you share this plan.'); return; }
    const url = `${location.origin}${location.pathname}#plan=${await encodePlan(plan())}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Garden plan', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast(`Link to Plan ${state.active} copied. Paste it in a text or email. Changes you make later are not in this link.`);
    } catch {
      window.prompt('Copy this link:', url);
    }
  };

  let incoming = null;
  async function checkSharedLink() {
    const m = location.hash.match(/^#plan=([A-Za-z0-9_-]+)$/);
    if (!m) return;
    try {
      incoming = await decodePlan(m[1]);
    } catch {
      toast('This share link is damaged or incomplete. Ask for a new link.');
      history.replaceState(null, '', location.pathname);
      return;
    }
    $('#shared-info').textContent = `It has ${incoming.items.length} pieces on a ${incoming.w}′ × ${incoming.h}′ board. It replaces the plan you choose, and you can undo this.`;
    $('#shared-banner').hidden = false;
  }
  $('#shared-banner').addEventListener('click', e => {
    const into = e.target.closest('[data-into]')?.dataset.into;
    if (!into && e.target.id !== 'shared-dismiss') return;
    if (into && incoming) {
      checkpoint();
      state.plans[into] = incoming;
      state.active = into;
      select(null);
      save(); renderAll();
      toast(`The shared plan is now in Plan ${into}.`);
    }
    incoming = null;
    $('#shared-banner').hidden = true;
    history.replaceState(null, '', location.pathname);
  });
  window.addEventListener('hashchange', checkSharedLink);

  $('#search').addEventListener('input', renderLibrary);

  function renderAll() { renderToolbar(); renderBoard(); renderInspector(); }

  renderLibrary();
  renderAll();
  checkSharedLink();
})();
