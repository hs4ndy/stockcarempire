# Local Area Network mode (VERSION 181, lobby updates in 182)

Multiplayer → Local Area Network lets up to 8 drivers race together on the same Wi-Fi. There are no accounts and no game server. The host's browser runs the race. Guests send their keys and draw the host's race.

## Player flow

1. **Splash** (inside the Multiplayer popup): type a username of 1 to 16 characters. It is saved on the device. Then choose **Create a Lobby** or **Join a Code**.
2. **Create a Lobby** opens a settings popup that reuses the Quick Race setup window: series, difficulty, race length, contact crashes and vehicle damage. Crashes and damage need Semi-Pro or harder, the same rule as Quick Race. **Save** opens the lobby. Change Settings in the lobby opens the same popup over the lobby.
3. **Join a Code**: type the host's 5-character code. Status text shows progress, Cancel stops the join, and errors appear next to the field they concern.
4. **Lobby**:
   - The code is shown large at the top, with Copy Code.
   - The driver list has 8 places. Each row shows the number chip in the car's colours, the name, You and Host badges, and the ping.
   - Only your own row has **Customize Car**, which opens Car Studio.
   - The host can **Change Settings** at any time except during a race. Saving new settings clears everyone's ready state.
   - Guests press **Ready Up** (it becomes **Not Ready**). Rows show a Ready badge. The host's **Start Race** unlocks when every guest is ready. **Force Start** asks "Are you sure you want to force start?" and starts without waiting. Ready states clear when a race starts.
   - Each device sets its own graphics.
5. **Race**: the field is the series size. Human drivers replace AI places, and everyone draws a random grid slot. Esc opens a race menu without pausing anyone else.
   - A guest can **Leave Race**; the AI drives their car to the finish.
   - The host can **End Race for Everyone**.
6. **Results**: everyone sees the same full order, with human drivers marked. **Back to Lobby** returns to the lobby.

## Rules enforced by the host

- **Duplicate names:** rejected without regard to case, with the message "Someone in that lobby already uses that username."
- **Lobby full:** a 9th driver is rejected.
- **Game version:** a device running a different version is rejected. The message asks both devices to refresh.
- **Duplicate number on join:** the joiner is given the first free number and told so.
- **Duplicate number in Customize Car:** saving is refused with "Your number is already used by someone in the lobby." Car Studio checks this before sending, and the host checks it again.
- **Number format:** numbers are strings matching `^(?:[1-9][0-9]?|0[1-9])$`, so 7 and 07 are different numbers. Number fields game-wide stop at two digits while typing.
- **Joining mid-race:** a driver who joins during a race waits in the lobby for the next one.

## Code map

| File | Role |
| --- | --- |
| `js/net/transport.js` | Trystero and BroadcastChannel transports. The `namespace` option keeps lobbies apart from the probe page. |
| `js/net/lan-link.js` | One logical link per device across the Nostr, torrent and MQTT strategies, matched by a `link-hi` device-id handshake. Guests `trimTo(host)` after joining. |
| `js/lan.js` | Lobby controller and UI: splash, settings, lobby, results, Car Studio hooks (`lanStudio*`) and race hand-off. |
| `js/race3d/lan.js` | Engine methods: LAN grid build, remote humans via `_withHuman`, binary snapshots, the guest replica, and finish and drop handling. |
| `js/race3d.js` and others | Small guarded `this.lan` branches: no pause, menu text, lights through `_renderStartLights`, finish waits for every human. |

## Protocol (`LAN_PROTOCOL` 1)

**Guest → host:** `hello {v, game, name, car}`, `car {car}`, `lobby-ready {r}` (lobby ready toggle), `ready {raceId}` (race loaded), `in {k}` (input bits a=1, d=2, s=4), `race-leave`, `bye`.

**Host → guest:**
- Lobby: `welcome {car, settings, lobby}`, `reject {reason: full|name|name-invalid|version}`, `lobby {players (with ready), settings, racing, racers}`, `car-result {ok, error, car}`, `closed`.
- Race: `race-start {raceId, field, settings}`, `lights {raceId, s}`, `race-results {raceId, results, settings}`, `race-abort {raceId}`.

Each `field` entry is `{e, n, num, c, a, h, pw, s}`: entrant id, name, number, colour, appearance, human device id (null for AI), power and grid slot. Every device builds the same grid from it.

**Snapshots** are binary, sent by the host at 30 Hz.
- Header, 8 bytes: `0x53`, version 1, flags (pace, racing, done), car count, then f32 host time.
- Each car, 24 bytes:

  | Field | Encoding |
  | --- | --- |
  | x, z | f32 |
  | speed | u16, ×100 |
  | yaw, roll, pitch | i16, ×10000 |
  | lateral velocity | i16, ×500 |
  | draft | u8, ×5 |
  | push | u8, ×250 |
  | health | u8, ×2 |
  | flags | u8: finished, dnf, spinning, wall, blowout, human |
  | finish rank | u8 |
  | pad | u8 |

Guests draw the race 100 ms behind an estimated host clock. They interpolate between snapshots and guess at most 150 ms ahead when snapshots are late. Sparks and camera shake are created on the guest from the flags.

**Start:** the host waits for every guest's `ready`, for at most 30 s, before starting the six-light countdown. A device that loads late sees the green flag when its first racing snapshot arrives.

**Finish:** the race ends when every human driver has finished or left. Finished cars coast on at about 80% speed.

## Testing

- **Two tabs on one device:** add `?lan=loopback` to the URL in both. The BroadcastChannel transport needs no network.
- **Host and guest on one screen:** a page with two same-origin iframes keeps both drawing. A background tab pauses `requestAnimationFrame`, and with it the host's race.
- **Engine fingerprint:** `test/fixtures/race3d-baseline.json` records the VERSION 181 engine. The approval note lists the LAN hooks.

### Verification (2026-12-08, loopback, Chrome)

**Splash**
- An empty username shows the inline error.
- "HARRISON" was rejected against the host "Harrison".

**Joining**
- The guest's #1 was reassigned to #2 with a notice.

**Customize Car**
- Typing 342 stopped at 34.
- #1 was refused with the lobby message. #01 was saved beside the host's #1.

**Lobby**
- Settings edits reached the guest immediately.
- The cap test with simulated hellos: 8 of 8. The 9th and 10th were rejected as full, and an older version was rejected as version.

**Racing**
- Both screens started the race with matching lights. Guest steering moved the guest's car on the host. The race menu opened without pausing.
- Both finished. Results matched: host 8th, guest 26th.
- A guest who left mid-race was taken over by the AI. Results showed "Left race, AI finished".
- A second race started cleanly. The host ending it returned the guest to the lobby with a notice.
- The host closing the lobby showed the guest "Lobby Closed".

**Regression**
- Solo Quick Race kept #07 and capped 342 at 34. It started, raced and paused normally.

**Untested:** multiple real devices on school Wi-Fi are still to be tried.
