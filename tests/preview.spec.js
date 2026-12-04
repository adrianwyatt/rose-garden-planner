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
  // Ready once the pieces have grown in and the first full frame is drawn.
  await expect(canvas).toHaveAttribute('data-ready', 'true', { timeout: 30000 });
  // Wait for the demand-driven renderer, not just the canvas being mounted.
  await canvas.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return canvas;
}
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('garden-planner-v1')).plans);
// Let the on-demand renderer draw the latest change before taking a picture.
const capture = async canvas => {
  await canvas.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return canvas.screenshot({ style: '#preview-viewport canvas { outline: none !important; }' });
};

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
  // The heaviest scene: about 70 pieces, opened three times in a software renderer.
  test.setTimeout(150000);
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

test('model geometry preserves positions, clockwise rotation, heights, stacking, and curved footprints', async ({ page }) => {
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
      { type: 'deck', uid: 'deck', cx: 30, cy: 6, w: 8, h: 6, rot: 0 },
      { type: 'bench', uid: 'bench', cx: 30, cy: 6, w: 5, h: 2, rot: 0 },
    ] }, { fadeTrees: true });
    const result = {};
    for (const g of root.children.filter(child => child.userData.uid)) {
      const box = new THREE.Box3().setFromObject(g);
      result[g.userData.uid] = {
        min: box.min.toArray(), max: box.max.toArray(), position: g.position.toArray(),
        rotation: g.rotation.y, size: box.getSize(new THREE.Vector3()).toArray(),
        opacity: g.children[0]?.material.opacity,
      };
    }
    let geometryDisposals = 0, materialDisposals = 0;
    const geos = new Set(), mats = new Set();
    root.traverse(node => {
      if (node.geometry) geos.add(node.geometry);
      for (const m of [node.material].flat()) if (m) mats.add(m);
    });
    geos.forEach(g => g.addEventListener('dispose', () => geometryDisposals++));
    mats.forEach(m => m.addEventListener('dispose', () => materialDisposals++));
    disposeGarden(root);
    return { result, disposed: geometryDisposals === geos.size && materialDisposals === mats.size };
  });
  const { b, raised, flat, t, p, l, deck, bench } = geometry.result;
  expect(b.position[0]).toBe(12);
  expect(b.position[2]).toBe(9);
  expect(b.rotation).toBeCloseTo(-Math.PI / 2);
  expect(b.size[0]).toBeCloseTo(4);
  expect(b.size[1]).toBeCloseTo(10);
  expect(b.size[2]).toBeCloseTo(8);
  // A raised bed is 1.5 ft tall and an in-ground bed 0.35 ft, with the same plants on top.
  expect(raised.size[1] - flat.size[1]).toBeCloseTo(1.15);
  expect(t.size[1]).toBe(0);
  expect(t.opacity).toBe(.22);
  // The path keeps its 2D width and round ends.
  expect(p.min[0]).toBeCloseTo(0);
  expect(p.max[0]).toBeCloseTo(14);
  expect(p.min[2]).toBeCloseTo(18);
  expect(p.max[2]).toBeCloseTo(22);
  expect(l.min[0]).toBeCloseTo(30);
  expect(l.max[2]).toBeCloseTo(28);
  // A bench on a deck stands on the deck.
  expect(bench.min[1]).toBeCloseTo(deck.max[1]);
  expect(deck.max[1]).toBeCloseTo(.7);
  expect(geometry.disposed).toBe(true);
});

test('the 3D ground shows the 2D drawing and pieces wear their own 2D art', async ({ page }) => {
  await page.goto('/');
  const maps = await page.evaluate(async () => {
    const { buildGarden, disposeGarden } = await import('./garden-3d.js');
    const drawing = document.createElement('canvas'), art = document.createElement('canvas');
    const root = buildGarden({
      w: 10, h: 10, ground: { image: drawing, x0: -1, z0: -1, x1: 11, z1: 11 },
      items: [
        { type: 'lawn', uid: 'lawn', outline: [[1, 1], [9, 1], [9, 9], [1, 9]] },
        { type: 'jacuzzi', uid: 'tub', cx: 5, cy: 5, w: 4, h: 4, art },
      ],
    });
    const top = uid => {
      const mesh = root.children.find(g => g.userData.uid === uid).children.find(m => Array.isArray(m.material));
      // Slabs put their top first; boxes put it third, as three.js orders box faces.
      return (mesh.material.length === 2 ? mesh.material[0] : mesh.material[2]).map?.image;
    };
    const result = {
      ground: root.getObjectByName('ground').material[2].map?.image === drawing,
      lawn: top('lawn') === drawing,
      tub: top('tub') === art,
    };
    disposeGarden(root);
    return result;
  });
  expect(maps).toEqual({ ground: true, lawn: true, tub: true });
});

test('the 3D sun comes from the same direction as in 2D', async ({ page }) => {
  await page.goto('/');
  const vectors = await page.evaluate(async () => {
    const { sunVector } = await import('./garden-3d.js');
    // Noon sun in the south at 45°. With north at the top of the board, south is the bottom (+z).
    return [sunVector(45, 180, 0).toArray(), sunVector(45, 180, 90).toArray(), sunVector(10, 90, 0).toArray()];
  });
  const close = (a, b) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]));
  close(vectors[0], [0, Math.SQRT1_2, Math.SQRT1_2]);
  // Turning north to the right of the board puts the south sun on the left.
  close(vectors[1], [-Math.SQRT1_2, Math.SQRT1_2, 0]);
  // A morning sun in the east is low on the right of the board.
  close(vectors[2], [Math.cos(10 * Math.PI / 180), Math.sin(10 * Math.PI / 180), 0]);
});

test('Sun & shade in 3D lights the garden by the time of day and shares settings with 2D', async ({ page }) => {
  await seed(page);
  const before = await saved(page);
  const canvas = await open(page);
  const dialog = page.getByRole('dialog');
  await expect(canvas).toHaveAttribute('data-sun', 'off');
  const lamp = await capture(canvas);
  await dialog.getByRole('button', { name: 'Sun & shade' }).click();
  await expect(dialog.getByRole('button', { name: 'Sun & shade' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Summer' }).click();
  const time = dialog.getByRole('slider', { name: 'Time of day' });
  await time.fill('540');
  await expect(dialog.locator('#preview-time-text')).toHaveText('9:00 am');
  await expect(dialog.locator('#preview-sun-readout')).toContainText('Sunrise');
  await expect(canvas).toHaveAttribute('data-sun', 'day');
  await expect(canvas).toHaveAttribute('aria-label', /Sun \d+° high in the east/);
  const morning = await capture(canvas);
  await time.fill('1080');
  await expect(canvas).toHaveAttribute('aria-label', /in the (west|northwest)/);
  const evening = await capture(canvas);
  expect(morning.equals(lamp)).toBe(false);
  expect(evening.equals(morning)).toBe(false);
  await time.fill('1290');
  await expect(canvas).toHaveAttribute('data-sun', 'night');
  await dialog.getByRole('button', { name: 'Play day' }).click();
  await expect(dialog.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(dialog.locator('#preview-time-text')).not.toHaveText('9:30 pm');
  await dialog.getByRole('button', { name: 'Pause' }).click();
  await time.fill('720');
  await dialog.getByRole('button', { name: 'Close 3D preview' }).click();
  // The 2D board shows the same sun, and the plan is unchanged.
  await expect(page.getByRole('button', { name: 'Sun & shade' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sun-time')).toHaveValue('720');
  await expect(page.locator('#sun-time-text')).toHaveText('12:00 pm');
  const sun = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-planner-v1')).sun);
  expect(sun).toMatchObject({ on: true, minutes: 720, date: '06-21' });
  expect(await saved(page)).toEqual(before);
  // Turning the sun off in 3D turns it off in 2D too.
  await open(page);
  await expect(canvas).toHaveAttribute('data-sun', 'day');
  await dialog.getByRole('button', { name: 'Sun & shade' }).click();
  await expect(canvas).toHaveAttribute('data-sun', 'off');
  await expect(dialog.locator('#preview-sun-tools')).toBeHidden();
  await dialog.getByRole('button', { name: 'Close 3D preview' }).click();
  await expect(page.getByRole('button', { name: 'Sun & shade' })).toHaveAttribute('aria-pressed', 'false');
});

test('pond ripples do not draw as black ovals in pictures of the board', async ({ page }) => {
  await seed(page, { w: 20, h: 14, items: [{ uid: 'pond', type: 'water-feature', cx: 10, cy: 7, w: 12, h: 8, rot: 0 }] });
  await page.getByText('Export', { exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export PNG' }).click()]);
  const png = require('fs').readFileSync(await download.path()).toString('base64');
  // The 3D ground and the PNG export draw the board the same way. Sample the middle of the first ripple.
  const pixel = await page.evaluate(async data => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const scale = 2, px = 24, left = 34, top = 24;
    return [...ctx.getImageData(scale * (left + 4 * px + 12 * px * .45), scale * (top + 3 * px + 8 * px * .55), 1, 1).data];
  }, png);
  expect(pixel[0] + pixel[1] + pixel[2]).toBeGreaterThan(300);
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
  await page.route('**/viewer-3d.js?v=66', async route => {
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
