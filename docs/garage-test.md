# Race shop test (3D career menus)

`garage-test.html` is a standalone design test that is not linked from the game. The [Version 1.0 Preview](preview.md) opens it as its career with `?preview`. It shows every career menu, except the main menu, over a 3D race shop: the structure of the real menus, with the look of EA Sports FC 26. It is served with the site at `/garage-test.html`. It replaces nothing: the real career screens, the offline copy, the version number, the changelog and `DESIGN.md` are untouched.

## What it covers

| Place | Key | Real screens it stands in for | Behind it |
| --- | --- | --- | --- |
| Dashboard | 1 | Dashboard, race weekend, season end | Bay door |
| Garage | 2 | Garage, buying, selling and retiring cars. Each car opens its own page with Overview, Upgrades and Paint Booth | The real car models in their bays, and a paint booth of its own |
| Team | 3 | Drivers and support staff, with hiring beside them, and morale meters | Tire rack, air tools, gas bottles and jacks |
| Sponsors | 4 | Primary, Secondary and Tertiary bands, each with your contracts on the left and its offers on the right | Banner wall |
| Finances | 5 | Market loans, finances, charity | Desk |
| Season | 6 | Standings, driver details, rivalries, Schedule | The table is on the shop's wall TV |
| Trophy Room | 7 | Trophy Case, Career, Hall of Fame, retirement | A round, dark room through a doorway in the shop |

The big title is always the name of the place. Nothing in the 3D view can be pointed at or clicked, except the trophies in the Trophy Room and the drivers' names on the TV. Dragging turns the car in the paint booth and the trophy in View Trophy, and scrolls the TV. A trophy on its shelf cannot be turned.

Every place opens on its first page each time you come back, with filters, searches and picks cleared (`freshPlaces` in `main.js`). Buttons that name a page, such as a Dashboard task, still open that page.

Pull-down lists are our own control (`select` in `panels.js`, its menu in `settings.js`), not the browser's, and work by mouse, touch and keyboard.

### The Season table on the TV

`paintBoard` in `places.js` draws the table onto the TV at the size it is seen. It shows 17 rows and opens with you in the middle. The wheel, dragging and the arrow keys scroll it. The TV is one flat picture, so `paintBoard` also records where it drew each name (`tvNames`), and `signAt` in `scene.js` works out where the pointer lands on the picture. Pointing at a name lights it and clicking opens that driver. Tab lights the names one at a time and Enter opens them. In code and in the address the place is still called `standings`. Phones and the version without 3D get a normal table, and screen readers always do.

Settings, Save and Leave are named, see-through buttons at the top right. On narrower screens the cash moves up beside the name, and on phones the buttons get their own row. "Stock Car Empire" sits above the place names.

After a race or a season, each thing that happens is one full-screen moment, in the real game's order: result, Race News, trophy, rivalry, crew quitting, Owner's Call, worn-out car, primary sponsor offer, save reminder. The season ends with the payouts, Season News and, after a promotion, the new shop. Finish-line photos need the real 3D race, so they are not here.

### Car limits

Each series runs as many cars as its shop has bays (`SHOP_BAYS` in `panels.js`): two in Grassroots, three in Challenger and four in Premier. The real game still allows four everywhere. Moving down a series never removes a car: the extra ones wait in storage, cannot race or take a driver, can still be repaired or sold, and come back when there is a bay for them.

### Trophy Room

You walk in through the doorway in the left wall of the shop. Each floor has fifteen shelves on five curved cases, with four places to a shelf. Every trophy takes one place, except the Grassroots championship, which is wide and takes two. `shelve` in `records.js` gives each one the first place it fits, in the order they were won, so a trophy never moves. When a floor is full, the seat in the middle gives way to a spiral staircase down to another identical floor. The list beside it is newest first. Picking a trophy takes the camera to its shelf, on whichever floor that is. The filters shorten the list and leave the shelves alone.

Pointing at a trophy brightens it and shows its name, and clicking picks it. View Trophy, or a second click, opens a dark room with only that trophy (`ShowRoom` in `rooms.js`), where dragging turns and tilts it and the wheel zooms. Escape or Trophy Room goes back to its shelf.

The Preview control on the right exists only for testing. It fills the room with made-up trophies (one full floor, 84 or 270) and never changes the career.

The top bar never leaves, so every place is one click from any other. Text appears at once and the camera catches up behind it. Clicking again, or pressing another key, redirects the camera mid-glide.

The shop grows with the series: two bays in Grassroots, three in Challenger and four in Premier. The switch at the bottom right exists only for testing. It jumps between the three shops, and Last Race simulates up to the final race of the season. Moving up plays the full-screen moment, then turns the lights on in the new shop.

## Sample career, never a save

- The first inline script in `garage-test.html` replaces `localStorage` and `sessionStorage` with in-memory versions before any game code loads. `saveGame()` also does nothing while no save slot is chosen.
- `js/garage-test/sample.js` builds one career per shop with the real rules in `js/game.js`, from a fixed seed. Standings, offers, repair bills, wages and loans are real calculations. `sampleCalendar` deals the tracks by hand because the rules shuffle with a random sort, which browsers carry out differently.
- Everything works on the sample with the game's own functions, including saving and loading, which stay in memory until the page closes.
- Drive Race plays the door scene and then offers the result, because the real 3D race is not connected. The result itself comes from the game's Simulate Race rules.
- The test switch opens a separate sample career per shop. Earning a promotion carries the same career into the next shop.

## Files

| File | Job |
| --- | --- |
| `garage-test.html`, `garage-test.css` | Page, icons and all styling |
| `js/garage-test/sample.js` | The three sample careers |
| `js/garage-test/panels.js` | Shared pieces, then the Dashboard, Garage and Team screens |
| `js/garage-test/records.js` | The Finances, Sponsors, Season and Trophy Room screens, and the made-up trophies |
| `js/garage-test/actions.js` | What every button and pull-down list does |
| `js/garage-test/raceday.js` | Race day, everything after it, and the end of the season |
| `js/garage-test/settings.js` | Settings, save slots, driver details, the "are you sure" box and pull-down lists |
| `js/garage-test/places.js` | Which room each screen is in, camera positions, signs, car parking, the order of the trophies |
| `js/garage-test/rooms.js` | `BakedRoom`: geometry, baked light and reflections. `TrophyRoom`: floors, stairs and trophies. `ShowRoom`: one trophy in the dark |
| `js/garage-test/scene.js` | `ShopScene`: cars, camera, moving between rooms, door launch, lights |
| `js/garage-test/main.js` | Page start, navigation, keyboard, turning, the shop that grows, fallbacks |
| `assets/shop/grassroots.js`, `challenger.js`, `premier.js` | Generated room geometry with baked light |
| `assets/shop/trophyroom.js`, `paintbooth.js` | The two rooms every shop shares, downloaded quietly once the shop is up, before the sponsor art. If you get there first, the view goes dark until the room arrives, and a lost connection is tried again |
| `assets/shop/shared.js` | Generated wall, floor and wood textures, car contact shadows, light trophy models |
| `tools/build_shop.py` | The authoritative models; writes `assets/shop/` only |

Cars come from `_makeCar` in `js/race3d/cars.js`, the same path the Car Studio uses. Trophies come from `assets/trophies/trophy-models.js` and sponsor art from `js/hood-logos.js`; both load after the first view. The race rules, Owner's Calls and news (`js/race.js`, `js/owner-calls*.js`, `js/news*.js`) load when a race starts.

## Rebuilding the shops

```
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python-exit-code 1 --python tools/build_shop.py -- --only grassroots,challenger,premier,trophyroom,paintbooth
```

Leave out `--only` to rebuild `shared.js` as well. Add `--draft` for a rough bake in about 12 seconds per room. A full bake takes one to two minutes per room on an RTX 4060. The script starts from an empty scene and never opens or saves a `.blend` file.

Coordinates match Three.js: x right, y up, z toward the viewer, in meters. Each shop file carries:

- **Geometry** as compact typed arrays, one draw call per material. Positions, light coordinates and indices are stored as steps from the row before (`steps` in the build script, `shopSteps` in `rooms.js`), which loses nothing and cut each download by 200 to 370 KB. Large groups are split into sections (`-front`, `-back`, `-crew`) so the page can skip whatever is behind the camera.
- **Light** as one 2048 px image, plus a 1024 px image for the evening light that comes in when the bay door opens. Light is stored apart from surface color, so signs and team colors can change without another bake.
- **Anchors**: the positions of signs, pit equipment (`gear`), banners, the scoreboard, trophy spots, bays and the doorway (`arch`). The page hangs its signs and cameras on these. The middle of the doorway's sill is the trophy room's zero point, which is how the two rooms line up.

## Rendering budget

Limits: 150 draw calls and 100,000 triangles in the Premier shop with four cars, no shadow maps, no drawing while nothing moves, and a first view under 1.5 MB compressed. See the dated vault session for the measured figures.

- Lighting is baked. Shiny surfaces reuse one small picture of the finished room, taken once when the shop loads.
- Floor reflections are one merged, pre-shaded copy per car, without the sides no camera can see.
- Trophies of one kind on one floor are a single draw call, and only the floor you are on and one beside it are drawn, so more floors cost nothing.
- A frame is drawn only when something changes. After the first long camera move, a machine that averages slower than 26 ms a frame drops to the Low setting by itself: no floor reflections and a smaller picture.

## Fallbacks

- **No WebGL, or a file is blocked or fails to load:** the same screens on a plain dark background. The 3D library comes from the same address the races use.
- **Reduced motion:** the camera cuts instead of gliding, and Drive Race skips the door scene.
- **Phones and narrow windows (900 px or less):** the shop sits above the text and scrolls away with it, and the tabs move to the bottom.

## Headline font

Headlines use Archivo at its widest setting, weight 800 (`assets/fonts/archivo-wide-800.woff2`, SIL Open Font License 1.1, license in `assets/fonts/OFL-Archivo.txt`). It was downloaded from Google Fonts (`https://fonts.gstatic.com/s/archivo/v25/k3k6o8UDI-1M0wlSV9XAw6lQkqWY8Q8EsJaRE-NWIDdgffTTtDRZ9xdp.woff2`). Only this page loads it. Everything smaller stays in Barlow.
