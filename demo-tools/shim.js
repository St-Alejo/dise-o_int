/*
 * Demo sin servidor: contesta en el navegador las llamadas a /api con lo que se grabó de la
 * demo real (demo/manifest.json). Lo inyecta scripts/demo-inject.mjs solo en el build de Vercel.
 *
 * - GET: la respuesta grabada (misma ruta y consulta; si no, la última de esa ruta).
 * - POST/PUT/PATCH/DELETE grabados (mismo cuerpo o misma ruta): se repiten.
 * - Lo que no se grabó: PUT/PATCH devuelven lo enviado, DELETE 204 y el resto un aviso 503.
 * - socket.io (cualquier ruta con EIO=): una conexión de mentira que se queda abierta y en silencio.
 */
(function () {
  'use strict';
  var NOTICE =
    'Esta es una demo sin servidor: puedes recorrer todo lo que ya existe, pero lo que necesita la IA o guardar datos nuevos requiere la app completa.';
  var realFetch = window.fetch.bind(window);
  var manifest = null;
  var byPath = {};
  var ready = realFetch('/_demo/manifest.json')
    .then(function (r) { return r.json(); })
    .then(function (m) {
      manifest = m;
      Object.keys(m).forEach(function (key) {
        var base = key.split('#')[0].split('?')[0];
        (byPath[base] = byPath[base] || []).push(key);
      });
    });

  function hash(text) {
    // FNV-1a de 32 bits: igual que en scripts/har-to-demo.mjs
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function sortedQuery(u) {
    var pairs = [];
    u.searchParams.forEach(function (v, k) { pairs.push([k, v]); });
    pairs.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    return pairs.length ? '?' + pairs.map(function (p) { return encodeURIComponent(p[0]) + '=' + encodeURIComponent(p[1]); }).join('&') : '';
  }

  function json(body, status) {
    return new Response(status === 204 ? null : JSON.stringify(body), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  function replay(entry) {
    if (entry.s === 204 || !entry.f) return Promise.resolve(new Response(null, { status: entry.s }));
    return realFetch('/_demo/' + entry.f).then(function (r) {
      return r.blob().then(function (b) {
        return new Response(b, { status: entry.s, headers: { 'Content-Type': entry.t || 'application/octet-stream' } });
      });
    });
  }

  function find(method, u, body) {
    var base = method + ' ' + u.pathname;
    if (body != null && manifest[base + '#' + hash(body)]) return manifest[base + '#' + hash(body)];
    if (manifest[base + sortedQuery(u)]) return manifest[base + sortedQuery(u)];
    if (manifest[base]) return manifest[base];
    var same = byPath[base];
    return same && same.length ? manifest[same[same.length - 1]] : null;
  }

  function answer(method, u, body) {
    return ready.then(function () {
      var hit = find(method, u, body);
      if (hit) return replay(hit);
      if (method === 'GET') return json({ message: 'No existe en la demo', statusCode: 404 }, 404);
      if (method === 'DELETE') return json(null, 204);
      if ((method === 'PUT' || method === 'PATCH') && body) {
        try { return json(JSON.parse(body), 200); } catch (e) { /* cuerpo sin JSON */ }
      }
      return json({ message: NOTICE, detail: NOTICE, statusCode: 503 }, 503);
    });
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    var u = new URL(url, location.href);
    if (u.origin !== location.origin || u.pathname.indexOf('/api/') !== 0) return realFetch(input, init);
    var method = ((init && init.method) || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    var body = init && typeof init.body === 'string' ? init.body : null;
    if (body == null && input instanceof Request && method !== 'GET') {
      return input.clone().text().then(function (t) { return answer(method, u, t || null); });
    }
    return answer(method, u, body);
  };

  // socket.io (Engine.IO v4): abre, acepta el namespace y no vuelve a hablar
  var RealSocket = window.WebSocket;
  function FakeSocket(url) {
    var self = this;
    self.url = url;
    self.readyState = 0;
    self.binaryType = 'blob';
    setTimeout(function () {
      self.readyState = 1;
      self.onopen && self.onopen({});
      self._emit('0' + JSON.stringify({ sid: 'demo', upgrades: [], pingInterval: 1e9, pingTimeout: 1e9, maxPayload: 1e6 }));
    }, 20);
  }
  FakeSocket.prototype._emit = function (data) {
    var self = this;
    setTimeout(function () { self.onmessage && self.onmessage({ data: data }); }, 0);
  };
  FakeSocket.prototype.send = function (data) {
    if (typeof data === 'string' && data.indexOf('40') === 0) {
      var ns = data.slice(2).split(',')[0];
      this._emit('40' + (ns && ns.charAt(0) === '/' ? ns + ',' : '') + JSON.stringify({ sid: 'demo' }));
    }
  };
  FakeSocket.prototype.close = function () {
    var self = this;
    self.readyState = 3;
    setTimeout(function () { self.onclose && self.onclose({ code: 1000, reason: '' }); }, 0);
  };
  FakeSocket.prototype.addEventListener = function (type, fn) { this['on' + type] = fn; };
  FakeSocket.prototype.removeEventListener = function () {};
  FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
  window.WebSocket = function (url, protocols) {
    if (/\/socket\.io|[?&]EIO=/.test(String(url))) return new FakeSocket(String(url));
    return protocols === undefined ? new RealSocket(url) : new RealSocket(url, protocols);
  };
  window.WebSocket.prototype = RealSocket.prototype;
  window.WebSocket.CONNECTING = 0; window.WebSocket.OPEN = 1; window.WebSocket.CLOSING = 2; window.WebSocket.CLOSED = 3;
})();
