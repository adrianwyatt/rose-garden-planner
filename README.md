# Garden planner

A browser-based garden layout sketcher. Serve this folder over HTTP with any static
file server, then open `index.html`. No build step or runtime CDN is needed for 3D.

## 3D preview

Choose **View in 3D** above the board to explore the active plan. Drag to orbit,
scroll or pinch to zoom, and right-drag or use two fingers to pan. Camera buttons
provide zoom and reset. Focus the view to use arrow keys to orbit, `+` / `-` to
zoom, or `Home` to reset. Close the preview or press `Escape` to return to editing.

The preview is read-only and reflects the latest layout each time it opens,
including curved beds and paths, sizes, rotations, raised beds, and faded trees.
Models are stylized and heights approximate; explicit piece heights set in the
2D **Sun & shade** inspector are used where present. The 3D view uses fixed
illustrative lighting, not the 2D sun simulation. Labels, PNG export, printing,
sharing, and layout editing remain in 2D. Viewing never changes the saved plan.
WebGL 2 and a modern browser with import-map support are required; if graphics
initialization fails, an error is shown and the 2D editor remains available.

## Development

- `npm ci` installs the rendering library and browser test tooling.
- `npm run vendor` refreshes the checked-in Three.js browser modules from the
  pinned dependency, including its MIT license. Commit the resulting vendor files
  alongside dependency updates. Ordinary static deployment needs neither npm nor
  the dependency folder.
- `npx playwright install chromium` installs the test browser.
- `npm test` runs the focused browser tests (Python 3 serves the static site during
  testing).
