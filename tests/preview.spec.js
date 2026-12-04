const { test, expect } = require('@playwright/test');

const plan = {
  w: 44, h: 30,
  items: [
    { uid: 'tree', type: 'tree', cx: 7, cy: 7, w: 10, h: 10, height: 16, rot: 0 },
    { uid: 'bed', type: 'bed', cx: 20, cy: 10, w: 8, h: 4, rot: 45, raised: true, fill: 'flowers' },
    { uid: 'building', type: 'building', cx: 34, cy: 8, w: 10, h: 8, rot: 0, roof: 'peaked' },
    { uid: 'lawn', type: 'lawn', pts: [[3, 18], [14, 17], [18, 26], [3, 27]] },
    { uid: 'path', type: 'curved-path', pts: [[20, 20], [28, 17], [36, 24]], width: 3, surface: 'gravel' },
    { uid: 'curve', type: 'curved-bed', pts: [[30, 25], [35, 22], [39, 27]], fill: 'greenery' },
    { uid: 'bench', type: 'bench', cx: 23, cy: 27, w: 5, h: 2, rot: 0 },
  ],
};

async function seed(page, a = plan) {
  await page.addInitScript(value => {
    if (sessionStorage.getItem('preview-test-seeded')) return;
    localStorage.setItem('garden-planner-v1', JSON.stringify({
      active: 'A', fadeTrees: false, plans: { A: value, B: { w: 20, h: 20, items: [] } },
    }));
    sessionStorage.setItem('preview-test-seeded', 'true');
  }, a);
  await page.goto('/');
}
async function open(page) {
  await page.getByRole('button', { name: 'View in 3D' }).click();
  const canvas = page.locator('#preview-viewport canvas');
  await expect(canvas).toHaveAttribute('data-ready', 'true');
  // Wait for the demand-driven renderer, not just the canvas being mounted.
  await canvas.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return canvas;
}
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('garden-planner-v1')).plans);
const capture = canvas => canvas.screenshot({ style: '#preview-viewport canvas { outline: none !important; }' });

test('renders, orbits, zooms, resets, and closes without editing the plan', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await seed(page);
  const before = await saved(page);
  const canvas = await open(page);
  const initial = await capture(canvas);
  await canvas.focus();
  await page.keyboard.press('ArrowLeft');
  const orbited = await capture(canvas);
  expect(orbited.equals(initial)).toBe(false);
  await page.getByRole('button', { name: 'Reset view' }).click();
  expect((await capture(canvas)).equals(initial)).toBe(true);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  expect((await capture(canvas)).equals(initial)).toBe(false);
  await canvas.focus();
  await page.keyboard.press('Home');
  expect((await capture(canvas)).equals(initial)).toBe(true);
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 80, bounds.y + bounds.height / 2 + 25, { steps: 5 });
  await page.mouse.up();
  expect((await capture(canvas)).equals(initial)).toBe(false);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.locator('#preview-viewport canvas')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'View in 3D' })).toBeFocused();
  expect(await saved(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test('refreshes for edits and plan switches; empty and mobile views work', async ({ page }) => {
  await seed(page);
  await open(page);
  await page.getByRole('button', { name: 'Close 3D preview' }).click();
  await page.getByRole('tab', { name: 'Plan B' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const canvas = await open(page);
  await expect(page.getByRole('heading', { name: 'Plan B in 3D' })).toBeVisible();
  await expect(page.locator('#preview-status')).toContainText('Your garden is empty');
  const emptyImage = await capture(canvas);
  await page.getByRole('button', { name: 'Close 3D preview' }).click();
  await page.locator('.card[data-type="tree"]').press('Enter');
  await open(page);
  await expect(page.locator('#preview-status')).toBeHidden();
  expect((await capture(canvas)).equals(emptyImage)).toBe(false);
  await page.getByRole('button', { name: 'Close 3D preview' }).click();
  await page.reload();
  await expect(page.locator('#board .piece')).toHaveCount(1);
});

test('every catalog piece has a model and repeated openings release canvases', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await seed(page, { w: 200, h: 200, items: [] });
  const types = await page.locator('.card').evaluateAll(cards => cards.map(card => card.dataset.type));
  for (const type of types) await page.locator(`.card[data-type="${type}"]`).press('Enter');
  const before = await saved(page);
  for (let i = 0; i < 3; i++) {
    await open(page);
    await expect(page.locator('#preview-status')).toBeHidden();
    await expect(page.locator('#preview-viewport canvas')).toHaveCount(1);
    await page.getByRole('button', { name: 'Close 3D preview' }).click();
    await expect(page.locator('#preview-viewport canvas')).toHaveCount(0);
  }
  expect(await saved(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test('model geometry preserves positions, clockwise rotation, heights, and curved footprints', async ({ page }) => {
  await page.goto('/');
  const geometry = await page.evaluate(async () => {
    const THREE = await import('three');
    const { buildGarden, disposeGarden } = await import('./garden-3d.js');
    const root = buildGarden({ w: 44, h: 30, items: [
      { type: 'building', uid: 'b', cx: 12, cy: 9, w: 8, h: 4, rot: 90, roof: 'flat', modelHeight: 10 },
      { type: 'bed', uid: 'raised', cx: 20, cy: 20, w: 6, h: 3, raised: true, fill: 'vegetables' },
      { type: 'bed', uid: 'flat', cx: 28, cy: 20, w: 6, h: 3, fill: 'vegetables' },
      { type: 'tree', uid: 't', cx: 5, cy: 5, w: 4, h: 4, modelHeight: 0 },
      { type: 'curved-path', uid: 'p', width: 4, surface: 'bark', outline: [[2, 20], [8, 20], [12, 20]] },
      { type: 'lawn', uid: 'l', outline: [[30, 20], [40, 20], [40, 28], [30, 28]] },
    ] }, { fadeTrees: true });
    const result = {};
    for (const g of root.children.filter(child => child.userData.uid)) {
      const box = new THREE.Box3().setFromObject(g);
      result[g.userData.uid] = {
        min: box.min.toArray(), max: box.max.toArray(), position: g.position.toArray(),
        rotation: g.rotation.y, size: box.getSize(new THREE.Vector3()).toArray(),
        opacity: g.children[0].material.opacity,
      };
    }
    let geometryDisposals = 0, materialDisposals = 0;
    const geos = new Set(), mats = new Set();
    root.traverse(node => { if (node.geometry) geos.add(node.geometry); if (node.material) mats.add(node.material); });
    geos.forEach(g => g.addEventListener('dispose', () => geometryDisposals++));
    mats.forEach(m => m.addEventListener('dispose', () => materialDisposals++));
    disposeGarden(root);
    return { result, disposed: geometryDisposals === geos.size && materialDisposals === mats.size };
  });
  const { b, raised, flat, t, p, l } = geometry.result;
  expect(b.position[0]).toBe(12);
  expect(b.position[2]).toBe(9);
  expect(b.rotation).toBeCloseTo(-Math.PI / 2);
  expect(b.size[0]).toBeCloseTo(4.064);
  expect(b.size[1]).toBeCloseTo(10);
  expect(b.size[2]).toBeCloseTo(8);
  expect(raised.size[1]).toBeGreaterThan(flat.size[1] * 5);
  expect(t.size[1]).toBe(0);
  expect(t.opacity).toBe(.22);
  expect(p.min[0]).toBeCloseTo(2);
  expect(p.max[0]).toBeCloseTo(12);
  expect(p.min[2]).toBeCloseTo(18);
  expect(p.max[2]).toBeCloseTo(22);
  expect(l.min[0]).toBeCloseTo(30);
  expect(l.max[2]).toBeCloseTo(28);
  expect(geometry.disposed).toBe(true);
});

test('graphics failure is explicit and leaves the 2D editor usable', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === 'webgl2' ? null : getContext.call(this, kind, ...args);
    };
  });
  await seed(page);
  const before = await saved(page);
  await page.getByRole('button', { name: 'View in 3D' }).click();
  await expect(page.locator('#preview-status')).toContainText('could not be displayed');
  await expect(page.getByRole('button', { name: 'Reset view' })).toBeDisabled();
  await page.getByRole('button', { name: 'Close 3D preview' }).click();
  expect(await saved(page)).toEqual(before);
  await page.locator('.card[data-type="bench"]').press('Enter');
  await expect(page.locator('#board .piece')).toHaveCount(plan.items.length + 1);
});

test('context loss can be retried without losing the plan', async ({ page }) => {
  await seed(page);
  const before = await saved(page);
  const canvas = await open(page);
  await canvas.evaluate(node => node.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  await expect(page.locator('#preview-status')).toContainText('could not be displayed');
  await expect(page.locator('#preview-viewport canvas')).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#preview-viewport canvas')).toHaveAttribute('data-ready', 'true');
  expect(await saved(page)).toEqual(before);
});

test('closing during lazy loading does not mount a hidden renderer', async ({ page }) => {
  await seed(page);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let requested;
  const waiting = new Promise(resolve => { requested = resolve; });
  await page.route('**/viewer-3d.js?v=65', async route => {
    requested();
    await gate;
    await route.continue();
  });
  await page.getByRole('button', { name: 'View in 3D' }).click();
  await waiting;
  await expect(page.locator('#preview-viewport')).toHaveAttribute('aria-busy', 'true');
  await page.keyboard.press('Escape');
  release();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await open(page);
  await expect(page.locator('#preview-viewport canvas')).toHaveCount(1);
});

test.describe('touch controls', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('one finger orbits and a two-finger pinch zooms', async ({ page }) => {
    await seed(page);
    const canvas = await open(page), initial = await capture(canvas);
    const box = await canvas.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    const session = await page.context().newCDPSession(page);
    const touch = (type, points) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: points.map(([id, px, py]) => ({ id, x: px, y: py })),
    });
    await touch('touchStart', [[0, x, y]]);
    for (let i = 1; i <= 5; i++) await touch('touchMove', [[0, x + i * 10, y + i * 3]]);
    await touch('touchEnd', []);
    expect((await capture(canvas)).equals(initial)).toBe(false);
    await page.getByRole('button', { name: 'Reset view' }).tap();
    expect((await capture(canvas)).equals(initial)).toBe(true);
    await touch('touchStart', [[0, x - 25, y], [1, x + 25, y]]);
    for (let i = 1; i <= 5; i++) await touch('touchMove', [[0, x - 25 - i * 5, y], [1, x + 25 + i * 5, y]]);
    await touch('touchEnd', []);
    expect((await capture(canvas)).equals(initial)).toBe(false);
    await session.detach();
  });
});
