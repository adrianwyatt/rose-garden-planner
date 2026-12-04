import * as THREE from 'three';
import { OrbitControls } from './vendor/three/OrbitControls.js';
import { buildGarden, disposeGarden } from './garden-3d.js';

export function createPreview(host, plan, { fadeTrees = false, dark = false, onError } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(dark ? '#202c29' : '#e7eee6');
  const garden = buildGarden(plan, { fadeTrees });
  scene.add(garden);
  scene.add(new THREE.HemisphereLight('#fff8e6', '#67785c', 2.5));
  const sun = new THREE.DirectionalLight('#fff1d2', 3);
  sun.position.set(-20, 40, 25);
  scene.add(sun);
  const bounds = new THREE.Box3().setFromObject(garden);
  const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, 1);
  const camera = new THREE.PerspectiveCamera(42, 1, .05, radius * 30);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch (error) {
    disposeGarden(garden);
    throw error;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Interactive 3D garden preview');
  canvas.setAttribute('aria-describedby', 'preview-help');
  host.replaceChildren(canvas);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(center);
  controls.minDistance = Math.max(.5, radius * .03);
  controls.maxDistance = radius * 10;
  controls.maxPolarAngle = Math.PI / 2 - .025;
  controls.enableDamping = false;
  let disposed = false, failed = false, frame = null;
  const draw = () => {
    if (disposed || failed || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      try {
        renderer.render(scene, camera);
      } catch (error) {
        failed = true;
        onError?.(error);
      }
    });
  };
  function reset() {
    const halfFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect));
    const distance = radius / Math.sin(halfFov) * 1.12;
    controls.maxDistance = Math.max(radius * 10, distance * 2);
    camera.position.copy(center).add(new THREE.Vector3(1, .95, 1).normalize().multiplyScalar(distance));
    controls.target.copy(center);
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
    const first = !canvas.dataset.ready;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    if (first) { reset(); canvas.dataset.ready = 'true'; }
    draw();
  });
  controls.addEventListener('change', draw);
  canvas.addEventListener('keydown', keydown);
  canvas.addEventListener('webglcontextlost', contextLost);
  resize.observe(host);
  return {
    reset,
    zoom,
    dispose() {
      disposed = true;
      if (frame !== null) cancelAnimationFrame(frame);
      resize.disconnect();
      canvas.removeEventListener('keydown', keydown);
      canvas.removeEventListener('webglcontextlost', contextLost);
      controls.removeEventListener('change', draw);
      controls.dispose();
      disposeGarden(garden);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
