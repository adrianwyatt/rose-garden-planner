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
  const LAWN_POINTS = [[-7.5, -1], [-4, -3.5], [2, -4.5], [7, -2], [7, 2.5], [1, 4], [-4, 4.5]];
  // Curved shapes with a closed outline. The others are open paths.
  const CLOSED = new Set(['curved-bed', 'lawn']);
  const SHAPE_POINTS = { 'curved-bed': BED_POINTS, 'curved-path': PATH_POINTS, lawn: LAWN_POINTS };
  const SURFACES = { gravel: 'Gravel', pavers: 'Pavers', stones: 'Stepping stones', bark: 'Bark mulch' };

  // A piece with fixed-size styles. Each style: [key, name, art file, w, h]. The first style is the default.
  function styled(id, name, list) {
    const styles = {};
    for (const [k, n, art, w, h] of list) styles[k] = [n, art, w, h];
    return { id, name, w: list[0][3], h: list[0][4], kind: 'image', styles };
  }

  // Piece catalog. Footprints come from the Figma component library (w, h in feet).
  // kind: 'image' (Figma art), 'custom' (generated rectangle art), 'shape' (curved, point-based).
  const CATEGORIES = [
    {
      index: '', name: 'Structures & paths',
      pieces: [
        { id: 'patio', name: 'Patio', w: 12, h: 10, resize: 'both', layer: 0, kind: 'custom' },
        { id: 'curved-path', name: 'Curved path', w: 16, h: 7, layer: 0, kind: 'shape' },
        { id: 'fence', name: 'Fence', w: 8, h: 0.5, resize: 'length', layer: 2, kind: 'custom' },
        { id: 'building', name: 'Building', w: 12, h: 10, resize: 'both', layer: 1, kind: 'custom',
          roofs: { peaked: 'Peaked', flat: 'Flat' } },
        { id: 'greenhouse', name: 'Greenhouse', w: 7.5, h: 6, resize: 'both', layer: 1, kind: 'custom' },
        { id: 'deck', name: 'Deck', w: 12, h: 8, resize: 'both', layer: 0, kind: 'custom' },
        { id: 'pergola', name: 'Pergola', w: 12, h: 10, resize: 'both', layer: 3, kind: 'image' },
        { id: 'trellis', name: 'Trellis', w: 8, h: 0.5, resize: 'length', layer: 2, kind: 'custom' },
        { id: 'gate', name: 'Gate', w: 5, h: 0.5, resize: 'length', layer: 2, kind: 'custom' },
      ],
    },
    {
      index: 'A', name: 'Plants & beds',
      pieces: [
        { id: 'tree', name: 'Tree', w: 10, h: 10, resize: 'uniform', kind: 'image', art: 'shade-tree' },
        { id: 'bush', name: 'Bush', w: 4, h: 4, resize: 'uniform', kind: 'image',
          styles: { leafy: ['Leafy bush', 'leafy-bush'], flowering: ['Flowering bush', 'flowering-bush'] } },
        { id: 'hedge', name: 'Hedge', w: 6, h: 2, resize: 'both', layer: 1, kind: 'custom' },
        { id: 'bed', name: 'Garden bed', w: 6, h: 3, resize: 'both', kind: 'bed', fills: true, raisable: true },
        { id: 'curved-bed', name: 'Curved bed', w: 10, h: 6, layer: 1, kind: 'shape', fills: true },
        { id: 'lawn', name: 'Lawn', w: 16, h: 11, layer: 0, kind: 'shape' },
        { id: 'planter', name: 'Planter', w: 2.5, h: 2.5, resize: 'both', kind: 'planter',
          fills: ['flowers', 'greenery'], shapes: { round: 'Round', square: 'Square' } },
      ],
    },
    {
      index: 'B', name: 'Outdoor living',
      pieces: [
        styled('sofa', 'Sofa', [['sofa', 'Sofa', 'modular-sofa', 8, 3], ['corner', 'Corner sofa', 'modular-corner', 8, 6], ['single', 'Single seat', 'modular-single-seat', 3, 3]]),
        ['lounge-chair', 'Lounge chair', 3, 3],
        ['sunlounger', 'Chaise lounge', 6.5, 2.5], ['hammock', 'Hammock', 10, 4],
        { id: 'bench', name: 'Bench', w: 5, h: 2, resize: 'length', kind: 'custom' },
        styled('dining-set', 'Dining set', [['six-seat', 'Six-seat dining set', 'six-seat-dining-set', 9, 6], ['picnic', 'Picnic dining set', 'picnic-dining-set', 7, 5]]),
        { id: 'round-table', name: 'Round table', w: 3.5, h: 3.5, resize: 'uniform', kind: 'custom' },
        { id: 'rect-table', name: 'Rectangular table', w: 4.5, h: 2.5, resize: 'both', kind: 'custom' },
        ['parasol', 'Parasol', 9, 9],
        styled('bbq', 'Grill', [['gas', 'Gas grill', 'gas-bbq', 5, 2.5], ['kettle', 'Kettle grill', 'kettle-bbq', 2.5, 2.5]]),
        styled('fire-pit', 'Fire pit', [['round', 'Round fire pit', 'round-fire-pit', 4, 4], ['square', 'Square fire pit', 'square-fire-pit', 4, 4]]),
        ['jacuzzi', 'Hot tub', 7.5, 7.5],
        ['lounging-blanket', 'Picnic blanket', 7, 5], ['sunbathing-towel', 'Beach towel', 6.5, 3],
        { id: 'water-feature', name: 'Pond', w: 6, h: 4, resize: 'both', kind: 'image' },
      ],
    },
    {
      index: 'C', name: 'Play',
      pieces: [
        ['trampoline', 'Trampoline', 10, 10], ['swing-set', 'Swing set', 8, 6],
        ['slide', 'Slide', 7, 3], ['sandbox', 'Sandbox', 5, 5],
      ],
    },
    {
      index: 'D', name: 'Cars, bikes & utilities',
      pieces: [
        styled('car', 'Car', [['compact', 'Compact car', 'compact-car', 15.5, 6], ['suv', 'SUV', 'suv', 17.5, 7]]),
        styled('bike', 'Bike', [['bicycle', 'Bicycle', 'bicycle', 6, 2], ['cargo', 'Cargo bicycle', 'cargo-bicycle', 7.5, 2.5],
          ['scooter', 'Scooter', 'scooter', 6, 2.5], ['motorbike', 'Motorbike', 'motorbike', 7.5, 3]]),
        styled('bin', 'Bin', [['compost', 'Compost bin', 'compost-bin', 3, 3], ['wheelie', 'Trash can', 'wheelie-bin', 2, 2.5]]),
        ['wheelbarrow', 'Wheelbarrow', 5, 2.5],
        ['rain-barrel', 'Rain barrel', 2, 2.25], ['hose-reel', 'Hose reel', 2.5, 2], ['ac-unit', 'AC unit', 3, 3],
      ],
    },
    {
      index: 'F', name: 'Pets & wildlife',
      pieces: [
        ['chicken-coop', 'Chicken coop', 6, 4], ['dog-house', 'Dog house', 4, 3],
        { id: 'dog', name: 'Dog', w: 3, h: 1.5, layer: 4, kind: 'image' }, { id: 'cat', name: 'Cat', w: 2, h: 1, layer: 4, kind: 'image' },
        ['beehive', 'Beehive', 2, 2], ['bird-bath', 'Bird bath', 2.5, 2.5],
      ],
    },
    {
      index: 'E', name: 'People',
      pieces: [
        ['standing-adult', 'Standing', 2, 1.75], ['walking-adult', 'Walking', 2, 3.25],
        ['seated-upright', 'Sitting', 2, 2.75], ['sitting-cross-legged', 'Cross-legged', 2.75, 2.75],
        ['kneeling-gardener', 'Gardening', 2.25, 3], ['sunbathing', 'Sunbathing', 6, 2.75],
        ['reclining-in-hammock', 'Lounging', 5.5, 2.5], ['walking-child', 'Child walking', 1.5, 2.5],
        // Retired from the library. Kept so that older plans still draw them.
        { id: 'lounging', name: 'Lounging on blanket', w: 6, h: 2, kind: 'image', hidden: true },
        { id: 'floating', name: 'Floating', w: 6, h: 3.5, kind: 'image', hidden: true },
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
  const ART_V = 6; // Change this number when the piece art files change.
  const isShape = it => DEFS[it.type].kind === 'shape';

  /* ---------- Fill patterns (shared by the board and thumbnails) ---------- */
  // Bed fills. Flowers and vegetables use the Figma bed art; greenery is a leafy planting.
  const GREENERY = {
    frame: '#d3e2cb', edge: '#4f7049', soil: '#f1f0e6',
    tile: '<g fill="#e1ebdb" stroke="#4f7049" stroke-width=".9">' +
      '<path d="M12 5c4 3 4 10 0 13c-4-3-4-10 0-13z"/><path d="M36 29c4 3 4 10 0 13c-4-3-4-10 0-13z"/>' +
      '<path d="M30 12c3-4 10-4 13 0c-3 4-10 4-13 0z"/><path d="M5 36c3-4 10-4 13 0c-3 4-10 4-13 0z"/></g>' +
      '<path d="M12 7v10M36 31v10M32 12h9M7 36h9" stroke="#86A47C" stroke-width=".8"/>',
  };
  const FILLS = {
    flowers: ['Flowers', window.BED_ART.flowers],
    // Each fill keeps its own colors. Greenery uses the leafier Figma planting; vegetables use the simple leaf rows.
    vegetables: ['Vegetables', Object.assign({}, window.BED_ART.inground, { tile: GREENERY.tile })],
    greenery: ['Greenery', Object.assign({}, GREENERY, { tile: window.BED_ART.inground.tile })],
  };
  const fillArt = f => (FILLS[f] || FILLS.flowers)[1];

  let PATTERNS =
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
      '<rect width="36" height="36" fill="#f1f0e6"/>' +
      '<g fill="#e1ebdb" stroke="#4f7049" stroke-width=".9">' +
      '<path d="M9 4c3 2 3 7 0 9c-3-2-3-7 0-9z"/><path d="M27 22c3 2 3 7 0 9c-3-2-3-7 0-9z"/></g>' +
      '<path d="M9 6v6M27 24v6" stroke="#86A47C" stroke-width=".8"/></pattern>';

  PATTERNS += '<pattern id="lawn" width="34" height="34" patternUnits="userSpaceOnUse"><rect width="34" height="34" fill="#E3ECD6"/>' +
    '<path d="M8 6C6 6.7 4.7 8.7 4 12C2.7 9.3 1.3 8.7 0 10M4 12C3.3 8.7 2.3 6.3 1 5M25 23C23 23.7 21.7 25.7 21 29C19.7 26.3 18.3 25.7 17 27M21 29C20.3 25.7 19.3 23.3 18 22" ' +
    'fill="none" stroke="#8DA785" stroke-linecap="round" stroke-linejoin="round"/></pattern>';

  PATTERNS += Object.entries(FILLS).map(([k, [, a]]) =>
    `<pattern id="fill-${k}" width="48" height="48" patternUnits="userSpaceOnUse"><rect width="48" height="48" fill="${a.soil}"/>${a.tile}</pattern>`).join('');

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
  function shapeInner(type, pts, width, surface, bedFill) {
    if (type === 'lawn') {
      return `<path d="${pathD(pts, true)}" fill="url(#lawn)" stroke="#65845D" stroke-width="2" stroke-linejoin="round"/>`;
    }
    if (type === 'curved-bed') {
      const k = FILLS[bedFill] ? bedFill : 'flowers';
      return `<path d="${pathD(pts, true)}" fill="url(#fill-${k})" stroke="${fillArt(k).edge}" stroke-width="3" stroke-linejoin="round"/>`;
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
    const pts = SHAPE_POINTS[type];
    const width = 3, pad = CLOSED.has(type) ? 0.3 : width / 2 + 0.3;
    const b = ptsBox(pts);
    const x = (b.x0 - pad) * PX, y = (b.y0 - pad) * PX, w = (b.x1 - b.x0 + 2 * pad) * PX, h = (b.y1 - b.y0 + 2 * pad) * PX;
    return `<svg xmlns="${NS}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><defs>${PATTERNS}</defs>${shapeInner(type, pts, width, 'gravel', 'flowers')}</svg>`;
  }

  // One hedge shrub from the Figma hedge pieces, drawn in a 48 x 48 cell.
  const SHRUB = '<path d="M43.85 24C45.66 30.7 43.17 35.49 36.38 38.37C31.84 43.85 26.24 45.03 19.58 41.91C12.12 42.05 7.63 38.74 6.11 31.97C1.34 26.66 1.34 21.34 6.11 16.03C7.63 9.26 12.12 5.95 19.58 6.09C26.24 2.97 31.84 4.15 36.38 9.63C43.17 12.51 45.66 17.3 43.85 24Z" stroke="#86A47C" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M24.93 33.67C25.6 30.34 27.93 29.34 31.93 30.67M10.89 26.38C11.56 23.05 13.89 22.05 17.89 23.38M24.27 17.94C24.94 14.61 27.27 13.61 31.27 14.94" fill="none" stroke="#86A47C" stroke-width=".9" stroke-linecap="round"/>';

  function customSvg(type, wFt, hFt, opts = {}) {
    const W = wFt * PX, H = hFt * PX;
    const open = `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
    if (type === 'round-table') {
      // A rim of fixed width and two cups that keep their size, from the Figma round table.
      const c = W / 2, r = c - 1;
      return open + `<circle cx="${c}" cy="${c}" r="${r}" fill="#e3cca8" stroke="#86684e" stroke-width="1.5"/>` +
        `<circle cx="${c}" cy="${c}" r="${r - 5}" fill="#fcf2de" stroke="#86684e"/>` +
        `<circle cx="${c - 6}" cy="${c + 3}" r="5" fill="#efcfc4" stroke="#b0705e"/>` +
        `<circle cx="${c + 10}" cy="${c - 5}" r="3.5" fill="#fcf2de" stroke="#86684e"/></svg>`;
    }
    if (type === 'rect-table') {
      // A wood top with planks about every 5 in, the same look as the Figma coffee table.
      const n = Math.max(2, Math.round((H - 12) / 4.6));
      let planks = '';
      for (let k = 1; k < n; k++) planks += `M6 ${6 + k * (H - 12) / n}H${W - 6}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="#e3cca8" stroke="#86684e" stroke-width="1.5"/>` +
        `<rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="2" fill="#fcf2de" stroke="#86684e" stroke-width=".9"/>` +
        `<path d="${planks}" stroke="#ac8869" stroke-width=".8" stroke-linecap="round"/></svg>`;
    }
    if (type === 'bench') {
      // Wooden slats along the length, with a leg block at each end.
      const slats = [0.3, 0.5, 0.7].map(f => `M8 ${H * f}H${W - 8}`).join('');
      const legs = [3, W - 9].map(x => `<rect x="${x}" y="4" width="6" height="${H - 8}" rx="1.5" fill="#c9a37a" stroke="#86684e" stroke-width=".8"/>`).join('');
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="#e3cca8" stroke="#86684e" stroke-width="1.5"/>` +
        `<path d="${slats}" stroke="#ac8869" stroke-width="1.2" stroke-linecap="round"/>${legs}</svg>`;
    }
    if (type === 'hedge') {
      // Shrubs repeat along the length, about one per depth of hedge.
      const n = Math.max(1, Math.round(W / H)), cw = W / n;
      let shrubs = '';
      for (let i = 0; i < n; i++) {
        shrubs += `<g transform="translate(${i * cw} 0) scale(${cw / 48} ${H / 48})" fill="${i % 2 ? '#f1f0e6' : '#e1ebdb'}">${SHRUB}</g>`;
      }
      const r = Math.min(9, H / 4);
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${r}" fill="#e1ebdb" stroke="#4f7049" stroke-width="1.4"/>${shrubs}</svg>`;
    }
    if (type === 'deck') {
      // Boards about 7.5 in wide, with staggered end joints every 8 ft, from the Figma timber deck.
      const rows = Math.max(2, Math.round((H - 8) / 15)), rh = (H - 8) / rows, tones = ['#F2E5CC', '#DFC5A2', '#E8D1AE'];
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#BC986F" stroke="#896C52" stroke-width="1.5"/>`;
      for (let r = 0; r < rows; r++) {
        const y = 4 + r * rh;
        s += `<rect x="4" y="${y}" width="${W - 8}" height="${rh}" fill="${tones[r % 3]}" stroke="#896C52" stroke-width=".8"/>`;
        for (let x = 4 + (2 + 2 * (r % 3)) * PX; x < W - 8; x += 8 * PX) s += `<path d="M${x} ${y + 0.5}V${y + rh - 0.5}" stroke="#896C52" stroke-width=".9"/>`;
        s += `<path d="M12 ${y + rh * 0.55}H${Math.min(W - 12, 43)}" stroke="#BC986F" stroke-width=".7" stroke-linecap="round"/>`;
      }
      return open + s + '</svg>';
    }
    if (type === 'trellis') {
      let x = '';
      for (let a = 4; a + 6 <= W - 4; a += 6.3) x += `M${a.toFixed(1)} 2l6 ${H - 4}M${a.toFixed(1)} ${H - 2}l6 -${H - 4}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="1" fill="#F2E5CC" stroke="#896C52"/>` +
        `<path d="${x}" stroke="#BC986F" stroke-linecap="round"/>` +
        `<rect x="1" y="1" width="4" height="${H - 2}" fill="#BC986F" stroke="#896C52" stroke-width=".85"/>` +
        `<rect x="${W - 5}" y="1" width="4" height="${H - 2}" fill="#BC986F" stroke="#896C52" stroke-width=".85"/></svg>`;
    }
    if (type === 'gate') {
      // Short fence stubs, two posts, and a dashed line for the swing of the gate.
      return open + `<rect x="1" y="3" width="26" height="6" rx="1" fill="#DFC5A2" stroke="#896C52" stroke-width="1.2"/>` +
        `<rect x="${W - 27}" y="3" width="26" height="6" rx="1" fill="#DFC5A2" stroke="#896C52" stroke-width="1.2"/>` +
        `<rect x="24" y="1" width="6" height="10" rx="1" fill="#BC986F" stroke="#896C52"/>` +
        `<rect x="${W - 30}" y="1" width="6" height="10" rx="1" fill="#BC986F" stroke="#896C52"/>` +
        `<path d="M33 6H${W - 33}" stroke="#A3927E" stroke-width=".9" stroke-dasharray="3 3" stroke-linecap="round"/></svg>`;
    }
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
        bays += `<rect x="${x + 4}" y="4" width="${bw - 8}" height="${H - 8}" rx="1" fill="none" stroke="#5A8A96" stroke-width=".9"/>`;
        for (const yy of [H * 0.25, H * 0.75]) {
          const gx = x + bw * 0.4, gy = yy;
          bays += `<path d="M${gx} ${gy + 4}l${bw * 0.22} -${bw * 0.22}M${gx + bw * 0.15} ${gy + 4}l${bw * 0.1} -${bw * 0.1}" stroke="#5A8A96" stroke-linecap="round"/>`;
        }
      }
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#c9e0e6" stroke="#5A8A96" stroke-width="1.5"/>` +
        `<path d="M2 ${H / 2}H${W - 2}" stroke="#5A8A96" stroke-width="1.4"/>${bays}</svg>`;
    }
    if (type === 'building' && opts.roof === 'flat') {
      // Flat roof seen from above: a low wall around the edge.
      const i = Math.min(8, Math.min(W, H) / 6);
      return open + `<rect x="1.25" y="1.25" width="${W - 2.5}" height="${H - 2.5}" fill="#d9d6cc" stroke="#5a4e3d" stroke-width="2.5"/>` +
        `<rect x="${i}" y="${i}" width="${W - 2 * i}" height="${H - 2 * i}" fill="#e6e3da" stroke="#a39d8e" stroke-width="1"/></svg>`;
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
  const styleSize = (def, style) => {
    const v = def.styles && def.styles[styleOf(def, style)];
    return v && v[2] ? [v[2], v[3]] : null;
  };
  const fillsOf = def => (Array.isArray(def.fills) ? def.fills : Object.keys(FILLS));
  const fillFor = (def, f) => (fillsOf(def).includes(f) ? f : fillsOf(def)[0]);
  // Round planters keep a circle when resized.
  const resizeMode = it => (it.type === 'planter' && it.shape !== 'square' ? 'uniform' : DEFS[it.type].resize);
  const styleOf = (def, style) => (def.styles && def.styles[style] ? style : def.styles && Object.keys(def.styles)[0]);
  function hrefFor(type, w, h, opts = {}) {
    const def = DEFS[type], style = opts.style;
    if (def.kind === 'shape') return dataUri(shapeSvg(type));
    if (def.kind === 'custom') return dataUri(customSvg(type, w, h, opts));
    if (def.kind === 'bed') return dataUri(bedSvg(opts.fill, opts.raised, w, h));
    if (def.kind === 'planter') return dataUri(planterSvg(opts.shape, opts.fill, w, h));
    if (def.styles) return `pieces/${def.styles[styleOf(def, style)][1]}.svg?v=${ART_V}`;
    if (def.art) return `pieces/${def.art}.svg?v=${ART_V}`;
    return `pieces/${type}.svg?v=${ART_V}`;
  }

  // A rectangular bed at any size: the Figma frame and soil, with plants repeated every foot.
  // The raised style adds a timber frame, corner posts, and a shadow so it reads as taller.
  function bedSvg(fill, raised, wFt, hFt) {
    const art = fillArt(fill), W = wFt * PX, H = hFt * PX;
    const i = raised ? 8 : 5;
    let frame = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="${art.frame}" stroke="${art.edge}" stroke-width="1.5"/>`;
    if (raised) {
      const post = 10, seams = `M${i / 2} ${i}V${H - i}M${W - i / 2} ${i}V${H - i}M${i} ${i / 2}H${W - i}M${i} ${H - i / 2}H${W - i}`;
      frame =
        `<rect x="4" y="5" width="${W - 4}" height="${H - 5}" rx="3" fill="#5a4535" opacity=".22"/>` +
        `<rect x="1" y="1" width="${W - 4}" height="${H - 4}" rx="2" fill="#c9a37a" stroke="#7d5c41" stroke-width="1.5"/>` +
        `<path d="${seams}" stroke="#a8825c" stroke-width=".8"/>` +
        [[1, 1], [W - 3 - post, 1], [1, H - 3 - post], [W - 3 - post, H - 3 - post]]
          .map(([x, y]) => `<rect x="${x}" y="${y}" width="${post}" height="${post}" rx="1.5" fill="#8b6a48" stroke="#5f4532" stroke-width=".8"/>`).join('');
    }
    const sw = W - 2 * i - (raised ? 3 : 0), sh = H - 2 * i - (raised ? 3 : 0);
    return `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<defs><pattern id="t" x="${i - 5}" y="${i - 5}" width="48" height="48" patternUnits="userSpaceOnUse">${art.tile}</pattern>` +
      `<clipPath id="c"><rect x="${i}" y="${i}" width="${sw}" height="${sh}" rx="2"/></clipPath></defs>` + frame +
      `<rect x="${i}" y="${i}" width="${sw}" height="${sh}" rx="2" fill="${art.soil}" stroke="${raised ? '#7d5c41' : art.edge}" stroke-width=".8"/>` +
      `<rect x="${i}" y="${i}" width="${sw}" height="${sh}" fill="url(#t)" clip-path="url(#c)"/></svg>`;
  }

  // A planter: a stone rim around soil and plants.
  function planterSvg(shape, fill, wFt, hFt) {
    const art = fillArt(fill), W = wFt * PX, H = hFt * PX, i = Math.max(4, Math.min(W, H) * 0.09);
    const round = shape !== 'square';
    const outline = (o, extra) => round
      ? `<ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2 - o}" ry="${H / 2 - o}" ${extra}/>`
      : `<rect x="${o}" y="${o}" width="${W - 2 * o}" height="${H - 2 * o}" rx="${Math.max(2, 5 - o / 2)}" ${extra}/>`;
    return `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<defs><pattern id="t" x="${W / 2 - 24}" y="${H / 2 - 24}" width="48" height="48" patternUnits="userSpaceOnUse">${art.tile}</pattern>` +
      `<clipPath id="c">${outline(i, '')}</clipPath></defs>` +
      outline(1, 'fill="#e3cca8" stroke="#9a775d" stroke-width="1.5"') +
      outline(i, `fill="${art.soil}" stroke="#9a775d" stroke-width=".8"`) +
      `<rect width="${W}" height="${H}" fill="url(#t)" clip-path="url(#c)"/></svg>`;
  }

  // Older plans used one piece per variety. Map them to the merged pieces.
  const RENAMED = {
    'shade-tree': { type: 'tree' }, 'ornamental-tree': { type: 'tree' }, 'small-tree': { type: 'tree' },
    'leafy-bush': { type: 'bush', style: 'leafy' }, 'flowering-bush': { type: 'bush', style: 'flowering' },
    'compact-shrub': { type: 'bush', style: 'leafy' },
    'flowerbed': { type: 'bed', fill: 'flowers' }, 'mixed-flowerbed': { type: 'bed', fill: 'flowers' },
    'growing-bed': { type: 'bed', fill: 'vegetables' }, 'raised-growing-bed': { type: 'bed', fill: 'vegetables', raised: true },
    'short-hedge': { type: 'hedge' }, 'long-hedge': { type: 'hedge' },
    'round-planter': { type: 'planter', shape: 'round', fill: 'greenery' },
    'square-planter': { type: 'planter', shape: 'square', fill: 'greenery' },
    'flower-pot': { type: 'planter', shape: 'round', fill: 'flowers' },
    'garden-bench': { type: 'bench' }, 'long-bench': { type: 'bench' },
    'compost-bin': { type: 'bin', style: 'compost' }, 'wheelie-bin': { type: 'bin', style: 'wheelie' },
    'six-seat-dining-set': { type: 'dining-set', style: 'six-seat' }, 'picnic-dining-set': { type: 'dining-set', style: 'picnic' },
    'modular-sofa': { type: 'sofa', style: 'sofa' }, 'modular-corner': { type: 'sofa', style: 'corner' },
    'modular-single-seat': { type: 'sofa', style: 'single' },
    'round-lounge-table': { type: 'round-table' }, 'lounge-coffee-table': { type: 'rect-table' },
    'gas-bbq': { type: 'bbq', style: 'gas' }, 'kettle-bbq': { type: 'bbq', style: 'kettle' },
    'compact-car': { type: 'car', style: 'compact' }, suv: { type: 'car', style: 'suv' },
    bicycle: { type: 'bike', style: 'bicycle' }, 'cargo-bicycle': { type: 'bike', style: 'cargo' },
    scooter: { type: 'bike', style: 'scooter' }, motorbike: { type: 'bike', style: 'motorbike' },
    'greenhouse-bay': { type: 'greenhouse' }, '3-bay-greenhouse': { type: 'greenhouse' },
  };
  function migrate(it) {
    if (!it || typeof it !== 'object') return it;
    // The Table piece with two styles became two resizable pieces.
    if (it.type === 'table') { it.type = it.style === 'coffee' ? 'rect-table' : 'round-table'; delete it.style; }
    const r = RENAMED[it.type];
    if (r) {
      const wasRaised = it.type === 'growing-bed' && it.style === 'raised';
      Object.assign(it, r);
      if (wasRaised) it.raised = true;
    }
    const def = DEFS[it.type];
    if (def && def.styles) it.style = styleOf(def, it.style);
    else if (def) delete it.style;
    // Curved beds made before fills existed keep their leafy look.
    if (def && def.fills && !fillsOf(def).includes(it.fill)) it.fill = it.type === 'curved-bed' ? 'greenery' : fillsOf(def)[0];
    if (def && def.shapes && !def.shapes[it.shape]) it.shape = Object.keys(def.shapes)[0];
    if (def && def.roofs && !def.roofs[it.roof]) it.roof = Object.keys(def.roofs)[0];
    const size = def && !def.resize && styleSize(def, it.style);
    if (size) [it.w, it.h] = size;
    return it;
  }

  /* ---------- State ---------- */
  const newPlan = () => ({ w: 44, h: 30, items: [] });
  let state = load() || { active: 'A', fadeTrees: false, plans: { A: newPlan(), B: newPlan() } };
  // Sun view settings. They stay in this browser and are not part of a plan.
  state.sun = Object.assign({ on: false, lat: 40, north: 0, date: null, minutes: 600 }, state.sun);
  if (!/^\d\d-\d\d$/.test(state.sun.date || '')) state.sun.date = new Date().toISOString().slice(5, 10);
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
  // The size of an item's rotated footprint, in feet.
  function bbox(it) {
    const r = it.rot * Math.PI / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
    return [+(c * it.w + s * it.h).toFixed(3), +(s * it.w + c * it.h).toFixed(3)];
  }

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
  const OVERHANG = new Set(['tree', 'building', 'bush', 'parasol']);
  function place(it, cx, cy) {
    if (isShape(it)) {
      const [bx, by] = center(it);
      shiftShape(it, snap(cx - bx), snap(cy - by));
      return;
    }
    const p = plan(), [bw, bh] = bbox(it);
    let left = snap(cx - bw / 2), top = snap(cy - bh / 2);
    if (OVERHANG.has(it.type)) {
      // Trees, bushes, parasols, and buildings can hang over the edge. Enough stays on the board to select:
      // 2 ft or a third of the piece, whichever is larger.
      const kx = Math.min(bw, Math.max(2, bw / 3)), ky = Math.min(bh, Math.max(2, bh / 3));
      left = Math.min(Math.max(left, kx - bw), p.w - kx);
      top = Math.min(Math.max(top, ky - bh), p.h - ky);
    } else {
      left = Math.min(Math.max(left, 0), Math.max(p.w - bw, 0));
      top = Math.min(Math.max(top, 0), Math.max(p.h - bh, 0));
    }
    it.cx = left + bw / 2;
    it.cy = top + bh / 2;
  }

  // Rotation helpers for any angle.
  function rotFns(deg) {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return { fwd: (x, y) => [c * x - s * y, s * x + c * y], inv: (x, y) => [c * x + s * y, -s * x + c * y] };
  }

  // Resize from the item's local top-left corner toward the pointer (feet).
  function resizeTo(it, px, py) {
    const def = { resize: resizeMode(it) }, { fwd, inv } = rotFns(it.rot);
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

  /* ---------- Sun and shadows ---------- */
  // Typical heights in feet. Pieces not listed are flat and cast no shadow.
  const HEIGHTS = {
    fence: 6, building: 12, greenhouse: 8, tree: 25, bush: 4, hedge: 4,
    planter: 2, bin: 3.5, pergola: 9, trellis: 6, 'chicken-coop': 5, 'dog-house': 3, 'ac-unit': 3, 'rain-barrel': 3.5, beehive: 2.5,
    parasol: 8, 'swing-set': 8, slide: 6, trampoline: 3, car: 5.5,
    'standing-adult': 5.5, 'walking-adult': 5.5, 'walking-child': 3.5, 'kneeling-gardener': 3, 'seated-upright': 4,
  };
  // Pieces with a raised canopy: the shadow starts at these fractions of the height.
  const CANOPY = { tree: [0.3, 1], parasol: [0.8, 0.9], pergola: [0.85, 1] };
  const ROUND = new Set(['parasol', 'trampoline']);
  const heightOf = it => (isShape(it) ? 0 : (it.height ?? HEIGHTS[it.type] ?? 0));
  const sunNow = () => SUN.position(state.sun.lat, state.sun.date, state.sun.minutes);

  function circlePts(cx, cy, r, n = 20) {
    return Array.from({ length: n }, (_, k) => [cx + r * Math.cos(2 * Math.PI * k / n), cy + r * Math.sin(2 * Math.PI * k / n)]);
  }
  // The outline of a piece on the ground, in feet.
  function footprint(it) {
    if (resizeMode(it) === 'uniform' || ROUND.has(it.type)) return circlePts(it.cx, it.cy, it.w / 2);
    const { fwd } = rotFns(it.rot);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const [x, y] = fwd(sx * it.w / 2, sy * it.h / 2);
      return [it.cx + x, it.cy + y];
    });
  }
  // Convex hull (monotone chain). Every result winds the same way.
  function hull(pts) {
    const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = list => {
      const out = [];
      for (const q of list) {
        while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
        out.push(q);
      }
      out.pop();
      return out;
    };
    return half(P).concat(half(P.slice().reverse()));
  }
  // Shadow outlines of one piece for a sun position.
  function shadowPolys(it, sun) {
    const h = heightOf(it);
    if (h <= 0) return [];
    const t = 1 / Math.tan(sun.alt * Math.PI / 180);
    const b = (state.sun.north + sun.az + 180) * Math.PI / 180;
    const off = z => { const L = Math.min(z * t, 150); return [Math.sin(b) * L, -Math.cos(b) * L]; };
    const shift = (pts, [dx, dy]) => pts.map(([x, y]) => [x + dx, y + dy]);
    const fp = footprint(it), c = CANOPY[it.type];
    if (!c) return [hull(fp.concat(shift(fp, off(h))))];
    const trunk = circlePts(it.cx, it.cy, it.type === 'tree' ? Math.max(it.w * 0.04, 0.35) : 0.12, 8);
    return [hull(shift(fp, off(h * c[0])).concat(shift(fp, off(h * c[1])))), hull(trunk.concat(shift(trunk, off(h * c[0]))))];
  }

  function renderShadows() {
    const host = board.querySelector('#shadows');
    if (!host) return;
    host.textContent = '';
    renderCompass();
    renderSunPanel();
    renderPreviewSun();
    if (!state.sun.on) return;
    const p = plan(), sun = sunNow();
    if (sun.alt < 1) {
      el('rect', { width: p.w * PX, height: p.h * PX, fill: '#1d2b4a' }, host); // Night is blue.
      return;
    }
    const d = p.items.flatMap(it => shadowPolys(it, sun))
      .map(poly => 'M' + poly.map(([x, y]) => `${(x * PX).toFixed(1)} ${(y * PX).toFixed(1)}`).join('L') + 'Z').join('');
    if (d) el('path', { d, fill: '#1f3a2e' }, host);
  }

  // A compass in the board corner: the north arrow and the sun's direction.
  function renderCompass() {
    const host = board.querySelector('#compass');
    if (!host) return;
    host.textContent = '';
    const glow = board.querySelector('#sunglow');
    if (glow) glow.textContent = '';
    if (!state.sun.on) return;
    const R = 26, x = plan().w * PX - R - 12, y = R + 12;
    const g = el('g', { transform: `translate(${x} ${y})` }, host);
    el('circle', { r: R, fill: bc().compass, 'fill-opacity': .9, stroke: bc().border, 'stroke-width': 1.2 }, g);
    const n = el('g', { transform: `rotate(${state.sun.north})` }, g);
    el('path', { d: `M0 ${-R + 5}L5 2L0 -2L-5 2Z`, fill: bc().needle }, n);
    const t = el('text', { y: -R - 4, 'text-anchor': 'middle', class: 'compass-n' }, n);
    t.textContent = 'N';
    const sun = sunNow(), b = (state.sun.north + sun.az) * Math.PI / 180, up = sun.alt >= 1;
    el('circle', { cx: Math.sin(b) * R, cy: -Math.cos(b) * R, r: 6, fill: up ? '#f2b632' : '#9baf96', stroke: '#fff', 'stroke-width': 1.5 }, g);
    if (up) renderSunlight(sun, Math.sin(b), -Math.cos(b), host);
  }

  // Warm light that falls from the sun's side of the board, and a sun on that edge.
  function renderSunlight(sun, vx, vy, iconHost) {
    const host = board.querySelector('#sunglow');
    if (!host) return;
    host.textContent = '';
    const p = plan(), W = p.w * PX, H = p.h * PX;
    // Low sun is orange and strong at the edge. High sun is pale yellow.
    const low = Math.max(0, 1 - sun.alt / 35);
    const color = low > 0.5 ? '#ff9f43' : low > 0.15 ? '#ffc157' : '#ffe08a';
    const id = 'sun-glow';
    const gr = el('linearGradient', { id, x1: .5 + vx / 2, y1: .5 + vy / 2, x2: .5 - vx / 2, y2: .5 - vy / 2 }, host);
    el('stop', { offset: 0, 'stop-color': color, 'stop-opacity': .3 + .15 * low }, gr);
    el('stop', { offset: .55, 'stop-color': color, 'stop-opacity': 0 }, gr);
    el('rect', { width: W, height: H, fill: `url(#${id})` }, host);
    // Near sunrise and sunset, the whole board turns a little warm.
    if (sun.alt < 12) el('rect', { width: W, height: H, fill: '#ff8a3d', 'fill-opacity': ((12 - sun.alt) / 11 * 0.12).toFixed(3) }, host);

    // A point on the board edge, in the direction (dx, dy) from the board center.
    const inset = 22, hw = W / 2 - inset, hh = H / 2 - inset;
    const edge = (dx, dy) => {
      const k = Math.min(Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Infinity);
      return [W / 2 + dx * k, H / 2 + dy * k];
    };

    // The sun's path for the whole day, as a faint dotted line along the edge.
    const rs = SUN.riseSet(state.sun.lat, state.sun.date);
    if (rs !== 'down') {
      const [from, to] = rs === 'up' ? [0, 1440] : rs;
      const pts = [];
      for (let m = from; m <= to; m += 5) {
        const az = (state.sun.north + SUN.position(state.sun.lat, state.sun.date, m).az) * Math.PI / 180;
        pts.push(edge(Math.sin(az), -Math.cos(az)));
      }
      el('polyline', { points: pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '), class: 'sun-path' }, iconHost);
    }

    // The sun sits on its path. A low sun is small and orange. A high sun is full size and yellow.
    const high = Math.min(1, sun.alt / 40), size = 0.5 + 0.5 * high;
    const fill = high < 0.35 ? '#f4a340' : high < 0.7 ? '#f6b93b' : '#f8c43a';
    const ray = high < 0.35 ? '#d9771a' : '#e0a020';
    const [sx, sy] = edge(vx, vy);
    const g = el('g', { transform: `translate(${sx} ${sy}) scale(${size.toFixed(2)})`, class: 'sun-icon' }, iconHost);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, r2 = 16 + 4 * high;
      el('line', { x1: Math.cos(a) * 14, y1: Math.sin(a) * 14, x2: Math.cos(a) * r2, y2: Math.sin(a) * r2, stroke: ray, 'stroke-width': 2.5, 'stroke-linecap': 'round' }, g);
    }
    el('circle', { r: 10, fill, stroke: ray, 'stroke-width': 2 }, g);
    const t = el('title', {}, g);
    t.textContent = `Sun: ${Math.round(sun.alt)}° high, in the ${SUN.compassName(sun.az)}`;
  }

  const clockText = m => {
    const h = Math.floor(m / 60) % 24, mm = String(Math.round(m % 60)).padStart(2, '0');
    return `${h % 12 || 12}:${mm} ${h < 12 ? 'am' : 'pm'}`;
  };
  function daylightText() {
    const rs = SUN.riseSet(state.sun.lat, state.sun.date);
    return rs === 'up' ? 'The sun does not set today.' : rs === 'down' ? 'The sun does not rise today.'
      : `Sunrise ${clockText(rs[0])}, sunset ${clockText(rs[1])}.`;
  }
  function renderSunPanel() {
    const panel = $('#sun-panel');
    panel.hidden = !state.sun.on;
    if (!state.sun.on) return;
    const s = state.sun;
    $('#sun-time-text').textContent = clockText(s.minutes);
    $('#sun-readout').textContent = daylightText();
    for (const [id, v] of [['sun-time', s.minutes], ['sun-lat', s.lat], ['sun-north', s.north]]) {
      if (document.activeElement !== $('#' + id)) $('#' + id).value = v;
    }
    if (document.activeElement !== $('#sun-date')) $('#sun-date').value = `${new Date().getFullYear()}-${s.date}`;
    $('#sun-north-text').textContent = `${s.north}°`;
    $('#sun-setup-summary').textContent = `Location & north: ${s.lat}°, ${s.north}°`;
  }

  const clampPt = (x, y) => [Math.min(Math.max(snap(x), 0), plan().w), Math.min(Math.max(snap(y), 0), plan().h)];

  /* ---------- DOM helpers ---------- */
  const $ = sel => document.querySelector(sel);
  // Board colors for each color mode. Exports and prints always use the light colors.
  const BOARD_COLORS = {
    light: { ground: '#fafaf8', minor: '#e6e8e3', major: '#c3c9bf', ruler: '#5f6660', border: '#8c958a', compass: '#ffffff', needle: '#233b32', label: '#1f2421' },
    dark: { ground: '#1a1f1c', minor: '#252b27', major: '#39423c', ruler: '#9ea8a1', border: '#4d5750', compass: '#232925', needle: '#e6ebe7', label: '#e6ebe7' },
  };
  let boardMode = null; // Set to 'light' while an export or print draws the board.
  const bc = () => BOARD_COLORS[boardMode || (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')];

  function el(tag, attrs = {}, parent) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  }
  const board = $('#board');

  /* ---------- Read-only 3D preview ---------- */
  const previewDialog = $('#preview-3d'), previewHost = $('#preview-viewport');
  let preview = null, previewRequest = 0;
  const previewControls = enabled => {
    for (const id of ['preview-zoom-in', 'preview-zoom-out', 'preview-reset']) $('#' + id).disabled = !enabled;
  };
  function previewError(error) {
    console.error('Unable to display the 3D garden preview:', error);
    preview?.dispose();
    preview = null;
    previewHost.setAttribute('aria-busy', 'false');
    $('#preview-status').hidden = false;
    $('#preview-status').textContent = 'The 3D preview could not be displayed. It needs a browser with WebGL 2 and hardware acceleration. Try again or close this window to keep editing in 2D; your plan is unchanged.';
    $('#preview-retry').hidden = false;
    previewControls(false);
  }
  // A piece's own 2D art, about 48 pixels per foot, for the top of its 3D model.
  const artCache = new Map();
  function pieceArt(it) {
    const href = hrefFor(it.type, it.w, it.h, it);
    const w = Math.min(1024, Math.ceil(it.w * 48)), h = Math.min(1024, Math.ceil(it.h * 48)), key = `${href} ${w}x${h}`;
    if (!artCache.has(key)) {
      if (artCache.size > 200) artCache.clear();
      artCache.set(key, (async () => {
        const img = new Image();
        img.src = href;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        return canvas;
      })().catch(() => {
        artCache.delete(key);
        return null;
      }));
    }
    return artCache.get(key);
  }
  // The 2D drawing of the flat pieces, in light colors with the grid and rulers, to cover the 3D ground.
  async function groundArt(isFlat) {
    boardMode = 'light'; renderBoard();
    const clone = board.cloneNode(true);
    boardMode = null; renderBoard();
    clone.querySelectorAll('#selection, #labels, #compass, #sunglow, #shadows, .empty-hint, .empty-sprout').forEach(n => n.remove());
    clone.querySelectorAll('.piece').forEach(g => { if (!isFlat(find(g.dataset.uid))) g.remove(); });
    const [vw, vh] = boardSize(), p = plan();
    const scale = Math.min(3, 4096 / Math.max(vw, vh), Math.sqrt(8e6 / (vw * vh)));
    return {
      image: await drawSvg(clone, vw, vh, scale, '#f1eee5'),
      x0: -M.l / PX, z0: -M.t / PX, x1: p.w + M.r / PX, z1: p.h + M.b / PX,
    };
  }
  async function previewPlan(viewer) {
    const p = plan();
    const items = await Promise.all(p.items.map(async it => ({
      ...it,
      modelHeight: it.height ?? HEIGHTS[it.type],
      layer: DEFS[it.type].layer,
      category: CATEGORIES.find(cat => cat.pieces.some(def => def.id === it.type)).index,
      outline: isShape(it) ? sample(it.pts, CLOSED.has(it.type)).map(point => point.p) : null,
      art: viewer.wantsArt(it) ? await pieceArt(it) : null,
    })));
    return { w: p.w, h: p.h, items, ground: await groundArt(it => viewer.GROUND_TYPES.has(it.type)) };
  }
  // The sun for the 3D view, from the same settings as the 2D board.
  function sunView() {
    const s = state.sun, sun = sunNow(), rs = SUN.riseSet(s.lat, s.date), path = [];
    if (s.on && rs !== 'down') {
      const [from, to] = rs === 'up' ? [0, 1440] : rs;
      for (let m = from; m <= to; m += 15) path.push(SUN.position(s.lat, s.date, m));
    }
    const label = sun.alt >= 1 ? `Sun ${Math.round(sun.alt)}° high in the ${SUN.compassName(sun.az)} at ${clockText(s.minutes)}` : `Night, ${clockText(s.minutes)}`;
    return { on: s.on, alt: sun.alt, az: sun.az, north: s.north, path, label };
  }
  function renderPreviewSun() {
    const s = state.sun, time = $('#preview-time');
    $('#preview-sun').setAttribute('aria-pressed', String(s.on));
    $('#preview-sun-tools').hidden = !s.on;
    $('#preview-sun-readout').hidden = !s.on;
    if (s.on) {
      if (document.activeElement !== time) time.value = s.minutes;
      time.setAttribute('aria-valuetext', clockText(s.minutes));
      $('#preview-time-text').textContent = clockText(s.minutes);
      const [m, d] = s.date.split('-').map(Number);
      const date = new Date(2025, m - 1, d).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
      $('#preview-sun-readout').textContent = `${date}. ${daylightText()}`;
    }
    preview?.setSun(sunView());
  }
  async function openPreview() {
    if (!previewDialog.open) previewDialog.showModal();
    const request = ++previewRequest;
    preview?.dispose();
    preview = null;
    previewControls(false);
    previewHost.setAttribute('aria-busy', 'true');
    $('#preview-status').hidden = false;
    $('#preview-status').textContent = 'Growing your 3D garden...';
    $('#preview-retry').hidden = true;
    $('#preview-title').textContent = `Plan ${state.active} in 3D`;
    renderPreviewSun();
    try {
      const viewer = await import('./viewer-3d.js?v=66');
      if (request !== previewRequest || !previewDialog.open) return;
      const snapshot = await previewPlan(viewer);
      if (request !== previewRequest || !previewDialog.open) return;
      preview = viewer.createPreview(previewHost, snapshot, {
        fadeTrees: state.fadeTrees,
        dark: document.documentElement.dataset.theme === 'dark',
        sun: sunView(),
        motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        onError: previewError,
      });
      previewHost.setAttribute('aria-busy', 'false');
      $('#preview-status').hidden = snapshot.items.length > 0;
      $('#preview-status').textContent = 'Your garden is empty. Close the preview and add pieces to the 2D board to see them here.';
      previewControls(true);
    } catch (error) {
      if (request === previewRequest && previewDialog.open) previewError(error);
    }
  }
  $('#view-3d').onclick = openPreview;
  $('#preview-retry').onclick = openPreview;
  $('#preview-reset').onclick = () => preview?.reset();
  $('#preview-zoom-in').onclick = () => preview?.zoom(.8);
  $('#preview-zoom-out').onclick = () => preview?.zoom(1.25);
  previewDialog.addEventListener('close', () => {
    previewRequest++;
    preview?.dispose();
    preview = null;
    $('#view-3d').focus();
  });

  /* ---------- Library ---------- */
  // Other words that find a piece in search: old names and common synonyms.
  const ALIASES = {
    'standing-adult': 'adult', 'walking-adult': 'adult', 'seated-upright': 'adult seated', 'kneeling-gardener': 'gardener kneeling',
    bbq: 'bbq barbecue', sunlounger: 'sunlounger sun lounger', bin: 'wheelie bin compost',
    jacuzzi: 'jacuzzi spa', bed: 'bed raised', 'water-feature': 'water feature fountain',
    'lounging-blanket': 'lounging blanket', 'sunbathing-towel': 'sunbathing towel',
    'reclining-in-hammock': 'hammock reclining relaxing', lawn: 'grass turf yard', deck: 'timber wood decking',
    gate: 'gate opening', 'fire-pit': 'fire firepit campfire', 'ac-unit': 'air conditioner condenser hvac',
    'chicken-coop': 'chickens hens', dog: 'pet puppy', cat: 'pet kitten', 'dog-house': 'kennel dog', 'bird-bath': 'birds birdbath',
    'rain-barrel': 'water butt rainwater', 'hose-reel': 'hose water',
  };
  const searchText = p => [p.name, ...Object.values(p.styles || {}).map(st => st[0]), ALIASES[p.id] || '']
    .join(' ').toLowerCase();
  function renderLibrary() {
    const q = $('#search').value.trim().toLowerCase();
    const host = $('#categories');
    host.textContent = '';
    for (const cat of CATEGORIES) {
      // A match on the section title shows the whole section.
      const catHit = cat.name.toLowerCase().includes(q);
      const pieces = cat.pieces.filter(p => !p.hidden && (!q || catHit || searchText(p).includes(q)));
      if (!pieces.length) continue;
      const det = document.createElement('details');
      det.open = true;
      det.innerHTML = `<summary><span class="cat-name">${cat.name}</span></summary>`;
      const grid = document.createElement('div');
      grid.className = 'cards';
      for (const p of pieces) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'card';
        b.dataset.type = p.id;
        b.setAttribute('aria-label', `Add ${p.name}`);
        const tw = p.id === 'fence' || p.id === 'trellis' ? 8 : p.id === 'gate' ? 5 : (p.kind === 'custom' || p.kind === 'bed' ? Math.min(p.w, 8) : p.w);
        const th = p.id === 'fence' || p.id === 'trellis' || p.id === 'gate' ? 0.5 : (p.kind === 'custom' || p.kind === 'bed' ? Math.min(p.h, 6) : p.h);
        b.innerHTML = `<span class="thumb"><img alt="" draggable="false" src="${hrefFor(p.id, tw, th)}"></span>` +
          `<span class="name">${p.name}</span>`;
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
    el('path', { d: `M${PX} 0V${PX}M0 ${PX}H${PX}`, stroke: bc().minor, 'stroke-width': 1, fill: 'none' }, minor);
    const major = el('pattern', { id: 'g5', width: PX * 5, height: PX * 5, patternUnits: 'userSpaceOnUse' }, defs);
    el('rect', { width: PX * 5, height: PX * 5, fill: 'url(#g1)' }, major);
    el('path', { d: `M${PX * 5} 0V${PX * 5}M0 ${PX * 5}H${PX * 5}`, stroke: bc().major, 'stroke-width': 1.3, fill: 'none' }, major);

    // Rulers every 5 ft.
    const rulers = el('g', { 'font-family': 'Inter, sans-serif', 'font-size': 11, fill: bc().ruler }, board);
    for (let x = 0; x <= p.w; x += 5) {
      const t = el('text', { x: M.l + x * PX, y: M.t - 8, 'text-anchor': 'middle' }, rulers);
      t.textContent = `${x}′`;
    }
    for (let y = 0; y <= p.h; y += 5) {
      const t = el('text', { x: M.l - 6, y: M.t + y * PX + 4, 'text-anchor': 'end' }, rulers);
      t.textContent = `${y}′`;
    }

    const plotEl = el('g', { id: 'plot', transform: `translate(${M.l} ${M.t})` }, board);
    el('rect', { width: W, height: H, fill: bc().ground }, plotEl);
    el('rect', { width: W, height: H, fill: 'url(#g5)' }, plotEl);
    el('rect', { x: .8, y: .8, width: W - 1.6, height: H - 1.6, fill: 'none', stroke: bc().border, 'stroke-width': 1.6 }, plotEl);

    if (!p.items.length) {
      const t = el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'empty-hint' }, plotEl);
      t.textContent = 'Drag pieces here to start your plan';
      // A small sprout grows above the empty-board hint.
      const sprout = el('g', { transform: `translate(${W / 2} ${H / 2 - 30}) scale(1.8)`, class: 'empty-sprout', 'aria-hidden': 'true' }, plotEl);
      sprout.innerHTML = '<g class="grow"><path d="M0 0V-22" stroke="#4f7049" stroke-width="2.2" stroke-linecap="round" fill="none"/>' +
        '<path d="M0 -12C-4 -20 -13 -21 -17 -17C-13 -12 -5 -11 0 -12Z" fill="#86a47c" stroke="#4f7049" stroke-width="1.2"/>' +
        '<path d="M0 -18C4 -27 13 -28 17 -24C13 -18 5 -17 0 -18Z" fill="#86a47c" stroke="#4f7049" stroke-width="1.2"/></g>';
    }

    // Pieces are cropped at the board edge, so a tree or building can hang over it.
    const layer = el('g', { id: 'pieces', 'clip-path': 'url(#plot-clip)' }, plotEl);
    const order = p.items.map((it, i) => [it, i])
      .sort((a, b) => (DEFS[a[0].type].layer - DEFS[b[0].type].layer) || (a[1] - b[1]));
    const tall = ([it]) => state.sun.on && heightOf(it) > 0;
    for (const o of order) if (!tall(o)) layer.appendChild(pieceEl(o[0]));
    const clip = el('clipPath', { id: 'plot-clip' }, defs);
    el('rect', { width: W, height: H }, clip);
    el('g', { id: 'shadows', opacity: .28, 'clip-path': 'url(#plot-clip)', 'pointer-events': 'none' }, layer);
    for (const o of order) if (tall(o)) layer.appendChild(pieceEl(o[0]));

    el('g', { id: 'sunglow', 'pointer-events': 'none' }, plotEl);
    el('g', { id: 'labels' }, plotEl);
    el('g', { id: 'selection' }, plotEl);
    el('g', { id: 'compass', 'pointer-events': 'none' }, plotEl);
    renderLabels();
    renderSelection();
    renderShadows();
  }

  const transformFor = it => `translate(${it.cx * PX} ${it.cy * PX}) rotate(${it.rot}) translate(${-it.w * PX / 2} ${-it.h * PX / 2})`;

  function pieceEl(it) {
    const def = DEFS[it.type];
    const sways = it.type === 'tree' || it.type === 'bush';
    const g = el('g', { class: 'piece' + (def.bigTree ? ' big-tree' : '') + (isShape(it) ? ' shape' : '') + (sways ? ' sways' : ''), 'data-uid': it.uid });
    if (isShape(it)) {
      g.innerHTML = shapeInner(it.type, it.pts, it.width, it.surface, it.fill);
    } else {
      g.setAttribute('transform', transformFor(it));
      el('image', { href: hrefFor(it.type, it.w, it.h, it), width: it.w * PX, height: it.h * PX, preserveAspectRatio: 'none' }, g);
      el('rect', { width: it.w * PX, height: it.h * PX, fill: 'transparent' }, g);
      if (it.type === 'water-feature') {
        g.classList.add('pond');
        for (let i = 0; i < 2; i++) el('ellipse', { class: 'ripple', cx: it.w * PX * .45, cy: it.h * PX * .55, rx: it.w * PX * .14, ry: it.h * PX * .11 }, g);
      }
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
      g.innerHTML = shapeInner(it.type, it.pts, it.width, it.surface, it.fill);
      if (title) g.appendChild(title);
    } else {
      g.setAttribute('transform', transformFor(it));
      if (artChanged) {
        const [img, hit] = g.children;
        img.setAttribute('href', hrefFor(it.type, it.w, it.h, it));
        for (const n of [img, hit]) { n.setAttribute('width', it.w * PX); n.setAttribute('height', it.h * PX); }
      }
    }
    renderLabels();
    renderSelection();
    renderShadows();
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
      const closed = CLOSED.has(it.type);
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
  // Redraw the panel, and keep keyboard focus on the same control so that Tab order is not lost.
  function renderInspector() {
    const boxes = [$('#plan-settings'), $('#inspector')], active = document.activeElement;
    const box = boxes.find(b => b.contains(active));
    const had = box ? (active.id || (box.id === 'inspector' ? 'insp-title' : 'plan-title')) : null;
    drawPlanSettings();
    drawInspector();
    if (had) ($('#' + had) || $('#insp-title') || $('#plan-title')).focus();
  }

  // The plan's own settings. This panel always shows, above the sun controls.
  function drawPlanSettings() {
    const box = $('#plan-settings'), p = plan();
    box.innerHTML = `<h3 id="plan-title" tabindex="-1">Plan ${state.active}</h3>` +
      '<div class="pair">' +
      `<label class="field">Width (ft)<input id="plan-w" type="number" min="5" max="200" step="1" value="${p.w}"></label>` +
      `<label class="field">Length (ft)<input id="plan-h" type="number" min="5" max="200" step="1" value="${p.h}"></label>` +
      '</div>' +
      `<p class="muted">${(p.w * p.h).toLocaleString()} sq ft</p>` +
      (selected && find(selected) ? '' : '<p class="tip">Select a piece on the board to rotate, resize, or label it.</p>');
    for (const id of ['plan-w', 'plan-h']) {
      $('#' + id).addEventListener('change', () => {
        const w = Math.round(+$('#plan-w').value), h = Math.round(+$('#plan-h').value);
        if (!(w >= 5 && w <= 200 && h >= 5 && h <= 200)) { renderInspector(); return; }
        if (w === p.w && h === p.h) return;
        checkpoint();
        p.w = w; p.h = h;
        for (const item of p.items) { const [cx, cy] = center(item); place(item, cx, cy); }
        save(); renderAll();
      });
    }
  }

  // The selected piece. The panel hides when nothing is selected.
  function drawInspector() {
    const box = $('#inspector');
    const it = selected && find(selected);
    box.hidden = !it;
    if (!it) { box.innerHTML = ''; return; }
    const def = DEFS[it.type];
    // Fixed-size pieces show their size. Resizable pieces show it in their fields.
    let body = isShape(it) || def.resize ? '' : `<p class="muted">${fmt(it.w)} × ${fmt(it.h)}</p>`;
    if (CLOSED.has(it.type)) {
      body = `<p class="muted">Area: ${Math.round(curveArea(it.pts))} sq ft<br>Edge: ${Math.round(curveLength(it.pts, true))} ft</p>`;
    } else if (it.type === 'curved-path') {
      const L = curveLength(it.pts, false);
      body = `<p class="muted">Length: ${Math.round(L)} ft<br>Area: ${Math.round(L * it.width)} sq ft</p>` +
        `<label class="field">Width (ft)<input id="in-pw" type="number" min="1" max="20" step="0.5" value="${it.width}"></label>` +
        '<label class="field">Surface<select id="in-surface">' +
        Object.entries(SURFACES).map(([k, v]) => `<option value="${k}"${k === it.surface ? ' selected' : ''}>${v}</option>`).join('') +
        '</select></label>';
    } else if (resizeMode(it) === 'uniform') {
      body = `<label class="field">${it.type === 'planter' ? 'Diameter' : 'Spread'} (ft)<input id="in-w" type="number" min="1" max="200" step="0.5" value="${it.w}"></label>`;
    } else if (def.resize) {
      body = '<div class="pair">' +
        `<label class="field">${def.resize === 'length' ? 'Length' : 'Width'} (ft)<input id="in-w" type="number" min="1" max="200" step="0.5" value="${it.w}"></label>` +
        (def.resize === 'both' ? `<label class="field">Length (ft)<input id="in-h" type="number" min="1" max="200" step="0.5" value="${it.h}"></label>` : '') +
        '</div>';
    }
    if (def.roofs) {
      body = '<label class="field">Roof<select id="in-roof">' +
        Object.entries(def.roofs).map(([k, v]) => `<option value="${k}"${k === it.roof ? ' selected' : ''}>${v}</option>`).join('') +
        '</select></label>' + body;
    }
    if (def.shapes) {
      body = '<label class="field">Shape<select id="in-shape">' +
        Object.entries(def.shapes).map(([k, v]) => `<option value="${k}"${k === it.shape ? ' selected' : ''}>${v}</option>`).join('') +
        '</select></label>' + body;
    }
    if (def.styles) {
      body = '<label class="field">Style<select id="in-style">' +
        Object.entries(def.styles).map(([k, v]) => `<option value="${k}"${k === it.style ? ' selected' : ''}>${v[0]}</option>`).join('') +
        '</select></label>' + body;
    }
    if (def.fills) {
      body = '<label class="field">Fill<select id="in-fill">' +
        fillsOf(def).map(k => `<option value="${k}"${k === it.fill ? ' selected' : ''}>${FILLS[k][0]}</option>`).join('') +
        '</select></label>' +
        (def.raisable ? `<label class="check"><input id="in-raised" type="checkbox"${it.raised ? ' checked' : ''}> Raised bed</label>` : '') +
        body;
    }
    if (state.sun.on && !isShape(it)) {
      body += `<label class="field">Height (ft)<input id="in-height" type="number" min="0" max="200" step="0.5" value="${heightOf(it)}"></label>`;
    }
    const tip = isShape(it)
      ? '<p class="tip">Drag a point to reshape. Click the edge to add a point. Select a point and press Delete to remove it.</p>'
      : '';
    box.innerHTML = `<h3 id="insp-title" tabindex="-1">${def.name}</h3>${body}` +
      `<label class="field">Label<input id="in-label" type="text" maxlength="40" placeholder="${it.type === 'building' ? 'For example: Garage' : 'For example: Tomatoes'}"></label>` +
      '<div class="actions">' +
      '<button id="act-rotate">Rotate 45° <kbd>R</kbd></button><button id="act-dup">Duplicate <kbd>⌘D</kbd></button></div>' +
      '<div class="layer-row"><span>Layer</span><button id="act-front" class="quiet">Forward</button><button id="act-back" class="quiet">Back</button></div>' +
      '<button id="act-delete" class="danger block">Delete</button>' +
      '<p class="tip">Arrow keys move 6 in. Shift + arrow moves 5 ft.</p>' + tip;
    $('#in-label').value = it.label || '';

    $('#in-label').addEventListener('change', e => edit(i => { i.label = e.target.value.trim(); }));
    for (const id of ['in-w', 'in-h']) {
      const input = $('#' + id);
      if (!input) continue;
      input.addEventListener('change', () => {
        const v = Math.min(Math.max(snap(+input.value || 1), 1), 200);
        edit(i => {
          if (id === 'in-w') i.w = v; else i.h = v;
          if (resizeMode(i) === 'uniform') i.h = i.w;
          place(i, i.cx, i.cy);
        });
      });
    }
    $('#in-pw')?.addEventListener('change', e => {
      const v = Math.min(Math.max(snap(+e.target.value || 1), 1), 20);
      edit(i => { i.width = v; });
    });
    $('#in-height')?.addEventListener('change', e => {
      const v = Math.min(Math.max(snap(+e.target.value || 0), 0), 200);
      edit(i => { i.height = v; });
    });
    $('#in-fill')?.addEventListener('change', e => edit(i => { i.fill = e.target.value; }));
    $('#in-raised')?.addEventListener('change', e => edit(i => { i.raised = e.target.checked; }));
    $('#in-style')?.addEventListener('change', e => edit(i => {
      i.style = e.target.value;
      const size = !DEFS[i.type].resize && styleSize(DEFS[i.type], i.style);
      if (size) { [i.w, i.h] = size; place(i, i.cx, i.cy); }
    }));
    $('#in-roof')?.addEventListener('change', e => edit(i => { i.roof = e.target.value; }));
    $('#in-shape')?.addEventListener('change', e => edit(i => {
      i.shape = e.target.value;
      if (resizeMode(i) === 'uniform') { i.h = i.w = Math.max(i.w, i.h); place(i, i.cx, i.cy); }
    }));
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
      const k = Math.SQRT1_2, r2 = v => Math.round(v * 100) / 100;
      it.pts = it.pts.map(([x, y]) => [r2(cx + k * (x - cx) - k * (y - cy)), r2(cy + k * (x - cx) + k * (y - cy))]);
      place(it, cx, cy);
      return;
    }
    it.rot = (it.rot + 45) % 360;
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
    settle(copy.uid);
  }
  // Small motion for placed and deleted pieces. It is skipped when the system asks for reduced motion.
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function settle(id) {
    const g = board.querySelector(`[data-uid="${id}"]`);
    if (!g || calm()) return;
    g.classList.remove('settle');
    void g.getBBox();
    g.classList.add('settle');
    g.addEventListener('animationend', () => g.classList.remove('settle'), { once: true });
  }
  function shrinkAway(gone) {
    const layer = board.querySelector('#pieces');
    if (!gone || !layer || calm()) return;
    gone.removeAttribute('data-uid');
    gone.classList.add('leaving');
    layer.appendChild(gone);
    setTimeout(() => gone.remove(), 300);
  }
  function deleteSelected() {
    const it = selected && find(selected);
    if (!it) return;
    const gone = board.querySelector(`[data-uid="${it.uid}"]`)?.cloneNode(true);
    checkpoint();
    plan().items = plan().items.filter(i => i !== it);
    select(null);
    save(); renderAll();
    shrinkAway(gone);
  }
  function deletePoint() {
    const it = selected && find(selected);
    const min = it && CLOSED.has(it.type) ? 3 : 2;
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
      const pts = SHAPE_POINTS[type];
      it = { uid: uid(), type, pts: pts.map(p => [...p]), label: '' };
      if (type === 'curved-path') { it.width = 3; it.surface = 'gravel'; }
      if (def.fills) it.fill = 'flowers';
    } else {
      it = { uid: uid(), type, cx: 0, cy: 0, w: def.w, h: def.h, rot: 0, label: '' };
      if (def.styles) it.style = styleOf(def);
      if (def.fills) it.fill = fillsOf(def)[0];
      if (def.shapes) it.shape = Object.keys(def.shapes)[0];
      if (def.roofs) it.roof = Object.keys(def.roofs)[0];
      if (def.raisable) it.raised = false;
    }
    place(it, cx, cy);
    plan().items.push(it);
    select(it.uid);
    save(); renderAll();
    settle(it.uid);
  }
  // Insert a point where the user clicked on the edge of a selected curved shape.
  function tryInsertPoint(it, f) {
    const closed = CLOSED.has(it.type);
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
    if (d.moved) { checkpoint(d.before); save(); if (d.mode === 'move') settle(d.it.uid); }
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
        const b = ptsBox(SHAPE_POINTS[def.id]), pad = CLOSED.has(def.id) ? 0.3 : 1.8;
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
    if (card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      addPiece(card.dataset.type, plan().w / 2, plan().h / 2);
      // Move to the new piece's details, so the next Tab reaches its settings.
      $('#insp-title').focus();
    }
  });

  /* ---------- Keyboard ---------- */
  document.addEventListener('keydown', e => {
    if (previewDialog.open) return;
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
      if (document.querySelector('details.menu[open]')) return; // Escape closes the menu first.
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
    // With no trees in the plan, the button has nothing to do.
    const hasTrees = plan().items.some(i => DEFS[i.type].bigTree), faded = hasTrees && state.fadeTrees;
    $('#trees').disabled = !hasTrees;
    $('#trees').setAttribute('aria-pressed', String(faded));

    $('#sun').setAttribute('aria-pressed', String(state.sun.on));
    $('#undo').disabled = !undoStack.length;
    $('#redo').disabled = !redoStack.length;
    const p = plan();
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
  // Sun & shade has the same controls in 2D and in the 3D preview, and they share one setting.
  $('#sun').onclick = $('#preview-sun').onclick = () => {
    state.sun.on = !state.sun.on;
    if (!state.sun.on && playFrame) stopPlay();
    save(); renderAll();
  };
  const sunSet = (patch, store = true) => {
    Object.assign(state.sun, patch);
    if (store) save();
    renderShadows();
  };
  for (const id of ['#sun-time', '#preview-time']) $(id).addEventListener('input', e => { stopPlay(); sunSet({ minutes: +e.target.value }); });
  $('#sun-north').addEventListener('input', e => sunSet({ north: +e.target.value }));
  $('#sun-lat').addEventListener('change', e => {
    const v = Math.min(Math.max(Math.round((+e.target.value || 0) * 10) / 10, -66), 66);
    sunSet({ lat: v });
  });
  $('#sun-date').addEventListener('change', e => { if (e.target.value) sunSet({ date: e.target.value.slice(5) }); });
  document.querySelectorAll('[data-season]').forEach(b => b.addEventListener('click', () => sunSet({ date: b.dataset.season })));
  // If the browser does not share a location, offer a ZIP code field. The ZIP code stays in this browser.
  const askZip = msg => {
    $('.sun-setup').open = true;
    $('#sun-zip-wrap').hidden = false;
    $('#sun-zip-note').textContent = msg;
    $('#sun-zip').focus();
  };
  $('#sun-locate').onclick = () => {
    if (!navigator.geolocation) { askZip('This browser cannot share a location. Type your ZIP code instead.'); return; }
    navigator.geolocation.getCurrentPosition(
      pos => { $('#sun-zip-wrap').hidden = true; sunSet({ lat: Math.round(pos.coords.latitude * 10) / 10 }); },
      () => askZip('Location is off. Type your ZIP code instead.'),
      { maximumAge: 864e5, timeout: 10000 });
  };
  $('#sun-zip').addEventListener('input', e => {
    const zip = e.target.value.replace(/\D/g, '').slice(0, 5);
    if (zip !== e.target.value) e.target.value = zip;
    if (zip.length < 5) return;
    const lat = window.ZIP_LAT(zip);
    if (lat === null) { $('#sun-zip-note').textContent = 'That ZIP code is not in the list. Type your latitude instead.'; return; }
    sunSet({ lat });
    $('#sun-zip-note').textContent = `Latitude set to ${lat}° for ${zip}.`;
  });
  let playFrame = null;
  const playButtons = () => [$('#sun-play'), $('#preview-play')];
  function stopPlay() {
    if (playFrame) cancelAnimationFrame(playFrame);
    playFrame = null;
    playButtons().forEach(b => { b.textContent = 'Play day'; });
    save();
  }
  $('#sun-play').onclick = $('#preview-play').onclick = () => {
    if (playFrame) { stopPlay(); return; }
    const min = +$('#sun-time').min, max = +$('#sun-time').max;
    if (state.sun.minutes >= max) state.sun.minutes = min;
    playButtons().forEach(b => { b.textContent = 'Pause'; });
    let last = performance.now();
    const step = now => {
      // One day plays in about 12 seconds.
      const m = state.sun.minutes + (now - last) * (max - min) / 12000;
      last = now;
      if (m >= max) { sunSet({ minutes: max }, false); stopPlay(); return; }
      sunSet({ minutes: m }, false);
      playFrame = requestAnimationFrame(step);
    };
    playFrame = requestAnimationFrame(step);
  };
  $('#copy').onclick = () => {
    const other = state.active === 'A' ? 'B' : 'A';
    if (state.plans[other].items.length && !confirm(`Replace Plan ${other} with a copy of Plan ${state.active}? You can undo this.`)) return;
    checkpoint();
    state.plans[other] = JSON.parse(JSON.stringify(plan()));
    state.active = other;
    select(null);
    save(); renderAll();
    toast(`Planted a copy in Plan ${other}. 🌱`);
  };
  $('#clear').onclick = () => {
    if (!plan().items.length) return;
    if (!confirm(`Remove every piece from Plan ${state.active}? You can undo this.`)) return;
    checkpoint();
    plan().items = [];
    select(null);
    save(); renderAll();
    toast(`Plan ${state.active} is fresh soil again. Press Undo to bring it back.`);
  };

  // Menus in the toolbar close after a choice, on a click outside, or with Escape.
  const menus = [...document.querySelectorAll('details.menu')];
  menus.forEach(m => m.querySelectorAll('.menu-list button').forEach(b => b.addEventListener('click', () => { m.open = false; })));
  document.addEventListener('click', e => menus.forEach(m => { if (!m.contains(e.target)) m.open = false; }));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = menus.find(m => m.open);
    if (open) { open.open = false; open.querySelector('summary').focus(); }
  });

  // Export PNG: inline the piece art so the image is self-contained.
  const svgCache = {};
  // Draw a copy of the board into a canvas. Piece art is inlined first, because an SVG image cannot load other files.
  async function drawSvg(svg, vw, vh, scale, background) {
    // Pond ripples are hidden by page styles, which do not reach an SVG drawn as an image.
    svg.querySelectorAll('.ripple').forEach(n => n.remove());
    for (const img of svg.querySelectorAll('image')) {
      const href = img.getAttribute('href');
      if (href.startsWith('data:')) continue;
      if (!svgCache[href]) svgCache[href] = await (await fetch(href)).text();
      img.setAttribute('href', dataUri(svgCache[href]));
    }
    svg.setAttribute('width', vw * scale);
    svg.setAttribute('height', vh * scale);
    const img = new Image();
    img.src = dataUri(new XMLSerializer().serializeToString(svg));
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vw * scale); canvas.height = Math.round(vh * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  $('#png').onclick = async () => {
    boardMode = 'light'; renderBoard();
    const clone = board.cloneNode(true);
    boardMode = null; renderBoard();
    clone.querySelector('#selection')?.remove();
    clone.querySelector('.empty-hint')?.remove();
    if (state.fadeTrees) clone.querySelectorAll('.big-tree').forEach(n => n.setAttribute('opacity', '0.22'));
    clone.querySelectorAll('.piece-label').forEach(t => {
      t.setAttribute('style', 'font: 600 13px Inter, sans-serif; fill: #243c32; paint-order: stroke; stroke: #faf7ee; stroke-width: 4px');
    });
    const [vw, vh] = boardSize();
    const canvas = await drawSvg(clone, vw, vh, 2, '#faf7ee');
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
    boardMode = 'light'; renderBoard();
    const [vw, vh] = boardSize();
    board.style.width = `${vw / PX / 4}in`;
    board.style.height = `${vh / PX / 4}in`;
  });
  window.addEventListener('afterprint', () => { board.style.width = ''; board.style.height = ''; boardMode = null; renderBoard(); });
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
        if (pts.length < (CLOSED.has(i.type) ? 3 : 2)) continue;
        Object.assign(base, { pts });
        if (i.type === 'curved-path') Object.assign(base, { width: num(i.width, 1, 20, 3), surface: SURFACES[i.surface] ? i.surface : 'gravel' });
        if (def.fills) base.fill = FILLS[i.fill] ? i.fill : 'flowers';
      } else {
        const rot = [0, 45, 90, 135, 180, 225, 270, 315].includes(+i.rot) ? +i.rot : 0;
        Object.assign(base, {
          cx: num(i.cx, 0, w, w / 2), cy: num(i.cy, 0, h, h / 2), rot,
          w: def.resize ? num(i.w, 1, 200, def.w) : def.w,
          h: def.resize === 'both' ? num(i.h, 1, 200, def.h) : def.h,
        });
        if (def.styles) base.style = styleOf(def, i.style);
        if (def.fills) base.fill = fillFor(def, i.fill);
        if (def.shapes) base.shape = def.shapes[i.shape] ? i.shape : Object.keys(def.shapes)[0];
        if (def.roofs) base.roof = def.roofs[i.roof] ? i.roof : Object.keys(def.roofs)[0];
        if (resizeMode(base) === 'uniform') base.h = base.w;
        const size = !def.resize && styleSize(def, base.style);
        if (size) [base.w, base.h] = size;
        if (def.raisable) base.raised = i.raised === true;
        if (i.height !== undefined && Number.isFinite(+i.height)) base.height = num(i.height, 0, 200, 0);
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
    if (!plan().items.length) { toast('Plant a few pieces before you share this plan.'); return; }
    const url = `${location.origin}${location.pathname}#plan=${await encodePlan(plan())}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Garden plan', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast(`Seeds packed: the link to Plan ${state.active} is copied. Paste it in a text or email. Changes you make later are not in this link.`);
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
      toast(`The shared plan is now growing in Plan ${into}. 🌱`);
    }
    incoming = null;
    $('#shared-banner').hidden = true;
    history.replaceState(null, '', location.pathname);
  });
  window.addEventListener('hashchange', checkSharedLink);

  $('#search').addEventListener('input', renderLibrary);

  // Light and dark mode. The choice is kept in this browser.
  function syncTheme() {
    const dark = document.documentElement.dataset.theme === 'dark';
    $('#theme').setAttribute('aria-pressed', String(dark));
    $('#theme').title = dark ? 'Light mode' : 'Dark mode';
  }
  $('#theme').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('garden-planner-theme', next); } catch (e) {}
    syncTheme();
    renderBoard();
  };
  syncTheme();

  function renderAll() { renderToolbar(); renderBoard(); renderInspector(); }

  renderLibrary();
  renderAll();
  checkSharedLink();
})();
