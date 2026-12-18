#!/usr/bin/env node
// Zero-dependency local WebSocket relay implementing the Whoop Sim v7 room protocol.
// Used for offline LAN play and automated multi-client Playwright verification.

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.argv[2] || process.env.PORT || 8787);
const HOST = process.argv[3] || process.env.HOST || '127.0.0.1';
const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PEERS = 8;

const VALID_MAPS = new Set([
  'neon-bando',
  'gym-whoop',
  'moonlit-rooftops',
  'abandoned-factory',
  'flooded-quarry',
  'neon-downtown',
  'red-rock-canyon',
  'metro-subway',
]);
const VALID_DRONES = new Set(['whoop', 'toothpick', 'fiveinch', 'seveninch', 'cinelifter']);

function defaultRoomState() {
  return {
    hostId: null,
    settings: {
      mapId: 'neon-bando',
      weatherMode: 'standard',
      spawnMode: 'free',
      mode: 'free',
      laps: 3,
      classRule: 'open',
      hostDroneId: 'whoop',
      courseCode: '',
      courseName: 'Official Course',
    },
    race: {
      phase: 'lobby',
      laps: 3,
      startServerTime: 0,
      results: {},
    },
  };
}

function sanitizeCallsign(raw) {
  const clean = String(raw || 'PILOT')
    .replace(/[^A-Za-z0-9 _-]/g, '')
    .trim()
    .slice(0, 12);
  return clean || 'PILOT';
}

function sanitizeColor(raw) {
  return /^#[0-9a-fA-F]{6}$/.test(String(raw || '')) ? String(raw).toLowerCase() : '#2ee6c5';
}

function sanitizeDroneId(raw) {
  return VALID_DRONES.has(raw) ? raw : 'whoop';
}

function sortStandings(resultsMap) {
  const list = Object.values(resultsMap || {});
  list.sort((a, b) => {
    if (a.finished && b.finished) return (a.totalMs || 9e9) - (b.totalMs || 9e9);
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if ((b.gatesPassed || 0) !== (a.gatesPassed || 0)) {
      return (b.gatesPassed || 0) - (a.gatesPassed || 0);
    }
    return (a.lapMs || 0) - (b.lapMs || 0);
  });
  return list;
}

function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

class LocalSocket {
  constructor(socket) {
    this.socket = socket;
    this.closed = false;
    this.buf = Buffer.alloc(0);
    this.fragOpcode = 0;
    this.fragChunks = [];
    this.att = null;
  }

  sendText(text) {
    if (this.closed || this.socket.destroyed) return;
    this.socket.write(encodeWsFrame(0x1, Buffer.from(text, 'utf8')));
  }

  sendBinary(bytes) {
    if (this.closed || this.socket.destroyed) return;
    this.socket.write(encodeWsFrame(0x2, Buffer.from(bytes)));
  }

  close(code = 1000, reason = '') {
    if (this.closed || this.socket.destroyed) return;
    this.closed = true;
    const reasonBuf = Buffer.from(reason, 'utf8');
    const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    try {
      this.socket.end(encodeWsFrame(0x8, payload));
    } catch {
      this.socket.destroy();
    }
  }
}

const rooms = new Map();

function getRoom(code) {
  let room = rooms.get(code);
  if (!room) {
    room = {
      code,
      peers: new Set(),
      state: defaultRoomState(),
    };
    rooms.set(code, room);
  }
  return room;
}

function getSortedPeers(room) {
  return Array.from(room.peers).sort((a, b) => a.att.slot - b.att.slot);
}

function findFreeSlot(room) {
  const used = new Set(Array.from(room.peers).map((p) => p.att.slot));
  for (let s = 0; s < MAX_PEERS; s += 1) {
    if (!used.has(s)) return s;
  }
  return -1;
}

function broadcastJson(room, obj, exclude = null) {
  const payload = JSON.stringify(obj);
  for (const peer of room.peers) {
    if (peer === exclude) continue;
    peer.sendText(payload);
  }
}

function broadcastRoomState(room) {
  const peers = getSortedPeers(room);
  if (peers.length === 0) {
    rooms.delete(room.code);
    return;
  }
  if (!peers.some((p) => p.att.id === room.state.hostId)) {
    room.state.hostId = peers[0].att.id;
    room.state.settings.hostDroneId = peers[0].att.droneId;
  }
  broadcastJson(room, {
    type: 'room_state',
    hostId: room.state.hostId,
    settings: room.state.settings,
    race: {
      phase: room.state.race.phase,
      laps: room.state.race.laps,
      startServerTime: room.state.race.startServerTime,
      standings: sortStandings(room.state.race.results),
    },
    peers: peers.map((p) => p.att),
    serverTime: Date.now(),
  });
}

function handleMessage(room, peer, opcode, payload) {
  if (opcode === 0x2) {
    if (payload.length !== 32 || payload[0] !== 1) return;
    payload[1] = peer.att.slot & 0xff;
    for (const other of room.peers) {
      if (other !== peer) other.sendBinary(payload);
    }
    return;
  }

  if (opcode !== 0x1) return;
  let msg;
  try {
    msg = JSON.parse(payload.toString('utf8'));
  } catch {
    return;
  }
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'ping') {
    peer.sendText(JSON.stringify({ type: 'pong', t: msg.t || 0, serverTime: Date.now() }));
    return;
  }

  if (msg.type === 'hello' || msg.type === 'update_profile') {
    peer.att.callsign = sanitizeCallsign(msg.callsign);
    peer.att.color = sanitizeColor(msg.color);
    peer.att.droneId = sanitizeDroneId(msg.droneId);
    if (room.state.hostId === peer.att.id) {
      room.state.settings.hostDroneId = peer.att.droneId;
    }
    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'update_room') {
    if (room.state.hostId !== peer.att.id) return;
    const next = msg.settings || {};
    const s = room.state.settings;
    if (VALID_MAPS.has(next.mapId)) s.mapId = next.mapId;
    if (next.weatherMode === 'standard' || next.weatherMode === 'alternate') {
      s.weatherMode = next.weatherMode;
    }
    if (next.spawnMode === 'race' || next.spawnMode === 'free') {
      s.spawnMode = next.spawnMode;
    }
    if (next.mode === 'free' || next.mode === 'race') {
      s.mode = next.mode;
    }
    if (Number.isFinite(next.laps)) {
      s.laps = Math.max(1, Math.min(5, Math.round(next.laps)));
    }
    if (next.classRule === 'open' || next.classRule === 'match') {
      s.classRule = next.classRule;
    }
    if (typeof next.courseCode === 'string') {
      if (next.courseCode === '' || (next.courseCode.startsWith('WS4C1:') && next.courseCode.length <= 4096)) {
        s.courseCode = next.courseCode;
        s.courseName = next.courseCode
          ? String(next.courseName || 'Custom Course').slice(0, 28)
          : 'Official Course';
      }
    }
    s.hostDroneId = peer.att.droneId;
    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'race_start') {
    if (room.state.hostId !== peer.att.id) return;
    const laps = Number.isFinite(msg.laps)
      ? Math.max(1, Math.min(5, Math.round(msg.laps)))
      : room.state.settings.laps;
    room.state.settings.laps = laps;
    room.state.settings.mode = 'race';
    room.state.settings.spawnMode = 'race';
    room.state.race = {
      phase: 'countdown',
      laps,
      startServerTime: Date.now() + 3400,
      results: {},
    };
    for (const p of getSortedPeers(room)) {
      room.state.race.results[p.att.id] = {
        id: p.att.id,
        slot: p.att.slot,
        callsign: p.att.callsign,
        color: p.att.color,
        droneId: p.att.droneId,
        lap: 1,
        gateIndex: 0,
        gatesPassed: 0,
        lapMs: 0,
        totalMs: 0,
        bestLapMs: null,
        finished: false,
      };
    }
    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'race_abort') {
    if (room.state.hostId !== peer.att.id) return;
    room.state.settings.mode = 'free';
    room.state.race = {
      phase: 'lobby',
      laps: room.state.settings.laps,
      startServerTime: 0,
      results: {},
    };
    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'race_progress') {
    const r = room.state.race;
    if (r.phase === 'countdown' && Date.now() >= r.startServerTime) {
      r.phase = 'racing';
    }
    if (r.phase !== 'racing' && r.phase !== 'countdown' && r.phase !== 'finished') return;

    r.results[peer.att.id] = {
      id: peer.att.id,
      slot: peer.att.slot,
      callsign: peer.att.callsign,
      color: peer.att.color,
      droneId: peer.att.droneId,
      lap: Math.max(1, Math.round(Number(msg.lap) || 1)),
      gateIndex: Math.max(0, Math.round(Number(msg.gateIndex) || 0)),
      gatesPassed: Math.max(0, Math.round(Number(msg.gatesPassed) || 0)),
      lapMs: Math.max(0, Math.round(Number(msg.lapMs) || 0)),
      totalMs: Math.max(0, Math.round(Number(msg.totalMs) || 0)),
      bestLapMs: Number.isFinite(msg.bestLapMs) ? Math.round(msg.bestLapMs) : null,
      finished: Boolean(msg.finished),
    };
    const peers = getSortedPeers(room);
    if (peers.length > 0 && peers.every((p) => Boolean(r.results[p.att.id]?.finished))) {
      r.phase = 'finished';
    }
    broadcastJson(room, {
      type: 'race_standings',
      phase: r.phase,
      laps: r.laps,
      startServerTime: r.startServerTime,
      standings: sortStandings(r.results),
    });
    return;
  }

  if (msg.type === 'event') {
    if (msg.kind !== 'crash' && msg.kind !== 'trick') return;
    broadcastJson(
      room,
      {
        type: 'event',
        id: peer.att.id,
        slot: peer.att.slot,
        callsign: peer.att.callsign,
        color: peer.att.color,
        kind: msg.kind,
        x: Number(msg.x) || 0,
        y: Number(msg.y) || 0,
        z: Number(msg.z) || 0,
        trickName: typeof msg.trickName === 'string' ? msg.trickName.slice(0, 24) : '',
        points: Math.round(Number(msg.points) || 0),
      },
      peer
    );
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, service: 'whoop-sim-relay-local', version: 'v7' }));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const match = url.pathname.match(/^\/room\/([A-Za-z0-9]{4,8})$/);
  const wsKey = req.headers['sec-websocket-key'];
  if (!match || !wsKey) {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }

  const accept = crypto.createHash('sha1').update(`${wsKey}${WS_MAGIC}`).digest('base64');
  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n')
  );
  socket.setNoDelay(true);

  const code = match[1].toUpperCase();
  const room = getRoom(code);
  const peer = new LocalSocket(socket);
  const slot = findFreeSlot(room);

  if (slot < 0) {
    peer.sendText(JSON.stringify({ type: 'error', message: 'Room is full (8/8 pilots).' }));
    peer.close(4001, 'Room full');
    return;
  }

  const id = crypto.randomUUID().slice(0, 8);
  peer.att = {
    id,
    slot,
    callsign: `PILOT ${slot + 1}`,
    color: '#2ee6c5',
    droneId: 'whoop',
  };
  room.peers.add(peer);
  if (!room.state.hostId) {
    room.state.hostId = id;
  }

  peer.sendText(
    JSON.stringify({
      type: 'welcome',
      id,
      slot,
      hostId: room.state.hostId,
      serverTime: Date.now(),
    })
  );

  const cleanup = () => {
    if (!room.peers.has(peer)) return;
    room.peers.delete(peer);
    delete room.state.race.results[peer.att.id];
    broadcastRoomState(room);
  };

  socket.on('data', (chunk) => {
    peer.buf = Buffer.concat([peer.buf, chunk]);
    while (peer.buf.length >= 2) {
      const b0 = peer.buf[0];
      const b1 = peer.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;

      if (len === 126) {
        if (peer.buf.length < 4) return;
        len = peer.buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (peer.buf.length < 10) return;
        len = Number(peer.buf.readBigUInt64BE(2));
        off = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (peer.buf.length < off + maskLen + len) return;

      const maskKey = masked ? peer.buf.subarray(off, off + 4) : null;
      const rawPayload = peer.buf.subarray(off + maskLen, off + maskLen + len);
      const payload = Buffer.allocUnsafe(len);
      if (masked && maskKey) {
        for (let i = 0; i < len; i += 1) {
          payload[i] = rawPayload[i] ^ maskKey[i & 3];
        }
      } else {
        rawPayload.copy(payload);
      }

      peer.buf = peer.buf.subarray(off + maskLen + len);

      if (opcode === 0x8) {
        peer.close(1000, 'Closed');
        cleanup();
        return;
      }
      if (opcode === 0x9) {
        if (!peer.closed && !socket.destroyed) {
          socket.write(encodeWsFrame(0xA, payload));
        }
        continue;
      }
      if (opcode === 0xA) {
        continue;
      }
      if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          handleMessage(room, peer, opcode, payload);
        } else {
          peer.fragOpcode = opcode;
          peer.fragChunks = [payload];
        }
      } else if (opcode === 0x0 && peer.fragOpcode) {
        peer.fragChunks.push(payload);
        if (fin) {
          const joined = Buffer.concat(peer.fragChunks);
          const op = peer.fragOpcode;
          peer.fragOpcode = 0;
          peer.fragChunks = [];
          handleMessage(room, peer, op, joined);
        }
      }
    }
  });

  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

server.listen(PORT, HOST, () => {
  console.log(`Whoop Sim local relay listening on http://${HOST}:${PORT}`);
});
