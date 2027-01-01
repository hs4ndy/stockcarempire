# Version 1.0 Preview

`preview.html` is a separate page at `/preview` (a rewrite in `vercel.json`). It shows what the rest of the game could look like with the race shop's style. The real game does not link to it, and nothing in `index.html`, `style.css` or the game's own scripts changed for it. It has no changelog entry or offline copy of its own, and stays out of the real game until that is asked for.

Every new build of the preview counts up: Version 1.0 Preview 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, then Version 1.0 Preview 73. Change `PREVIEW_NAME` at the top of `js/preview/race.js`; the menu and the tab titles read it. This is separate from the game's own VERSION number.

## Screens

| Screen | Address | What it is |
| --- | --- | --- |
| Main menu | `/preview` | Four modes over a full-screen picture that changes with the mode you point at. No 3D runs here. Preview Notes lists what each preview build changed (`PREVIEW_NOTES` in `menu.js`); About is its own summary of the game (`ABOUT` in `menu.js`, Preview 24). It used to be read from the real game's About panel, which VERSION 185 removed. |
| Quick Race | `#quick` | A large switch at the top: Race Settings (series, difficulty, length, time of day, crashes and damage) or Customize Car, with the car standing in the tunnel. |
| Split Screen | `#split` | Race Settings on the left, with a name and a Customize Car button over each car. Customize Car takes that car into the career paint booth (`Tunnel.toBooth`, the race shop's own room) with the car page beside it, fading through black on the way in and out (since Preview 12; before, the menu picture showed through); Split Screen at the top goes back. Two cars cannot share a number. After a race the results are in the tunnel: the photo, Race Again, Change Setup and Main Menu on the left, and over each car that player's finish, start, wins, average and points for this visit. Change Setup there opens the same setup without the Main Menu link, and its bottom-right button is Return to Race Menu, which goes back to those results (Preview 11). |
| Party | `#online` | Create or join, then the lobby. After a race (since Preview 14) the left panel has a table of every driver's race, sorted by finish: finish in medal colors, name, start with places gained or lost, and wins, average and points for every race in this lobby, with your own row lit. Over each car is that driver's place and name. Back in the lobby each driver's tag keeps their last place until the next race starts. A name whose car stands behind the left panel is hidden (`placeNames`). |
| Career | `#career` | Continue, New Career, Import Career (since Preview 14: a file from Export Career goes into a free save slot, or one you choose to replace, through the game's own `loadFromSlot`, and opens), Sample Careers and Hall of Fame. The career itself is the race shop page, `garage-test.html?preview`, whose Trophy Room has no Hall of Fame tab in the preview. |
| Win Test | `#win` | The three series. Picking one runs a very short race in your Quick Race car against one driver who never gets off the brakes (`winTest` in `setup.js`, `config.braking` in `drivers.js`), then Victory Lane, and comes back here (Preview 67). |

Every race is the game's real 3D race. `race.js` loads the race's own files and styles for it and puts the preview back afterwards.

## The race

Since Preview 8 the race has its own look, from `js/preview/track.js` and `preview-race.css`. Neither is loaded by the real game, and `track.js` changes only real preview races, not the tunnel or the race shop's 3D.

- **Time of day.** Quick Race, Split Screen and Party choose Midday, Sunset, Dusk or Night (`time` in the race settings, `timeOfDay` in the race's config). Party sends it with its other settings, so every driver races at the same time. Career races pick one at random in `runTrack`.
- **Light.** Each time has its own sky, haze, sun and fill (`LOOKS` in `track.js`). The race now draws in sRGB with ACES tone mapping, as the lobby does. Dusk copies the sky of the menu pictures.
- **Reflections.** Just before the start lights, the track around your car is caught once in a cube map. Paint, glass and metal reflect it with the lobby's box-projected shine, and the paint also picks up the rows of track lights as long streaks. Since Preview 9 the asphalt is matte, like the real thing, and paint and metal shine less.
- **Track lights.** Light towers stand behind the stands on both sides (since Preview 9; before, they stood inside them). Each is set back from the back of the stand and is tall enough that a driver sees the lamps over the roof: about 15 m for Grassroots, 43 m for Challenger and 107 m for Premier, every second bay for Premier. `standSize` reads how deep and tall a stand is from the stand itself. They are always there; at Dusk and Night the lamps glow and light the track from both sides. The poles and the shadows follow the camera, so they cost the same wherever you are on the track. The glow round each lamp is left out of the mirror and the reflections.
- **Grandstand lights.** Challenger and Premier stands have a row of lamps under the front of the roof and under the lip above each row of suites (one for Challenger, three for Premier). At Dusk and Night they light the seats below them. The light is added in the stands' own material, so it never touches the track or the cars and costs no extra lights.
- **Cars.** Every race car is 1.1 times its old size, and the gaps the cars keep and push at grew to match.
- **The start.** Five lights. The start lights and the green flag use the race's own clock, so they stop while the race is paused.
- **Race screen.** The lobby's dark plates, type and colors: leaderboard top left, mirror top middle, Pause top right, place, speed and draft bottom left, and how far is left at the bottom. The field strip on the right is gone since Preview 10. Labels are short words instead of capitals, and the keys show until the green flag. Split Screen uses the same plates, mirrored since Preview 11: each player's label, leaderboard and numbers on the outer side of their half, the mirrors over each road, Pause on the middle line, and one progress meter in the bottom middle with Player 1's bar on top and Player 2's underneath. Condition is shortened to fit half a screen. The keys before the green flag are plain key caps, without the old game's box around each one. Each half zooms in by how much narrower it is than 16:9, so the cars are no longer squashed.
- **The finish.** When you cross the line everything else on the race screen fades out and a plate wipes in at the bottom left: your place, how many started, where you started and how many places you gained or lost. Second is silver, third bronze, the rest white. The field rolls on and slows instead of freezing, and finished cars still bump (`_keepApart`). After a win the other cars slow down much sooner than yours, so you drive on alone. Second and third say Finished like the rest (Podium went in Preview 14). The facts under the title wrap onto a second line before they could run under the button (Preview 14). A win gets a full-width off-white plate under a checkered band, the camera turns slowly round your car and ticker tape falls: two pieces in three your body color, one in three your stripe color, or all body color with no stripes. Reduced motion keeps the chase camera and leaves out the paper. In Split Screen the paper is drawn only in the winner's own half (since Preview 12). Split Screen puts each player's plate in their own half and Continue between them once both are home; In Party (since Preview 13) your plate has Next. The race runs on after everyone is home, so a winner celebrates as long as they like; Next turns into Waiting for everyone, and the host ends the race only once every driver has pressed it (`race-next` messages, `allNext`). A driver who never presses it is waited for a minute. A player on the real game has no Next, so a host on the preview waits that minute for them. The mirror is put away after your finish.
- **After the race.** The page's own style sheets are set aside during a race by their media, not switched off. A switched-off sheet loads again when it comes back, and until it had, the results showed unstyled and white for a moment. The dark between the track and the results now stays until the results have fully arrived.

### Max graphics (Preview 55)

A fourth graphics choice, only in the preview. Picking it asks first (`BOX_ACTIONS.graphics` in `settings.js`). `canMax()` in `race.js` locks it on a computer that cannot draw 16-bit light. The engine runs as `high` with `engine.max` set, because the shared files look for `high` in many places.

- **`js/preview/max.js`** (only loaded on Max): the picture is drawn in 16-bit light with smooth edges, then glow, sun rays and one ACES step over the finished picture. Far things take the color of the air (Rayleigh scattering) with a low haze over the track and rays from the track lights. It lowers its pixels only on a computer that cannot hold 30 frames a second (Preview 73).
- **`js/preview/effects.js`** (only on Max): smoke, sparks and the air off the spoiler, each drawn in one go from a fixed number of pieces. It watches the cars and has its own random numbers, so the race never knows about it. Party guests make their own from the car positions they are sent.
- **Skies**: `sky-midday.webp`, `sky-sunset.webp`, `sky-dusk.webp` and `sky-night.webp` in assets/preview/race/, 1.7 MB in total (dusk and night are lossless, because packed ones showed blocks), made by `tools/pack_skies.cjs`. They come from polyhaven.com and are free to use (CC0): kloofendal_48d_partly_cloudy_puresky, belfast_sunset_puresky, qwantani_dusk_2_puresky and qwantani_night_puresky, each the 2k .hdr. The originals are not in this repository.

### Race Experience (Preview 56)

Standard or Reactive, under Display in Settings (`raceExperience()` in `race.js`, saved as `sce_race_experience`). Standard is the race as it was, and never loads `js/preview/reactive.js`.

- **The race never knows how a crash looks.** Cars are turned, lifted and moved only while the picture is drawn (`pose`) and put back right after (`letGo`). A crash costs the time and speed the game gives it, and the random numbers are the file's own. Until Preview 70 the same seeded race came out the same car for car on both; now other drivers also start wrecks of their own on Reactive (below).
- **Crashes**: `pick` chooses from the cause, where the hit came from, the speed and how close the wall is. `CRASHES` holds each one as two curves, before and after the wall. Every one ends pointing straight ahead.
- **The driver's view**: `felt` sets how hard a hit was; `hold` shakes and leans the camera for one picture; `smear` blurs the finished picture for under half a second. None of these with reduced motion.
- **Party** (Preview 57): the host picks for everyone in Race Settings (`lan.settings.experience`), or in Settings while in the lobby (`pickExperience` in `lobby.js`, Preview 61). Guests see the host's pick there and cannot change it. Your own Display choice only covers your own races. The host names every crash and wobble in the one byte a car's part of the race data leaves free (`tell`), so all screens show the same; `watch` plays them on a guest.
- It hooks onto the renderer at the second frame, because the first is drawn before Max is in place.
- The preview's cars are drawn 1.1 times the size the race measures them at the wall, so in Standard a car against the wall sits up to about 10 cm into it. Reactive crashes allow for it (`grip`).

### Harder All-Out, and wrecks the field starts (Preview 70)

`js/preview/rough.js`, on every graphics setting, run only by whoever runs the race (the host in Party).

- **Why.** Contact between two AI cars builds so little strain that it almost never spun one. After any wreck, cars around it carry strain close to their limit, so the rest crashed by themselves. In simulated Premier All-Out races 88% had no AI crash at all.
- **All-Out**, Standard and Reactive: `_raceAggression` is higher, a lane counts as free with 5.6 m to the next car instead of 9 (`room` in `drivers.js`), and drivers lean on the car beside them more often, players too. The fighting costs the field speed, so AI pace is 1.2% higher; without that All-Out was easier to win.
- **Reactive**, Semi-Pro, Pro and All-Out with crashes on: every so often (`SHOVES`, a share of the race) one AI driver shoves the AI car beside it. The strain goes by how fast they really come together (`HARD`), so some are saved. Players are never shoved this way. The wreck collects one to three cars at most (`CAUGHT`, a new number each time), is over after 2,500 m, and does not use up the game's own allowance of four, so wrecks you cause go on as before.
- **Simulated** on Reactive All-Out (no graphics, a Normal race, 40 to 60 races each), before and after. "Holds a line" never goes looking for contact; "races" passes and rubs.

| Player | Series | Races where the field wrecks | AI cars wrecked in a race | Player's finish |
|---|---|---|---|---|
| Holds a line | Premier | 0% to 80% | 0 to 3.3 of 39 | |
| Holds a line | Challenger | 0% to 47% | 0 to 1.6 of 25 | 14.3 to 14.8 |
| Holds a line | Grassroots | 0% to 60% | 0 to 1.8 of 19 | 12.9 to 14.0 |
| Races | Premier | 12% to 75% | 2.1 to 6.6 | 11.9 to 12.2 |
| Races | Challenger | 42% to 88% | 6.3 to 10.3 | 3.2 to 3.9 |
| Races | Grassroots | 15% to 64% | 1.7 to 2.2 | 3.3 to 2.7 |

- Passes on All-Out went from 42 to 87 in a Premier race, blocks from 16 to 43. The three car makers still finish even (120 races). Time per frame on a processor slowed 6 times: about 0.4 ms more in the race step on Low.

### Changes after the first drive (Preview 57)

- **The rolling start**: `speed.js` wraps `_updatePaceLap` so no key counts until green, for you, Player 2 and every Party driver, on all graphics.
- **Sunset** on Max: sun, glow, haze, rays and road shine are all much lower (`AIR.sunset`).
- **Smoke** thins between the camera and your own car (`open`), and a little for anything close.

### Steady light rays (Preview 62)

- The row of light towers moves up one tower each time you pass one (`_previewFollow`), so any difference from tower to tower shows as every ray changing at once. Before, each tower had its own rays, the haze in them drifted with the clock and the glare had its own pattern. Now all towers throw the same rays (`RAYS` in `max.js`), and the haze and the glare belong to the tower.
- A tower's rays fade as its lamps leave the picture, instead of sweeping over the view, and the farthest towers fade in.

### Track width, mirror and reflections (Preview 61, widths changed in 62)

- **Width by difficulty** (`js/preview/width.js`, every setting): Beginner 5 lanes, Amateur and Semi-Pro the real game's own width (3 whole lanes and most of one on each side, about 4 and a half), Pro and All-Out 4. Preview 61's narrower tracks were far too thin. A lane is .22 of the old road, 4.93 m (4.63 m in Grassroots). The file wraps `_init` (`trackHalfWidth`), `_buildTrack` and `_buildEnvironment`. While the game builds, the shared track, stand and ground files hold a changed copy, and then get their own values back. Side parts move in or out at their own size; only the road, the finish line and the frame over it change. Everything placed from `_grandstandModel.frontX` (lights, stands, canopy lamps, reflections) moves along.
- **Drivers**: a car pushed out against the wall goes back to the last lane, and leaning on another car stops short of the wall. Without that, cars on a narrow track scraped along the wall for up to 16 seconds.
- **Party**: the race goes by the host's difficulty on every screen. `lan.settings.lanes` says the host's page has these widths. If it does not (an older page still open), guests race on the old width too.
- **Mirror**: `mirror` in `LOOKS` (`track.js`) and `AIR` (`max.js`) brightens only the mirror. Sunset uses it, because the mirror looks away from the sun.
- **Reflections**: the caught track used to jump 60 to 78 m along with the car, which made the paint flash. Now each stretch fades into the next (`trackPitch` and `polishNear` in `POLISH`, `track.js`), and the sky never moves.

### Dusk, full sharpness and light rays (Preview 60)

All on Max only, in `js/preview/max.js`.

- **Full sharpness**: `_resizeGraphics` gives at least every pixel the screen has, at any speed. A screen with room to spare gets up to twice as many across (`PIXELS`, 6 million in all), so a 1366x768 screen draws 2732x1536. The old step down to 0.6 is gone. It costs more on a weak graphics chip, which the Max pop-up warns about; since Preview 73 such a computer is eased (see High and Max on a Chromebook).
- **Dusk**: `AIR.dusk` is much darker. `photo.high` turns the top of the sky dark blue, and `stars` draws stars that stay a pixel or two wide on any screen.
- **Light rays** (`_beams`): each lamp head throws one wide soft beam and seven narrow ones. The brightness is how much of the beam a look passes through, so there are no hard edges. The haze in them is uneven, they are brighter toward whoever faces the lamp, and the stands and cars block them. A glare sits round each lamp head.
- The rays are held in `this._glow`, which the mirror and the cars' reflections leave out. If they were caught in the reflections, the paint would get big white patches.

### Sparks, big crashes and spoiler lines (Preview 59)

All in `js/preview/effects.js`, on Max only, modeled on a photo of a real pile-up.

- **Sparks only come from real hits.** How fast a car came in sideways (`_fx.lat`) decides how many the wall throws. Pushes in the draft, leaning, the floor at top speed and a worn car make none. A clean car never sparks.
- **Big crashes** (`_blast`): a fireball (`fireMesh`), a wide fan of sparks, thick smoke, and a flash that lights the smoke. `crashed` sizes it by speed and by how many cars are already crashing within 45 m. A spinning car that hits the wall or another car gets one too. Fire and smoke fade near the camera, and thin in front of your own car.
- **Spoiler lines**: one a side, 11 m long, or long enough to clear the tail of the car behind (19 m at most). `roofOf` measures each body from above once, and the line lies just over it: hood, glass, roof, spoiler. Shown for 1.8 seconds every 9 to 20, near top speed in a good draft. In the mirror they start further away, or they would cross it.
- **Finish photo**: it was missing on Max in Previews 57 and 58, because the smoke looked for your car while the photo was taken.

### Stands that fade in (Preview 55)

`js/preview/stands.js`, on every setting. The full stand and the plain one are both drawn for a short way, and one dissolves into the other dot by dot. Full stands reach about 1,200 m on Max and 300 m on High; on Low and Medium the benches reach two stands and the people four, as before. Steel, trim and glass have one shape near and far, so they are drawn once; that pays for the fade on Low and Medium. The plain stand's upper seats are modeled facing down, which showed as pale patches, so `turnUp` turns them over.

## The lobby

Since Preview 63 everything is in one rectangle, on the left since Preview 65, drawn as a race ticket (`ticket` in `lobby.js`). Its stub has Leave, Settings (`.corner`, moved there by the CSS) and the code; the race, Race Settings (host), Customize Car, a number plate for each of the eight places (`numberPlates`), the ready count with Force Start and the big button follow under the tear line. A plate pops in when a driver joins and its check when they get ready; `lobby.plates` remembers what was drawn, so redrawing does not play it again. The picture gives up its height first on small screens or a large UI size. (Preview 61 had a bar under the cars, which the user did not like.)

`besideTicket` centers the camera on the cars that are here and opens it until the last one fits in the space beside the ticket; the cars stand a little closer together than `GRID` (`PARKED`). `placeNames` keeps names and open stats off the ticket, and stats that open over another driver's stats put those away.

The page before it has two buttons. Create Lobby asks for your name in a box, then opens the lobby. Join Lobby asks for the code, then your name. A lobby that cannot be found sends you back to the code.

Since Preview 29 every device is asked for the microphone before it creates or joins (`realAddress` in `lobby.js`), because Chrome only shows a device's real Wi-Fi address to a site with microphone or camera permission, and only for connections made after it is given. On 2026-12-16 two school Chromebooks could not connect without it and could with it (`/connect-test.html`). The microphone is stopped at once. A computer without one is asked for its camera. A device that already allowed it is not asked again. One that refuses still tries, since one real address between two devices is enough; if the lobby is not found, the message says to allow the microphone. No relay and no extra server. `?lan=loopback` skips WebRTC, so it can't test this.

### Chromebooks at school (Preview 32)

On 2026-12-17 Party worked between Chromebooks at school. Five problems came up; what was found here:

- **White screen of death** (all white, nothing works until a reload). When the host pressed Next while others still raced, the race went on hidden with all its graphics memory while the lobby's 3D was built again: two 3D views at once (`backstage` in `lobby.js`, Preview 23). Now the hidden race lets its graphics go first (`forceContextLoss`); the race goes on for the others undrawn. Measured with three browsers: two live 3D views and 445–465 MB in the graphics process before, one and 365–385 MB after. Also, during a race the page switches its own style sheets off (`swapLook`), so anything undrawn showed the browser's white. `preview.html`, `garage-test.html` and `404.html` now carry a dark background and `color-scheme: dark` inline, which `swapLook` leaves alone. A safety check in `race.js` puts the page's look back if it is ever off with no race showing.
- **3D taken away.** The lobby and the race shop build their 3D again when Chrome takes it away (`stageLost` in `setup.js`, `shopLost` in `js/garage-test/main.js`), and go flat only if it happens three times in two minutes. A race gets 6 seconds to get its 3D back (Three restores it); if not, it is left the way Quit leaves it, and a Party host's car goes to the AI with the race running on unseen (`raceLost` in `race.js`).
- **Changing series, then "disconnected".** Freezes do not drop players (the host was frozen for 25 s with nobody leaving), so it was most likely the Chromebook running out of memory. Each change built 8 graphics programs again, since the old cars' materials were let go before the new ones were drawn. `Tunnel.later` in `tunnel.js` lets them go 3 s later: 0 programs per change after the first.
- **Third player stuck on Looking for lobby.** Not proven. Chrome's "Allow this time" runs out after 5 minutes in the background, and then the device hides its address again. `addressHidden()` in `lobby.js` reads the device's own address from a connection to nobody. Each device in a lobby checks every 30 s, on coming back to the tab and when the permission changes, and asks again if it is hidden and not blocked. Every connection attempt is watched (a subclass of `RTCPeerConnection`, which Trystero looks up when it connects), so a lobby that answered but never connected says "Found lobby …, but this device couldn't connect to it" instead of "could not be found".
- **Career gave 404: NOT_FOUND.** Not found: every Career entry works on the live site with a Chromebook's settings, and the site's logs keep one hour. Page links now start from the site root, and `404.html` sends any wrong address to the page it meant (the race shop, the preview, the test pages, or home), with the same query and place. It keeps the wrong address on the device (`sce_lost` in localStorage, and in the preview's own storage).
- **Medium.** Medium now has Low's scenery, cars and pixel count (`lowPower`, far camera 2000, the field drawing in `field.js`) with smoothed edges, and drops to 0.6 of its pixels when slow. On a software graphics chip with 40 cars: Quick Race 6.8 → 13.6 frames a second, Split Screen 3.8 → 8.6, 836,000 → 248,000 triangles. Low there: 24.5 and 18.8; the rest of the gap is the smoothed edges, which a software chip makes look far dearer than a real one.

### A lobby that stays open (Preview 31)

The user's lobby had been open a long time with four players, and a fifth could not join until everyone restarted. What really happened at school is not known. Two faults were repeated here that match it, and both are fixed:

- **Matchmaking connections that go quiet without closing.** The lobby looked open, but Preview 29 told a new player it could not be found. `door.js` wraps `SCENet.createTransport`. The host asks the Nostr servers something small every 15 seconds and listens to the trackers. If most are silent, after the device has slept, or every 5 minutes between races, it opens new connections and starts again on each network no player is using. That also brings back servers that had turned the device away. Connections between players are never touched. A player who can't find a lobby in 30 seconds does the same on their own device.
- **A name held by a device that is gone.** The host pings the holder first, and lets the new player in if there is no answer (`lanHostHello` in `lobby.js`).

Also in `lobby.js`: the screen is kept on in a lobby (`stayAwake`), so a device does not fall asleep and close it. A guest whose connection drops stays in the lobby with Reconnecting for up to 45 seconds and is let back in with the same car and stats; in a race the AI takes the car. The lobby is no longer sent and drawn again every 3 seconds, only when something changes. Six races in one lobby used the same memory at the end as at the start.

**The wall.** Each device takes its own finish photo as the winner crosses (`_captureFinishPhoto` in `track.js`, closer and wider for Party). The host sends theirs to anyone without one, including players who join later. It shows until the next finish, whatever series is picked, and a new lobby starts with the series picture. The photo is now drawn like a mirror, in the race's own colors; it came out too dark before in Quick Race too.

**Stats.** The whole open card is one button, so pressing it anywhere closes it. The results page and Show Stats are gone.

Since Preview 28 a lobby that ends while the cars pull away or the race loads puts everyone back on the Party page (`lanEndSession` in `lobby.js`); before, they were left on a black screen. The last lobby's results are cleared with it.

Everyone's car stands in the same room (`tunnel.js`). When someone joins, their car drops in with a flash on its own marked spot. No two spots touch: `GRID` keeps at least half a meter between their outlines. A green floor outline and a tick mean ready. Ready Up is gray until a guest presses it, then green. Each player sees their own car in front. Pressing start drives the cars out and loads the race.

A car keeps one record from arriving to leaving, and its moves change that record. A new paint job, a new series or the same player list sent again swaps or skips parts without breaking off the move. Moves only count time you could see, so a slow moment never swallows one. The big race files wait until nobody's car is moving.

The race engine can report ready before `window._r3d` is set, which left a host who loaded last waiting at the start forever. `lobbyRace` passes that report on a moment later. The real game still has this.

`lobby.js` uses the real game's `js/lan.js`, `js/net/*` and `LAN_GAME_VERSION`, and only replaces the functions that draw. A player on the preview and a player on the real game can therefore meet in one lobby. Add `?lan=loopback` to join lobbies between tabs of one browser when testing.

## Race settings for every mode

Since Preview 13 Quick Race, Split Screen and Party have **Starting Position**: Random, Finish POS or Specific (`start` in the settings, `startOf` in `setup.js`). Finish POS starts each player where they finished the last race in this visit or lobby, and at random the first time. Specific shows a box for a place; one past the size of the field says Invalid and the race will not start. In Split Screen Player 2 starts right behind a typed place, and two players wanting the same place take the nearest free ones (`wishSlots`). Solo and Split swap the player into that grid spot after the grid is built (`_buildCars` in `track.js`); Party places drivers in `lanBuildField`.

Party also has **AI Drivers**, on by default. Turned off, only the players race, and the starting place is checked against the number of players.

Confirm boxes, the real game's `#game-dialog`, are restyled in `preview.css` and `preview-race.css`, and `race.js` gives them short titles such as Quit Race?.

A first-time player gets a random number and paint. If someone in the lobby already wears that paint, it changes once; a color you pick yourself is always kept.

## The cars

Since Preview 5 the preview has its own car for each series: Grassroots after an ARCA car, Challenger after an O'Reilly Auto Parts Series car, and Premier a cleaned-up Next Gen car. Each is one file in `assets/preview/cars/`, with its body, wheel, number and sponsor shapes and its own wall-contact hull. `js/preview/cars.js` puts them into the game's race engine on the preview pages only: the race, the tunnel, and the race shop under `?preview`. The real game and `garage-test.html` without `?preview` keep the VERSION 184 cars.

Since Preview 67 no car has side mirrors, and headlights and taillights are only pictures of lights: they take the light around them like the rest of the car and never shine, in races, in the shop or in the hauler.

The cars are made in Blender by `tools/build_preview_cars.py`:

```
blender --background --factory-startup --python tools/build_preview_cars.py -- [out folder] [series,...]
```

With no folder it writes `assets/preview/cars/`. One wheel serves all four corners; `cars.js` turns the left-side wheels round so their face looks out.

Since Preview 6 the Premier car takes after the VERSION 184 Premier car (black skirt with an accent line, the black band and panel across the tail, a tall spoiler) with its own nose, and a diffuser that sticks out under the tail. Only the Premier car carries its sponsor on the sides and the back; Grassroots and Challenger cars carry it on the hood, with the number in the middle of the door. On every car the driver's window is open, with the window net in it. The cars do not take the race sun's shadow on themselves, which drew stripes on the paint in High graphics; they still cast it on the track.

Since Preview 7 each series has its own rim, with spokes standing in front of a dark barrel: Premier ten split spokes with a red center nut, Challenger five pairs of silver spokes with lug nuts, Grassroots twelve thin spokes. Every window has a black frame. Where a drawing on the body (a light, a stripe, a frame) bends round a corner, the builder splits its edges until none of them cuts under the paint, so lights no longer sink into the body.

### Every model cleaned up (Preview 42)

The user asked for every 3D model to be looked at and its mistakes fixed. Each was photographed from all sides in Blender or on the page, before and after.

- **Cars** (`build_preview_cars.py`). The tires and wheel wells came up through the hood; the wells are now cut to the body above them. A light must lie wholly inside its lamp, or the build stops and says which one. Drawings laid over each other share one set of triangles, so no corner of one comes through the next. Also cleaned: window frames and the window net, splitters, diffuser, valances, fuel filler, spoiler edge, hood pins, tow hooks and the wheel openings. Triangles are about the same (11,177 to 11,322) and each file is 16 to 21% smaller. After a car changes, run `tools/build_light_race.py`.
- **Stripes through the spoiler.** `js/race3d/cars.js` pulls stripes, numbers and logos toward the camera by how steeply they are seen (`polygonOffsetFactor`), which grows without end edge-on, so the stripes on the deck showed through the spoiler from behind. `js/preview/cars.js` gives them a small fixed pull instead.
- **Shops, paint booth, trophy room, tunnel** (`build_shop.py`). Things too slim to hold baked light (wall seams, wrenches, wheel studs) go in a prop with `part='thin'`: they throw no shadow in the bake and take the light of the surface behind them (`borrow_light`, now run after the bake). A strip that crosses several wall bands has to be cut where they meet, as the paint booth's seams are, or it stretches one band's light along itself. Round ends are one flat `lid` instead of wedges, and a hose coil is one wound tube. `--out <folder>` writes somewhere else, to look before replacing; `--draft` can hide a mistake the full bake shows, so look at the full one.
- **Reflections.** `BakedRoom.capture` in `rooms.js` takes its picture four times as sharp and shrinks it, so thin lights reflect as lines, not dashes.
- **Trophies.** `build_trophies.py -- --preview` writes one file for each trophy in `assets/preview/trophies/` (one file for all seven until Preview 71), so a win downloads only its own. They are used by the preview's trophy room, the crown stage and the shelf trophies in `shared.js`. Handles end inside the cup's wall and nothing sticks out inside it. The real game's `assets/trophies/` is untouched. `garage-test.html` uses the new files with or without `?preview`.
- **The reveal's cover** (`reveal.js`). The hem is smoothed along its edge, and the cloth is held above the car while it is pulled, so the spoiler does not poke through.
- **Pictures.** The menu and series pictures were taken again with these cars (`tools/preview-art/`).
- **Looked at and left:** tracks, stands, light towers, hauler, banners and the crown stage. The only faults found are out of sight in a race (the tops of the canopy columns above the roof, and fence plates behind the wall at Grassroots), in files shared with the real game.

### Rims (Preview 43)

The paint page of a career, Quick Race, Split Screen and Party has two sides, Paint and Rims. Rims are Glossy (black, the default for every car, AI cars too), Polished (silver) or Colored (any color, glossy or matte).

- **The choice** is three fields on a car, next to its paint: `rims`, `rimColor`, `rimFinish`. `js/preview/rims.js` checks them (`rimsOf`) and wraps `carAppearance`, so they go wherever a car's look goes. In a Party `lanCleanCar` and `lanBuildField` drop fields they do not know, so `lobby.js` wraps both. Copy Paint and new cars take the rims along. Plain `garage-test.html` does not load `rims.js` and has no Rims side.
- **The model.** In `build_preview_cars.py` a wheel's `rim` list marks the points that belong to the rim; their color is only how light they are. Lug nuts, brake disc and tire are not marked and never change. Spoke faces are shaded as if rounded (`CROWN`), so light runs along them. No triangles were added.
- **The shine** is `rimMaterial` in `js/preview/cars.js`. It reuses the reflection of the place the car is in, with each wheel's own strength, and adds a soft light of its own so black rims keep their shape in the dark tunnel. Where cars are drawn one by one each has its own wheel; in the tunnel and in races all wheels are still one draw, and `rimTone` and `rimShine` say how each looks. Far cars (`field.js`) have one flat rim color, kind `rim` in the `-far.js` files.
- `tools/preview-art/` pictures the rim as a part of its own.

### Manufacturers (Preview 44)

Three makers build the cars: Calder, Stratton and Vander. `js/preview/makers.js` has the list (`MAKER_CARS`); the first car of a series is its default.

| Series | Cars |
|---|---|
| Grassroots | Calder Annex |
| Challenger | Calder Pursuit (default), Stratton Liberty |
| Premier | Stratton Venom (default), Calder Phenom, Vander Cheetah |

- **The bodies** come from `build_preview_cars.py`. The cars of a series share their middle, hood sides, glass and wheel; only the curves at the nose and tail and what is drawn on them differ (`reshaped`, `dress_*`). The files that are not a series' default have no wheel of their own, so the default's file is always loaded too (`carFiles`). To build some of them: `-- <out folder> car,car`. Run `build_light_race.py` after it.
- **In the engine** (`js/preview/cars.js`), `bodyFor` keeps one set of shapes for each model, and `_makeCar` puts the right one in place while the game builds a car. A car carries `maker`, `edge` and `body`. `field.js` draws each model's cars together: three levels for each model, and the furthest level shared by all.
- **The differences** are in `js/preview/drivers.js`, on `_aeroPace`: `edge.draft` multiplies what a car gets out of the draft, and `edge.speed` adds to its pace in clean air and fades out as the draft builds. Stratton has 1% speed, Calder 2% draft, Vander half of each. Three times these numbers were raced against each other over several hundred simulated races to set where the speed fades (`AERO_MAX * .6`), so that no maker finishes better by more than about half a place at the real numbers. Change one and all have to be raced again.
- **The deal** covers the whole team: `game.maker`. A car's own `maker` counts only outside a career. AI teams keep one maker for good, picked from the team's name.
- **Season's end** (`career.js`, `offers.js`). Since Preview 72 the offers wait in the offseason week, on the Dashboard's list, for the series you are in now. Decide Later leaves them there until Begin Season. An answer counts at once, and `game.makerDeal` ({year, maker}, the year that ended) keeps them from being asked twice. The Premier reveal comes before them and shows the car of the maker you have. With no new deal you keep the maker of the car you raced; a series that maker does not build for gives its default. The pay grows with reputation and finishing place (`OFFER_PAY`).
- Quick Race, Split Screen and Party choose a car on the paint page. In a Party `lobby.js` carries it like the rims.

### Premier playoffs (Preview 47)

Three ways to decide the Premier title, under Championship in Settings, for a career on All-Out: Full Season Points, The Chase and Elimination Style. All the rules are in `js/preview/playoffs.js` (its header lists what is kept in the save), tested without a browser in `test/playoffs-preview47.test.js`.

- **Choosing.** Locked off the Premier Series or All-Out, and from race 26 until the next season. Leaving All-Out before then puts the season on Full Season Points. During the playoffs the difficulty is locked.
- **After race 26** the standings are kept as they are ("Final Regular Season Standings"). The top 16, 12 or 10 start again five points apart, last place on 0. Everyone else keeps their place to the end, relegation included, and their races pay money and count as wins, not points.
- **The Chase:** most points after race 36. **Elimination Style:** always 16, cut to 12, 8 and 4 after races 29, 32 and 35 with no new reset; race 36 is won by the best finish of the four. Ties: more wins, then the better regular season.
- **Season page.** `boardSheet` and `standingsPanel` (`records.js`) and `paintBoard` and `paintRounds` (`places.js`), on the TV and without it.
- **Making the playoffs** (Preview 51). `js/preview/clinch.js` plays right after race 26, before its result, driven or skipped, when you are in. A gate lights for every driver in the field, a line of sparks turns your spoiler green, and the board says YOU'RE IN, then The Chase or The Playoffs with your place. Then the gates show the format: light running to your car in The Chase, 16 to 12 to 8 to 4 to 1 in Elimination Style. `clinchMoment` in `career.js` loads it; reduced motion gets the finished picture. Chase Preview and Elimination Preview on the menu are one race away from it.
- **Moving on, and out** (Preview 52). The same file after races 29, 32 and 35 of Elimination Style. `playoffScene` in `playoffs.js` says which scene a race ends in and `playoffMoment` in `career.js` plays it. Moving on is the scene above with a gate for every driver of the round that ended: the four who are out go red and dark, and the board says YOU ADVANCE, then the next round. Being eliminated is `Knockout`: the last four gates go red up to yours, the others pull away down the road, the green runs back off your spoiler, and one white lamp is left over the car under ELIMINATED. Losing the Championship 4 has no scene of its own.
- **Dashboard** (Preview 51). `playoffRace` in `playoffs.js` gives the race of the round that is next and, in Elimination Style while you are in, the points between you and the cut. `roundLine` in `panels.js` draws it across the top of the next race.
- **Cut line and green races** (Preview 64). With The Chase or Elimination Style picked, the regular season's standings have a red line under the last place that gets in (Chase Cut Line at 16, 12 or 10; Playoff Cut Line at 16). The schedule always shows races 27 to 36 in green, with a green line before them (Chase begins here, Playoffs begin here). The lines are rows of their own in `boardSheet` (`{line, tone}`), so the TV and the page's table both have them. Closing Settings or Championship Format paints the TV again.
- **Season page order** (Preview 51). While you are in the playoffs their page comes first, so Season opens on it. Once you are out, Standings is first again. Rivals have the same red tag in the Elimination boxes as in the standings.
- **Green spoilers** (Preview 51) also show in the shop, the paint booth and on the championship stage: a car's look carries `playoff` (`playoffCar`). They stay until the next season starts, unless you are knocked out.
- **Change Championship Format** (Preview 50), under the Season page's title, opens the same choice as Settings in a small window (`openFormat` in `settings.js`). Since Preview 54 it only shows while the format can be changed: Premier, All-Out, before race 26 is run.
- **Regular Season trophy.** Yours when you lead after race 26 in either system. Kept in `game.seasonTrophies`, apart from `game.trophies`, because the real game does not know it. Model `premier-regular` (`wrapped_cup` in `build_trophies.py`, written only with `--preview`), remade in Preview 49 from five photos the user sent: a tall silver cup in two checkered leaves. The rim is plain since Preview 50. It stands 70% as tall as the Premier championship trophy (`sizeOf` in `rooms.js`). It brings its own light copy for the shelves, because thinning it out tears the checkers. Its colors `satin` and `steel` exist only here, in `rooms.js` and in `build_shop.py`. The claim card uses a picture, `assets/preview/premier-regular.webp`, made from the model, so make it again if the model changes.
- **Green.** `careerRace` passes `playoffs`, a set of the ids still in. `_makeCar` marks those cars `inPlayoffs`, `track.js` greens their names, and the spoiler is green: `build_preview_cars.py` lists which part of the black trim it is (`spoiler`), drawn on its own for your car and on High, and by `spoilerTone` in `field.js` for the others. The far copies have a `spoiler` kind.
- **Everyone races.** In the real game a skipped race takes only the series' own number of cars (40 in Premier), so with a team of four some rivals sat out. In the preview it takes the whole field, as a driven race does (playoffs from Preview 47, every race from Preview 48). Drivers also race under the names they have in the standings (`careerField`); a hired driver could take a rival's name before.
- **Postseason** (`postseason.js`): the title race is drawn from race 26 on, and after Elimination Style it speaks of the last race, not of points.
- **Chase Preview** and **Elimination Preview** on the menu open the Premier sample with race 26 up next (`?sample=premier&playoffs=chase`).

## The shop

Two things in the race shop are different inside the preview, both from `js/preview/career.js` through `window.onShopLoaded`, which `main.js` calls after each shop loads (the plain race shop test never sets it):

- **Office photo.** The window behind the finance desk, in all three shops, is covered by a big black frame with a white mat holding that series' picture (`assets/preview/series-*.webp`). `WINDOWS` holds where each window is.
- **The hauler.** Outside the bay door the back of a car hauler waits under a dark lot with a few lamps, in place of the painted grandstand. On race day (`loadUp`, which takes the place of `launch`) the camera stays where it is: the shop door goes up, the car drives up the ramp into the hauler, and the ramp, which is the hauler's only back door, flips up to close it (`setRamp`). Then the shop door comes down and the race fades in. The menus fade out when Go to Race is pressed. It takes 7 seconds; a click on the shop still skips it. The race fades to black after Next (420 ms, since Preview 14; Quit still cuts).
- **Coming home** (Preview 14). After a race the new shop opens with the car inside the shut hauler (`parkInHauler`). The dark lifts, the shop door opens, the ramp comes down, the car backs down it into its bay, the ramp swings shut and the shop door closes (`unload`, 7.4 s, also skipped by a click). With reduced motion or no 3D the result simply opens over the dark.
- **After the race** (Preview 14, `preview-career.css`). Every step is a card over the shop, which blurs behind it. The result (`resultMoment`): your place big at the top left with the track and race number, points, championship and start under it, then the money; the top 10 on the right, with your row under it, set apart, if you were further back. The news (`newsPage`, also used for season and retirement news) is a page of The Stock Car Times (every series, since Preview 15) in Newsreader: masthead, headline, byline, the finish photo, the story in two columns, the interview with the reporter's photo and your quote, then the rest of the story. Sponsor offers, owner's calls and the rest keep their content in the same card. The hauler's parts with more than one material are given plain ones before the shop is thrown away (`unpack`), because the shop's own clean-up failed on them and left the old picture frozen on the closed door after a race (Preview 12). Moving up a series swaps the shop room the same way, so `clearShop` unpacks too (Preview 15); before that, Begin Off-Season after a promotion ended on a black screen.
- **Moving up** (Preview 15). `promoteCarClass` is wrapped so every car you bring starts the new series at 100 health (`lifetimeHealth`); its races and wins stay. Condition was already back to 100.
- **All-Out upgrades** (Preview 16). On All-Out, `careerRacePower` is wrapped so each of your cars races with 75% of what its upgrades add (`ALL_OUT_UPGRADES`); other difficulties are unchanged, and the garage still shows the full numbers. `fitCarUpgrade` is wrapped to keep each part's real gain on the car (`upgradeGains`, since a stat stops at 99); a car upgraded before that is read from its parts, capped at what it has gained over its class's base. Promotion clears the record with the parts.
- **A bay and a hauler for every car** (Preview 17). `window.keepBays` makes `parkedCars` (panels.js) keep `game.cars` order, so every car keeps its bay and the car you switch to stays put; only if your car would be in storage does it take the last bay. `splitDoors` cuts every other bay's door out of the shop's still `door` and `doorglass` parts into a door of its own (`door10`, `door20`…), each with its own lift; `openDoor(amount, bay)` moves one door, or all of them without a bay, and light spills in through the first bay's door only. `hauler` puts a hauler behind every bay, shown only for cars that race, and widens the night lot across all the bays. `convoy` picks the cars in the next race, yours first: each opens its own door and loads into its own hauler, 0.45 s after the one before (`loadUp`), and comes home the same way (`parkInHauler`, `unload`). `afterLaunch` parks every car. The trip home is cut off after 11 s.
- **Repair all cars** (Preview 17). `shopTasks` is wrapped so Repair all cars is always last on the Dashboard list, with the bill. With nothing to fix, or not enough money, it opens the Garage.
- **Drivers in another series** (Preview 18). `endSeason` is wrapped: before the season closes, each hired driver's place is run through the same move-up and move-down rule as yours. A driver who would end up in another series than you is released (`fireDriver`) and the car stays, without a driver. The season message says who left and which car stays.
- **Empty banners** (Preview 18). `paintBanner` is wrapped so a banner with no sponsor shows the team name in the team color, never Your logo here.
- **Premier Cup reveal** (Preview 19). `offSeason` is wrapped: when you finish in the Challenger Series' promotion places, Begin Offseason fades to black and `js/preview/reveal.js` (loaded only then, with the Premier car file) shows your car on a stage of its own: its own WebGL renderer, a gloss floor with the car mirrored under it, a wall with the series name, four spot lamps with beams. The cover is built from the car's height on a 4 cm grid, widened so it falls to the floor, and slides off backwards into the dark while the lights come on bank by bank. Then the camera cycles through seven shots until Next, which fades to black, frees the renderer and carries on with the season card as before. With reduced motion the car is shown uncovered and still. Without the 3D shop the reveal is skipped.
- **Premier Intro Preview** (Preview 19). A menu button that opens `garage-test.html?preview&sample=challenger&intro`. `introSeason` in career.js simulates the Challenger sample's whole season, puts you in the top three if you are not, and leaves you on the Dashboard at Begin Offseason. It is a sample, so nothing is saved.
- **Trophy shelves follow the filter** (Preview 20). `TrophyRoom.prototype` is patched in `onShopLoaded`: `paint` first works out which trophies `shownTrophies()` leaves out, and when that changes the shelves are rebuilt without them. Hidden trophies are skipped by `shelf` and `hit`, so the rest keep their places. `sortCups` redraws the scene.
- **No wear on idle cars** (Preview 20). `postRaceUpdate` is wrapped: any car that did not race keeps the condition it had before the race.
- **Reflections stay in the floor** (Preview 20). `reflect(car)` sets the mirror's matrix to the rig mirrored about the shop floor, so as the car climbs the ramp its reflection sinks away under the apron instead of rising into the hauler (where it used to sit just under the deck and flicker against the hauler wheels). The car's soft shadow fades out over its first 20 cm off the floor. Called from `onRamp`, `parkInHauler` and `afterLaunch`.
- **New car haulers** (Preview 21). `hauler()` in career.js builds each bay's hauler with nothing sharing a plane (the old one's floor and underframe shared the side walls' outer faces, which flickered against the wheels). Boxes are gathered by `batch()`: plain faces into one mesh colored point by point, pictured or team-colored faces into one mesh per material, so a hauler is about 17 draw calls. Tires, wheels, lug nuts, axles and lamps are turned or cylinder shapes shaded once when built (`baked`) and drawn as one mesh. Materials are shared by every hauler; the team-colored ones are in `stage.haulPaint` so the team color still repaints them. The ramp's underside is painted, so shut it reads as the back door.
- **Reflections fade off the floor** (Preview 21). `reflect(car)` also fades the car's reflection (its material color toward black, which is all that lies under the see-through floor) and its shadow over the first 14 cm the car rises. Before, the reflection stayed mirrored about the floor, so a car up in its hauler still showed a reflection through the shop floor.
- **Switch to Car and bays** (Preview 22). The car Overview (panels.js `carPanel`) has Switch to Car (`switchCar` in actions.js: you take the car; its hired driver, if any, takes your old car, and their standings row follows them by driver) and, with keepBays, a Bay segments row (`moveBay`: swaps the two cars' places in `game.cars`, which is the bay order). Only bays with cars are offered.
- **The drive home is not skipped by held keys** (Preview 22). main.js skipped the shop's 'launch' motion on any keydown while racing; a steering key held as the race ended auto-repeats into the shop and skipped the trip home. Now repeats and the driving keys (A, D, S, W, C, arrows) never skip it.
- **Released teammates leave the new standings** (Preview 22). `endSeason` builds the next season's table before career.js lets drivers go, so their row stayed under the team name. The wrapper removes it, and `normalizeTeamStandings` drops any team row with no races whose driver is not on the team (fixes older saves).
- **Violet stripes** (Preview 22). `STRIPE_COLORS` is `TRIM_COLORS` plus #5000e6, for the stripes only (career and Split Screen).
- **Lighter loading** (Preview 23). `tools/pack_preview_race.py` builds the preview's own copies in assets/preview/race/ (track and ground pictures as WebP, the hood logos as WebP, the environment model without its pictures) and assets/preview/fonts/ (woff2). `trackScripts` in race.js loads the pictures only on High. vercel.json caches the pictures and fonts in assets/shop and assets/preview for an hour, then serves the old copy while it checks for a new one. Never cache the scripts there like that: until Preview 46 they were, and an old car file in new code broke Quick Race and Split Screen. They are now checked on every visit, at an address no old copy has (`fileAt` in js/garage-test/settings.js). Anything that adds a script or a prefetch must go through `fileAt`. A Quick Race on Low went from about 12 MB to about 4.6 MB.
- **Speed on slow computers** (Preview 23). race.js picks Low on a Chromebook or a computer with 4 GB or less, or 2 cores or fewer, unless a preset is saved. js/preview/speed.js: other cars far away (Low 45 m, Medium 70 m; on Low every other car) are drawn as one merged mesh; the mirror measures its box every 2 s, sees less far, and on Low draws every other frame; on Low and Medium (not Split Screen) the picture scales down to 0.6 or 0.72 when frames run slow and back up when they are quick. Low went from about 283 draw calls a frame to about 98.
- **Winner's celebration always plays** (Preview 23). track.js `_tookFlag` no longer skips the ticker tape and camera turn when the computer asks for reduced motion; school computers often have that on.
- **Party ends without waiting** (Preview 23). Next takes a driver straight to the lobby. The host sends the results as soon as every driver is home (`onHome`); a host who presses Next early has the race run on hidden and undrawn (`backstage` in lobby.js) until every driver has pressed Next or a minute passes. Drivers back in the lobby get no more of the race and lose their Racing tag. Results arriving in the lobby put each driver's place on their tag, and make each name a button for a stats card over the car, like Split Screen. A lobby not found in 30 s is looked for 30 s more.
- **Graphics memory** (Preview 15). `runTrack` loses the race canvas's WebGL context once the race is over (every mode), since `race3d.js` only disposes its renderer and a season of 18 races is more than the browser keeps. The finish photo is its own 2D copy, so the news keeps it.
- **Never stuck after a race** (Preview 15). If the trip home has not ended after 9 s (11 s since Preview 17) it is finished at once, so the results always come. `runMoments` is wrapped so a step that fails is skipped and the shop still leaves race mode (while `racing` is set the camera ignores the places).

### Coming home after a race (Preview 33)

On 2026-12-17 a Premier career (race 7 of 36, Medium, home PC) came back from a race to a shop frozen on shut doors: no trip home, and Garage, Team and the other places changed the menus but never moved the view. The result and the newspaper still came, and the next race did the same. Cause, reproduced with the user's own exported save: a trophy had been looked at up close (View Trophy), which makes a room with no `group`. Before every race the shop is packed away (`scene.dispose()` in `driveRace`), and the preview's clean-up in `career.js` first unpacks every room's hauler parts with `room?.group.traverse`, which threw on that room. The clean-up stopped before it removed the old shop's canvas, so the old picture (doors shut, cars in their haulers) stayed on top of every new shop until the page was loaded again; its 3D was never let go either. `unpack` now skips a room without a group, and `dispose` always lets the old 3D go and removes its canvas, whatever fails. Tested on this PC's graphics chip with the user's save, Medium: View Trophy, then two races; one canvas and one live 3D view after each, the trip home plays, and every place moves the view. The same cause fits the stuck shop after the Grassroots championship in Preview 15 (trophies are looked at after a title).

### Winning a race (Previews 67 to 69)

Win a race you drove, in a career or in a one-player Quick Race, and Next on the finish plate opens Victory Lane before the results (`winMoment` in `race.js`; the scene is `Win` in `js/preview/win.js`). The confetti on the track stays as it was. A race you skip, Split Screen and Party do not show it. Preview 67 had a burnout on the track here; Preview 68 replaced it.

- **What happens.** Your car stands on a checkered floor with the trophy on its roof, in front of a wall with your name, the track and the series. Pylons all round it light up from the bottom to the top and shoot sparks, from the front to the back and then the other way. The camera pulls back from the nose until all of it is in the picture, then goes round the car in eight shots until Next or Escape. Next shows after 2.4 seconds, so a win never has to wait.
- **Each series** (`WIN_LOOKS`). Grassroots: green, 4 pylons, stands 4 rows high. Challenger: blue, 6 pylons, 7 rows. Premier: black and gold, 8 pylons, 10 rows. The trophy is that series' own.
- **The time of day** (`WIN_TIMES`, Preview 69) is that of the race: `runTrack` picks the time when nobody chose one, gives it to the race and puts it in the result as `time`. The skies are the race's own colors (`LOOKS` in `track.js`), and the track lights are off at midday and sunset, as in a race. Fireworks need `shells` on the series and `fireworks` on the time, so only Premier at dusk and at night has them. Win Test has a Time control for all four.
- **People** (`makePeople`, `figure`, `makeCrowd`, Preview 69). Fans and photographers are two figures, each drawn once for everybody. An arm is two bones, and `reach()` in the shader finds the shoulder, elbow and hand of every pose; the ends are round and reach into the body and each other, so an arm never comes apart. Photographers hold a camera with a lens (some long and white) and a flash, and dress differently: 12 shirts, 4 vests, caps, shorts or trousers.
- **The newspaper photo** (Preview 69). In a career, `Win.photo()` takes a picture from where the photographers stand once the screen is dark, at 1024x576. `winMoment` gives it back, `driveRace` keeps it as `lanePhoto`, and `newsPage` shows it under the finish photo of that race's report.
- **How it is built.** Everything follows the clock alone, so any moment can be drawn by itself. Stands, frames, posts and pylons are one box drawn many times (`block`), and the crowd is drawn the same way, with many shirts in the color of the winning car. Cheering, flashes, sparks and fireworks move on the graphics card. Each firework bursts where the camera is looking at that moment, so the camera is worked out before the fireworks are.
- `shots()` holds the camera's trips round the car. They stay inside the ring of pylons or go through the open front, so nothing gets in the way.
- The shine of the floor is a second drawing from below at half the size (`makeMirror`). Low has none, no shadows and fewer sparks. With reduced motion there is one still picture from the front.
- With a playoff or championship scene after the same race, the win comes first.

### The Premier Cup championship (Preview 34)

Win the Premier Cup and, after the season's last race, pressing Next on the finish plate opens a celebration before the trip home to the shop (`crownMoment` in `driveRace`, `js/preview/career.js`; the scene is `Crown` in `js/preview/crown.js`). It needs `isSeasonOver()`, `game.currentSeries === 2` and first place in the standings, wherever you finished the race. Your car stands on a round black stage with a polished top, a gold lip and a ring of lights in your color. One warm light comes on, the ring runs round the stage, and a curved LED wall behind wipes on with CHAMPIONS and your team's name and year. The Premier Cup championship trophy (the real model from `assets/trophies/trophy-models.js`) rises out of the floor in front of the car on a black column. Then four cannons fire about 4,300 pieces of confetti on Medium and High (1,550 on Low): polished gold and silver, and the car's body, stripe and number colors. Ribbons come down from above and sparks rise from two fountains. Pieces land on the stage, the floor, the car and the column and stay there. Next shows after about 7 seconds; then the camera moves between six views, smaller volleys fire every 7.5 seconds and a little confetti keeps falling until you press Next (or Escape). It borrows the car and its studio from `reveal.js` and is fetched while that last race runs. With reduced motion it still plays (like the winner celebration), but the camera stays on one wide view and there is no shake or flashing. On Low there are no shadows and the pixel ratio is 1. **Premier Championship Preview** on the menu opens the Premier sample (`?sample=premier&champion`), runs every race but the last (`championSeason`), and puts you 100 points ahead, waiting on the Dashboard. Tested on this PC at 1366x768 (Medium and with reduced motion) and 1920x1080 (Low, with the processor slowed four times): the frame rate stayed at the screen's 144, and after Next the result, the newspaper and the shop came as usual. Not yet measured on a Chromebook.

### The trip to and from the track (Preview 54)

- Moves in the shop run on frames shown, not on the clock, and one frame counts for at most 100 ms (`ShopScene.motions` in `scene.js`), so a computer that stops for a moment picks the move up where it left off.
- Leaving waits for the camera to finish its glide (`settle()`); coming home waits until the shop has really been drawn (`painted()`) before the dark lifts.
- `playTrip()` in `raceday.js` always ends: when the trip is done, when the 3D view is gone (`stage.gone`), or after 5 s without a frame on a visible page.
- A lost 3D view is always rebuilt, also behind the result cards. If the browser refuses one, `bringShop()` tries again after 3, 6, 12, 30 and 60 s, and `checkShop()` looks every 3 s and when the tab comes back.

### Settings (Preview 54)

One wide card, never scrolling at 1366x768 at any UI size: sections on the left (Racing, Championship, Display, Career), one at a time on the right. `SETTINGS` in `settings.js` lists them; Championship needs `playoffs.js`, so the plain race shop test has three. It opens on Racing. The main menu's Settings is the Display section alone. On Low the page behind is darkened, not blurred.

### UI size and fonts (Preview 35)

Settings, in the menu's corner (also on the Party screens) and in the career's top bar, has **UI size**: Small, Full (the default) or Large. It replaces the Camera setting; the camera always glides now (reduced motion still cuts). `js/preview/look.js` runs first in the `<head>` of `preview.html` and `garage-test.html` (only with `?preview` there), before the page swaps its storage out, so the choice is kept in the real `localStorage` under `sce_preview_ui_size`, apart from any save, and is set as `html[data-ui]` before anything draws. `garage-test.css` scales the parts of the screen with CSS `zoom` (Small .85, Large 1.15): `#screen`, the corner and top bar, boxes, moments, toasts, the turn buttons, the tutorial card, the race readouts (everything in `#race-3d-container` but its canvas), the race's pause box and the reveal's Next. The 3D pictures and the names placed over them keep their size. Inside a scaled part Chrome scales `vw` and `vh` too, so the boxes and cards sized to fit the screen divide them by `--ui`; Large also takes the top bar's tighter spacing up to 1600 px wide. Without `?preview` the race shop test page has no UI size.

Fonts: the preview's own fonts are on the site, shown in a stand-in font until they arrive (`font-display: swap`). A download that failed (a slow or dropped school connection) stayed missing until the page was loaded again, and anything painted into 3D before the font came (the shop's signs, the Season TV, the stage's light box) stayed in the stand-in for good. Worse, the menu's 3D stage waited for the wide font with no limit, and dropped to the flat menu if it failed. Now `look.js` asks again for any font that fails (Archivo Wide, Barlow 400/600/700, and Newsreader where the newspaper uses it), after 1, 2, 4, 8, 16, then every 30 seconds; the stage waits at most 4 seconds; and when a font arrives the shop's signs (`career.js`) and the stage's light box (`printName` in `tunnel.js`) are painted again. Barlow 600 and 700 are preloaded beside Archivo Wide. Tested by blocking fonts on purpose: Barlow failed twice and came on the third try, Archivo Wide blocked for 12 seconds came in at 17 seconds and the shop's sign was painted again in it.

### The Premier Cup postseason (Preview 36)

With the Premier Cup won, the Dashboard's season panel says **Champions** and its button is **Begin Offseason** (`seasonEndPanel` in `career.js`; Begin Postseason until Preview 72). Pressing it loads `js/preview/postseason.js`, which reads the season before `endSeason` clears it and then shows four cards over the shop in place of the season's card and season news, each with one Next:

1. **Season Review**: wins, top 5s, top 10s, points and the winning margin; **Every Race**, a bar for each race, taller the better you finished, gold, silver and bronze for the podium, light gray for the top 10 and red when you were out; and **The Title Race**, your points race by race against the best of everyone else's, gold dots where you won. Since this build every race keeps both totals in the save as `race.tally` (`applyRaceResults` in `career.js`); a season that started before has only your line unless half its races have them.
2. **Awards Night**: the champion large in gold, then the runner-up, most wins, most top 5s, most top 10s, team of the year (most points across a team's cars), drive of the year (your biggest climb from the grid, or a win), crew chief of the year (yours, if you have one) and partner of the year (your primary sponsor, if you have one). The awards that are yours are in gold.
3. **The Champion's Check**: the season payout on a giant check made out to your team, the amount counting up and written out in words, with the commissioner's signature drawing in; your car, your other cars and the total under it; the top 10 payouts beside it with your other cars under them.
4. **Champions Edition**: The Stock Car Times' front page, CHAMPIONS across the top and the photo of your car on the stage from the celebration (`snap` in `crown.js`, taken as the camera pulls back after the confetti, or on Next if sooner). The photo is kept only while the page is open; without it the page has no picture. Season news is marked read once this page is closed.

Each card has one movement as it opens (the bars rise and the line draws; the awards are read out in turn; the check is handed over); with reduced motion everything is shown at once. Tested with Premier Championship Preview at 1366x768 and 1920x1080, at Small, Full and Large and with reduced motion: every card fits a 1366x768 screen at Full and Small, Large scrolls with Next held at the bottom, and afterwards the career is in Year 5 of the Premier Cup with the title counted.

**Without the title (Preview 52)** a Premier season still opens with Season Review and Awards Night (`seasonReview`), then goes on to the season's card and the news as before. The review shows where you finished in place of the winning margin and draws your points against the points leader's; if you missed the playoffs it draws the regular season. The champion is in white unless the car is yours, Crew Chief and Partner of the Year are only given with the title or Team of the Year, and Drive of the Year needs a win or a top 10. The Dashboard button is Begin Offseason either way.

**In every series (Preview 53).** Grassroots and Challenger seasons, won or lost, open with the same two cards. The Champion's Check and Champions Edition stay the Premier Cup champion's.

### Championship banners (Preview 37)

Every championship in `game.history` (Grassroots, Challenger or Premier) hangs a banner from the shop's ceiling, over the bays where the Dashboard looks, in every shop (`hangBanners` in `career.js`, called from `onShopLoaded`). Each one is a swallowtail pennant: the team's color across the top with the team's name, a trophy, the series, CHAMPIONS and the year, trimmed in the series' metal (bronze Grassroots, silver Challenger, gold Premier). They hang in order, the oldest on the left, centered over the bays; as titles come the row grows both ways, then the banners get narrower, then a second row hangs higher and behind in the gaps of the first. Where each shop's row hangs is `RAFTERS`.

All the banners are painted on one picture and drawn as two shapes (cloth, and the bars and wires), so they cost the shop two draws however many there are, and nothing moves, so the shop draws no more often. They are made again when the team's color or name changes or the fonts arrive. After the Premier Cup postseason the new banner is raised on its wires from low over the bays into its place in the row (`raiseBanner`); with reduced motion it is simply there.

Tested in all three shops at 1366x768 and 1920x1080 with 0, 3, 4, 6, 12 and 20 titles, and through Premier Championship Preview and the postseason to the raise. Building 20 takes about 4 ms.

Since Preview 38 the rows hang where no ceiling light is between the Dashboard's camera and any banner. The places in `RAFTERS` were found by casting rays from the camera to points across every banner for 3, 6, 12 and 20 titles and keeping the spots where none hit the shop first; Premier's second row (`rowZ`, `rowUp`) hangs further back than the others' to stay clear of its lamps.

### Playtest fixes (Preview 39)

Four Sonnet playtesters (a little kid, a speedrunner, a hacker and an average player) played Preview 38 on a local copy. Nothing crashed or got stuck. What was fixed:

- **Enter on the finish.** In the shop, a fresh key press while `racing` skips the drive home and was swallowed, so Enter on the finish's focused Next did nothing in a career race. The handler in `js/garage-test/main.js` now leaves keys alone while the race itself is on screen (`window._r3d`).
- **Imported careers.** `soundCareer` in `js/preview/menu.js` turns away a file whose money is not a finite number (or is past a trillion), whose `playerSkill`, `reputation`, `currentSeries` or `titles` are there but not numbers, or whose cars have ratings that are not numbers. Names are cut to the boxes' lengths (team 40, driver 30, car 30, number 2). Before, money "abc" loaded as $NaN and stayed that way.
- **Addresses with built-in names.** `#constructor`, `#toString`, `#__proto__` and the like matched inherited object keys in `SCREENS` and `PLACES` and blanked the page. `goTo` and `show` now use `Object.hasOwn`.
- **Words and numbers.** Upgrades reads "2 of 3 slots used"; Recruit Drivers and Recruit Staff read "46 available"; `signed` shows zero as a plain $0 and Finances gives a zero line no color.
- **Byron Hill** (`mechanic03`) was rated 99 though his pay and discount are the middle of the five mechanics. career.js makes him 79 in the list and in careers that hired him (when standings are tidied on load).
- **Newspaper.** Next stands on a solid paper strip with a rule on top (`preview-career.css`), so the story scrolls behind a clean edge.

Looked at and left: the wait after Quit race with DNF is the normal trip home (a click skips it); Escape then Enter only pauses and resumes. Left for the user: the player's car sets its own speed and only steers and brakes (`js/race3d/driving.js`, off-limits), so an easy race can be won with no keys; F5 in a race forgets it; a Party host who changes their own game can send a guest into a race that never starts (`js/lan.js`, off-limits).

Since Preview 67 the arms of the trophy on a banner end inside the cup (`paintTitle` in `career.js`), so they always connect.

### Banners with names, and one Garage page (Preview 40)

- **Who won it.** The `endSeason` wrapper in `career.js` notes the season's champion on its `game.history` entry when it was one of yours: `driver` when it was you, `teamChampion` (the driver's name) when it was a teammate. `champion` still means only your own title, so sponsors, the title count and the postseason are as before. `titleList` hangs a banner for both; a title from before names were kept is yours and shows `game.driverName`.
- **The banner.** Under the team's band the driver's name is painted on the black, on two lines when one line would shrink it below 46px, with a short metal rule under it; everything below moves down 120px. A banner is now `BANNER_TALL` (2.25) times as tall as wide, and `RAFTERS` widths were made larger. Preview 41: the user found them far too big, so every banner is about 40% smaller each way, smaller than before Preview 40 (widths Grassroots .52, Challenger .6, Premier .62; `thin` .28, .3, .23).
- **The Garage** (`panels.js`, `garage-test.css`). The list-then-car pages are one page: a row of bay cards (`bayStrip`: number plate, name, driver, condition), then the picked car's Overview, Upgrades and Paint Booth tabs. `shop.tab.garage` is `cars` for Overview. Picking a card keeps the tab you are on and moves the camera to that bay; in the paint booth the car on the stand is swapped (`stand` in `main.js` calls `scene.dress()`). The first empty bay is a Buy a Car card that opens the buy page under the row; more empty bays are dashed outlines. Repair is a small pill beside Condition; Repair All, Sell, Retire and Retired Cars are the small links at the bottom; Switch to Car reads Drive This Car; garage pills no longer stretch across the panel. The Bay 1 / Bay 2 mover is gone (cars keep their bays, `keepBays`); `moveBay` is left unused in `actions.js`.
- **Retired Cars** (Preview 66). The car you pick (`oldCar()` in `places.js`) stands in the paint booth, where it can be turned like a car being painted. It is the scene's `guest` (`showGuest`): it has no bay, may come from another series than the cars in the shop and then has an engine of its own, and is let go as you leave (`dropGuest`). `stand()` fetches its body's file first. A car keeps its `maker` and `hoodSponsorId` as it retires (`keepLook` in `career.js`); one retired before Preview 66 goes by the team's maker now, and by the sponsor only if it retired this year (`oldCarLook`).

## The tutorial

A new career offers the tutorial in a box: Start Tutorial or Skip Tutorial. Closing the box skips it. A card in the corner then visits each place in the top bar, then Settings and Save, and offers a short practice race: Grassroots, 12 cars, 3,500 meters, with the race's own driving tips. It does not count for the career. Back, Next and End Tutorial move through it. The choice is kept in the save as `game.tutorial.status`, the same field the real game uses, so it is offered once. A tour left halfway starts again from the top when the career is opened. Sample careers never get it. The steps are `GUIDE` in `js/preview/career.js`.

Since Preview 28 loading another career puts the card away without touching that career, and the loaded career picks up its own tutorial if it has one to finish.

## Hiring

A driver or staff member you cannot sign yet has a gray Hire button with a lock. The reason is read out to screen readers and shown on hover. A reputation a driver needs is written on their card.

## Saves

The page swaps browser storage before any game code loads. Since Preview 49 the preview's `localStorage` is the browser's own, under `sce_preview_localStorage_` names, so careers, the Hall of Fame, graphics and Quick Race choices stay after the tab, the browser or the computer is closed. Before, they were kept in the tab. `look.js` moves careers out of a tab still open from an older build, each into a free slot. The swap is written in both pages and must stay there: a separate file that failed to load would leave the real saves open. Real saves are never read or written. The plain `garage-test.html` still keeps nothing. Careers now outlive a build, so a change to what a save holds has to cope with older preview saves.

They belong to one browser on one computer and one address. Clearing the browser's site data, a guest or private window, or a school that wipes Chromebooks at sign-out removes them; Export Career makes a file to keep. Sample careers, and the Chase and Elimination previews, are saved only once you pick a slot with Save. A full career is about 40 KB, and the browser gives the site about 5 MB.

Since Preview 28 a save that did not go through puts "Could not save" on the page and the dot on the Save button (`saveGame` in `career.js`). Before, the game reported it as saved.

## Files

| File | Job |
| --- | --- |
| `preview.html`, `preview.css` | The page and its looks, on top of `garage-test.css` |
| `js/preview/playoffs.js` | The Premier playoffs: The Chase, Elimination Style, the Regular Season trophy |
| `js/preview/offseason.js` | The offseason week: extensions, new sponsors, negotiating, Begin Season |
| `js/preview/postseason.js` | The Premier Cup postseason: Season Review, Awards Night, the Champion's Check, Champions Edition |
| `js/preview/look.js` | UI size and fonts that always arrive; first in both pages' `<head>` |
| `js/preview/menu.js` | Main menu, moving between screens, keyboard, career list |
| `js/preview/setup.js` | Race and car pages, the 3D stage, starting a race, results |
| `js/preview/lobby.js` | Party, loaded when you open it |
| `js/preview/win.js` | Victory Lane, loaded when you win a race |
| `js/preview/door.js` | Keeps a Party lobby easy to find while it is open |
| `404.html` | Sends a wrong address to the page it meant (whole site) |
| `js/preview/rough.js` | Harder racing on All-Out, and wrecks the field starts on Reactive |
| `js/preview/race.js` | Running a real race inside the page |
| `js/preview/track.js`, `preview-race.css` | The race's light, sky, track lights, reflections, car size, start lights and race screen |
| `js/preview/career.js` | What the race shop does differently inside the preview |
| `preview-career.css` | The cards after a career race and the newspaper page, loaded by `career.js`; Newsreader (`assets/fonts/newsreader-*.woff2`) is used only here |
| `js/preview/tunnel.js`, `assets/shop/tunnel.js` | The room: its code, and its baked model from `tools/build_shop.py` |
| `js/preview/cars.js`, `assets/preview/cars/` | The preview's own cars, from `tools/build_preview_cars.py` |
| `assets/preview/` | Menu, series and track pictures |

Without `?preview`, `garage-test.html` works as it did before, with the game's own cars, and its race still stops at "The race would start here."

## Making the pictures again

`tools/preview-art/dump.cjs` saves the game's own tracks and stands and the preview's cars, and `render.py` turns them into the track, series, Quick Race and Split Screen pictures in Blender. `capture.cjs` takes the Career and Party menu pictures from the pages themselves, with the static server running. Since Preview 10 `render.py` puts the light towers and grandstand lamps where the race has them (`floodlights`, using the same `POLES` and stand sizes as `track.js`) and the asphalt is matte.

## Cost

A Premier race at Night with 40 cars ran at the screen's full 144 frames a second on Low, Medium and High at 1366 by 768. On a slower run measured the same way for both, Preview 7 ran 31 frames a second and Preview 8 30, so the new light costs about the same. With the Preview 9 towers, grandstand lights and finish, the same Night race still ran at 144 frames a second on Low, Medium and High.


One room and eight Premier cars, seen as in the Party picture, take 64 draw calls and 116,920 triangles (the VERSION 184 cars: 118,315). A preview car file is 467 to 482 KB, against 759 to 842 KB for a game car with the shared car files it needs. Nothing is drawn while nothing moves. If 3D cannot run, the menus use pictures instead.

## The offseason week (Preview 72)

The user asked for a week of offseason between seasons: Begin Offseason does what it always did, then you are in a week that says Offseason with a Begin Season button, where sponsors extend, contracts are negotiated with a Chance of Acceptance bar, and the car signings are done. All of it is `js/preview/offseason.js`, loaded before `career.js`, with its looks at the end of `preview-career.css`.

- **The week.** `endSeason` turns the year over as before and leaves `game.offseason = {year}`. While it is there and no race has been run (`inOffseason`), the Dashboard is `offseasonPanel` and there is no way into a race. `ACTIONS.beginSeason` takes it away; it asks first if an extension or the manufacturers are still waiting. It is saved like everything else, so a page can be closed in the middle. Saves from before have no week until their next season ends. The real game ignores all of it.
- **Extensions** (`callSponsors`, `extension`). The game drops every deal that ends and every open offer. Here each ended deal comes back as an offer with `renews: {pay, endYear}`. It opens near what they paid you, moved toward `sponsorWorth`: the company's usual figure times your staff's bonus times .9 to 1.25 for your reputation and finish. That anchor is why talked-up pay does not climb for ever (twenty seasons of it stays under twice the usual figure). They leave when the season begins.
- **New sponsors.** Companies you had earned a call from last season, read before the year turns, fill the spots that are open: one call for each, and always one more to weigh against a title sponsor who wants to extend. They wait three races like any offer. A new series still ends every deal and brings its own three.
- **Negotiating** (`openTalks`, `dealChance`, `putTerms`). Any offer in the week, not during the season. You set the pay for each race and 1 to 5 seasons; the bonus follows the pay. Their own terms are 100%. Past those the chance falls slowly and then fast: about half at 30% more for a good team, 25% for one in the middle and 15% for a weak one, with more room for a Commercial Director, and each extra season counts like 5% more pay. Every no takes a fifth off the room you have. The third no and they walk away; until then their own offer stands. The answer is rolled with the sponsors' own random numbers (`sponsorRandom`) and saved before the needle moves, so closing the page does not undo a no.
- **The bar.** The needle sweeps it and stops where the roll fell: in the lit part is a yes. With reduced motion it is just there. A yes signs through the game's own `acceptSponsorOffer`, which still asks which deal it replaces when the tier is full.
- **Offseason Preview** on the menu: `garage-test.html?preview&sample=premier&offseason`, the Premier sample at the end of its season with every deal but one ending (`lastDeals` in `career.js`).

`test/offseason-preview72.test.js` runs the rules without the page.

## High and Max on a Chromebook (Preview 73)

The goal: 30 frames a second on High and Max on a Chromebook. Two parts: less work for the same picture, on every computer, and easing on a computer that still cannot hold 30.

**Less work, same picture**
- **Cars** (`field.js`). High and Max draw the other cars all together as Low and Medium do, with shiny paint, glass and metal (the `stuff` of each point, and `carShine` in `track.js`). The levels change much nearer than on Low (`SIZES`). Shadows come from the light copies of the cars. Each place is measured from the camera, because far down the track a number counted from the start is a few millimeters off.
- **Track and stands** leave out what a race camera can never see (`seen.js`), now on High and Max too. The mirror draws the full stands for 300 m and plain ones after that.
- **Nearest first** (`FIRST` in `field.js`), so less is colored in only to be drawn over.
- **Fewer shader changes.** High's mirror uses the same picture format as the view ahead, and smoke, fire, sparks and trails bring their own back side, so three.js no longer looks every shader up twice a picture.
- A car's wheels are not in the scene on High and Max, so nothing may read their `matrixWorld`. Use `wheel.position` and the car's own matrix, as the tire smoke in `effects.js` does.

**Easing** (`paceRich` in `speed.js`). Under 30 frames a second for three seconds, a race is eased: one drawn pixel for each of the screen's, shadows of 2048 in place of 4096, a mirror as sharp as that, and the full stands reach as far as High's. If it is still under 30, the pixels go down step by step, to half across at the least, and come back when there is room. Under three quarters the mirror is redrawn every other picture. If fewer pixels do not help, they are given back. A Chromebook starts eased. What a computer needed is kept for a day in `sce_preview_pace`. A computer that holds 30 is never eased.

**Reading the number.** `/preview?fps` shows frames a second in the browser tab's name during a race. Nothing on the page changes.

Premier, 40 cars, 1366x768, measured on the development computer:

| | Preview 72 | Preview 73 |
| --- | --- | --- |
| Processor slowed six times, Max, frames a second | 23 | 50 |
| Processor slowed six times, High, frames a second | 23 | 80 |
| No graphics chip (WARP), Max, frames a second | 4 | 24 to 29 |
| No graphics chip (WARP), High, frames a second | 10 | 25 to 30 |
| Graphics work for one frame, Max, not eased | 4.5 ms | 2.6 ms |
| Graphics work for one frame, Max, eased | | 0.9 ms |
| Draws in one frame, High | 640 | 120 |

Not proven: no Chromebook was here to measure. The same seeded races were drawn by both builds. On a strong computer 0 to 0.1% of the dots are clearly different on Max and up to 0.4% on High, whose mirror now has the same haze as the view ahead. Low and Medium are the same dot for dot.

## Less code, less drawn (Preview 71)

A look through every file for code that does nothing, code written more than once, and work the computer does not need to do. Nothing you see or drive changed: the same seeded races came out the same car for car in Preview 70 and 71.

- **Scenery** (`sceneryRun` in `field.js`). Each run of the track, stands, lamps and light poles draws only the places the camera can see: nothing behind it, nothing past where it stops, and none of the places where every dot of a fading stand is left out. It works out the nearest and furthest corner of a place, so it is exact. `standRun` lays a piece of the stands on both sides.
- **Driving** (`_chooseAILine` in `drivers.js`). One look through the field in place of three. The choices are the same.
- **The full-screen scenes.** What `reveal.js`, `crown.js`, `clinch.js` and `win.js` share is at the top of `reveal.js` (`openScene`, `fitScene`, `runScene`, `showNext`, `closeScene`, `cubeOf`, `reflectionsOf`, `upsideDown`, `trophyOf`), which is always asked for before the others. A new scene should use them.
- **Shared by the pages.** `fetchLater` (`js/garage-test/settings.js`) downloads scripts for later, each once. `carScene` and `sampleSeason` (`career.js`), `reachTrack` (`setup.js`), `saveSlot` (`menu.js`) and `answered` (`raceday.js`).
- **Taken out.** The one-piece cars of `speed.js`, which `field.js` replaced in Preview 30, and a garage action with no button.

Low, Premier, 40 cars, processor slowed six times, middle of four runs: 260,000 to 209,000 triangles and about 9.4 to 8.9 ms a frame. Medium: 271,000 to 231,000 and 9.7 to 9.4 ms. A Quick Race with a win downloads 2.5 MB in place of 3.0. How long pages take to open did not change.

## Speed on school computers (Preview 30)

The user reported a black screen when opening Sample Careers or the Premier Intro on school Chromebooks and PCs, and a Chromebook that crashed in a Split Screen race. Neither could be repeated here, so the causes below are measured problems, not proven ones.

**Memory.** Number and logo pictures are shared between races, and each one kept every finished race in memory. `destroy` in `speed.js` now lets them go and gives the graphics memory back at once. Eight Split Screen races in a row: about 1,020 MB and climbing before, about 365 MB and level after.

**Races on Low.**
- `field.js` draws all the other cars together: the full car up close, then copies of about 2,600, 900 and 320 triangles, picked for each camera by how big the car is in its picture. Your car and Player 2's stay whole.
- `tools/build_light_race.py` (Blender) makes those copies (`assets/preview/cars/<series>-far.js`) and `assets/preview/race/seen.js`, the list of triangles a race camera can see. Run it again if a car, stand or track model changes. Medium uses the list too.
- Detailed stands reach one stand ahead, the people four; mirrors show plain stands with the people.
- In Split Screen each player has a mirror picture of their own, and they take turns.
- `drivers.js` has the draft, the lane check and the choice of line with far cars passed over first. It was checked against the game's own code on the same races: 1.1 million choices, 7.7 million lane checks and 37,000 draft steps, all equal. If those rules change in `js/race3d/`, change them here too. Since Preview 70 the lane check is not equal on All-Out, where it wants 5.6 m instead of 9.

**Careers.** Pictures unpack off the main thread, heavy steps have pauses between them, and floor mirrors are only made on High. `garage-test.html` shows Loading, then Still Loading with Try Again and Main Menu after 15 seconds, or Could Not Load.

Measured here with the processor slowed six times, Low graphics, 40 cars:

| | Preview 29 | Preview 30 |
| --- | --- | --- |
| Split Screen, frames a second | 25 | 73 |
| Split Screen, work for one frame | 37 ms | 9 ms |
| Split Screen, triangles in one frame | 2.1 million | 0.45 million |
| Quick Race, frames a second | 53 | 78 |
| Quick Race, work for one frame | 13.5 ms | 6.3 ms |
| Longest freeze opening a Premier career | 3.2 s | 0.6 s |
| Party of four, host, frames a second | 32 | 60 |
| Party of four, guest, frames a second | 56 | 74 |
