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
  'iron-mesa',
  'carrier-fjord',
]);
const VALID_DRONES = new Set([
  'whoop',
  'toothpick',
  'fiveinch',
  'seveninch',
  'cinelifter',
  'gunship',
  'blackhawk',
  'fighterjet',
  'warthog',
  'vtol',
]);
const MAX_HP_BY_DRONE = {
  gunship: 110,
  blackhawk: 120,
  fighterjet: 100,
  warthog: 140,
  vtol: 100,
};
function getMaxHp(droneId) {
  return MAX_HP_BY_DRONE[droneId] || 100;
}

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
    dogfight: {
      active: false,
      subMode: 'ffa',
      botCount: 0,
      botSkill: 'ace',
      killLimit: 10,
      winnerId: null,
      scores: {},
      teamScores: { blue: 0, red: 0 },
      wave: 1,
      zoneIndex: 0,
    },
  };
}

function sortDogfightScores(scoresMap) {
  const list = Object.values(scoresMap || {});
  list.sort((a, b) => {
    if ((b.kills || 0) !== (a.kills || 0)) return (b.kills || 0) - (a.kills || 0);
    if ((a.deaths || 0) !== (b.deaths || 0)) return (a.deaths || 0) - (b.deaths || 0);
    return (a.slot || 0) - (b.slot || 0);
  });
  return list;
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
    dogfight: {
      active: Boolean(room.state.dogfight?.active),
      subMode: room.state.dogfight?.subMode || 'ffa',
      botCount: room.state.dogfight?.botCount || 0,
      botSkill: room.state.dogfight?.botSkill || 'ace',
      killLimit: room.state.dogfight?.killLimit || 10,
      winnerId: room.state.dogfight?.winnerId || null,
      scores: sortDogfightScores(room.state.dogfight?.scores),
      teamScores: room.state.dogfight?.teamScores || { blue: 0, red: 0 },
      wave: room.state.dogfight?.wave || 1,
      zoneIndex: room.state.dogfight?.zoneIndex || 0,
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
    if (room.state.dogfight?.active) {
      const sc = room.state.dogfight.scores;
      if (sc[peer.att.id]) {
        sc[peer.att.id].callsign = peer.att.callsign;
        sc[peer.att.id].color = peer.att.color;
        sc[peer.att.id].maxHp = getMaxHp(peer.att.droneId);
      } else {
        const mhp = getMaxHp(peer.att.droneId);
        sc[peer.att.id] = {
          id: peer.att.id,
          slot: peer.att.slot,
          callsign: peer.att.callsign,
          color: peer.att.color,
          team: room.state.dogfight.subMode === 'tdm' ? (peer.att.slot % 2 === 0 ? 'blue' : 'red') : room.state.dogfight.subMode === 'coop' ? 'blue' : 'none',
          kills: 0,
          deaths: 0,
          points: 0,
          hp: mhp,
          maxHp: mhp,
          alive: true,
        };
      }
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
    if (next.mode === 'free' || next.mode === 'race' || next.mode === 'dogfight') {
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
    room.state.dogfight = {
      active: false,
      killLimit: room.state.dogfight?.killLimit || 10,
      winnerId: null,
      scores: {},
    };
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
    room.state.dogfight = {
      active: false,
      killLimit: room.state.dogfight?.killLimit || 10,
      winnerId: null,
      scores: {},
    };
    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'dogfight_start') {
    if (room.state.hostId !== peer.att.id) return;
    const killLimit = Number.isFinite(msg.killLimit)
      ? Math.max(1, Math.min(25, Math.round(msg.killLimit)))
      : 10;
    const loadout =
      ['gunship', 'blackhawk', 'fighterjet', 'warthog', 'vtol'].includes(msg.loadout)
        ? msg.loadout
        : 'open';
    const subMode = ['ffa', 'tdm', 'coop', 'koth'].includes(msg.subMode) ? msg.subMode : 'ffa';
    const botCount = Number.isFinite(msg.botCount)
      ? Math.max(0, Math.min(6, Math.round(msg.botCount)))
      : 0;
    const botSkill = ['rookie', 'ace', 'topgun'].includes(msg.botSkill) ? msg.botSkill : 'ace';
    if (VALID_MAPS.has(msg.mapId)) {
      room.state.settings.mapId = msg.mapId;
      room.state.settings.courseCode = '';
      room.state.settings.courseName = 'Official Course';
    }
    room.state.settings.mode = 'dogfight';
    room.state.settings.spawnMode = 'free';
    if (loadout === 'open') {
      room.state.settings.classRule = 'open';
    } else {
      room.state.settings.classRule = 'match';
      room.state.settings.hostDroneId = loadout;
    }
    room.state.race = {
      phase: 'lobby',
      laps: room.state.settings.laps,
      startServerTime: 0,
      results: {},
    };
    const scores = {};
    for (const p of getSortedPeers(room)) {
      const effDrone = loadout === 'open' ? p.att.droneId : loadout;
      const mhp = getMaxHp(effDrone);
      const team = subMode === 'tdm' ? (p.att.slot % 2 === 0 ? 'blue' : 'red') : subMode === 'coop' ? 'blue' : 'none';
      scores[p.att.id] = {
        id: p.att.id,
        slot: p.att.slot,
        callsign: p.att.callsign,
        color: p.att.color,
        team,
        kills: 0,
        deaths: 0,
        points: 0,
        hp: mhp,
        maxHp: mhp,
        alive: true,
      };
    }
    room.state.dogfight = {
      active: true,
      subMode,
      botCount,
      botSkill,
      killLimit,
      winnerId: null,
      scores,
      teamScores: { blue: 0, red: 0 },
      wave: 1,
      zoneIndex: 0,
    };
    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'dogfight_hit') {
    const df = room.state.dogfight;
    if (!df?.active) return;
    const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
    if (!targetId || targetId === peer.att.id) return;
    const target = df.scores[targetId];
    const attacker = df.scores[peer.att.id];
    if (!target || !attacker || !target.alive) return;
    const dmg = Math.max(1, Math.min(80, Math.round(Number(msg.dmg) || 20)));
    target.hp = Math.max(0, target.hp - dmg);
    const x = Number(msg.x) || 0;
    const y = Number(msg.y) || 0;
    const z = Number(msg.z) || 0;

    if (target.hp <= 0) {
      target.alive = false;
      target.deaths += 1;
      attacker.kills += 1;
      if (df.subMode === 'tdm' && attacker.team && df.teamScores[attacker.team] !== undefined) {
        df.teamScores[attacker.team] += 1;
        if (df.teamScores[attacker.team] >= (df.killLimit || 10)) {
          df.winnerId = attacker.id;
          df.active = false;
        }
      } else if (df.subMode === 'ffa' && attacker.kills >= (df.killLimit || 10)) {
        df.winnerId = attacker.id;
        df.active = false;
      }
      broadcastJson(room, {
        type: 'dogfight_event',
        kind: 'kill',
        attackerId: peer.att.id,
        attackerCallsign: peer.att.callsign,
        targetId,
        targetCallsign: target.callsign,
        dmg,
        targetHp: 0,
        x,
        y,
        z,
        winnerId: df.winnerId,
        teamScores: df.teamScores,
        scores: sortDogfightScores(df.scores),
      });
    } else {
      broadcastJson(room, {
        type: 'dogfight_event',
        kind: 'hit',
        attackerId: peer.att.id,
        attackerCallsign: peer.att.callsign,
        targetId,
        targetCallsign: target.callsign,
        dmg,
        targetHp: target.hp,
        x,
        y,
        z,
        teamScores: df.teamScores,
        scores: sortDogfightScores(df.scores),
      });
    }
    return;
  }

  if (msg.type === 'dogfight_respawn') {
    const df = room.state.dogfight;
    if (!df?.active || !df.scores[peer.att.id]) return;
    const mhp = getMaxHp(peer.att.droneId);
    df.scores[peer.att.id].maxHp = mhp;
    df.scores[peer.att.id].hp = mhp;
    df.scores[peer.att.id].alive = true;
    broadcastJson(room, {
      type: 'dogfight_event',
      kind: 'respawn',
      id: peer.att.id,
      hp: mhp,
      maxHp: mhp,
      scores: sortDogfightScores(df.scores),
    });
    return;
  }

  if (msg.type === 'dogfight_repair') {
    const df = room.state.dogfight;
    if (!df?.active || !df.scores[peer.att.id] || !df.scores[peer.att.id].alive) return;
    const mhp = getMaxHp(peer.att.droneId);
    df.scores[peer.att.id].maxHp = mhp;
    df.scores[peer.att.id].hp = Math.min(mhp, Math.max(df.scores[peer.att.id].hp, Math.round(Number(msg.hp) || mhp)));
    broadcastJson(room, {
      type: 'dogfight_event',
      kind: 'repair',
      id: peer.att.id,
      hp: df.scores[peer.att.id].hp,
      maxHp: mhp,
      scores: sortDogfightScores(df.scores),
    });
    return;
  }

  if (msg.type === 'koth_score') {
    const df = room.state.dogfight;
    if (!df?.active || df.subMode !== 'koth' || !df.scores[peer.att.id]) return;
    const pts = Math.max(1, Math.min(5, Math.round(Number(msg.points) || 1)));
    df.scores[peer.att.id].points = (df.scores[peer.att.id].points || 0) + pts;
    const limitPts = (df.killLimit || 10) * 10;
    if (df.scores[peer.att.id].points % 15 === 0) {
      df.zoneIndex = ((df.zoneIndex || 0) + 1) % 4;
    }
    if (df.scores[peer.att.id].points >= limitPts) {
      df.winnerId = peer.att.id;
      df.active = false;
    }
    broadcastJson(room, {
      type: 'dogfight_event',
      kind: 'koth',
      zoneIndex: df.zoneIndex,
      winnerId: df.winnerId,
      scores: sortDogfightScores(df.scores),
    });
    return;
  }

  if (msg.type === 'combat_fx') {
    broadcastJson(room, { ...msg, senderId: peer.att.id, senderSlot: peer.att.slot }, peer);
    return;
  }

  if (msg.type === 'bot_sync') {
    if (room.state.hostId !== peer.att.id) return;
    broadcastJson(room, { type: 'bot_sync', bots: Array.isArray(msg.bots) ? msg.bots.slice(0, 6) : [] }, peer);
    return;
  }

  if (msg.type === 'bot_hit') {
    broadcastJson(room, { ...msg, attackerId: peer.att.id, attackerCallsign: peer.att.callsign });
    return;
  }

  if (msg.type === 'destructible_hit') {
    broadcastJson(room, { ...msg, attackerId: peer.att.id }, peer);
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
    res.end(JSON.stringify({ ok: true, service: 'whoop-sim-relay-local', version: 'v9' }));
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
    if (room.state.dogfight?.scores) {
      delete room.state.dogfight.scores[peer.att.id];
    }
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
