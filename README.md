# Garden planner

A browser-based garden layout sketcher. Serve this folder over HTTP with any static
file server, then open `index.html`. No build step or runtime CDN is needed for 3D.

## 3D preview

Choose **View in 3D** above the board to explore the active plan as an architect's
model: the 2D drawing becomes the ground, raised pieces wear their own 2D art on top,
and every shape has ink outlines in the colors of the 2D pieces. Drag to orbit,
scroll or pinch to zoom, and right-drag or use two fingers to pan. Camera buttons
provide zoom and reset. Focus the view to use arrow keys to orbit, `+` / `-` to
zoom, or `Home` to reset. Close the preview or press `Escape` to return to editing.

**Sun & shade** works in 3D too. Turn it on in the preview, then move the time of
day, play the day, or pick a season; the sun, its path for the day, and the shadows
follow. Dawn and dusk turn warm, and night turns blue. The preview and the 2D panel
share one setting, so changes in either place show in both. Set the location and
north in the 2D panel. With Sun & shade off, a fixed light shows the model.

The preview is read-only and reflects the latest layout each time it opens,
including curved beds and paths, sizes, rotations, raised beds, faded trees, and
pieces standing on decks and patios. Pieces grow up out of the plan as it opens,
unless the browser asks for reduced motion. Models are stylized and heights
approximate; explicit piece heights set in the 2D **Sun & shade** inspector are
used where present. Labels, PNG export, printing, sharing, and layout editing remain
in 2D. Viewing never changes the saved plan.
WebGL 2 and a modern browser with import-map support are required; if graphics
initialization fails, an error is shown and the 2D editor remains available.

## Development

- `npm ci` installs the rendering library and browser test tooling.
- `npm run vendor` refreshes the checked-in Three.js browser modules (the core,
  orbit controls, and geometry utilities) from the pinned dependency, including its
  MIT license. Commit the resulting vendor files
  alongside dependency updates. Ordinary static deployment needs neither npm nor
  the dependency folder.
- `npx playwright install chromium` installs the test browser.
- `npm test` runs the focused browser tests (Python 3 serves the static site during
  testing).
