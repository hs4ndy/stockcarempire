// Stock Car Empire network transport.
// One small interface over two implementations:
//   - 'nostr' | 'torrent' | 'mqtt': WebRTC peer-to-peer via the vendored Trystero bundle
//     (public relays carry only the connection handshake; race data goes device to device).
//   - 'loopback': BroadcastChannel between tabs on the same device, for tests.
// Transport API:
//   join() -> Promise, leave(), send(type, data, peerId?), sendBytes(bytes, peerId?),
//   on(event, fn) for 'peer-join' {peerId}, 'peer-leave' {peerId},
//   'message' {peerId, type, data}, 'bytes' {peerId, bytes},
//   ping(peerId) -> ms, route(peerId) -> {type, local, remote, protocol, rttMs} | null,
//   relays() -> [{url, state}], peers() -> [peerId], selfId.
(function () {
  'use strict';

  var APP_ID = 'stockcarempire.vercel.app/lan-v1';
  var CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L

  function makeCode(length) {
    var n = length || 5;
    var out = '';
    var buf = new Uint32Array(n);
    crypto.getRandomValues(buf);
    for (var i = 0; i < n; i++) out += CODE_ALPHABET[buf[i] % CODE_ALPHABET.length];
    return out;
  }

  function normalizeCode(code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  }

  function emitter() {
    var handlers = {};
    return {
      on: function (event, fn) {
        (handlers[event] = handlers[event] || []).push(fn);
        return function () {
          handlers[event] = (handlers[event] || []).filter(function (h) { return h !== fn; });
        };
      },
      emit: function (event, payload) {
        (handlers[event] || []).slice().forEach(function (fn) {
          try { fn(payload); } catch (err) { console.error('[net]', event, err); }
        });
      }
    };
  }

  function socketState(ws) {
    if (!ws) return 'missing';
    return ['connecting', 'open', 'closing', 'closed'][ws.readyState] || 'unknown';
  }

  // Reads the selected ICE candidate pair from an RTCPeerConnection.
  function describeRoute(pc) {
    if (!pc || typeof pc.getStats !== 'function') return Promise.resolve(null);
    return pc.getStats().then(function (stats) {
      var byId = {};
      var pairId = null;
      stats.forEach(function (s) {
        byId[s.id] = s;
        if (s.type === 'transport' && s.selectedCandidatePairId) pairId = s.selectedCandidatePairId;
      });
      var pair = pairId ? byId[pairId] : null;
      if (!pair) {
        stats.forEach(function (s) {
          if (!pair && s.type === 'candidate-pair' && s.state === 'succeeded' && (s.nominated || s.selected)) pair = s;
        });
      }
      if (!pair) return null;
      var local = byId[pair.localCandidateId] || {};
      var remote = byId[pair.remoteCandidateId] || {};
      var types = [local.candidateType, remote.candidateType];
      var type = types.indexOf('relay') >= 0 ? 'relay'
        : (local.candidateType === 'host' && remote.candidateType === 'host') ? 'direct-lan'
        : 'direct-nat';
      return {
        type: type,
        local: local.candidateType || '?',
        remote: remote.candidateType || '?',
        protocol: local.protocol || remote.protocol || '?',
        networkType: local.networkType || '',
        rttMs: typeof pair.currentRoundTripTime === 'number' ? Math.round(pair.currentRoundTripTime * 1000) : null
      };
    }).catch(function () { return null; });
  }

  function createTrysteroTransport(strategy, code, options) {
    var lib = window.Trystero && window.Trystero[strategy];
    if (!lib) throw new Error('Trystero strategy not loaded: ' + strategy);
    var ev = emitter();
    var room = null;
    var msgAction = null;
    var binAction = null;
    var peerIds = {};
    var opts = options || {};

    var api = {
      kind: strategy,
      code: code,
      selfId: null,
      on: ev.on,
      join: function () {
        var config = { appId: APP_ID, password: 'sce-' + code };
        if (opts.maxUsers) config.maxUsers = opts.maxUsers;
        room = lib.joinRoom(config, (opts.namespace || 'room') + '-' + code);
        msgAction = room.makeAction('msg');
        binAction = room.makeAction('bin');
        room.onPeerJoin(function (ctx) {
          peerIds[ctx.peerId] = true;
          ev.emit('peer-join', { peerId: ctx.peerId });
        });
        room.onPeerLeave(function (ctx) {
          delete peerIds[ctx.peerId];
          ev.emit('peer-leave', { peerId: ctx.peerId });
        });
        room.onError(function (err) {
          ev.emit('error', { message: (err && (err.code || err.message)) || String(err) });
        });
        msgAction.onMessage(function (data, ctx) {
          if (!data || typeof data !== 'object') return;
          ev.emit('message', { peerId: ctx.peerId, type: data.t, data: data.d });
        });
        binAction.onMessage(function (data, ctx) {
          var bytes = data instanceof Uint8Array ? data
            : data instanceof ArrayBuffer ? new Uint8Array(data)
            : (data && data.buffer) ? new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength)
            : null;
          if (bytes) ev.emit('bytes', { peerId: ctx.peerId, bytes: bytes });
        });
        return room.getSelf().then(function (self) {
          api.selfId = self.peerId;
          return api;
        }, function () { return api; });
      },
      leave: function () {
        if (room) { try { room.leave(); } catch (e) { /* already gone */ } }
        room = null;
        peerIds = {};
      },
      send: function (type, data, peerId) {
        if (!msgAction) return Promise.resolve();
        return msgAction.send({ t: type, d: data }, peerId ? { target: peerId } : undefined).catch(function () {});
      },
      sendBytes: function (bytes, peerId) {
        if (!binAction) return Promise.resolve();
        return binAction.send(bytes, peerId ? { target: peerId } : undefined).catch(function () {});
      },
      ping: function (peerId) {
        return room ? room.ping(peerId) : Promise.reject(new Error('not joined'));
      },
      route: function (peerId) {
        var info = room && room.getPeers()[peerId];
        return describeRoute(info && info.connection);
      },
      peers: function () { return Object.keys(peerIds); },
      relays: function () {
        var sockets = typeof lib.getRelaySockets === 'function' ? lib.getRelaySockets() : {};
        return Object.keys(sockets).map(function (url) {
          return { url: url, state: socketState(sockets[url]) };
        });
      }
    };
    return api;
  }

  function createLoopbackTransport(code, options) {
    var namespace = (options && options.namespace) || 'lan';
    var ev = emitter();
    var channel = null;
    var selfId = 'tab-' + makeCode(6).toLowerCase();
    var peerIds = {};
    var pending = {};

    function post(msg) { if (channel) channel.postMessage(msg); }
    function hello(to) { post({ k: 'hello', from: selfId, to: to || null }); }

    var api = {
      kind: 'loopback',
      code: code,
      selfId: selfId,
      on: ev.on,
      join: function () {
        channel = new BroadcastChannel('sce-' + namespace + '-' + code);
        channel.onmessage = function (e) {
          var m = e.data || {};
          if (m.from === selfId || (m.to && m.to !== selfId)) return;
          if (m.k === 'hello') {
            if (!peerIds[m.from]) {
              peerIds[m.from] = true;
              ev.emit('peer-join', { peerId: m.from });
              if (!m.to) hello(m.from);
            }
          } else if (m.k === 'bye') {
            if (peerIds[m.from]) { delete peerIds[m.from]; ev.emit('peer-leave', { peerId: m.from }); }
          } else if (m.k === 'msg') {
            ev.emit('message', { peerId: m.from, type: m.t, data: m.d });
          } else if (m.k === 'bin') {
            ev.emit('bytes', { peerId: m.from, bytes: new Uint8Array(m.b) });
          } else if (m.k === 'ping') {
            post({ k: 'pong', from: selfId, to: m.from, id: m.id });
          } else if (m.k === 'pong' && pending[m.id]) {
            pending[m.id]();
          }
        };
        hello();
        return Promise.resolve(api);
      },
      leave: function () {
        post({ k: 'bye', from: selfId });
        if (channel) channel.close();
        channel = null;
        peerIds = {};
      },
      send: function (type, data, peerId) {
        post({ k: 'msg', from: selfId, to: peerId || null, t: type, d: data });
        return Promise.resolve();
      },
      sendBytes: function (bytes, peerId) {
        post({ k: 'bin', from: selfId, to: peerId || null, b: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
        return Promise.resolve();
      },
      ping: function (peerId) {
        var id = makeCode(8);
        var start = performance.now();
        return new Promise(function (resolve, reject) {
          var timer = setTimeout(function () { delete pending[id]; reject(new Error('timeout')); }, 3000);
          pending[id] = function () { clearTimeout(timer); delete pending[id]; resolve(performance.now() - start); };
          post({ k: 'ping', from: selfId, to: peerId, id: id });
        });
      },
      route: function () { return Promise.resolve({ type: 'same-device', local: 'n/a', remote: 'n/a', protocol: 'n/a', networkType: '', rttMs: null }); },
      peers: function () { return Object.keys(peerIds); },
      relays: function () { return []; }
    };
    return api;
  }

  function createTransport(kind, code, options) {
    var clean = normalizeCode(code);
    if (!clean) throw new Error('Room code required');
    if (kind === 'loopback') return createLoopbackTransport(clean, options);
    return createTrysteroTransport(kind, clean, options);
  }

  window.SCENet = {
    APP_ID: APP_ID,
    STRATEGIES: ['nostr', 'torrent', 'mqtt'],
    makeCode: makeCode,
    normalizeCode: normalizeCode,
    createTransport: createTransport,
    describeRoute: describeRoute
  };
})();
