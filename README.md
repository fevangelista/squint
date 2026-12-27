# Squint

Squint helps artists see where a drawing or painting departs from its reference photo.

Load a photo and a picture of your artwork. Squint corrects the camera angle, lines the two up using landmarks you choose, and shows you the differences:

- **Values:** simplify either picture into 2–9 value steps, blur it as if squinting, and read the value at any spot.
- **Color:** pull out the main colors, or pick any spot, and get a paint mix for each from a ten-tube palette plus white.
- **Color patches:** flatten either picture into value steps with a few colors in each, like a block-in, with a paint mix for every patch.
- **Compare:** view the two side by side, with a slider, as an overlay, or as outlines.
- **Deviations:** heatmaps show where you're too light, too dark or off in color, and arrows show which landmarks drifted and by how much.

Zoom in up to 12× in any view. Your photos are processed on your device and never uploaded.

## Install

Open the hosted app in Safari on an iPhone, then tap Share > Add to Home Screen. It also runs in a desktop browser.

## Develop

There is no build step and there are no dependencies.

- `index.html` page and styles, `app.js` interface, `core.js` image maths, `mix.js` paint mixing, `sample.js` the opening still life, `sw.js` offline support
- Test: `node --test test/*.test.js`
- Run: `python3 -m http.server`, then open http://localhost:8000
- After changing a file, raise the version in `sw.js` so installed copies update
