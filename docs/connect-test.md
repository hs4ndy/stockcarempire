# Connection test

`connect-test.html` finds out why two devices can't join each other in Party, and whether they can connect with no server. It is served at `/connect-test.html` and is not linked from the game or the preview. `lan-test.html` ([lan-probe.md](lan-probe.md)) is the older test for rooms of up to 12 devices.

**Rule from the user (2026-12-15):** no relay and no extra servers.

## The tests

One device presses Start and the other types its code. Both devices run each test.

| Test | What it does | Uses |
| --- | --- | --- |
| This device | Connects to itself, lists its routes, reads permissions, opens matchmaking on an empty room for 10 seconds | STUN and matchmaking |
| 1. Normal connection | Connects the way Party does | STUN and matchmaking |
| 2. Real address | Asks for the microphone, stops it at once, then connects again in a new room (the code plus `MC`) | STUN and matchmaking |
| 3. No server | Swaps one code each way by QR or copy and paste (`js/net/direct-link.js`) | Nothing outside the two devices |

A test that connects sends 10 seconds of race traffic: 200 packets of 1,600 bytes.

## Why the microphone

Chrome replaces a device's local address with a random `.local` name, which the other device has to look up with multicast DNS. Many managed networks don't carry that. Once a site has microphone or camera permission, Chrome gives the real address instead. Only one of the two devices has to show its real address. Scanning a QR code has the same effect, because the camera permission counts too.

Tested on 2026-12-15 with two copies of Chrome 159 on one PC, with `.local` lookups and STUN blocked: test 1 failed and test 2 connected after one side allowed the microphone. That shows the fix works for this cause. It doesn't show that this is the cause at school.

## Reading a report

| Report says | Meaning |
| --- | --- |
| `Introduced: true`, `Their routes: none could be used` | Matchmaking works, hidden addresses don't |
| `Introduced: false`, matchmaking never opened | The web filter blocks matchmaking |
| `Their routes: host udp 10.x...`, `answered 0, heard 0` | Real addresses were tried and the network or a firewall dropped them |
| `Connects to itself: false`, after microphone `true` | This device can't look up hidden addresses |
| `Connects to itself: false`, after microphone `false` | The device's own settings block direct connections |

The report leaves out internet addresses. Nothing is sent anywhere; the user copies it.

## `js/net/direct-link.js`

`SCEDirect.create()` has the same shape as a `js/net/transport.js` transport with one peer, plus `offer()`, `accept(code)` and `finish(code)`. A code is about 170 characters: `SCE1|O or A|ufrag|pwd|fingerprint|routes`. Codes come from a camera or a paste box, so every field is checked before it is used.

## Vendored libraries

- `js/vendor/qrcode-generator.js`: qrcode-generator 1.4.4, MIT, unchanged.
- `js/vendor/jsqr.js`: jsQR 1.4.0, Apache 2.0 (`jsqr.LICENSE.txt`), unchanged. Loaded only when the camera starts and Chrome has no QR reader of its own.
