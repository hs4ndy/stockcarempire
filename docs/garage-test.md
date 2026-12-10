# Race shop test (3D career menus)

`garage-test.html` is a standalone design test that is not linked from the game. It shows every career menu, except the main menu, as a place in one 3D race shop, with a layout that takes after EA Sports FC 26. It is served with the site at `/garage-test.html`. It replaces nothing: the real career screens, the offline copy, the version number, the changelog and `DESIGN.md` are untouched.

## What it covers

| Place | Key | Real screens it stands in for | In the shop |
| --- | --- | --- | --- |
| Race | 1 | Dashboard, race weekend, season end | Bay door |
| Garage | 2 | Garage, upgrades, buying, selling and retiring cars, Car Studio | The real car models in their bays |
| Team | 3 | Drivers, support staff, hiring, morale | Tire rack, air tools, gas bottles and jacks |
| Office | 4 | Market loans, finances, charity | Desk |
| Sponsors | 5 | Sponsor offers and contracts | Banner wall |
| Standings | 6 | Standings, driver details, rivalries, Schedule | Scoreboard |
| Trophies | 7 | Trophy Case, Career, Hall of Fame, retirement | Shelf with the real trophy models |

Settings, save slots and the main menu are small buttons at the top right. "Stock Car Empire" sits above the place names.

After a race or a season, each thing that happens is one full-screen moment, in the real game's order: result, Race News, trophy, rivalry, crew quitting, Owner's Call, worn-out car, primary sponsor offer, save reminder. The season ends with the payouts, Season News and, after a promotion, the new shop. Finish-line photos need the real 3D race, so they are not here.

The top bar never leaves, so every place is one click from any other. Text appears at once and the camera catches up behind it. Clicking again, or pressing another key, redirects the camera mid-glide.

The shop grows with the series: two bays in Grassroots, three in Challenger and four in Premier. The switch at the bottom right exists only for testing. It jumps between the three shops, and Last Race simulates up to the final race of the season. Moving up plays the full-screen moment, then turns the lights on in the new shop.

## Sample career, never a save

- The first inline script in `garage-test.html` replaces `localStorage` and `sessionStorage` with in-memory versions before any game code loads. `saveGame()` also does nothing while no save slot is chosen.
- `js/garage-test/sample.js` builds one career per shop with the real rules in `js/game.js`, from a fixed seed. Standings, offers, repair bills, wages and loans are real calculations. `sampleCalendar` deals the tracks by hand because the rules shuffle with a random sort, which browsers carry out differently.
- Everything works on the sample with the game's own functions, including saving and loading, which stay in memory until the page closes.
- Drive Race plays the door scene and then offers the result, because the real 3D race is not connected. The result itself comes from the game's Simulate Race rules.
- The test switch opens a separate sample career per shop. Earning a promotion carries the same career into the next shop.
- The real four-car limit applies in every series. A shop with fewer bays (`SHOP_BAYS`) parks the extra car you pick in its last bay.

## Files

| File | Job |
| --- | --- |
| `garage-test.html`, `garage-test.css` | Page, icons and all styling |
| `js/garage-test/sample.js` | The three sample careers |
| `js/garage-test/panels.js` | Shared pieces, then the Race, Garage and Team screens |
| `js/garage-test/records.js` | The Office, Sponsors, Standings and Trophies screens |
| `js/garage-test/actions.js` | What every button and pull-down list does |
| `js/garage-test/raceday.js` | Race day, everything after it, and the end of the season |
| `js/garage-test/settings.js` | Settings, save slots, driver details and the "are you sure" box |
| `js/garage-test/places.js` | Camera positions per shop, signs, car parking, what can be pointed at |
| `js/garage-test/scene.js` | `ShopScene`: room, baked light, cars, trophies, camera, door launch, lights |
| `js/garage-test/main.js` | Page start, navigation, keyboard, pointing and turning, the shop that grows, fallbacks |
| `assets/shop/grassroots.js`, `challenger.js`, `premier.js` | Generated room geometry with baked light |
| `assets/shop/shared.js` | Generated wall, floor and wood textures, car contact shadows, light trophy models |
| `tools/build_shop.py` | The authoritative models; writes `assets/shop/` only |

Cars come from `_makeCar` in `js/race3d/cars.js`, the same path the Car Studio uses. Trophies come from `assets/trophies/trophy-models.js` and sponsor art from `js/hood-logos.js`; both load after the first view. The race rules, Owner's Calls and news (`js/race.js`, `js/owner-calls*.js`, `js/news*.js`) load when a race starts.

## Rebuilding the shops

```
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python-exit-code 1 --python tools/build_shop.py -- --only grassroots,challenger,premier
```

Leave out `--only` to rebuild `shared.js` as well. Add `--draft` for a rough bake in about 12 seconds per shop. A full bake takes one to two minutes per shop on an RTX 4060. The script starts from an empty scene and never opens or saves a `.blend` file.

Coordinates match Three.js: x right, y up, z toward the viewer, in meters. Each shop file carries:

- **Geometry** as compact typed arrays, one draw call per material. Positions, light coordinates and indices are stored as steps from the row before (`steps` in the build script, `shopSteps` in `scene.js`), which loses nothing and cut each download by 200 to 370 KB. Large groups are split into sections (`-front`, `-back`, `-crew`) so the page can skip whatever is behind the camera.
- **Light** as one 2048 px image, plus a 1024 px image for the evening light that comes in when the bay door opens. Light is stored apart from surface color, so signs and team colors can change without another bake.
- **Anchors**: the positions of signs, pit equipment (`gear`), banners, the scoreboard, trophy spots and bays. The page hangs its signs and cameras on these.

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
