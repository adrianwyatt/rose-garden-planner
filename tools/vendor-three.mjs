import { copyFile, mkdir } from 'node:fs/promises';

const source = new URL('../node_modules/three/', import.meta.url);
const target = new URL('../vendor/three/', import.meta.url);
await mkdir(target, { recursive: true });
for (const [from, to] of [
  ['build/three.module.js', 'three.module.js'],
  ['build/three.core.js', 'three.core.js'],
  ['examples/jsm/controls/OrbitControls.js', 'OrbitControls.js'],
  ['examples/jsm/utils/BufferGeometryUtils.js', 'BufferGeometryUtils.js'],
  ['LICENSE', 'LICENSE'],
]) {
  await copyFile(new URL(from, source), new URL(to, target));
}
