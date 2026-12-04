import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from './vendor/three/BufferGeometryUtils.js';

// Flat pieces. Their 2D drawing covers the 3D ground, and their thin slabs show that drawing on top.
export const GROUND_TYPES = new Set(['patio', 'deck', 'lawn', 'curved-path', 'curved-bed', 'lounging-blanket', 'sunbathing-towel', 'water-feature']);
// Pieces that wear their own 2D art on their top face.
const ART_TYPES = new Set(['bed', 'planter', 'round-table', 'rect-table', 'bench', 'fire-pit', 'jacuzzi', 'sandbox', 'trampoline', 'ac-unit', 'bin', 'rain-barrel', 'bbq']);
export const wantsArt = it => ART_TYPES.has(it.type) && !(it.type === 'bbq' && it.style === 'kettle');

// Colors from the 2D piece art.
const C = {
  paper: '#f4f1e8', edge: '#e3dccb', cream: '#fcf2de', tan: '#e3cca8', plank: '#dfc5a2', pale: '#f2e5cc',
  wood: '#bc986f', woodMid: '#ac8869', woodDark: '#8b6a48', leaf: '#a9c49a', leafLight: '#c4d6b8', leafMid: '#b6cea6',
  leafDeep: '#86a47c', blush: '#efcfc4', rose: '#e3a593', glass: '#c9e0e6', steel: '#7fa3ab', water: '#b8d3da',
  charcoal: '#6b655c', stone: '#dad8cf', stoneDark: '#b9b2a4', soil: '#9a775d', dark: '#56534a', roof: '#d6b38c',
};
const FLOWERS = [C.blush, C.rose, C.cream];
const SKIN = ['#eabf9d', '#c48d6a', '#d6a082'], HAIR = ['#694434', '#3f3328', '#b08a5a'];
const SHIRTS = [C.leafLight, C.tan, C.blush, C.glass], TROUSERS = ['#6b655c', '#7b8270', '#8a7a68'];
const LYING = new Set(['sunbathing', 'reclining-in-hammock', 'lounging', 'floating']);
// People lying down rest on these pieces, at this fraction of the piece height.
const PERCHES = { hammock: .36, sunlounger: .55 };

// Heights in feet for pieces that the 2D sun does not give a height.
const DEFAULT_HEIGHTS = {
  patio: .25, deck: .7, lawn: .08, 'curved-path': .1, 'curved-bed': .2, 'lounging-blanket': .05, 'sunbathing-towel': .05,
  'water-feature': .06, gate: 6, bench: 1.5, sofa: 2.8, 'lounge-chair': 2.8, sunlounger: 2, hammock: 4, 'dining-set': 3,
  'round-table': 2.5, 'rect-table': 2.5, bbq: 3.5, 'fire-pit': 1.3, jacuzzi: 3, sandbox: .8, bike: 3.5, wheelbarrow: 2.5,
  'hose-reel': 2.5, dog: 2, cat: 1.2, 'bird-bath': 2.5, 'sitting-cross-legged': 3, sunbathing: .8,
  'reclining-in-hammock': 1, lounging: .8, floating: .8,
};
const SIDES = {
  patio: '#d8c9ad', deck: C.wood, lawn: C.leaf, 'curved-bed': C.soil, 'lounging-blanket': '#cfa683',
  'sunbathing-towel': '#86afa4', 'water-feature': '#9fbfc6',
  gravel: '#c9bea8', pavers: '#c6b293', stones: '#bdb6a6', bark: '#a47a54',
};
// Top colors for flat pieces when there is no 2D drawing to show.
const TOPS = {
  patio: '#ece2cf', deck: '#e8d1ae', lawn: '#e3ecd6', 'curved-path': '#e6dfcf', 'curved-bed': '#f1f0e6',
  'lounging-blanket': '#e4c2a2', 'sunbathing-towel': '#c6ddd5', 'water-feature': C.glass,
};
const UP = new THREE.Vector3(0, 1, 0);

// The direction toward the sun. With north at 0, north is the top of the board (-z).
export function sunVector(alt, az, north = 0) {
  const a = THREE.MathUtils.degToRad(alt), b = THREE.MathUtils.degToRad(north + az);
  return new THREE.Vector3(Math.sin(b) * Math.cos(a), Math.sin(a), -Math.cos(b) * Math.cos(a));
}

// The same random numbers for a piece every time, so the view does not change between openings.
function seeded(seed) {
  let a = 0;
  for (const ch of String(seed)) a = Math.imul(a ^ ch.charCodeAt(0), 2654435761);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function inside(x, z, points) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, zi] = points[i], [xj, zj] = points[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
// Whether a point is on a rectangular piece, which may be rotated.
function onPiece(it, x, z) {
  const r = (it.rot || 0) * Math.PI / 180, dx = x - it.cx, dz = z - it.cy;
  return Math.abs(dx * Math.cos(r) + dz * Math.sin(r)) <= it.w / 2 && Math.abs(-dx * Math.sin(r) + dz * Math.cos(r)) <= it.h / 2;
}
const centroid = points => points.reduce(([x, z], p) => [x + p[0] / points.length, z + p[1] / points.length], [0, 0]);

// The outline of a path of some width, with round ends like the 2D path.
function ribbon(points, width) {
  const r = width / 2, left = [], right = [], normals = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    normals.push(Math.atan2(dx / length, -dz / length));
    left.push([points[i][0] - dz / length * r, points[i][1] + dx / length * r]);
    right.push([points[i][0] + dz / length * r, points[i][1] - dx / length * r]);
  }
  const arc = (p, from, to) => Array.from({ length: 7 }, (_, k) => {
    const t = from + (to - from) * (k + 1) / 8;
    return [p[0] + Math.cos(t) * r, p[1] + Math.sin(t) * r];
  });
  const last = points.length - 1;
  return [...left, ...arc(points[last], normals[last], normals[last] - Math.PI), ...right.reverse(),
    ...arc(points[0], normals[0] + Math.PI, normals[0])];
}

// A roof over a unit footprint, from the eaves at y0 to a ridge at y1 along the longer side.
// A hip roof slopes on all four sides, like the 2D building. Otherwise the ends are gables.
function roofGeometry(w, d, y0, y1, hip = true) {
  const alongX = w >= d, a = hip ? Math.min(w, d) / 2 / Math.max(w, d) : 0;
  const [p, q] = alongX ? [[-.5 + a, y1, 0], [.5 - a, y1, 0]] : [[0, y1, -.5 + a], [0, y1, .5 - a]];
  const A = [-.5, y0, -.5], B = [.5, y0, -.5], Cc = [.5, y0, .5], D = [-.5, y0, .5];
  const faces = alongX
    ? [D, Cc, q, D, q, p, B, A, p, B, p, q, A, D, p, Cc, B, q]
    : [A, D, q, A, q, p, Cc, B, p, Cc, p, q, D, Cc, q, B, A, p];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(faces.length * 2).fill(0), 2));
  geometry.computeVertexNormals();
  return geometry;
}

// A ball with round bumps all over, like the scalloped edge of the 2D trees and bushes.
let cloudShape = null;
function cloudGeometry() {
  if (cloudShape) return cloudShape;
  const ball = new THREE.IcosahedronGeometry(.5, 5);
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  const geometry = mergeVertices(ball), p = geometry.attributes.position, d = new THREE.Vector3();
  ball.dispose();
  const lobes = Array.from({ length: 30 }, (_, i) => {
    const y = 1 - (i + .5) / 15, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    const bump = Math.max(...lobes.map(c => Math.exp((d.dot(c) - 1) * 18)));
    d.multiplyScalar(.5 * (.82 + .18 * bump));
    p.setXYZ(i, d.x, d.y, d.z);
  }
  geometry.computeVertexNormals();
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(p.count * 2).fill(0), 2));
  cloudShape = geometry;
  return geometry;
}

// Coordinates are feet: board x -> world x, board y -> world z, height -> world y. The ground is at y = 0.
export function buildGarden(plan, { fadeTrees = false, anisotropy = 1 } = {}) {
  const root = new THREE.Group();
  const materials = new Map(), textures = new Map();
  const shapes = {
    box: new THREE.BoxGeometry(1, 1, 1),
    plane: new THREE.PlaneGeometry(1, 1),
    sphere: new THREE.SphereGeometry(.5, 20, 14),
    cylinder: new THREE.CylinderGeometry(.5, .5, 1, 24),
    tube: new THREE.CylinderGeometry(.5, .5, 1, 32, 1, true),
    trunk: new THREE.CylinderGeometry(.32, .5, 1, 14),
    cone: new THREE.ConeGeometry(.5, 1, 20),
    disc: new THREE.CircleGeometry(.5, 32).rotateX(-Math.PI / 2),
    wheel: new THREE.TorusGeometry(.5, .04, 8, 32),
  };

  function texture(image) {
    if (!textures.has(image)) {
      const t = new THREE.Texture(image);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = anisotropy;
      t.needsUpdate = true;
      textures.set(image, t);
    }
    return textures.get(image);
  }
  // plain: no ink lines. soft: light ink inside the shape, like the inner lines of the 2D plant art. shadow: false lets light through, as for glass.
  function mat(color, { opacity = 1, map = null, side = THREE.FrontSide, plain = false, soft = false, flat = false, glow = false, colors = false, shadow = true } = {}) {
    const key = [color, opacity, map?.uuid, side, plain, soft, flat, glow, colors, shadow].join();
    if (!materials.has(key)) {
      const options = { color, map, side, opacity, transparent: opacity < 1, depthWrite: opacity === 1, vertexColors: colors };
      const m = glow ? new THREE.MeshBasicMaterial(options) : new THREE.MeshLambertMaterial({ ...options, flatShading: flat });
      Object.assign(m.userData, { plain, soft, shadow });
      materials.set(key, m);
    }
    return materials.get(key);
  }
  const leaf = color => mat(color, { soft: true });

  let parts = null; // Meshes of the piece being built. They are merged by material when it is done.
  function part(parent, shape, color, x, y, z, sx, sy, sz) {
    const material = Array.isArray(color) || typeof color !== 'string' ? color : mat(color);
    const mesh = new THREE.Mesh(typeof shape === 'string' ? shapes[shape] : shape, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = [material].flat()[0].userData.shadow !== false;
    mesh.receiveShadow = true;
    parent.add(mesh);
    if (parts && !Array.isArray(material)) parts.push(mesh);
    return mesh;
  }
  // One mesh per material keeps the draw calls few, so shadows and ink lines stay quick.
  function merge(g) {
    const byMaterial = new Map(), matrix = new THREE.Matrix4();
    for (const mesh of parts) {
      const parent = mesh.parent;
      mesh.updateMatrix();
      parent.updateMatrix();
      matrix.copy(mesh.matrix);
      if (parent !== g) matrix.premultiply(parent.matrix);
      if (!byMaterial.has(mesh.material)) byMaterial.set(mesh.material, []);
      byMaterial.get(mesh.material).push([mesh.geometry, matrix.clone()]);
      parent.remove(mesh);
    }
    for (const [material, list] of byMaterial) {
      // Shapes with shared corners stay that way when all of them have them, which keeps them small.
      const indexed = list.every(([geometry]) => geometry.index);
      const pieces = list.map(([geometry, m]) => (indexed || !geometry.index ? geometry.clone() : geometry.toNonIndexed()).applyMatrix4(m));
      const geometry = mergeGeometries(pieces);
      if (!geometry) throw new Error(`Could not merge the parts of ${g.name}`);
      pieces.forEach(piece => piece.dispose());
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = material.userData.shadow !== false;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    for (const child of [...g.children]) if (child.isGroup && !child.children.length) g.remove(child);
    parts = null;
  }

  // The model base. Its top shows the whole 2D drawing, rulers included.
  const art = plan.ground;
  const [x0, z0, x1, z1] = art ? [art.x0, art.z0, art.x1, art.z1] : [-1, -1, plan.w + 1, plan.h + 1];
  const drawing = art?.image ? mat('#ffffff', { map: texture(art.image) }) : null;
  const edge = mat(C.edge);
  const base = part(root, 'box', [edge, edge, drawing || mat(C.paper), edge, edge, edge], (x0 + x1) / 2, -.4, (z0 + z1) / 2, x1 - x0, .8, z1 - z0);
  base.name = 'ground';
  base.castShadow = false;
  // Map garden points to the drawing, so a slab shows the part of the drawing it covers.
  function drape(geometry, matrix) {
    const position = geometry.attributes.position, uv = geometry.attributes.uv, v = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      if (matrix) v.applyMatrix4(matrix);
      uv.setXY(i, (v.x - x0) / (x1 - x0), 1 - (v.z - z0) / (z1 - z0));
    }
  }

  // Flat pieces stack in 2D order, and other pieces stand on top of them.
  const surfaces = [];
  const supportAt = (x, z) => surfaces.reduce((top, s) => (s.inside(x, z) ? Math.max(top, s.top) : top), 0);
  const order = plan.items.map((it, i) => [it, i]).sort((a, b) => (a[0].layer || 0) - (b[0].layer || 0) || a[1] - b[1]).map(([it]) => it);
  for (const it of order) if (GROUND_TYPES.has(it.type)) surface(it);
  for (const it of order) if (!GROUND_TYPES.has(it.type)) piece(it);

  function group(it) {
    const g = new THREE.Group();
    g.name = it.type;
    g.userData.uid = it.uid;
    root.add(g);
    return g;
  }
  function plant(parent, fill, x, y, z, s, k) {
    if (fill === 'flowers') {
      part(parent, 'sphere', leaf(C.leaf), x, y + .2 * s, z, .8 * s, .5 * s, .8 * s);
      part(parent, 'sphere', leaf(FLOWERS[k % 3]), x, y + .45 * s, z, .45 * s, .32 * s, .45 * s);
    } else if (fill === 'vegetables') {
      part(parent, 'sphere', leaf(C.leafDeep), x, y + .22 * s, z, .7 * s, .5 * s, .7 * s);
      part(parent, 'sphere', leaf(C.leaf), x, y + .42 * s, z, .38 * s, .32 * s, .38 * s);
    } else {
      part(parent, 'sphere', leaf(k % 2 ? C.leaf : C.leafLight), x, y + .28 * s, z, .85 * s, .62 * s, .85 * s);
    }
  }

  function surface(it) {
    const g = group(it), thickness = it.modelHeight ?? DEFAULT_HEIGHTS[it.type];
    // A pond is a shape within its footprint, so the drawing on the ground shows it better than a rectangular slab.
    if (it.type === 'water-feature' && drawing) return;
    const side = mat(SIDES[it.type === 'curved-path' ? it.surface || 'gravel' : it.type] || SIDES.gravel);
    const top = drawing || mat(TOPS[it.type]);
    if (it.outline) {
      const points = it.type === 'curved-path' ? ribbon(it.outline, it.width) : it.outline;
      const bottom = supportAt(...centroid(points));
      const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 1 })
        .rotateX(-Math.PI / 2).translate(0, bottom, 0);
      drape(geometry);
      part(g, geometry, [top, side], 0, 0, 0, 1, 1, 1);
      surfaces.push({ inside: (x, z) => inside(x, z, points), top: bottom + thickness });
      if (it.type === 'curved-bed') {
        const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
        const bx0 = Math.min(...xs), bx1 = Math.max(...xs), bz0 = Math.min(...zs), bz1 = Math.max(...zs);
        const step = Math.max(1.2, Math.sqrt((bx1 - bx0) * (bz1 - bz0) / 70));
        parts = [];
        let k = 0;
        for (let x = bx0 + step / 2; x < bx1; x += step) {
          for (let z = bz0 + step / 2; z < bz1; z += step) {
            if (inside(x, z, points)) plant(g, it.fill, x, bottom + thickness, z, 1, k++);
          }
        }
        merge(g);
      }
      return;
    }
    const bottom = supportAt(it.cx, it.cy);
    g.position.set(it.cx, bottom, it.cy);
    g.rotation.y = -(it.rot || 0) * Math.PI / 180;
    g.scale.set(it.w, thickness, it.h);
    const geometry = shapes.box.clone().translate(0, .5, 0);
    g.updateMatrix();
    drape(geometry, g.matrix);
    part(g, geometry, [side, side, top, side, side, side], 0, 0, 0, 1, 1, 1);
    surfaces.push({ inside: (x, z) => onPiece(it, x, z), top: bottom + thickness });
  }

  function piece(it) {
    const g = group(it);
    const H = it.modelHeight ?? (it.type === 'bed' ? (it.raised ? 1.5 : .35) : DEFAULT_HEIGHTS[it.type] ?? 2);
    const perch = LYING.has(it.type) && plan.items.find(o => PERCHES[o.type] && onPiece(o, it.cx, it.cy));
    const lift = perch ? (perch.modelHeight ?? DEFAULT_HEIGHTS[perch.type]) * PERCHES[perch.type] : 0;
    g.position.set(it.cx, Math.max(supportAt(it.cx, it.cy), lift), it.cy);
    g.rotation.y = -(it.rot || 0) * Math.PI / 180;
    g.scale.set(it.w, H, it.h);
    g.userData.grow = true;
    // Parts in feet keep their shape at any piece size. Other parts fill the footprint (x, z) and height (y) from -0.5 to 0.5 and 0 to 1.
    const ft = new THREE.Group();
    ft.scale.set(1 / it.w, 1 / Math.max(H, .001), 1 / it.h);
    g.add(ft);
    parts = [];
    model(it, g, ft, H, it.w, it.h);
    merge(g);
  }

  function model(it, g, ft, H, W, D) {
    const random = seeded(it.uid);
    const pick = list => list[Math.floor(random() * list.length)];
    const box = (c, x, y, z, w, h, d) => part(g, 'box', c, x, y, z, w, h, d);
    const ball = (c, x, y, z, w, h, d) => part(g, 'sphere', c, x, y, z, w, h, d);
    const fbox = (c, x, y, z, w, h, d) => part(ft, 'box', c, x, y, z, w, h, d);
    const fball = (c, x, y, z, r) => part(ft, 'sphere', c, x, y, z, 2 * r, 2 * r, 2 * r);
    const fcyl = (c, x, y, z, r, h) => part(ft, 'cylinder', c, x, y, z, 2 * r, h, 2 * r);
    // A rounded rod in feet, from a to b.
    const limb = (c, a, b, r) => {
      const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from);
      const rod = part(ft, 'cylinder', c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 2 * r, dir.length(), 2 * r);
      rod.quaternion.setFromUnitVectors(UP, dir.normalize());
      fball(c, ...b, r);
      return rod;
    };
    const legs = (top, c, ix, iz, t = .18) => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) fbox(c, sx * ix, top / 2, sz * iz, t, top, t);
    };
    // A lone top face, such as a table top, also casts a shadow from its front.
    const artTop = fallback => (it.art ? Object.assign(mat('#ffffff', { map: texture(it.art) }), { shadowSide: THREE.DoubleSide }) : mat(fallback, { side: THREE.DoubleSide }));
    // A box with the piece's 2D art on top, in footprint units.
    const artBox = (side, y0, y1, fallback = side) => {
      const s = mat(side);
      part(g, 'box', [s, s, artTop(fallback), s, s, s], 0, (y0 + y1) / 2, 0, 1, y1 - y0, 1);
    };
    const artDisc = (side, y0, y1, fallback = side) => {
      part(g, 'tube', mat(side, { side: THREE.DoubleSide }), 0, (y0 + y1) / 2, 0, 1, y1 - y0, 1);
      part(g, 'disc', artTop(fallback), 0, y1, 0, 1, 1, 1);
    };
    const roof = (y0, color, hip) => part(g, roofGeometry(W, D, y0, 1, hip), mat(color, { side: THREE.DoubleSide }), 0, 0, 0, 1, 1, 1);

    switch (it.type) {
      case 'tree': {
        // The canopy spans the top 70% of the height, as for the 2D shadow.
        const o = fadeTrees ? { opacity: .22, plain: true } : { soft: true };
        const R = W / 2, y0 = H * .3, ch = H - y0, trunk = Math.max(W * .04, .35);
        part(ft, 'trunk', mat(C.woodMid, fadeTrees ? o : {}), 0, (y0 + ch * .3) / 2, 0, 2 * trunk, y0 + ch * .3, 2 * trunk);
        // One round canopy with a scalloped edge, like the 2D tree, and a smaller one for a less even outline.
        const tone = mat(pick([C.leaf, C.leafMid]), o), spin = random() * Math.PI * 2;
        part(ft, cloudGeometry(), tone, 0, y0 + ch * .5, 0, 2 * R, ch, 2 * R).rotation.y = spin;
        part(ft, cloudGeometry(), mat(C.leafLight, o), Math.cos(spin) * R * .35, y0 + ch * .68, Math.sin(spin) * R * .35, R * 1.1, ch * .55, R * 1.1).rotation.y = -spin;
        break;
      }
      case 'bush': {
        const flowering = it.style === 'flowering';
        part(g, cloudGeometry(), leaf(flowering ? '#f2d6cc' : pick([C.leaf, C.leafMid])), 0, .48, 0, .96, .96, .96).rotation.y = random() * 6;
        if (flowering) {
          const spin = random() * Math.PI * 2;
          for (let k = 0; k < 12; k++) {
            const a = spin + k * 2.4, e = .2 + (k % 4) * .3;
            ball(leaf(C.rose), Math.cos(a) * Math.cos(e) * .46, .48 + Math.sin(e) * .46, Math.sin(a) * Math.cos(e) * .46, .09, .09, .09);
          }
        }
        break;
      }
      case 'hedge': {
        box(leaf('#93b585'), 0, .36, 0, .97, .72, .9);
        const n = Math.max(1, Math.round(W / D));
        for (let k = 0; k < n; k++) ball(leaf(k % 2 ? C.leafLight : C.leaf), -.5 + (k + .5) / n, .72, 0, 1.2 / n, .56, 1);
        break;
      }
      case 'bed': {
        artBox(it.raised ? '#c9a37a' : '#b9a07f', 0, 1, '#e9e3d2');
        const nx = THREE.MathUtils.clamp(Math.round((W - .6) / 1.2), 1, 9), nz = THREE.MathUtils.clamp(Math.round((D - .6) / 1.2), 1, 4);
        let k = 0;
        for (let i = 0; i < nx; i++) {
          for (let j = 0; j < nz; j++) plant(ft, it.fill, ((i + .5) / nx - .5) * (W - .9), H, ((j + .5) / nz - .5) * (D - .9), .95, k++);
        }
        break;
      }
      case 'planter': {
        if (it.shape !== 'square') artDisc(C.tan, 0, 1, '#e9e3d2');
        else artBox(C.tan, 0, 1, '#e9e3d2');
        const size = Math.min(W, D), n = THREE.MathUtils.clamp(Math.round(W * D / 2.5), 1, 5);
        plant(ft, it.fill, 0, H, 0, Math.min(1.5, size * .55), 0);
        for (let k = 1; k < n; k++) {
          const a = k / (n - 1) * Math.PI * 2 + random();
          plant(ft, it.fill, Math.cos(a) * W * .27, H, Math.sin(a) * D * .27, Math.min(1, size * .38), k);
        }
        break;
      }
      case 'fence': {
        const n = Math.max(1, Math.round(W / 6)), post = .4, span = (W - post) / n;
        for (let k = 0; k <= n; k++) fbox(C.woodMid, -W / 2 + post / 2 + k * span, H / 2, 0, post, H, post);
        for (let k = 0; k < n; k++) fbox(C.plank, -W / 2 + post / 2 + (k + .5) * span, H * .47, 0, span - post, H * .9, .12);
        fbox(C.wood, 0, H * .97, 0, W, H * .06, Math.min(D, .3));
        break;
      }
      case 'gate': {
        const post = .36, stub = Math.min(1, W * .2), inner = Math.max(.4, W - 2 * (stub + post));
        for (const s of [-1, 1]) {
          fbox(C.plank, s * (W / 2 - stub / 2), H * .45, 0, stub, H * .9, .12);
          fbox(C.woodMid, s * (W / 2 - stub - post / 2), H / 2, 0, post, H, post);
        }
        const n = Math.max(3, Math.round(inner / .45));
        for (let k = 0; k < n; k++) fbox(C.tan, -inner / 2 + (k + .5) * inner / n, H * .43, 0, inner / n * .72, H * .76, .1);
        for (const y of [.22, .62]) fbox(C.wood, 0, H * y, .07, inner - .1, .25, .06);
        break;
      }
      case 'trellis': {
        const post = .3, span = Math.max(.3, W - 2 * post);
        for (const s of [-1, 1]) fbox(C.woodMid, s * (W / 2 - post / 2), H / 2, 0, post, H, post);
        part(ft, 'plane', lattice(span, H * .9), 0, H * .47, 0, span, H * .9, 1);
        fbox(C.wood, 0, H * .96, 0, W, H * .06, .3);
        for (let k = 0; k < Math.max(2, Math.round(W / 2)); k++) {
          fball(leaf(k % 2 ? C.leaf : C.leafLight), (random() - .5) * span, H * (.12 + random() * .6), .15, .4 + random() * .25);
        }
        break;
      }
      case 'building': {
        const peaked = it.roof !== 'flat';
        const eave = Math.min(.7, W * .1, D * .1), wallH = peaked ? H * .6 : Math.max(1, H - .9);
        const ww = W - 2 * eave, wd = D - 2 * eave;
        fbox('#f2ebdd', 0, wallH / 2, 0, ww, wallH, wd);
        if (peaked) roof(wallH / H, '#cdbfa5', true);
        else {
          fbox('#e6e3da', 0, wallH + .2, 0, W, .4, D);
          for (const s of [-1, 1]) {
            fbox('#d9d6cc', 0, wallH + .65, s * (D / 2 - .2), W, .5, .4);
            fbox('#d9d6cc', s * (W / 2 - .2), wallH + .65, 0, .4, .5, D - .8);
          }
        }
        const doorW = Math.min(3, ww * .28), doorH = Math.min(6.8, wallH * .8), win = Math.min(3, wallH * .35, ww * .25);
        fbox(C.wood, -ww * .2, doorH / 2, wd / 2 + .05, doorW, doorH, .2);
        fbox(C.glass, ww * .2, wallH * .55, wd / 2 + .05, win * 1.2, win, .2);
        fbox(C.glass, 0, wallH * .55, -wd / 2 - .05, win * 1.2, win, .2);
        for (const s of [-1, 1]) fbox(C.glass, s * (ww / 2 + .05), wallH * .55, 0, .2, win, Math.min(win * 1.2, wd * .4));
        break;
      }
      case 'greenhouse': {
        const glass = mat(C.glass, { opacity: .4, plain: true, side: THREE.DoubleSide, shadow: false });
        const eaves = H * .62;
        fbox(C.tan, 0, .4, 0, W, .8, D);
        part(ft, 'box', glass, 0, (eaves + .8) / 2, 0, W - .04, eaves - .8, D - .04);
        part(g, roofGeometry(W, D, eaves / H, 1, false), glass, 0, 0, 0, 1, 1, 1);
        const along = W >= D, L = along ? W : D, S = along ? D : W, n = Math.max(1, Math.round(L / 2.5));
        const at = (u, y, v) => (along ? [u, y, v] : [v, y, u]);
        for (let k = 0; k <= n; k++) {
          const u = -L / 2 + k * L / n;
          for (const v of [-S / 2, S / 2]) {
            limb(C.steel, at(u, 0, v), at(u, eaves, v), .07);
            limb(C.steel, at(u, eaves, v), at(u, H, 0), .06);
          }
        }
        limb(C.steel, at(-L / 2, H, 0), at(L / 2, H, 0), .07);
        for (const v of [-S / 2, S / 2]) limb(C.steel, at(-L / 2, eaves, v), at(L / 2, eaves, v), .06);
        fbox(C.wood, ...at(0, 2.2, 0), ...(along ? [W * .75, .15, D * .35] : [W * .35, .15, D * .75]));
        for (let k = 0; k < Math.max(2, Math.round(L / 1.6)); k++) {
          fball(leaf(k % 2 ? C.leaf : C.leafLight), ...at((k + .5) * L * .75 / Math.max(2, Math.round(L / 1.6)) - L * .375, 2.6, 0), .45);
        }
        break;
      }
      case 'pergola': {
        const post = .45, px = W / 2 - post / 2 - .15, pz = D / 2 - post / 2 - .15;
        for (const x of [-px, px]) for (const z of [-pz, pz]) fbox(C.wood, x, H * .45, z, post, H * .9, post);
        for (const z of [-pz, pz]) fbox(C.plank, 0, H * .9, z, W, H * .07, .35);
        const n = Math.max(3, Math.round(W / 1.1));
        for (let k = 0; k < n; k++) fbox(C.pale, -W / 2 + (k + .5) * W / n, H * .965, 0, .22, H * .07, D);
        for (let k = 0; k < 4; k++) fball(leaf(k % 2 ? C.leaf : C.leafLight), px - k * .6, H * (.92 + (k % 2) * .05), pz, .55);
        fball(leaf(C.leaf), px, H * .55, pz + .2, .5);
        break;
      }
      case 'parasol': {
        fcyl(C.woodMid, 0, H * .45, 0, .08, H * .9);
        fcyl(C.charcoal, 0, .08, 0, .7, .16);
        part(g, canopy(), mat('#ffffff', { colors: true, flat: true, side: THREE.DoubleSide }), 0, .85, 0, 1, .1, 1);
        fball(C.woodMid, 0, H * .92, 0, .14);
        break;
      }
      case 'sofa':
      case 'lounge-chair': {
        const cushion = it.type === 'lounge-chair' ? C.leafLight : C.cream;
        const row = (rx0, rx1, rz0, rz1, back, arms = [-1, 1]) => {
          const w = rx1 - rx0, d = rz1 - rz0, cx = (rx0 + rx1) / 2, cz = (rz0 + rz1) / 2;
          fbox(C.tan, cx, H * .17, cz, w, H * .34, d);
          const n = Math.max(1, Math.round((w - .6) / 2.5)), seat = w - .7;
          for (let k = 0; k < n; k++) {
            const x = cx - seat / 2 + (k + .5) * seat / n;
            fbox(cushion, x, H * .4, cz + (back ? .2 : 0), seat / n - .06, H * .13, d - (back ? .55 : .2));
            if (back) fbox(cushion, x, H * .66, rz0 + .38, seat / n - .06, H * .42, .42);
          }
          if (back) fbox(C.tan, cx, H * .5, rz0 + .1, w, H, .2);
          for (const s of arms) fbox(C.tan, cx + s * (w / 2 - .17), H * .42, cz, .34, H * .5, d);
        };
        if (it.style === 'corner') {
          row(-W / 2, W / 2, -D / 2, -D / 2 + 3, true);
          row(-W / 2, -W / 2 + 3, -D / 2 + 3, D / 2, false, [-1]);
        } else row(-W / 2, W / 2, -D / 2, D / 2, true);
        if (W > 4) for (const s of [-1, 1]) fbox(C.blush, s * (W / 2 - 1.05), H * .66, -D / 2 + .75, .9, H * .26, .22);
        break;
      }
      case 'sunlounger': {
        legs(.9, C.woodMid, W / 2 - .45, D / 2 - .25);
        const bx = -W / 2 + 1.9;
        fbox(C.woodMid, (bx + W / 2) / 2, .95, 0, W / 2 - bx, .14, D - .1);
        fbox(C.cream, (bx + W / 2) / 2, 1.1, 0, W / 2 - bx - .1, .18, D - .3);
        const back = fbox(C.cream, (bx - W / 2 + .1) / 2, (1.1 + H * .9) / 2, 0, Math.hypot(bx - (-W / 2 + .1), H * .9 - 1.1), .2, D - .3);
        back.rotation.z = Math.atan2(H * .9 - 1.1, -W / 2 + .1 - bx);
        fbox(C.blush, -W / 2 + .75, H * .86, 0, .5, .3, D * .5).rotation.z = -.5;
        break;
      }
      case 'hammock': {
        const end = W / 2 - .3, top = H * .92;
        fbox(C.woodMid, 0, .12, 0, W - .6, .24, .35);
        for (const s of [-1, 1]) {
          fbox(C.woodMid, s * end, .12, 0, .35, .24, D * .7);
          limb(C.wood, [s * (end - .6), .2, 0], [s * end, top, 0], .12);
        }
        const span = W - 3, sag = new THREE.PlaneGeometry(span, D * .42, 16, 4).rotateX(-Math.PI / 2);
        const p = sag.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const u = p.getX(i) / (span / 2), v = p.getZ(i) / (D * .21);
          p.setY(i, H * .34 + H * .2 * u * u + .25 * v * v);
        }
        sag.computeVertexNormals();
        part(ft, sag, mat(C.tan, { side: THREE.DoubleSide }), 0, 0, 0, 1, 1, 1);
        for (const s of [-1, 1]) limb(C.woodDark, [s * span / 2, H * .55, 0], [s * end, top, 0], .04);
        break;
      }
      case 'bench':
        artBox(C.tan, .82, 1);
        for (const x of [-.42, .42]) box(C.wood, x, .41, 0, .1, .82, .8);
        break;
      case 'round-table':
        artDisc(C.tan, .93, 1);
        fcyl(C.woodMid, 0, H * .47, 0, .14, H * .93);
        fcyl(C.woodMid, 0, .05, 0, Math.min(W, D) * .28, .1);
        break;
      case 'rect-table':
        artBox(C.tan, .93, 1);
        legs(H * .93, C.woodMid, W / 2 - .3, D / 2 - .3, .2);
        break;
      case 'dining-set': {
        if (it.style === 'picnic') {
          fbox(C.tan, 0, H * .8, 0, W * .85, .16, D * .45);
          for (const s of [-1, 1]) fbox(C.tan, 0, 1.5, s * D * .38, W * .85, .14, D * .17);
          for (const x of [-W * .32, W * .32]) {
            for (const s of [-1, 1]) limb(C.woodMid, [x, 0, s * D * .44], [x, H * .78, s * D * .12], .1);
          }
          break;
        }
        fbox(C.cream, 0, H * .82, 0, W * .6, .12, D * .42);
        legs(H * .8, C.woodMid, W * .27, D * .17);
        for (const x of [-W * .22, 0, W * .22]) {
          for (const s of [-1, 1]) {
            const z = s * D * .36;
            fbox(C.tan, x, 1.5, z, 1.4, .14, 1.3);
            for (const lx of [-.55, .55]) for (const lz of [-.5, .5]) fbox(C.woodMid, x + lx, .72, z + lz, .1, 1.45, .1);
            fbox(C.tan, x, 2.3, z + s * .62, 1.4, 1.5, .12);
          }
        }
        break;
      }
      case 'bbq':
        if (it.style === 'kettle') {
          ball(C.charcoal, 0, .7, 0, .92, .5, .92);
          fball(C.charcoal, 0, H * .97, 0, .12);
          for (let k = 0; k < 3; k++) {
            const a = k * Math.PI * 2 / 3;
            limb(C.charcoal, [Math.cos(a) * W * .36, 0, Math.sin(a) * D * .36], [Math.cos(a) * W * .2, H * .6, Math.sin(a) * D * .2], .05);
          }
        } else {
          artBox(C.charcoal, .64, .82);
          box(C.charcoal, 0, .33, 0, .55, .62, .8);
          box(C.charcoal, 0, .91, -.44, .5, .18, .06);
        }
        break;
      case 'fire-pit': {
        if (it.style === 'square') artBox(C.stoneDark, 0, 1);
        else artDisc(C.stoneDark, 0, 1);
        const flame = { glow: true, plain: true, shadow: false };
        part(ft, 'cone', mat('#f4a340', flame), 0, H + .35, 0, .7, .7, .7);
        part(ft, 'cone', mat('#ffe2aa', flame), 0, H + .25, 0, .35, .4, .35);
        break;
      }
      case 'jacuzzi':
        artBox(C.tan, 0, 1);
        break;
      case 'sandbox':
        artBox(C.wood, 0, 1);
        fcyl(C.blush, W * .3, H + .25, D * .25, .3, .5);
        break;
      case 'trampoline': {
        artDisc('#a9c49a', .84, 1);
        for (let k = 0; k < 6; k++) {
          const a = k * Math.PI / 3;
          limb(C.charcoal, [Math.cos(a) * (W / 2 - .4), 0, Math.sin(a) * (D / 2 - .4)], [Math.cos(a) * (W / 2 - .4), H * .84, Math.sin(a) * (D / 2 - .4)], .07);
        }
        break;
      }
      case 'swing-set': {
        const top = H * .96, spread = D * .42, end = W / 2 - .35;
        for (const x of [-end, end]) for (const z of [-spread, spread]) limb(C.wood, [x, 0, z], [x, top, 0], .14);
        fbox(C.woodMid, 0, top, 0, W - .3, .3, .3);
        for (const x of [-W * .2, W * .2]) {
          for (const z of [-.28, .28]) fbox(C.charcoal, x, (top + 1.6) / 2, z, .04, top - 1.6, .04);
          fbox(C.blush, x, 1.6, 0, 1.4, .12, .7);
        }
        break;
      }
      case 'slide': {
        const deck = H * .62, tx = W / 2 - .8;
        for (const x of [tx - .6, tx + .6]) for (const z of [-.6, .6]) fbox(C.woodMid, x, (deck + 1.4) / 2, z, .2, deck + 1.4, .2);
        fbox(C.tan, tx, deck, 0, 1.4, .15, 1.4);
        for (let y = .7; y < deck; y += .8) fbox(C.wood, tx + .6, y, 0, .12, .1, 1.2);
        const ax = tx - .7, bx = -W / 2 + .4, by = .35, length = Math.hypot(ax - bx, deck - by), tilt = Math.atan2(deck - by, ax - bx);
        fbox(C.glass, (ax + bx) / 2, (deck + by) / 2, 0, length, .12, D * .45).rotation.z = tilt;
        for (const z of [-1, 1]) fbox('#9cc0c8', (ax + bx) / 2, (deck + by) / 2 + .15, z * D * .23, length, .3, .08).rotation.z = tilt;
        break;
      }
      case 'car': {
        const body = it.style === 'suv' ? '#d4e2cc' : C.blush, r = Math.min(H * .2, 1.25);
        fbox(body, 0, (r * .5 + H * .52) / 2, 0, W * .97, H * .52 - r * .5, D * .9);
        const cabin = new THREE.Shape([
          new THREE.Vector2(-W * .34, 0), new THREE.Vector2(W * .26, 0), new THREE.Vector2(W * .12, H * .4), new THREE.Vector2(-W * .27, H * .4),
        ]);
        const cab = new THREE.ExtrudeGeometry(cabin, { depth: D * .8, bevelEnabled: false }).translate(0, 0, -D * .4);
        part(ft, cab, C.glass, -W * .04, H * .52, 0, 1, 1, 1);
        fbox(C.cream, -W * .115, H * .93, 0, W * .37, H * .06, D * .76);
        for (const x of [-W * .32, W * .32]) {
          for (const z of [-1, 1]) {
            part(ft, 'cylinder', C.charcoal, x, r, z * D * .42, 2 * r, .7, 2 * r).rotation.x = Math.PI / 2;
            part(ft, 'cylinder', C.stone, x, r, z * (D * .42 + .36), r, .04, r).rotation.x = Math.PI / 2;
          }
        }
        for (const z of [-1, 1]) {
          fbox(C.cream, W * .485, H * .42, z * D * .3, .08, H * .1, D * .18);
          fbox('#b0705e', -W * .485, H * .42, z * D * .3, .08, H * .1, D * .15);
        }
        break;
      }
      case 'bike': {
        const scooter = it.style === 'scooter', motor = it.style === 'motorbike', cargo = it.style === 'cargo';
        const r = scooter ? .45 : 1.05, back = -W / 2 + r + .1, front = W / 2 - r - .1, frame = motor ? C.charcoal : C.leafDeep;
        for (const x of [back, front]) {
          if (scooter || motor) part(ft, 'cylinder', C.charcoal, x, r, 0, 2 * r, .35, 2 * r).rotation.x = Math.PI / 2;
          else {
            part(ft, 'wheel', C.charcoal, x, r, 0, 2 * r, 2 * r, 2 * r);
            fball(C.stone, x, r, 0, .1);
          }
        }
        const seat = [back + (front - back) * .3, H * .78, 0], bar = [front - .25, H * .95, 0];
        if (scooter) {
          fbox(C.stone, 0, r + .1, 0, front - back, .15, .5);
          limb(frame, [front, r, 0], bar, .06);
        } else if (motor) {
          fbox(C.charcoal, (back + front) / 2, r * 1.3, 0, front - back - .4, r * .7, .7);
          fbox('#b0705e', front - 1.6, r * 2, 0, 1.4, .5, .65);
          fbox('#3f3a35', back + 1, r * 1.9, 0, 1.6, .25, .6);
          limb(frame, [front, r, 0], bar, .08);
        } else {
          limb(frame, [back, r, 0], seat, .06);
          limb(frame, seat, [front - .2, H * .82, 0], .06);
          limb(frame, [back, r, 0], [(back + front) / 2, r, 0], .06);
          limb(frame, [(back + front) / 2, r, 0], seat, .06);
          limb(frame, [(back + front) / 2, r, 0], [front - .2, H * .82, 0], .06);
          limb(frame, [front - .2, H * .82, 0], [front, r, 0], .05);
          limb(frame, [front - .2, H * .82, 0], bar, .05);
          fbox(C.charcoal, ...seat, .7, .14, .3);
          if (cargo) fbox(C.tan, front - r - .9, r + .4, 0, 1.6, 1, Math.min(D - .2, 1.8));
        }
        limb(C.charcoal, [bar[0], bar[1], -.8], [bar[0], bar[1], .8], .05);
        break;
      }
      case 'bin':
        if (it.style === 'wheelie') {
          artBox('#b9cfac', .08, 1);
          for (const s of [-1, 1]) part(ft, 'cylinder', C.charcoal, s * W * .35, .2, -D * .42, .4, .15, .4).rotation.z = Math.PI / 2;
        } else artBox('#d9bf97', 0, 1);
        break;
      case 'rain-barrel':
        artDisc('#abc1ba', 0, 1);
        for (const y of [.25, .75]) part(g, 'tube', mat('#839f96', { side: THREE.DoubleSide }), 0, y, 0, 1.03, .05, 1.03);
        fbox(C.charcoal, 0, H * .15, D / 2, .2, .2, .3);
        break;
      case 'hose-reel': {
        for (const s of [-1, 1]) limb(C.stone, [s * W * .38, 0, 0], [s * W * .38, H * .8, 0], .08);
        part(ft, 'cylinder', '#7b9772', 0, H * .5, 0, 1.2, W * .6, 1.2).rotation.z = Math.PI / 2;
        for (const s of [-1, 1]) part(ft, 'cylinder', C.stone, s * W * .31, H * .5, 0, 1.7, .08, 1.7).rotation.z = Math.PI / 2;
        limb(C.charcoal, [-W * .38, H * .8, 0], [W * .38, H * .8, 0], .05);
        break;
      }
      case 'wheelbarrow': {
        fbox(C.leafDeep, .1, H * .62, 0, W * .5, H * .32, D * .8);
        part(ft, 'cylinder', C.charcoal, W / 2 - .55, .55, 0, 1.1, .35, 1.1).rotation.x = Math.PI / 2;
        for (const s of [-1, 1]) {
          limb(C.woodMid, [W / 2 - .55, .55, s * .15], [-W / 2 + .2, H * .68, s * D * .32], .07);
          limb(C.woodMid, [-W * .15, H * .5, s * D * .25], [-W * .15, 0, s * D * .25], .06);
        }
        break;
      }
      case 'ac-unit':
        artBox('#dce0da', 0, 1);
        break;
      case 'chicken-coop':
        legs(H * .3, C.woodMid, W / 2 - .3, D / 2 - .3, .25);
        box(C.pale, 0, .5, 0, .9, .4, .9);
        roof(.7, C.roof, false);
        box(C.dark, .25, .45, .452, .14, .2, .01);
        fbox(C.plank, W * .25, H * .17, D / 2 + .55, .8, .08, 1.3).rotation.x = .5;
        break;
      case 'dog-house':
        box(C.pale, 0, .31, 0, .9, .62, .9);
        roof(.62, C.roof, false);
        box(C.dark, 0, .24, .452, .38, .44, .01);
        break;
      case 'beehive':
        box(C.wood, 0, .075, 0, .9, .15, .9);
        box(C.pale, 0, .3, 0, .8, .3, .8);
        box('#eddfbd', 0, .6, 0, .8, .3, .8);
        box(C.wood, 0, .815, 0, .9, .13, .9);
        box(C.dark, 0, .18, .401, .4, .04, .01);
        break;
      case 'bird-bath':
        fcyl(C.stone, 0, .08, 0, .55, .16);
        fcyl(C.stone, 0, H * .42, 0, .17, H * .8);
        part(ft, 'cylinder', C.stone, 0, H * .9, 0, W * .9, H * .2, D * .9);
        part(ft, 'cylinder', C.water, 0, H + .005, 0, W * .74, .01, D * .74);
        fball('#8a7a68', W * .36, H + .12, 0, .16);
        fball('#8a7a68', W * .36 + .12, H + .3, 0, .1);
        part(ft, 'cone', '#e1ac75', W * .36 + .25, H + .3, 0, .06, .14, .06).rotation.z = -Math.PI / 2;
        break;
      case 'dog':
      case 'cat': {
        const dog = it.type === 'dog', fur = dog ? C.plank : '#6e5e50', dark = dog ? C.dark : '#3f352d';
        const body = fball(fur, 0, H * .5, 0, 1);
        body.scale.set(W * .62, H * .42, D * .55);
        fball(fur, W * .36, H * .78, 0, D * .22);
        fball(dark, W * .5, H * .72, 0, D * .1);
        for (const z of [-1, 1]) {
          if (dog) fball(dark, W * .33, H * .84, z * D * .18, D * .09);
          else part(ft, 'cone', dark, W * .34, H * .97, z * D * .12, .14, .2, .14);
          for (const x of [-1, 1]) limb(fur, [x * W * .2, H * .42, z * D * .14], [x * W * .21, .05, z * D * .15], D * .06);
        }
        limb(fur, [-W * .3, H * .58, 0], [-W * .46, H * (dog ? .82 : 1), 0], D * .04);
        break;
      }
      default:
        if (it.category !== 'E') throw new Error(`No 3D model for ${it.type}`);
        person(it.type, pick(SKIN), pick(HAIR), pick(SHIRTS), pick(TROUSERS));
    }

    function person(type, skin, hair, shirt, trousers) {
      const head = (x, y, z, r, back = [0, .25, -.18]) => {
        fball(skin, x, y, z, r);
        part(ft, 'sphere', hair, x + back[0] * r, y + back[1] * r, z + back[2] * r, 2.06 * r, 1.75 * r, 2.06 * r);
      };
      if (LYING.has(type)) {
        const y = H * .4, r = Math.min(.42, D * .16), x0 = -W / 2;
        head(x0 + r + .15, y + .05, 0, r, [-.2, .05, 0]);
        part(ft, 'sphere', shirt, x0 + 1.65, y, 0, 1.9, .55, 1.15);
        part(ft, 'sphere', trousers, x0 + 2.6, y - .02, 0, .8, .5, 1);
        for (const s of [-1, 1]) {
          limb(trousers, [x0 + 2.7, y - .03, s * .22], [W / 2 - .35, .2, s * .25], .18);
          limb(skin, [x0 + 1.1, y + .05, s * .6], [x0 + 2.5, .2, s * .62], .12);
        }
        return;
      }
      if (type === 'seated-upright') {
        const k = H / 4, seat = 1.5 * k, hip = seat + .25 * k, chair = '#a56f51';
        fbox(chair, 0, seat - .07 * k, -.15 * k, 1.5 * k, .14 * k, 1.4 * k);
        fbox(chair, 0, seat + .9 * k, -.85 * k, 1.5 * k, 1.8 * k, .12 * k);
        legs(seat - .14 * k, chair, .65 * k, .6 * k, .12 * k);
        part(ft, 'sphere', trousers, 0, hip, -.3 * k, .95 * k, .5 * k, .8 * k);
        for (const s of [-1, 1]) {
          limb(trousers, [s * .22 * k, hip, -.3 * k], [s * .24 * k, hip, .55 * k], .2 * k);
          limb(trousers, [s * .24 * k, hip, .55 * k], [s * .24 * k, .1 * k, .62 * k], .17 * k);
          limb(shirt, [s * .6 * k, hip + 1.35 * k, -.38 * k], [s * .66 * k, hip + .6 * k, -.2 * k], .14 * k);
          limb(skin, [s * .66 * k, hip + .6 * k, -.2 * k], [s * .45 * k, hip + .35 * k, .35 * k], .11 * k);
        }
        part(ft, 'sphere', shirt, 0, hip + .85 * k, -.38 * k, 1.3 * k, 1.6 * k, .85 * k);
        limb(skin, [0, hip + 1.5 * k, -.38 * k], [0, hip + 1.7 * k, -.38 * k], .14 * k);
        head(0, hip + 1.95 * k, -.38 * k, .38 * k);
        return;
      }
      if (type === 'sitting-cross-legged') {
        const k = H / 3, hip = .35 * k;
        part(ft, 'sphere', trousers, 0, hip, -.15 * k, 1 * k, .55 * k, .9 * k);
        for (const s of [-1, 1]) {
          limb(trousers, [s * .25 * k, hip, -.1 * k], [s * .75 * k, .3 * k, .45 * k], .2 * k);
          limb(trousers, [s * .75 * k, .3 * k, .45 * k], [-s * .25 * k, .22 * k, .65 * k], .17 * k);
          limb(shirt, [s * .58 * k, hip + 1.35 * k, -.15 * k], [s * .75 * k, hip + .7 * k, .05 * k], .14 * k);
          limb(skin, [s * .75 * k, hip + .7 * k, .05 * k], [s * .62 * k, .5 * k, .4 * k], .11 * k);
        }
        part(ft, 'sphere', shirt, 0, hip + .9 * k, -.15 * k, 1.25 * k, 1.6 * k, .85 * k);
        limb(skin, [0, hip + 1.55 * k, -.15 * k], [0, hip + 1.75 * k, -.15 * k], .14 * k);
        head(0, hip + 2 * k, -.15 * k, .38 * k);
        return;
      }
      if (type === 'kneeling-gardener') {
        const k = H / 3, hip = 1.15 * k;
        for (const s of [-1, 1]) {
          limb(trousers, [s * .25 * k, .2 * k, .15 * k], [s * .25 * k, .15 * k, -.85 * k], .18 * k);
          limb(trousers, [s * .25 * k, .2 * k, .15 * k], [s * .22 * k, hip, -.2 * k], .2 * k);
          limb(shirt, [s * .55 * k, 2.15 * k, .4 * k], [s * .62 * k, 1.4 * k, .85 * k], .14 * k);
          limb(skin, [s * .62 * k, 1.4 * k, .85 * k], [s * .35 * k, .45 * k, 1.05 * k], .11 * k);
        }
        part(ft, 'sphere', trousers, 0, hip, -.2 * k, .95 * k, .55 * k, .8 * k);
        part(ft, 'sphere', shirt, 0, 1.75 * k, .15 * k, 1.2 * k, 1.5 * k, .8 * k).rotation.x = .45;
        head(0, 2.5 * k, .7 * k, .37 * k);
        fcyl('#e8ce9e', 0, 2.78 * k, .7 * k, .7 * k, .06 * k);
        fcyl('#e8ce9e', 0, 2.9 * k, .7 * k, .4 * k, .25 * k);
        fbox(C.charcoal, .3 * k, .4 * k, 1.15 * k, .12 * k, .08 * k, .5 * k);
        return;
      }
      // Standing and walking, facing +z.
      const S = H, child = type === 'walking-child', stride = type.startsWith('walking') ? .17 * S : 0;
      const hip = .5 * S, shoulder = .79 * S;
      for (const s of [-1, 1]) {
        limb(trousers, [s * .075 * S, hip, 0], [s * .07 * S, .045 * S, s * stride], .05 * S);
        const elbow = [s * .17 * S, .63 * S, -s * stride * .5], hand = [s * .18 * S, .48 * S, -s * stride];
        limb(shirt, [s * .13 * S, shoulder - .03 * S, 0], elbow, .04 * S);
        limb(skin, elbow, hand, .033 * S);
      }
      part(ft, 'sphere', trousers, 0, hip + .02 * S, 0, .25 * S, .15 * S, .17 * S);
      part(ft, 'sphere', shirt, 0, .66 * S, 0, .28 * S, .36 * S, .18 * S);
      limb(skin, [0, shoulder, 0], [0, .86 * S, 0], .035 * S);
      head(0, child ? .885 * S : .91 * S, 0, (child ? .1 : .075) * S);
    }
  }

  // A parasol canopy of eight panels in alternating colors, like the 2D parasol.
  function canopy() {
    const cone = new THREE.ConeGeometry(.5, 1, 8, 1, true).toNonIndexed();
    const p = cone.attributes.position, colors = [], light = new THREE.Color(C.cream), dark = new THREE.Color(C.tan);
    for (let i = 0; i < p.count; i += 3) {
      // Color each triangle by the panel its middle falls in.
      const x = p.getX(i) + p.getX(i + 1) + p.getX(i + 2), z = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2);
      const panel = Math.floor(((Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4));
      for (let k = 0; k < 3; k++) colors.push(...(panel % 2 ? dark : light).toArray());
    }
    cone.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return cone;
  }
  // A wooden lattice with see-through gaps, about one diamond per foot.
  function lattice(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = C.plank;
    ctx.lineWidth = 8;
    for (const [a, b, c, d] of [[-8, -8, 72, 72], [72, -8, -8, 72], [-40, 24, 24, -40], [40, 88, 88, 40], [24, -40, 88, 24], [-40, 40, 24, 104]]) {
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    const material = new THREE.MeshLambertMaterial({ map, alphaTest: .5, side: THREE.DoubleSide });
    material.userData.plain = true;
    return material;
  }

  return root;
}

export function disposeGarden(root) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    for (const material of [object.material].flat()) {
      if (!material) continue;
      materials.add(material);
      if (material.map) textures.add(material.map);
    }
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
  textures.forEach(texture => texture.dispose());
}
