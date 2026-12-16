// Stock Car Empire direct link: connects two devices with no server of any kind.
// The two devices swap one short code each way (QR or copy and paste). There is no
// matchmaking, no address lookup service (STUN) and no relay (TURN).
//   host:  link.offer() -> code to show;  link.finish(codeFromGuest)
//   guest: link.accept(codeFromHost) -> code to show back
// After that the link has the same shape as a js/net/transport.js transport with one peer:
//   on('peer-join' | 'peer-leave' | 'message' | 'bytes' | 'state'), send, sendBytes, ping, route, leave.
(function () {
  'use strict';

  var PEER = 'direct';
  var TAG = 'SCE1';
  var GATHER_MS = 5000;
  var UUID_LOCAL = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.local$/i;

  function b64url(bytes) {
    return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64url(text) {
    var raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Array.prototype.map.call(raw, function (c) { return c.charCodeAt(0); });
  }

  function parseCandidate(line) {
    var p = String(line || '').replace(/^a=/, '').replace(/^candidate:/, '').trim().split(/\s+/);
    if (p.length < 8) return null;
    return { protocol: p[2].toLowerCase(), address: p[4], port: +p[5], type: p[7], hidden: /\.local$/i.test(p[4]) };
  }

  // Only UDP routes are kept: the TCP ones Chrome lists can only call out, never answer.
  function pack(kind, sdp) {
    var ufrag = /a=ice-ufrag:(\S+)/.exec(sdp), pwd = /a=ice-pwd:(\S+)/.exec(sdp);
    var print = /a=fingerprint:sha-256 (\S+)/i.exec(sdp);
    if (!ufrag || !pwd || !print) throw new Error('This browser gave connection details that could not be read.');
    var routes = (sdp.match(/a=candidate:[^\r\n]+/g) || []).map(parseCandidate).filter(function (c) {
      return c && c.protocol === 'udp' && c.type === 'host';
    }).map(function (c) {
      var m = UUID_LOCAL.exec(c.address);
      return (m ? 'm' + m[1] : c.address) + ',' + c.port;
    });
    if (!routes.length) throw new Error('This device offered no local route.');
    var bytes = print[1].split(':').map(function (h) { return parseInt(h, 16); });
    return [TAG, kind, ufrag[1], pwd[1], b64url(bytes), routes.join(';')].join('|');
  }

  // Codes come from a camera or a paste box, so every field is checked before it is used.
  function unpack(kind, code) {
    var p = String(code || '').trim().split('|');
    if (p[0] !== TAG) throw new Error('That isn\'t a connection code from this test.');
    if (p.length !== 6) throw new Error('The code is incomplete. Copy all of it and try again.');
    if (p[1] !== kind) throw new Error('That\'s this device\'s own side of the code. Use the code from the other device.');
    var print = [];
    try { print = unb64url(p[4]); } catch (e) { /* checked below */ }
    if (!/^[A-Za-z0-9+\/]{4,64}$/.test(p[2]) || !/^[A-Za-z0-9+\/]{22,128}$/.test(p[3]) || print.length !== 32) {
      throw new Error('The code is incomplete. Copy all of it and try again.');
    }
    var routes = p[5].split(';').slice(0, 12).map(function (r) {
      var cut = r.lastIndexOf(',');
      var port = +r.slice(cut + 1);
      var address = r.slice(0, cut);
      if (address.charAt(0) === 'm') address = address.slice(1) + '.local';
      var ok = (UUID_LOCAL.test(address) || /^[0-9a-f.:]{3,45}$/i.test(address)) && port > 0 && port < 65536 && port % 1 === 0;
      return ok ? { address: address, port: port } : null;
    }).filter(Boolean);
    if (!routes.length) throw new Error('The code is incomplete. Copy all of it and try again.');
    return { ufrag: p[2], pwd: p[3], print: print, routes: routes };
  }

  function buildSdp(kind, d) {
    var hex = d.print.map(function (b) { return ('0' + b.toString(16)).slice(-2).toUpperCase(); }).join(':');
    return [
      'v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0',
      'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
      'a=ice-ufrag:' + d.ufrag, 'a=ice-pwd:' + d.pwd, 'a=fingerprint:sha-256 ' + hex,
      'a=setup:' + (kind === 'O' ? 'actpass' : 'active'), 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144'
    ].concat(d.routes.map(function (r, i) {
      return 'a=candidate:' + (i + 1) + ' 1 udp ' + (2122260223 - i * 256) + ' ' + r.address + ' ' + r.port + ' typ host';
    })).join('\r\n') + '\r\n';
  }

  function routeKinds(code) {
    var routes = String(code).split('|')[5] || '';
    return routes.split(';').some(function (r) { return r && r.charAt(0) !== 'm'; }) ? 'real' : 'hidden';
  }

  function create() {
    var handlers = {};
    var pc = new RTCPeerConnection({ iceServers: [] });
    var channel = null, joined = false, closed = false;
    var pings = {}, pingId = 0;

    function emit(event, payload) {
      (handlers[event] || []).slice().forEach(function (fn) { fn(payload); });
    }
    function drop() {
      if (!joined) return;
      joined = false;
      emit('peer-leave', { peerId: PEER });
    }
    function sendJson(message) {
      if (channel && channel.readyState === 'open') channel.send(JSON.stringify(message));
    }
    function wire(ch) {
      channel = ch;
      ch.binaryType = 'arraybuffer';
      ch.onopen = function () { joined = true; emit('peer-join', { peerId: PEER }); };
      ch.onclose = drop;
      ch.onmessage = function (e) {
        if (typeof e.data !== 'string') return emit('bytes', { peerId: PEER, bytes: new Uint8Array(e.data) });
        var m;
        try { m = JSON.parse(e.data); } catch (err) { return; }
        if (!m || typeof m !== 'object') return;
        if (m.t === '_ping') return sendJson({ t: '_pong', d: m.d });
        if (m.t === '_pong') { if (pings[m.d]) pings[m.d](); return; }
        emit('message', { peerId: PEER, type: m.t, data: m.d });
      };
    }
    pc.ondatachannel = function (e) { wire(e.channel); };
    pc.onconnectionstatechange = function () { emit('state', { state: pc.connectionState }); };

    // The whole code has to be ready before it is shown, so wait for every route first.
    function gathered() {
      return new Promise(function (resolve) {
        var timer = setTimeout(done, GATHER_MS);
        function done() { clearTimeout(timer); resolve(pc.localDescription.sdp); }
        if (pc.iceGatheringState === 'complete') return done();
        pc.addEventListener('icegatheringstatechange', function () { if (pc.iceGatheringState === 'complete') done(); });
      });
    }

    return {
      kind: 'direct',
      pc: pc,
      on: function (event, fn) { (handlers[event] = handlers[event] || []).push(fn); },
      offer: function () {
        wire(pc.createDataChannel('sce'));
        return pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).then(gathered)
          .then(function (sdp) { return pack('O', sdp); });
      },
      accept: function (code) {
        return Promise.resolve().then(function () {
          return pc.setRemoteDescription({ type: 'offer', sdp: buildSdp('O', unpack('O', code)) });
        }).then(function () { return pc.createAnswer(); }).then(function (a) { return pc.setLocalDescription(a); })
          .then(gathered).then(function (sdp) { return pack('A', sdp); });
      },
      finish: function (code) {
        return Promise.resolve().then(function () {
          return pc.setRemoteDescription({ type: 'answer', sdp: buildSdp('A', unpack('A', code)) });
        });
      },
      send: function (type, data) { sendJson({ t: type, d: data }); return Promise.resolve(); },
      sendBytes: function (bytes) {
        if (channel && channel.readyState === 'open') channel.send(bytes);
        return Promise.resolve();
      },
      ping: function () {
        var id = ++pingId, start = performance.now();
        return new Promise(function (resolve, reject) {
          var timer = setTimeout(function () { delete pings[id]; reject(new Error('timeout')); }, 3000);
          pings[id] = function () { clearTimeout(timer); delete pings[id]; resolve(performance.now() - start); };
          sendJson({ t: '_ping', d: id });
        });
      },
      route: function () { return window.SCENet ? window.SCENet.describeRoute(pc) : Promise.resolve(null); },
      peers: function () { return joined ? [PEER] : []; },
      relays: function () { return []; },
      leave: function () {
        if (closed) return;
        closed = true;
        drop();
        pc.close();
      }
    };
  }

  window.SCEDirect = { create: create, parseCandidate: parseCandidate, routeKinds: routeKinds };
})();
