# LAN probe (network feasibility test)

`lan-test.html` is a standalone diagnostic page that is not linked from the game. It checks whether devices on a given Wi-Fi network can open direct WebRTC connections to each other, the foundation for LAN Quick Race. It is served with the site at `/lan-test.html`. LAN racing itself shipped in VERSION 181 and is described in [lan-mode.md](lan-mode.md).

## How it connects

- `js/net/transport.js` (`window.SCENet`) wraps two transports behind one interface:
  - `nostr`, `torrent`, `mqtt`: Trystero WebRTC. Public relays (Nostr relays, WebTorrent trackers and public MQTT brokers) carry only the encrypted connection handshake. All game data then flows device to device. The room code doubles as the handshake password.
  - `loopback`: BroadcastChannel between tabs on one device, for tests. It uses no network.
- **Flow:** one device chooses Create Test Room → Start and gets a random 5-character code (from `SCENet.makeCode`, with no 0/O/1/I/L). Other devices choose Join Test Code and type it.
- **One device, three connections:** each device joins all three strategies at once, so one run shows which matchmaking networks a school filter allows. Devices exchange a `hello` with a random device ID and a platform label (Chromebook, Windows PC and so on). The page merges a device's connections across the three networks into one row, using the first available network in nostr, torrent, mqtt order.
- **Who sees what:** the host measures each guest and broadcasts the list (`roster`) every 2 s. Guests show the host as they measure it, plus that list, so every device sees the same room.
- **Connection column:** reads the selected ICE candidate pair.
  - Wi-Fi direct (`direct-lan`): host to host across the Wi-Fi.
  - Direct (`direct-nat`): still direct, but at least one side used an address learned through STUN.
  - Relay: would need a TURN server, and none is configured.
- **Race traffic test (host only):** sends each guest 200 packets of 1,600 bytes at 20 Hz, roughly a 40-car snapshot stream. Every 10th packet is echoed to measure round trip under load. Results appear in each guest's row on every device.
- **Room cap:** 12 devices including the host. The host turns away a 13th device with a `full` message, and that device shows "This room is full". `?cap=N` (2 to 12) lowers the cap for testing only.
- **This device self-check (runs on page load):**
  - Flags when the page is framed or served from an unexpected host, such as a proxy browser.
  - Confirms `RTCPeerConnection` exists.
  - Runs an in-page data-channel loopback, which proves WebRTC works on the device.
  - Gathers ICE candidates using Google and Cloudflare STUN, and counts host (including mDNS), srflx and relay candidates.
- **Verdict order:**
  1. Connected.
  2. Device can't do WebRTC at all.
  3. `peer-connect-failed` seen: found a device but the direct connection was blocked.
  4. No relay ever opened: filter blocks matchmaking.
  5. Relays opened then dropped: something is cutting them off.
  6. Waiting or timeout.
  The relay line shows both the current count and the most open at once.
- **Same-device testing:** `lan-test.html?loopback` uses the BroadcastChannel transport instead of the network.

## Reading results

| Verdict | Meaning | Next step |
| --- | --- | --- |
| Connected directly | Wi-Fi allows device-to-device traffic | Build host-authoritative LAN Quick Race |
| Relays reachable, no device after 45 s (with the other device running) | Client isolation or mDNS blocking | Choose a relay option or ask school IT |
| No relays reachable | Web filter blocks matchmaking | Add a copy-paste/QR handshake fallback |

## Rebuilding the vendored bundle

`js/vendor/trystero.js` is Trystero 0.27.0 bundled as an IIFE global `Trystero` with `nostr`, `torrent` and `mqtt` namespaces. It is about 570 KB, of which mqtt.js accounts for roughly 330 KB. To rebuild, run this in an empty scratch folder:

```
npm init -y
npm install --ignore-scripts @trystero-p2p/nostr@0.27.0 @trystero-p2p/torrent@0.27.0 @trystero-p2p/mqtt@0.27.0 esbuild
```

Then create `entry.mjs`:

```js
import * as nostr from '@trystero-p2p/nostr';
import * as torrent from '@trystero-p2p/torrent';
import * as mqtt from '@trystero-p2p/mqtt';
export { nostr, torrent, mqtt };
```

Then bundle it:

```
npx esbuild entry.mjs --bundle --format=iife --global-name=Trystero --platform=browser --target=chrome100 --minify --legal-comments=inline --define:process.env.NODE_ENV='"production"' --define:global=globalThis --outfile=trystero.js
```

Finally, prepend the MIT license header kept at the top of the current file.

## Local verification (2026-12-06)

- Two tabs over the internet relays, code TESTQ:
  - All three strategies connected within 2 s. Relays open: nostr 4 of 5, torrent 3 of 3, mqtt 4 of 4.
  - Routes: torrent and mqtt `direct-lan` (host/host, UDP); nostr `direct-nat` (host/prflx).
  - Race test: 200 of 200 packets, 313 KB, jitter 6.8 ms, median round trip 1 ms.
- Loopback, two tabs: 200 of 200 packets.
- This was one desktop on a home network. School Wi-Fi is untested until run on the real devices.

- 2026-12-06 rework (host/join): one host and two guest tabs on real relays. Both guests showed on the host as connected (Wi-Fi direct and Direct, 1-2 ms), and every device showed the same three-device list. The host-only race test gave both guests 200 of 200 packets with a 1 ms round trip. Guests have no race button. A guest leaving drops from the host list within 6 s. A 2-character code is rejected.
- 2026-12-06 room cap: with `?cap=2`, the first guest joined (2 of 2) and the second was turned away with the full-room message. Without the parameter, the host shows "Devices: 1 of 12".
- 2026-12-07 diagnostics: a direct load showed all four self-check lines green (host 2, srflx 2, mDNS 2). An iframe load showed the framed warning. A copy with `RTCPeerConnection` removed showed "turned off" and the can't-connect verdict. Normal host and guest still connected, with a peak relay count of 12. The `peer-connect-failed` verdict can't be triggered on this network and is untested.
