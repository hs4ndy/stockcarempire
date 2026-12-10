# Race shop test (3D career menus)

`garage-test.html` is a standalone design test that is not linked from the game. It shows every career menu, except the main menu, as a place in one 3D race shop, with a layout that takes after EA Sports FC 26. It is served with the site at `/garage-test.html`. It replaces nothing: the real career screens, the offline copy, the version number, the changelog and `DESIGN.md` are untouched.

## What it covers

| Place | Key | Real screens it stands in for | In the shop |
| --- | --- | --- | --- |
| Race | 1 | Dashboard, race weekend | Bay door with the next track over it |
| Garage | 2 | Garage, upgrades, buying cars, paint | The real car models in their bays |
| Team | 3 | Team, hiring | Lockers with name plates and suits |
| Office | 4 | Market loans, finances | Desk |
| Sponsors | 5 | Sponsors | Banner wall |
| Standings | 6 | Standings, Schedule | Scoreboard |
| Trophies | 7 | Trophy Case, Career | Shelf with the real trophy models |

The top bar never leaves, so every place is one click from any other. Text appears at once and the camera catches up behind it. Clicking again, or pressing another key, redirects the camera mid-glide.

The shop grows with the series: two bays in Grassroots, three in Challenger and four in Premier. The switch at the bottom right exists only for testing and jumps between the three. Moving up plays the full-screen moment, then turns the lights on in the new shop.

## Sample career, never a save

- The first inline script in `garage-test.html` replaces `localStorage` and `sessionStorage` with in-memory versions before any game code loads. `saveGame()` also does nothing while no save slot is chosen.
- `js/garage-test/sample.js` builds one career per shop with the real rules in `js/game.js`, from a fixed seed. Standings, offers, repair bills, wages and loans are real calculations. `sampleCalendar` deals the tracks by hand because the rules shuffle with a random sort, which browsers carry out differently.
- Buying, selling, repairing, upgrading, painting, hiring, loans and sponsor deals work on the sample. Go Racing plays the door scene and stops there.
- Each shop has its own sample career, so moving up lands partway through that shop's season.
- The real game allows four cars in every series. Limiting bays to 2, 3 and 4 (`SHOP_BAYS`) is an idea this test shows, not a current rule.

## Files

| File | Job |
| --- | --- |
| `garage-test.html`, `garage-test.css` | Page, icons and all styling |
| `js/garage-test/sample.js` | The three sample careers |
| `js/garage-test/panels.js` | The screens and their actions |
| `js/garage-test/places.js` | Camera positions per shop, signs, car parking, what can be pointed at |
| `js/garage-test/scene.js` | `ShopScene`: room, baked light, cars, trophies, camera, door launch, lights |
| `js/garage-test/main.js` | Page start, navigation, keyboard, full-screen moments, fallbacks |
| `assets/shop/grassroots.js`, `challenger.js`, `premier.js` | Generated room geometry with baked light |
| `assets/shop/shared.js` | Generated wall, floor and wood textures, car contact shadows, light trophy models |
| `tools/build_shop.py` | The authoritative models; writes `assets/shop/` only |

Cars come from `_makeCar` in `js/race3d/cars.js`, the same path the Car Studio uses. Trophies come from `assets/trophies/trophy-models.js` and sponsor art from `js/hood-logos.js`; both load after the first view.

## Rebuilding the shops

```
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python-exit-code 1 --python tools/build_shop.py -- --only grassroots,challenger,premier
```

Leave out `--only` to rebuild `shared.js` as well. Add `--draft` for a rough bake in about 12 seconds per shop. A full bake takes one to two minutes per shop on an RTX 4060. The script starts from an empty scene and never opens or saves a `.blend` file.

Coordinates match Three.js: x right, y up, z toward the viewer, in meters. Each shop file carries:

- **Geometry** as compact typed arrays, one draw call per material. Positions, light coordinates and indices are stored as steps from the row before (`steps` in the build script, `shopSteps` in `scene.js`), which loses nothing and cut each download by 200 to 370 KB. Large groups are split into sections (`-front`, `-back`, `-crew`) so the page can skip whatever is behind the camera.
- **Light** as one 2048 px image, plus a 1024 px image for the evening light that comes in when the bay door opens. Light is stored apart from surface color, so signs and team colors can change without another bake.
- **Anchors**: the positions of signs, lockers, banners, the scoreboard, trophy spots and bays. The page hangs its signs and cameras on these.

## Rendering budget

Limits: 150 draw calls and 100,000 triangles in the Premier shop with four cars, no shadow maps, no drawing while nothing moves, and a first view under 1.5 MB compressed. See the dated vault session for the measured figures.

- Lighting is baked. Shiny surfaces reuse one small picture of the finished room, taken once when the shop loads.
- Floor reflections are one merged, pre-shaded copy per car, without the sides no camera can see.
- A frame is drawn only when something changes. After the first long camera move, a machine that averages slower than 26 ms a frame drops to the Low setting by itself: no floor reflections and a smaller picture.

## Fallbacks

- **No WebGL, or a file is blocked or fails to load:** the same screens on a plain dark background. The 3D library comes from the same address the races use.
- **Reduced motion:** the camera cuts instead of gliding, and Go Racing skips the door scene.
- **Phones and narrow windows (900 px or less):** the shop sits above the text and scrolls away with it, and the tabs move to the bottom.

## Headline font

Headlines use Archivo at its widest setting, weight 800 (`assets/fonts/archivo-wide-800.woff2`, SIL Open Font License 1.1, license in `assets/fonts/OFL-Archivo.txt`). It was downloaded from Google Fonts (`https://fonts.gstatic.com/s/archivo/v25/k3k6o8UDI-1M0wlSV9XAw6lQkqWY8Q8EsJaRE-NWIDdgffTTtDRZ9xdp.woff2`). Only this page loads it. Everything smaller stays in Barlow.
