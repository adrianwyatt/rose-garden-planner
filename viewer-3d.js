import * as THREE from 'three';
import { OrbitControls } from './vendor/three/OrbitControls.js';
import { buildGarden, disposeGarden, sunVector } from './garden-3d.js?v=66';

export { GROUND_TYPES, wantsArt } from './garden-3d.js?v=66';

// Without Sun & shade, a fixed sun lights the model from the front left, like a lamp over an architect's model.
const LAMP = { alt: 50, az: 231 };
const SKIES = {
  light: ['#f5f6f1', '#e1e7da'], dark: ['#29322d', '#141917'],
  dusk: ['#f8e2cb', '#efc29e'], duskDark: ['#3d312b', '#1c1714'], night: ['#2d3d62', '#121a2d'],
};
const WARM = new THREE.Color('#ffad66'), DUSK = new THREE.Color('#ffdcc2');

function canvasTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
// The sun from the 2D board: a disc with eight rays. A low sun is orange.
const sunIcon = low => canvasTexture(64, ctx => {
  ctx.translate(32, 32);
  ctx.lineCap = 'round';
  ctx.strokeStyle = low ? '#d9771a' : '#e0a020';
  ctx.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 19, Math.sin(a) * 19);
    ctx.lineTo(Math.cos(a) * 28, Math.sin(a) * 28);
    ctx.stroke();
  }
  ctx.fillStyle = low ? '#f4a340' : '#f8c43a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
});

export function createPreview(host, plan, { fadeTrees = false, dark = false, sun = null, motion = true, onError } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  let garden;
  try {
    garden = buildGarden(plan, { fadeTrees, anisotropy: renderer.capabilities.getMaxAnisotropy() });
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.add(garden);
  const bounds = new THREE.Box3().setFromObject(garden);
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, 1);
  const middle = bounds.getCenter(new THREE.Vector3()).setY(0);
  // Aim a little above the ground, so tall trees do not push the garden off the bottom of the view.
  const center = middle.clone().setY(Math.min(bounds.max.y * .2, 4));
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(
    i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z));
  const camera = new THREE.PerspectiveCamera(36, 1, .1, radius * 40);

  // A soft shadow under the model base, on the table it stands on.
  const base = new THREE.Box3().setFromObject(garden.getObjectByName('ground'));
  const bw = base.max.x - base.min.x + 4, bd = base.max.z - base.min.z + 4;
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(bw, bd).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, opacity: dark ? .6 : .32,
    map: canvasTexture(256, (ctx, s) => {
      const ix = s * 2 / bw, iz = s * 2 / bd;
      ctx.shadowColor = '#000000';
      ctx.shadowBlur = Math.min(ix, iz) * .9;
      ctx.shadowOffsetX = s * 2;
      ctx.fillRect(ix - s * 2, iz, s - 2 * ix, s - 2 * iz);
    }),
  }));
  contact.position.set((base.min.x + base.max.x) / 2, base.min.y - .02, (base.min.z + base.max.z) / 2);

  const sky = new THREE.CanvasTexture(Object.assign(document.createElement('canvas'), { width: 2, height: 128 }));
  sky.colorSpace = THREE.SRGBColorSpace;
  scene.background = sky;
  const hemi = new THREE.HemisphereLight();
  const light = new THREE.DirectionalLight();
  light.castShadow = true;
  const mapSize = radius > 60 && renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048;
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.radius = 3;
  light.shadow.bias = -.0004;
  light.shadow.normalBias = .05;

  // The sun, its path for the day, and north, shown with Sun & shade.
  const icons = { high: sunIcon(false), low: sunIcon(true) };
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: icons.high, depthWrite: false, sizeAttenuation: false }));
  marker.scale.set(.05, .05, 1);
  const path = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
    color: '#e39b1c', size: 4, sizeAttenuation: false, transparent: true, depthWrite: false, alphaTest: .3,
    map: canvasTexture(32, ctx => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(16, 16, 14, 0, Math.PI * 2);
      ctx.fill();
    }),
  }));
  const north = new THREE.Sprite(new THREE.SpriteMaterial({
    depthWrite: false, depthTest: false, sizeAttenuation: false,
    map: canvasTexture(64, ctx => {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#8c958a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(32, 32, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#233b32';
      ctx.font = '600 30px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', 32, 34);
    }),
  }));
  north.scale.set(.035, .035, 1);
  north.renderOrder = 1;
  scene.add(contact, hemi, light, light.target, marker, path, north);

  // Ink lines like the 2D line art: edges found in a normal and depth pass darken the picture.
  // The alpha of the normal pass is the ink weight: plants get light lines inside and a full outline.
  const ink = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType) });
  const normals = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  // Without blending, three.js writes the opacity to alpha instead of treating the material as opaque.
  const softNormals = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide, opacity: .3, blending: THREE.NoBlending });
  const inkScene = new THREE.Scene(), inkCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const triangle = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const inkPass = new THREE.Mesh(triangle, new THREE.ShaderMaterial({
    uniforms: {
      tNormal: { value: ink.texture }, tDepth: { value: ink.depthTexture }, texel: { value: new THREE.Vector2() },
      near: { value: camera.near }, far: { value: camera.far }, tint: { value: new THREE.Vector3(.45, .42, .37) },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D tNormal;
      uniform sampler2D tDepth;
      uniform vec2 texel;
      uniform float near;
      uniform float far;
      uniform vec3 tint;
      varying vec2 vUv;
      // One over the distance from the camera: straight across flat surfaces, and 0 for the sky.
      float closeness(vec2 uv) {
        float d = texture2D(tDepth, uv).x;
        return d >= 1. ? 0. : (far - d * (far - near)) / (near * far);
      }
      vec3 normalAt(vec2 uv) { return texture2D(tNormal, uv).xyz * 2. - 1.; }
      float weightAt(vec2 uv) { return texture2D(tNormal, uv).a; }
      void main() {
        float c = closeness(vUv), edge = 0.;
        if (c > 0.) {
          vec2 dx = vec2(texel.x, 0.), dy = vec2(0., texel.y);
          // Positive where this pixel is in front of its neighbors, so outlines sit on the nearer shape.
          float lift = max(c - .5 * (closeness(vUv - dx) + closeness(vUv + dx)), c - .5 * (closeness(vUv - dy) + closeness(vUv + dy))) / c;
          vec3 n = normalAt(vUv);
          float bend = max(1. - dot(n, normalAt(vUv + dx)), 1. - dot(n, normalAt(vUv + dy)));
          float weight = max(max(weightAt(vUv), weightAt(vUv - dx)), max(max(weightAt(vUv + dx), weightAt(vUv - dy)), weightAt(vUv + dy)));
          edge = max(smoothstep(.01, .04, lift), smoothstep(.15, .4, bend)) * weight;
        }
        gl_FragColor = vec4(mix(vec3(1.), tint, edge), 1.);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }));
  inkPass.frustumCulled = false;
  inkScene.add(inkPass);
  const plain = [], inked = [];
  scene.traverse(object => {
    if (object.isSprite || object.isPoints || object === contact || [object.material].flat().some(m => m?.userData.plain)) plain.push(object);
    else if (object.isMesh) inked.push(object);
  });

  function paintSky([top, bottom]) {
    const ctx = sky.image.getContext('2d'), gradient = ctx.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, bottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 2, 128);
    sky.needsUpdate = true;
  }
  const blend = (a, b, t) => a.map((c, i) => `#${new THREE.Color(c).lerp(new THREE.Color(b[i]), t).getHexString()}`);
  // Fit the shadow camera around the garden for this light direction.
  function aim(dir) {
    light.position.copy(middle).addScaledVector(dir, radius * 2);
    light.target.position.copy(middle);
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
    const cam = light.shadow.camera, box = new THREE.Box3();
    cam.position.copy(light.position);
    cam.lookAt(middle);
    cam.updateMatrixWorld();
    for (const corner of corners) box.expandByPoint(corner.clone().applyMatrix4(cam.matrixWorldInverse));
    Object.assign(cam, { left: box.min.x - 1, right: box.max.x + 1, bottom: box.min.y - 1, top: box.max.y + 1, near: Math.max(.1, -box.max.z - 1), far: -box.min.z + 1 });
    cam.updateProjectionMatrix();
  }
  // A point on the edge of the model base, in a compass direction from its middle.
  function edgePoint(angle, out) {
    const dx = Math.sin(angle), dz = -Math.cos(angle), hx = (base.max.x - base.min.x) / 2 + out, hz = (base.max.z - base.min.z) / 2 + out;
    const k = Math.min(Math.abs(dx) > 1e-6 ? hx / Math.abs(dx) : Infinity, Math.abs(dz) > 1e-6 ? hz / Math.abs(dz) : Infinity);
    return new THREE.Vector3((base.min.x + base.max.x) / 2 + dx * k, .4, (base.min.z + base.max.z) / 2 + dz * k);
  }
  let sunState = sun;
  function applySun() {
    const s = sunState, simulated = !!s?.on, day = !simulated || s.alt >= 1;
    const warm = simulated && day ? THREE.MathUtils.clamp(1 - s.alt / 30, 0, 1) : 0;
    if (day) {
      // The ground stays about as bright as the 2D board until the sun is low. The sun's color and the shadows follow the time.
      const height = THREE.MathUtils.degToRad(simulated ? Math.max(s.alt, 3) : LAMP.alt);
      light.color.set('#fff4e3').lerp(WARM, warm * warm);
      light.intensity = Math.min(3.6, 1.76 / Math.sin(height));
      hemi.color.set('#f2f5ff').lerp(DUSK, warm);
      hemi.groundColor.set('#cdbf9f');
      hemi.intensity = 1.7 - .3 * warm;
      paintSky(blend(dark ? SKIES.dark : SKIES.light, dark ? SKIES.duskDark : SKIES.dusk, warm));
    } else {
      // Night is blue, as on the 2D board, under a faint moon.
      light.color.set('#a6b8ff');
      light.intensity = .7;
      hemi.color.set('#61729f');
      hemi.groundColor.set('#1d2b4a');
      hemi.intensity = 1;
      paintSky(SKIES.night);
    }
    const dir = !simulated ? sunVector(LAMP.alt, LAMP.az) : day ? sunVector(Math.max(s.alt, 3), s.az, s.north) : sunVector(55, 160, s.north);
    aim(dir);
    // The sun's path is a dome a little wider than the garden, so that sunrise and sunset clear the model base.
    const far = Math.max(radius * 1.3, 16), dome = middle.clone().setY(1);
    marker.visible = simulated && day;
    marker.position.copy(dome).addScaledVector(dir, far);
    marker.material.map = warm > .6 ? icons.low : icons.high;
    path.visible = north.visible = simulated;
    if (simulated) {
      const points = (s.path || []).filter(p => p.alt >= 0).flatMap(p => sunVector(p.alt, p.az, s.north).multiplyScalar(far).add(dome).toArray());
      path.geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      path.geometry.computeBoundingSphere();
      north.position.copy(edgePoint(THREE.MathUtils.degToRad(s.north), 4));
    }
    canvas.dataset.sun = !simulated ? 'off' : day ? 'day' : 'night';
    canvas.setAttribute('aria-label', `Interactive 3D garden preview${simulated && s.label ? `. ${s.label}` : ''}`);
  }

  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-describedby', 'preview-help');
  host.replaceChildren(canvas);
  applySun();
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(center);
  controls.minDistance = Math.max(1, radius * .04);
  controls.maxDistance = radius * 8;
  controls.maxPolarAngle = Math.PI / 2 - .05;
  controls.enableDamping = false;

  // Pieces grow up out of the plan, from the middle out.
  const growing = [];
  if (motion) {
    const reach = Math.max(1, ...garden.children.map(g => Math.hypot(g.position.x - middle.x, g.position.z - middle.z)));
    garden.children.forEach((g, i) => {
      if (!g.userData.grow) return;
      const delay = Math.hypot(g.position.x - middle.x, g.position.z - middle.z) / reach * .45 + (i % 5) * .03;
      growing.push({ g, scale: g.scale.clone(), delay });
      g.scale.set(g.scale.x * .7, .001, g.scale.z * .7);
    });
  }
  let start = null;
  function grow(now) {
    start ??= now;
    let busy = false;
    for (const { g, scale, delay } of growing) {
      const t = THREE.MathUtils.clamp(((now - start) / 1000 - delay) / .6, 0, 1), u = t - 1;
      // Ease out with a little overshoot, like the 2D sprout.
      const e = 1 + 2.70158 * u * u * u + 1.70158 * u * u, w = .7 + .3 * t;
      g.scale.set(scale.x * w, scale.y * Math.max(e, .001), scale.z * w);
      busy ||= t < 1;
    }
    return busy;
  }

  function render() {
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    scene.background = null;
    plain.forEach(object => { object.userData.visible = object.visible; object.visible = false; });
    inked.forEach(mesh => {
      mesh.userData.material = mesh.material;
      mesh.material = [mesh.material].flat()[0].userData.soft ? softNormals : normals;
    });
    renderer.setRenderTarget(ink);
    renderer.setClearColor('#8080ff', 1);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    inked.forEach(mesh => { mesh.material = mesh.userData.material; });
    plain.forEach(object => { object.visible = object.userData.visible; });
    scene.background = sky;
    renderer.autoClear = false;
    renderer.render(inkScene, inkCamera);
    renderer.autoClear = true;
  }

  let disposed = false, failed = false, sized = false, frame = null, animating = growing.length > 0;
  const draw = () => {
    if (disposed || failed || frame !== null || !sized) return;
    frame = requestAnimationFrame(now => {
      frame = null;
      try {
        if (animating) animating = grow(now);
        render();
        if (animating) draw();
        else canvas.dataset.ready = 'true';
      } catch (error) {
        failed = true;
        onError?.(error);
      }
    });
  };
  function reset() {
    const elevation = THREE.MathUtils.degToRad(36), turn = THREE.MathUtils.degToRad(22);
    const dir = new THREE.Vector3(Math.sin(turn) * Math.cos(elevation), Math.sin(elevation), Math.cos(turn) * Math.cos(elevation));
    const halfFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect));
    let distance = radius / Math.sin(halfFov);
    controls.target.copy(center);
    // Move in until the corners of the garden just fit.
    for (let i = 0; i < 6; i++) {
      camera.position.copy(center).addScaledVector(dir, distance);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const fit = Math.max(...corners.map(c => {
        const p = c.clone().project(camera);
        return Math.max(Math.abs(p.x), Math.abs(p.y));
      }));
      distance = Math.max(radius * .5, distance * (1 + (fit / .9 - 1) * .8));
    }
    controls.maxDistance = Math.max(radius * 8, distance * 2);
    camera.position.copy(center).addScaledVector(dir, distance);
    controls.update();
    draw();
  }
  function zoom(factor) {
    const offset = camera.position.clone().sub(controls.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance));
    camera.position.copy(controls.target).add(offset);
    controls.update();
    draw();
  }
  function keydown(event) {
    const moves = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.1], ArrowDown: [0, .1] };
    if (moves[event.key]) {
      const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      spherical.theta += moves[event.key][0];
      spherical.phi = THREE.MathUtils.clamp(spherical.phi + moves[event.key][1], .05, controls.maxPolarAngle);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
      controls.update();
      draw();
    } else if (event.key === '+' || event.key === '=') zoom(.8);
    else if (event.key === '-') zoom(1.25);
    else if (event.key === 'Home') reset();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
  function contextLost(event) {
    event.preventDefault();
    failed = true;
    onError?.(new Error('The 3D graphics context was lost. Close other graphics-heavy tabs and try again.'));
  }
  const resize = new ResizeObserver(() => {
    const width = host.clientWidth, height = host.clientHeight;
    if (!width || !height || disposed) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    const buffer = renderer.getDrawingBufferSize(new THREE.Vector2()), line = Math.max(1, renderer.getPixelRatio() * .75);
    ink.setSize(buffer.x, buffer.y);
    inkPass.material.uniforms.texel.value.set(line / buffer.x, line / buffer.y);
    if (!sized) {
      sized = true;
      reset();
    }
    draw();
  });
  controls.addEventListener('change', draw);
  canvas.addEventListener('keydown', keydown);
  canvas.addEventListener('webglcontextlost', contextLost);
  resize.observe(host);
  return {
    reset,
    zoom,
    setSun(next) {
      sunState = next;
      applySun();
      draw();
    },
    dispose() {
      disposed = true;
      if (frame !== null) cancelAnimationFrame(frame);
      resize.disconnect();
      canvas.removeEventListener('keydown', keydown);
      canvas.removeEventListener('webglcontextlost', contextLost);
      controls.removeEventListener('change', draw);
      controls.dispose();
      disposeGarden(garden);
      for (const object of [contact, marker, path, north]) {
        if (!object.isSprite) object.geometry.dispose();
        object.material.map?.dispose();
        object.material.dispose();
      }
      Object.values(icons).forEach(icon => icon.dispose());
      [sky, ink.depthTexture, ink, normals, softNormals, triangle, inkPass.material].forEach(item => item.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
