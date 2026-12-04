import * as THREE from 'three';

const WOOD = '#ad8059', LEAF = '#659454', SOIL = '#70513a', METAL = '#495b60';
const DEFAULT_HEIGHTS = {
  patio: .12, deck: .7, bed: .15, gate: 6, bench: 3, sofa: 3, 'lounge-chair': 3,
  sunlounger: 2, hammock: 4, 'dining-set': 3, 'round-table': 2.5, 'rect-table': 2.5,
  bbq: 3.5, 'fire-pit': 1.5, jacuzzi: 3, 'water-feature': .15, sandbox: .7,
  bike: 3.5, wheelbarrow: 2.5, 'hose-reel': 2, dog: 2, cat: 1.2, 'bird-bath': 2.5,
  'sitting-cross-legged': 3, sunbathing: .7, 'reclining-in-hammock': 1,
  lounging: .7, floating: .7, 'lounging-blanket': .04, 'sunbathing-towel': .04,
};
const SURFACE_COLORS = { gravel: '#c9bea8', pavers: '#c6b7a3', stones: '#aaa99a', bark: '#a47a54' };

// Coordinates are feet: board x -> world x, board y -> world z, height -> world y.
export function buildGarden(plan, { fadeTrees = false } = {}) {
  const root = new THREE.Group();
  const materials = new Map();
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(.5, 12, 8),
    cylinder: new THREE.CylinderGeometry(.5, .5, 1, 16),
    cone: new THREE.ConeGeometry(.5, 1, 16),
    ring: new THREE.TorusGeometry(.4, .1, 6, 20),
  };
  function part(parent, kind, color, x, y, z, w, h, d, opacity = 1) {
    const key = `${color}:${opacity}`;
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({
      color, roughness: .85, flatShading: true, transparent: opacity < 1,
      opacity, depthWrite: opacity === 1, side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(geometries[kind] || kind, materials.get(key));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  part(root, 'box', '#b9ce9d', plan.w / 2, -.22, plan.h / 2, plan.w, .4, plan.h).name = 'ground';
  const gridPoints = [];
  for (let x = 0; x <= plan.w; x += 5) gridPoints.push(x, .005, 0, x, .005, plan.h);
  for (let z = 0; z <= plan.h; z += 5) gridPoints.push(0, .005, z, plan.w, .005, z);
  const grid = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(gridPoints, 3)),
    new THREE.LineBasicMaterial({ color: '#819974', transparent: true, opacity: .35 }),
  );
  root.add(grid);

  function polygon(parent, points, color, height) {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
    const mesh = part(parent, geometry, color, 0, .025, 0, 1, 1, 1);
    mesh.rotation.x = -Math.PI / 2;
  }
  function inside(x, z, points) {
    let hit = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, zi] = points[i], [xj, zj] = points[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  }
  function planting(parent, x, z, y, size, fill, index) {
    part(parent, 'sphere', LEAF, x, y + size * .25, z, size, size * .6, size);
    if (fill === 'flowers') part(parent, 'sphere', index % 2 ? '#f2cb68' : '#dc8ca2',
      x, y + size * .55, z, size * .4, size * .3, size * .4);
  }
  function curved(it, group) {
    const points = it.outline;
    if (it.type === 'curved-path') {
      const left = [], right = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
        const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
        const nx = -dz / length * it.width / 2, nz = dx / length * it.width / 2;
        left.push([points[i][0] + nx, points[i][1] + nz]);
        right.push([points[i][0] - nx, points[i][1] - nz]);
      }
      polygon(group, left.concat(right.reverse()), SURFACE_COLORS[it.surface] || SURFACE_COLORS.gravel, .06);
    } else {
      polygon(group, points, it.type === 'lawn' ? '#83ae68' : SOIL, .08);
      if (it.type === 'curved-bed') {
        const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
        const step = Math.max(1.2, Math.sqrt((x1 - x0) * (z1 - z0) / 120));
        let n = 0;
        for (let x = x0 + step / 2; x < x1; x += step) {
          for (let z = z0 + step / 2; z < z1; z += step) {
            if (inside(x, z, points)) planting(group, x, z, .1, .65, it.fill, n++);
          }
        }
      }
    }
  }

  for (const it of plan.items) {
    const g = new THREE.Group();
    g.name = it.type;
    g.userData.uid = it.uid;
    root.add(g);
    if (it.outline) { curved(it, g); continue; }
    const height = it.modelHeight ?? (it.type === 'bed' && it.raised ? 1.5 : DEFAULT_HEIGHTS[it.type] ?? 2);
    g.position.set(it.cx, .04 + (it.layer || 0) * .006, it.cy);
    g.rotation.y = -(it.rot || 0) * Math.PI / 180;
    g.scale.set(it.w, height, it.h);
    const box = (c, x, y, z, w, h, d) => part(g, 'box', c, x, y, z, w, h, d);
    const round = (c, x, y, z, w, h, d) => part(g, 'cylinder', c, x, y, z, w, h, d);
    const ball = (c, x, y, z, w, h, d) => part(g, 'sphere', c, x, y, z, w, h, d);
    const legs = (top = .7, color = WOOD) => {
      for (const x of [-.4, .4]) for (const z of [-.37, .37]) box(color, x, top / 2, z, .07, top, .09);
    };
    const table = (circular = false) => {
      legs(.85);
      (circular ? round : box)(WOOD, 0, .925, 0, 1, .15, 1);
    };
    const seat = () => {
      legs(.38);
      box('#d7dbc5', 0, .5, 0, 1, .24, 1);
      box('#bdc6ac', 0, .8, -.4, 1, .4, .2);
    };
    const building = () => {
      const peaked = it.roof !== 'flat';
      box('#e2d5b9', 0, (peaked ? .72 : .94) / 2, 0, 1, peaked ? .72 : .94, 1);
      if (peaked) {
        const roof = new THREE.Shape([
          new THREE.Vector2(-.5, .72), new THREE.Vector2(0, 1), new THREE.Vector2(.5, .72),
        ]);
        part(g, new THREE.ExtrudeGeometry(roof, { depth: 1, bevelEnabled: false }),
          '#7c6253', 0, 0, -.5, 1, 1, 1);
      } else box('#7c6253', 0, .97, 0, 1, .06, 1);
      box(WOOD, -.16, .22, .505, .2, .44, .012);
      box('#9ac4cd', .22, .4, .51, .22, .2, .012);
    };
    switch (it.type) {
      case 'tree': {
        const opacity = fadeTrees ? .22 : 1;
        part(g, 'cylinder', WOOD, 0, .24, 0, .09, .48, .09, opacity);
        part(g, 'sphere', LEAF, 0, .68, 0, 1, .64, 1, opacity);
        part(g, 'sphere', '#7da561', -.18, .72, .12, .62, .48, .62, opacity);
        break;
      }
      case 'bush':
        ball(LEAF, 0, .5, 0, 1, 1, 1);
        if (it.style === 'flowering') {
          for (let i = 0; i < 7; i++) ball('#e6a3bd', Math.cos(i * 2.4) * .3, .7, Math.sin(i * 2.4) * .3, .17, .18, .17);
        }
        break;
      case 'hedge':
        box('#527c45', 0, .45, 0, .96, .9, .92);
        ball(LEAF, 0, .86, 0, 1, .28, 1);
        break;
      case 'bed':
      case 'planter': {
        const circular = it.type === 'planter' && it.shape !== 'square';
        (circular ? round : box)(it.type === 'planter' ? '#b97955' : WOOD, 0, .45, 0, 1, .9, 1);
        (circular ? round : box)(SOIL, 0, .92, 0, .88, .04, .84);
        const nx = Math.min(7, Math.max(1, Math.floor(it.w))), nz = Math.min(7, Math.max(1, Math.floor(it.h)));
        for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) {
          const px = (x + .5) / nx * .76 - .38, pz = (z + .5) / nz * .76 - .38;
          if (circular && Math.hypot(px, pz) > .36) continue;
          ball(LEAF, px, 1.05, pz, .7 / nx, .3, .7 / nz);
          if (it.fill === 'flowers') ball((x + z) % 2 ? '#f2cb68' : '#dc8ca2', px, 1.22, pz, .3 / nx, .15, .3 / nz);
        }
        // Planting sits above the container; its height is illustrative, not structural.
        break;
      }
      case 'patio':
      case 'deck':
      case 'lounging-blanket':
      case 'sunbathing-towel':
        box(it.type === 'deck' ? WOOD : it.type === 'patio' ? '#c8bba6' : '#d78d75', 0, .5, 0, 1, 1, 1);
        break;
      case 'fence':
      case 'gate':
      case 'trellis': {
        const n = Math.min(60, Math.max(2, Math.round(it.w)));
        for (let j = 0; j < n; j++) box(WOOD, j / (n - 1) * .94 - .47, .5, 0, .055, 1, .75);
        for (const y of [.25, .75]) box('#8b684b', 0, y, 0, 1, .08, .5);
        break;
      }
      case 'building':
      case 'chicken-coop':
      case 'dog-house':
      case 'beehive':
        building();
        break;
      case 'greenhouse':
        box('#a8c6b1', 0, .38, 0, 1, .76, 1);
        for (const x of [-.49, 0, .49]) box('#e2e8d9', x, .4, .505, .025, .8, .01);
        part(g, 'cone', '#c4e0cf', 0, .88, 0, 1.25, .24, 1.25).rotation.y = Math.PI / 4;
        break;
      case 'pergola':
        legs(.9);
        for (let i = 0; i < 7; i++) box(WOOD, i / 6 - .5, .95, 0, .055, .1, 1);
        for (const z of [-.4, .4]) box('#926644', 0, .88, z, 1, .08, .08);
        break;
      case 'bench':
        legs(.45);
        box(WOOD, 0, .5, 0, 1, .1, 1);
        box(WOOD, 0, .8, -.42, 1, .4, .12);
        break;
      case 'sofa':
      case 'lounge-chair':
        seat();
        for (const x of [-.45, .45]) box('#bdc6ac', x, .68, 0, .1, .36, 1);
        if (it.style === 'corner') box('#bdc6ac', -.35, .8, .12, .3, .4, .76);
        break;
      case 'sunlounger':
        legs(.4);
        box('#dadcc8', .06, .48, 0, .85, .16, 1);
        box('#bdc6ac', -.36, .72, 0, .28, .56, 1).rotation.z = -.3;
        break;
      case 'round-table': table(true); break;
      case 'rect-table': table(); break;
      case 'dining-set':
        box(WOOD, 0, .95, 0, .72, .1, .45);
        for (const x of [-.27, .27]) for (const z of [-.16, .16]) box(METAL, x, .45, z, .04, .9, .04);
        for (const x of [-.3, 0, .3]) for (const z of [-.36, .36]) {
          box(WOOD, x, .5, z, .19, .08, .24);
          box(METAL, x, .25, z, .04, .5, .04);
          if (it.style !== 'picnic') box(WOOD, x, .72, z * 1.27, .19, .5, .05);
        }
        break;
      case 'parasol':
        round(WOOD, 0, .45, 0, .025, .9, .025);
        part(g, 'cone', '#e9c779', 0, .9, 0, 1, .2, 1);
        break;
      case 'hammock':
        for (const x of [-.46, .46]) box(WOOD, x, .5, 0, .04, 1, .12);
        ball('#e2d7b6', 0, .48, 0, .9, .16, 1);
        break;
      case 'bbq':
        legs(.6, METAL);
        if (it.style === 'kettle') ball('#48555b', 0, .75, 0, 1, .5, 1);
        else { box(METAL, 0, .72, 0, 1, .4, 1); box('#9aabaa', 0, .96, 0, .75, .08, .85); }
        break;
      case 'fire-pit':
        (it.style === 'square' ? box : round)('#897768', 0, .4, 0, 1, .8, 1);
        (it.style === 'square' ? box : round)('#3d3932', 0, .81, 0, .75, .03, .75);
        box(WOOD, 0, .9, 0, .6, .2, .16);
        break;
      case 'jacuzzi':
      case 'sandbox':
        box(WOOD, 0, .5, 0, 1, 1, 1);
        box(it.type === 'jacuzzi' ? '#77b9c9' : '#e5cd8e', 0, 1.005, 0, .85, .02, .85);
        break;
      case 'water-feature':
        round('#829c8c', 0, .3, 0, 1, .6, 1);
        round('#72b8c5', 0, .65, 0, .9, .1, .9);
        break;
      case 'trampoline':
        legs(.75, METAL);
        round('#414e53', 0, .93, 0, 1, .14, 1);
        round('#719c9d', 0, 1, 0, .83, .02, .83);
        break;
      case 'swing-set':
        for (const x of [-.45, .45]) {
          for (const z of [-.4, .4]) box(WOOD, x, .46, z / 2, .045, 1, .05).rotation.x = z;
        }
        box(WOOD, 0, .96, 0, 1, .08, .08);
        for (const x of [-.17, .17]) {
          box(METAL, x, .63, 0, .012, .6, .02);
        }
        box(WOOD, 0, .3, 0, .45, .05, .24);
        break;
      case 'slide':
        box('#d9b454', -.06, .5, 0, .95, .08, .72).rotation.z = -.8;
        for (const z of [-.4, .4]) box(METAL, .34, .48, z, .04, .96, .04);
        break;
      case 'car':
        box('#7296a5', 0, .42, 0, 1, .5, .94);
        box('#b1c9ca', -.05, .82, 0, .5, .36, .8);
        for (const x of [-.33, .33]) for (const z of [-.46, .46]) {
          const wheel = round('#364144', x, .23, z, .19, .16, .4);
          wheel.rotation.x = Math.PI / 2;
        }
        break;
      case 'bike':
        for (const x of [-.33, .33]) {
          part(g, 'ring', METAL, x, .3, 0, .65, .6, .35);
        }
        box('#b37752', 0, .46, 0, .7, .07, .15);
        box(METAL, .3, .65, 0, .04, .65, .12);
        box(METAL, .3, .97, 0, .04, .06, 1);
        box('#52615a', -.15, .7, 0, .28, .08, .4);
        break;
      case 'rain-barrel':
      case 'bin':
        (it.style === 'wheelie' ? box : round)('#687858', 0, .46, 0, 1, .92, 1);
        (it.style === 'wheelie' ? box : round)('#475b48', 0, .96, 0, 1, .08, 1);
        break;
      case 'bird-bath':
        round('#c4bca7', 0, .4, 0, .18, .8, .18);
        round('#c4bca7', 0, .88, 0, 1, .24, 1);
        round('#80b9c6', 0, 1.005, 0, .78, .02, .78);
        break;
      case 'dog':
      case 'cat':
        ball('#ad9478', 0, .5, 0, .7, .5, .7);
        ball('#ad9478', .35, .78, 0, .3, .44, .65);
        for (const x of [-.25, .25]) for (const z of [-.22, .22]) box('#ad9478', x, .23, z, .1, .46, .15);
        break;
      default:
        if (it.category === 'E') {
          if (['sunbathing', 'reclining-in-hammock', 'lounging', 'floating'].includes(it.type)) {
            ball('#daaa82', -.36, .5, 0, .2, .8, .6);
            box('#648ea3', -.03, .5, 0, .45, 1, .8);
            for (const z of [-.2, .2]) box('#5a665d', .31, .4, z, .38, .7, .25);
          } else {
            ball('#daaa82', 0, .9, 0, .38, .2, .55);
            box('#648ea3', 0, .6, 0, .55, .4, .6);
            for (const x of [-.18, .18]) box('#5a665d', x, .2, 0, .2, .4, .35);
            for (const x of [-.36, .36]) box('#daaa82', x, .56, 0, .14, .38, .25);
          }
        } else if (it.type === 'wheelbarrow') {
          ball('#708a66', 0, .68, 0, .8, .64, 1);
          box(WOOD, -.2, .5, 0, .6, .05, .1);
          round(METAL, .35, .2, 0, .24, .4, .4).rotation.x = Math.PI / 2;
        } else if (it.type === 'hose-reel') {
          legs(.5, METAL);
          round('#6e9159', 0, .65, 0, .85, .6, .7).rotation.x = Math.PI / 2;
        } else if (it.type === 'ac-unit') {
          box('#b5beb6', 0, .5, 0, 1, 1, 1);
          round(METAL, 0, 1.005, 0, .75, .02, .75);
        } else {
          throw new Error(`No 3D model for ${it.type}`);
        }
    }
  }
  return root;
}

export function disposeGarden(root) {
  const geometries = new Set(), materials = new Set();
  root.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    }
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
}
