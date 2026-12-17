// Keeps a Party lobby easy to find for as long as it is open.
// A lobby meets new players through free public matchmaking servers (js/net/transport.js). After a long time, a nap or a
// Wi-Fi change those connections can go quiet without closing, and a server can turn a device away for good. The lobby
// still looked open, but nobody new could reach it. The host now checks them, and opens them again before that matters.
// The connections between players are separate and are never touched here.
const partyDoor = (() => {
  const gameTransport = SCENet.createTransport, doors = new Set();
  const CHECK = 15000, QUIET = 150000, FRESH = 300000, LATELY = 45000;
  const pause = ms => new Promise(done => setTimeout(done, ms));

  // One matchmaking network, which can be left and joined again while nobody is connected through it.
  SCENet.createTransport = (kind, code, options) => {
    if (kind === 'loopback') return gameTransport(kind, code, options);
    const handlers = [];
    let inner, open = true, turning = false;
    const start = () => {
      const mine = inner = gameTransport(kind, code, options);
      for (const [event, fn] of handlers) mine.on(event, payload => { if (inner === mine) fn(payload); });
    };
    start();
    const door = {
      kind, code,
      get selfId() { return inner.selfId; },
      on(event, fn) { handlers.push([event, fn]); const mine = inner; return mine.on(event, payload => { if (inner === mine) fn(payload); }); },
      join: () => inner.join().then(() => door),
      leave() { open = false; doors.delete(door); inner.leave(); },
      send: (...a) => inner.send(...a), sendBytes: (...a) => inner.sendBytes(...a),
      ping: id => inner.ping(id), route: id => inner.route(id), peers: () => inner.peers(), relays: () => inner.relays(),
      async renew() {
        if (!open || turning || inner.peers().length) return;
        turning = true;
        try {
          inner.leave();
          await pause(1000);
          if (open) { start(); await inner.join(); }
        } catch (error) { console.warn(error); } finally { turning = false; }
      },
    };
    doors.add(door);
    return door;
  };

  const socketsOf = kind => { try { return Object.values(Trystero[kind].getRelaySockets()).filter(Boolean); } catch { return []; } };
  let freshAt = 0;
  // New connections to the matchmaking servers, then a new start on every network nobody is using.
  async function freshen() {
    if (!doors.size || Date.now() - freshAt < LATELY) return;
    freshAt = Date.now();
    heard.clear();
    const list = [...doors];
    try { Trystero.nostr.setRelayConnectivity('offline'); } finally { Trystero.nostr.setRelayConnectivity('auto'); }
    // This one mends itself, but slowly.
    for (const socket of socketsOf('mqtt')) try { socket.close(); } catch {}
    // One at a time, so the lobby can always be found on the others.
    for (const door of list) { await pause(1500); await door.renew(); }
  }

  // Every so often each server is asked something small. If most say nothing back, the connections are dead.
  const heard = new Map(), ASK = JSON.stringify(['REQ', 'sce-check', {ids: ['0'.repeat(64)], limit: 1}]);
  function check() {
    const now = Date.now();
    const current = new Set(), dead = kind => {
      let quiet = 0;
      for (const socket of socketsOf(kind)) if (socket.readyState === 1) quiet += silent(kind, socket) ? 1 : -1;
      return quiet > 0;
    };
    const silent = (kind, socket) => {
      current.add(socket);
      let note = heard.get(socket);
      if (!note) {
        heard.set(socket, note = {at: now, asked: 0});
        const mine = note;
        socket.addEventListener('message', () => { mine.at = Date.now(); mine.asked = 0; });
      }
      const quiet = note.asked ? now - note.asked > CHECK / 2 : now - note.at > QUIET;
      if (kind === 'nostr' && !note.asked) { note.asked = now; try { socket.send(ASK); } catch {} }
      return quiet;
    };
    const any = ['nostr', 'torrent'].map(dead).includes(true);
    for (const socket of heard.keys()) if (!current.has(socket)) heard.delete(socket);
    return any;
  }

  let timer = 0, last = 0, busy = () => false;
  function tick() {
    const now = Date.now(), slept = now - last > CHECK * 4;
    last = now;
    if (check() || slept || (!busy() && now - freshAt > FRESH)) freshen();
  }
  const woke = () => { if (timer && !document.hidden && Date.now() - last > CHECK * 2) tick(); };
  document.addEventListener('visibilitychange', woke);

  return {
    // The host keeps the lobby open to new players from the moment it is made until it is left.
    keep(isBusy) { clearInterval(timer); busy = isBusy; last = freshAt = Date.now(); timer = setInterval(tick, CHECK); },
    stop() { clearInterval(timer); timer = 0; heard.clear(); },
    freshen,
  };
})();
