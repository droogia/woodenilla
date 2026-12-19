# WOODENILLA

A wooden marble run simulator for the browser, inspired by the Quadrilla system: build towers of coloured blocks, funnels, helixes and rails on a base plate, then let the marbles roll.

**Live:** https://droogia.github.io/woodenilla/

Current version: **v001.0** (milestone M1)

## Features

- 3D building on a base plate (8×8 to 20×20), with stacking, rotation and removal (the pieces above drop down)
- Standard pieces:
  - **Blocks**: Orange vertical chute, Natural vertical chute + tunnel, Yellow angled chute, Red alternating angled chute, Blue angled chute + single tunnel, Green angled chute + drop-through tunnel, Teal angled chute + double tunnel
  - **Funnels**: small and large accelerators, the Action helix
  - **Rails**: straight (1–4 cells), curved, large curved and S rails, which follow the heights of the towers they rest on
  - **Spacers**: purple spacer, natural spacer, hole cover
- Realistic but light physics: on tracks a marble has a single degree of freedom (distance along the track), with rolling-sphere acceleration, rolling resistance and losses in curves. Between pieces it flies ballistically, bounces off the wood and collides with other marbles
- Marble tool: drop single marbles, or place automatic feeders
- Run / pause, slow motion, X-ray view of the channels inside the wood
- Procedural wood textures and sounds (no image or audio files)
- Graphics quality setting for weaker PCs
- Undo/redo, automatic saving in the browser, Save/Load of tracks as JSON files

## Controls

| Input | Action |
|---|---|
| Left click | place the selected piece on top of a tower (click a block's side to build next to it) |
| R | rotate the piece before placing · flip the bend of a curved rail |
| Right click | remove a piece |
| Ctrl + click | rotate a placed piece · flip a placed curved rail |
| Rails | click the start tower, then a lower end tower |
| Marble tool (M) | click: drop a marble · Shift+click: add/remove a feeder |
| Right drag · Shift+right drag / middle drag · wheel | orbit · pan · zoom |
| Arrows · Home | orbit · reset the camera |
| Space · F · C · X | run/pause · feeders · clear marbles · X-ray |
| 1 … 9 | quick select tools |
| Ctrl+Z · Ctrl+Y | undo · redo |

## Files

| File | Content |
|---|---|
| `woodenilla.html` | the application (main file) |
| `index.html` | helper that opens `woodenilla.html` (for GitHub Pages) |
| `css/woodenilla.css` | styles |
| `js/pieces.js` | piece library: geometry of the internal channels, catch zones, rails |
| `js/physics.js` | simulation (no three.js dependency) |
| `js/render.js` | three.js scene, procedural textures, meshes |
| `js/audio.js` | procedural WebAudio sounds |
| `js/demo.js` | the built-in demo track |
| `js/main.js` | UI, camera, building tools, persistence |
| `js/lib/three.min.js` | three.js r149 (bundled, so the app also works offline) |
| `tests/sim-test.js` | headless physics test: `node tests/sim-test.js` |

The app runs straight from the folder too: open `woodenilla.html` in the browser, no server needed.

## Notes on the pieces

The pieces follow the Quadrilla colour codes as closely as I could reconstruct them. Where the exact internal layout of a block was unclear, it was interpreted as follows:

- Natural: vertical chute, plus a separate straight tunnel at the bottom (usable both ways)
- Blue: angled chute, plus a separate straight tunnel at right angles to the exit (both ways)
- Green: angled chute; a marble entering the back tunnel leaves through the same exit
- Teal: angled chute; marbles entering either side tunnel leave through the same exit

## Version history

- **v001.0**: first release (M1): standard blocks, accelerators, helix, rails, spacers, path-based physics, building UI, feeders, X-ray, sounds, save/load
