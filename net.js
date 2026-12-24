/*
 * WordBattle P2P transport layer (PeerJS wrapper).
 */
(function (root) {
  'use strict';

  var PREFIX = 'wordduel-v1-';
  var GUEST_PREFIX = 'wordduel-v1-g-';
  var CODES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var CODE_LEN = 4;
  var TIMEOUT_MS = 15000;
  var LIMIT = 65536;

  function noop() {}

  function available() {
    return typeof root.Peer === 'function';
  }

  function rand(max) {
    if (root.crypto && root.crypto.getRandomValues) {
      var buf = new Uint32Array(1);
      root.crypto.getRandomValues(buf);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function generateCode() {
    var out = '';
    for (var i = 0; i < CODE_LEN; i += 1) out += CODES.charAt(rand(CODES.length));
    return out;
  }

  function normalizeCode(raw) {
    var text = String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (text.length !== CODE_LEN) return '';
    for (var i = 0; i < text.length; i += 1) {
      if (CODES.indexOf(text.charAt(i)) < 0) return '';
    }
    return text;
  }

  function parsePort(raw, fallback) {
    if (raw == null || raw === '') return fallback;
    var num = Number(raw);
    if (!isFinite(num) || Math.floor(num) !== num || num <= 0 || num > 65535) throw new Error('invalid');
    return num;
  }

  function normalizePath(raw) {
    var path = String(raw == null || raw === '' ? '/' : raw);
    if (path.charAt(0) !== '/') path = '/' + path;
    while (path.length > 1 && path.charAt(path.length - 1) === '/') path = path.slice(0, -1);
    return path + '/';
  }

  function parseServer(raw) {
    var text = String(raw == null ? '' : raw).trim();
    if (!text) return null;
    var host = '';
    var port = 443;
    var secure = true;
    var path = '/';
    var key = 'peerjs';
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
      var url;
      try {
        url = new URL(text);
      } catch (error) {
        throw new Error('invalid');
      }
      if (!url.hostname) throw new Error('invalid');
      host = url.hostname;
      secure = url.protocol === 'https:' || url.protocol === 'wss:';
      port = parsePort(url.port, secure ? 443 : 80);
      path = normalizePath(url.pathname && url.pathname !== '/' ? url.pathname : '/');
      if (url.searchParams.get('key')) key = url.searchParams.get('key');
    } else {
      var plain = text;
      var queryKey = '';
      var qIndex = text.indexOf('?');
      if (qIndex >= 0) {
        plain = text.slice(0, qIndex);
        var params = text.slice(qIndex + 1).split('&');
        for (var p = 0; p < params.length; p += 1) {
          var pair = params[p].split('=');
          if (decodeURIComponent(pair[0] || '') === 'key' && pair[1]) {
            queryKey = decodeURIComponent(pair[1]);
          }
        }
      }
      var parts = plain.split('/');
      var hostPart = parts.shift() || '';
      var hostBits = hostPart.split(':');
      host = hostBits[0] || '';
      if (hostBits.length > 1) {
        port = parsePort(hostBits[1], 443);
        secure = port === 443;
      }
      if (parts.length) path = normalizePath('/' + parts.filter(Boolean).join('/'));
      if (queryKey) key = queryKey;
      if (!host || /\s/.test(host)) throw new Error('invalid');
    }
    return { host: host, port: port, secure: secure, path: path, key: key };
  }

  function parseData(raw) {
    if (raw == null) return null;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch (error) {
        return null;
      }
    }
    if (typeof raw === 'object') return raw;
    return null;
  }

  function describeError(error) {
    if (!error) return '';
    return String(error.type || error.message || 'unknown');
  }

  function classifyError(error) {
    var type = error && error.type ? String(error.type) : '';
    if (type === 'unavailable-id') return 'id-taken';
    if (type === 'peer-unavailable') return 'peer-unavailable';
    if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed' || type === 'ssl-unavailable') return 'server';
    if (type === 'webrtc' || type === 'browser-incompatible') return 'webrtc';
    if (type === 'invalid-id' || type === 'invalid-key') return 'config';
    return 'unknown';
  }

  function connectHost(opts) {
    opts = opts || {};
    if (!available()) {
      if (opts.onError) opts.onError('unavailable', 'peerjs-missing');
      return null;
    }
    var code = normalizeCode(opts.code) || generateCode();
    var hostId = PREFIX + code;
    var handlers = {
      onReady: opts.onReady || noop,
      onOpen: opts.onOpen || noop,
      onData: opts.onData || noop,
      onClose: opts.onClose || noop,
      onError: opts.onError || noop
    };
    var destroyed = false;
    var opened = false;
    var queue = [];
    var connectTimer = null;
    var conn = null;
    var peer;
    try {
      peer = new root.Peer(hostId, opts.peerOptions || undefined);
    } catch (error) {
      handlers.onError('webrtc', describeError(error));
      return null;
    }

    function clearTimer() {
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
    }

    function destroyPeer() {
      if (destroyed) return;
      destroyed = true;
      clearTimer();
      queue = [];
      if (conn) {
        try { conn.close(); } catch (error) { /* ignore */ }
        conn = null;
      }
      try { peer.destroy(); } catch (error) { /* ignore */ }
    }

    function dropPeer(kind, detail) {
      if (destroyed) return;
      destroyPeer();
      handlers.onError(kind, detail);
    }

    var session = {
      code: code,
      id: hostId,
      role: 'host',
      send: function (obj) {
        if (destroyed || !obj) return false;
        var text;
        try {
          text = JSON.stringify(obj);
        } catch (error) {
          return false;
        }
        if (text.length > LIMIT) return false;
        if (conn && conn.open) {
          try {
            conn.send(obj);
            return true;
          } catch (error) {
            return false;
          }
        }
        if (queue.length < 32) queue.push(obj);
        return false;
      },
      isOpen: function () {
        return !destroyed && !!(conn && conn.open);
      },
      destroy: destroyPeer
    };

    connectTimer = setTimeout(function () {
      if (destroyed || opened) return;
      dropPeer('timeout', 'connect-timeout');
    }, TIMEOUT_MS);

    peer.on('open', function (id) {
      if (destroyed) return;
      clearTimer();
      handlers.onReady({ code: code, id: id, role: 'host' });
    });

    peer.on('connection', function (incoming) {
      if (destroyed) {
        try { incoming.close(); } catch (error) { /* ignore */ }
        return;
      }
      incoming.on('open', function () {
        if (destroyed) {
          try { incoming.close(); } catch (error) { /* ignore */ }
          return;
        }
        if (conn && conn.open && conn !== incoming) {
          try { incoming.send({ t: 'busy' }); } catch (error) { /* ignore */ }
          setTimeout(function () {
            try { incoming.close(); } catch (error) { /* ignore */ }
          }, 60);
          return;
        }
        conn = incoming;
        opened = true;
        handlers.onOpen({ id: incoming.peer, code: code, role: 'host' });
        while (queue.length) {
          try {
            incoming.send(queue.shift());
          } catch (error) {
            break;
          }
        }
      });
      incoming.on('data', function (raw) {
        if (destroyed || incoming !== conn) return;
        var msg = parseData(raw);
        if (msg) handlers.onData(msg);
      });
      incoming.on('close', function () {
        if (incoming !== conn) return;
        var wasOpen = opened;
        conn = null;
        opened = false;
        if (wasOpen && !destroyed) handlers.onClose('peer-closed');
      });
      incoming.on('error', function (error) {
        if (destroyed || incoming !== conn) return;
        conn = null;
        var wasOpen = opened;
        opened = false;
        handlers.onError(classifyError(error), describeError(error));
        if (wasOpen) handlers.onClose('peer-error');
      });
    });

    peer.on('error', function (error) {
      if (destroyed) return;
      var kind = classifyError(error);
      if (opened) {
        if (!conn || !conn.open) {
          opened = false;
          dropPeer(kind, describeError(error));
        }
        return;
      }
      dropPeer(kind, describeError(error));
    });

    peer.on('disconnected', function () {
      if (destroyed || !peer || peer.destroyed) return;
      setTimeout(function () {
        if (destroyed || !peer || peer.destroyed) return;
        if (peer.disconnected && typeof peer.reconnect === 'function') {
          try { peer.reconnect(); } catch (error) { /* ignore */ }
        }
      }, 400);
    });

    return session;
  }

  function connectGuest(opts) {
    opts = opts || {};
    if (!available()) {
      if (opts.onError) opts.onError('unavailable', 'peerjs-missing');
      return null;
    }
    var code = normalizeCode(opts.code);
    if (!code) {
      if (opts.onError) opts.onError('invalid-code', 'invalid-code');
      return null;
    }
    var hostId = PREFIX + code;
    var guestId = GUEST_PREFIX + generateCode() + generateCode();
    var handlers = {
      onReady: opts.onReady || noop,
      onOpen: opts.onOpen || noop,
      onData: opts.onData || noop,
      onClose: opts.onClose || noop,
      onError: opts.onError || noop
    };
    var destroyed = false;
    var opened = false;
    var queue = [];
    var connectTimer = null;
    var peer;
    var conn = null;
    try {
      peer = new root.Peer(guestId, opts.peerOptions || undefined);
    } catch (error) {
      handlers.onError('webrtc', describeError(error));
      return null;
    }

    function clearTimer() {
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
    }

    function destroyPeer() {
      if (destroyed) return;
      destroyed = true;
      clearTimer();
      queue = [];
      if (conn) {
        try { conn.close(); } catch (error) { /* ignore */ }
        conn = null;
      }
      try { peer.destroy(); } catch (error) { /* ignore */ }
    }

    function dropPeer(kind, detail) {
      if (destroyed) return;
      destroyPeer();
      handlers.onError(kind, detail);
    }

    var session = {
      code: code,
      id: guestId,
      role: 'guest',
      send: function (obj) {
        if (destroyed || !obj) return false;
        var text;
        try {
          text = JSON.stringify(obj);
        } catch (error) {
          return false;
        }
        if (text.length > LIMIT) return false;
        if (conn && conn.open) {
          try {
            conn.send(obj);
            return true;
          } catch (error) {
            return false;
          }
        }
        if (queue.length < 32) queue.push(obj);
        return false;
      },
      isOpen: function () {
        return !destroyed && !!(conn && conn.open);
      },
      destroy: destroyPeer
    };

    connectTimer = setTimeout(function () {
      if (destroyed || opened) return;
      dropPeer('timeout', 'connect-timeout');
    }, TIMEOUT_MS);

    peer.on('open', function () {
      if (destroyed) return;
      handlers.onReady({ code: code, id: guestId, role: 'guest' });
      var link;
      try {
        link = peer.connect(hostId, { reliable: true, serialization: 'json', metadata: { v: 1 } });
      } catch (error) {
        dropPeer('webrtc', describeError(error));
        return;
      }
      conn = link;
      link.on('open', function () {
        if (destroyed || link !== conn) {
          try { link.close(); } catch (error) { /* ignore */ }
          return;
        }
        opened = true;
        clearTimer();
        handlers.onOpen({ id: hostId, code: code, role: 'guest' });
        while (queue.length) {
          try {
            link.send(queue.shift());
          } catch (error) {
            break;
          }
        }
      });
      link.on('data', function (raw) {
        if (destroyed || link !== conn) return;
        var msg = parseData(raw);
        if (msg) handlers.onData(msg);
      });
      link.on('close', function () {
        if (destroyed || link !== conn) return;
        var wasOpen = opened;
        conn = null;
        opened = false;
        if (wasOpen) handlers.onClose('peer-closed');
        else dropPeer('connect-closed', 'connect-closed');
      });
      link.on('error', function (error) {
        if (destroyed || link !== conn) return;
        if (!opened) dropPeer(classifyError(error), describeError(error));
        else handlers.onError(classifyError(error), describeError(error));
      });
    });

    peer.on('error', function (error) {
      if (destroyed) return;
      dropPeer(classifyError(error), describeError(error));
    });

    peer.on('disconnected', function () {
      if (destroyed || !peer || peer.destroyed) return;
      setTimeout(function () {
        if (destroyed || !peer || peer.destroyed) return;
        if (peer.disconnected && typeof peer.reconnect === 'function') {
          try { peer.reconnect(); } catch (error) { /* ignore */ }
        }
      }, 400);
    });

    return session;
  }

  root.WordDuelNet = {
    PREFIX: PREFIX,
    available: available,
    generateCode: generateCode,
    normalizeCode: normalizeCode,
    parseServer: parseServer,
    connectHost: connectHost,
    connectGuest: connectGuest
  };
})(window);
