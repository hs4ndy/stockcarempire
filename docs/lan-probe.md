# LAN probe (network feasibility test)

`lan-test.html` is a standalone diagnostic page that is not linked from the game. It checks whether devices on a given Wi-Fi network can open direct WebRTC connections to each other, the foundation for LAN Quick Race. It is served with the site at `/lan-test.html`.

## How it connects

- `js/net/transport.js` (`window.SCENet`) wraps two transports behind one interface:
  - `nostr`, `torrent`, `mqtt`: Trystero WebRTC. Public relays (Nostr relays, WebTorrent trackers and public MQTT brokers) carry only the encrypted connection handshake. All game data then flows device to device. The room code doubles as the handshake password.
  - `loopback`: BroadcastChannel between tabs on one device, for tests. It uses no network.
- The probe joins all three strategies at once, so one run shows which matchmaking networks a school filter allows.
- The route column reads the selected ICE candidate pair:
  - `direct-lan` means host to host across the Wi-Fi.
  - `direct-nat` is still direct, but at least one side used an address learned through STUN.
  - `relay` would need a TURN server, and none is configured.
- The race traffic test sends 200 packets of 1,600 bytes at 20 Hz. That matches roughly a 40-car snapshot stream. Every 10th packet is echoed to measure round trip under load.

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
