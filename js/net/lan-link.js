// Stock Car Empire LAN link: one logical connection per device.
// Each device joins the same lobby on several signalling networks (Nostr,
// BitTorrent trackers, MQTT). Any of them may connect two devices, sometimes
// more than one. The first working route between two devices carries all
// traffic; the others stay as fallbacks until the link is trimmed.
//
// API: createLanLink({code, deviceId, loopback, namespace}) ->
//   join(), leave(), send(type, data, deviceId?), sendBytes(bytes, deviceId?),
//   on('device-join'|'device-leave'|'message'|'bytes'|'error', fn),
//   devices(), ping(deviceId), trimTo(deviceId), relayCounts()
(function () {
  'use strict';

  function emitter() {
    var handlers = {};
    return {
      on: function (event, fn) {
        (handlers[event] = handlers[event] || []).push(fn);
        return function () { handlers[event] = (handlers[event] || []).filter(function (h) { return h !== fn; }); };
      },
      emit: function (event, payload) {
        (handlers[event] || []).slice().forEach(function (fn) {
          try { fn(payload); } catch (err) { console.error('[lan-link]', event, err); }
        });
      }
    };
  }

  function createLanLink(options) {
    var opts = options || {};
    var code = window.SCENet.normalizeCode(opts.code);
    var selfId = opts.deviceId;
    var kinds = opts.loopback ? ['loopback'] : window.SCENet.STRATEGIES.slice();
    var ev = emitter();
    var transports = {};      // kind -> transport
    var peerDevice = {};      // kind:peerId -> deviceId
    var devices = {};         // deviceId -> {routes: [{kind, peerId}]}
    var closed = false;

    function routeKey(kind, peerId) { return kind + ':' + peerId; }

    function addRoute(kind, peerId, deviceId) {
      var key = routeKey(kind, peerId);
      if (peerDevice[key] === deviceId) return;
      peerDevice[key] = deviceId;
      var fresh = !devices[deviceId];
      var device = devices[deviceId] || (devices[deviceId] = { routes: [] });
      device.routes.push({ kind: kind, peerId: peerId });
      if (fresh) ev.emit('device-join', { deviceId: deviceId, kind: kind });
    }

    function dropRoute(kind, peerId) {
      var key = routeKey(kind, peerId);
      var deviceId = peerDevice[key];
      delete peerDevice[key];
      if (!deviceId || !devices[deviceId]) return;
      var device = devices[deviceId];
      device.routes = device.routes.filter(function (r) { return !(r.kind === kind && r.peerId === peerId); });
      if (!device.routes.length) {
        delete devices[deviceId];
        ev.emit('device-leave', { deviceId: deviceId });
      }
    }

    function primary(deviceId) {
      var device = devices[deviceId];
      return device && device.routes[0];
    }

    function wire(kind, transport) {
      transport.on('peer-join', function (e) {
        transport.send('link-hi', { id: selfId, ack: 0 }, e.peerId);
      });
      transport.on('peer-leave', function (e) { dropRoute(kind, e.peerId); });
      transport.on('error', function (e) { ev.emit('error', { kind: kind, message: e.message }); });
      transport.on('message', function (e) {
        if (e.type === 'link-hi') {
          var id = e.data && e.data.id;
          if (!id || id === selfId) return;
          // Answer before announcing the device: anything sent from a
          // device-join handler must reach the other end after this reply,
          // or that end would not know the route yet and drop it.
          if (!e.data.ack) transport.send('link-hi', { id: selfId, ack: 1 }, e.peerId);
          addRoute(kind, e.peerId, id);
          return;
        }
        // A sender uses exactly one route per message, so any known route is
        // accepted; the two ends may have picked different primaries.
        var deviceId = peerDevice[routeKey(kind, e.peerId)];
        if (!deviceId) return;
        ev.emit('message', { deviceId: deviceId, type: e.type, data: e.data });
      });
      transport.on('bytes', function (e) {
        var deviceId = peerDevice[routeKey(kind, e.peerId)];
        if (!deviceId) return;
        ev.emit('bytes', { deviceId: deviceId, bytes: e.bytes });
      });
    }

    var api = {
      code: code,
      selfId: selfId,
      on: ev.on,
      join: function () {
        var joins = kinds.map(function (kind) {
          try {
            var transport = window.SCENet.createTransport(kind, code, { namespace: opts.namespace || 'lobby' });
            transports[kind] = transport;
            wire(kind, transport);
            return transport.join().catch(function (err) {
              ev.emit('error', { kind: kind, message: (err && err.message) || String(err) });
            });
          } catch (err) {
            ev.emit('error', { kind: kind, message: (err && err.message) || String(err) });
            return Promise.resolve();
          }
        });
        return Promise.all(joins).then(function () {
          if (!Object.keys(transports).length) throw new Error('No network could be opened on this device.');
          return api;
        });
      },
      leave: function () {
        closed = true;
        Object.keys(transports).forEach(function (kind) { try { transports[kind].leave(); } catch (e) { /* gone */ } });
        transports = {};
        peerDevice = {};
        devices = {};
      },
      send: function (type, data, deviceId) {
        if (closed) return;
        var ids = deviceId ? [deviceId] : Object.keys(devices);
        ids.forEach(function (id) {
          var route = primary(id);
          var transport = route && transports[route.kind];
          if (transport) transport.send(type, data, route.peerId);
        });
      },
      sendBytes: function (bytes, deviceId) {
        if (closed) return;
        var ids = deviceId ? [deviceId] : Object.keys(devices);
        ids.forEach(function (id) {
          var route = primary(id);
          var transport = route && transports[route.kind];
          if (transport) transport.sendBytes(bytes, route.peerId);
        });
      },
      devices: function () { return Object.keys(devices); },
      has: function (deviceId) { return !!devices[deviceId]; },
      ping: function (deviceId) {
        var route = primary(deviceId);
        var transport = route && transports[route.kind];
        return transport ? transport.ping(route.peerId) : Promise.reject(new Error('not connected'));
      },
      // A guest only needs the host. Leaving the other networks cuts the
      // number of peer connections a low-end device has to keep alive.
      trimTo: function (deviceId) {
        var keep = {};
        ((devices[deviceId] && devices[deviceId].routes) || []).forEach(function (r) { keep[r.kind] = true; });
        if (!Object.keys(keep).length) return;
        Object.keys(transports).forEach(function (kind) {
          if (keep[kind]) return;
          try { transports[kind].leave(); } catch (e) { /* gone */ }
          delete transports[kind];
          Object.keys(peerDevice).forEach(function (key) {
            if (key.indexOf(kind + ':') === 0) dropRoute(kind, key.slice(kind.length + 1));
          });
        });
      },
      relayCounts: function () {
        var open = 0, total = 0;
        Object.keys(transports).forEach(function (kind) {
          transports[kind].relays().forEach(function (r) { total++; if (r.state === 'open') open++; });
        });
        return { open: open, total: total };
      }
    };
    return api;
  }

  window.SCELanLink = { create: createLanLink };
})();
