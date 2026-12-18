// Cloudflare Worker + Durable Object WebSocket relay for Whoop Sim v7.
// Uses SQLite-backed Durable Objects and the WebSocket Hibernation API.

import { DurableObject } from 'cloudflare:workers';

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
const MAX_PEERS = 8;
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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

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

function normalizeRoomCode(raw) {
  const code = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 8) return null;
  return code;
}

function sortStandings(resultsMap) {
  const list = Object.values(resultsMap || {});
  list.sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.totalMs || 9e9) - (b.totalMs || 9e9);
    }
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if ((b.gatesPassed || 0) !== (a.gatesPassed || 0)) {
      return (b.gatesPassed || 0) - (a.gatesPassed || 0);
    }
    return (a.lapMs || 0) - (b.lapMs || 0);
  });
  return list;
}

export class WhoopRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.roomState = defaultRoomState();
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, v TEXT NOT NULL)'
      );
      const rows = this.ctx.storage.sql.exec(
        "SELECT v FROM state WHERE k = 'room'"
      ).toArray();
      if (rows.length > 0 && rows[0].v) {
        try {
          const parsed = JSON.parse(rows[0].v);
          if (parsed && typeof parsed === 'object') {
            this.roomState = {
              ...defaultRoomState(),
              ...parsed,
              settings: { ...defaultRoomState().settings, ...(parsed.settings || {}) },
              race: { ...defaultRoomState().race, ...(parsed.race || {}) },
            };
          }
        } catch {
          this.roomState = defaultRoomState();
        }
      }
    });
  }

  _persistState() {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO state (k, v) VALUES ('room', ?)",
      JSON.stringify(this.roomState)
    );
  }

  _getPeers() {
    const sockets = this.ctx.getWebSockets();
    const peers = [];
    for (const ws of sockets) {
      const att = ws.deserializeAttachment();
      if (att && att.id) {
        peers.push({ ws, att });
      }
    }
    peers.sort((a, b) => a.att.slot - b.att.slot);
    return peers;
  }

  _findFreeSlot(peers) {
    const used = new Set(peers.map((p) => p.att.slot));
    for (let s = 0; s < MAX_PEERS; s += 1) {
      if (!used.has(s)) return s;
    }
    return -1;
  }

  _ensureHost(peers) {
    if (peers.length === 0) {
      this.roomState.hostId = null;
      this.roomState.race = defaultRoomState().race;
      return;
    }
    const stillHere = peers.some((p) => p.att.id === this.roomState.hostId);
    if (!stillHere) {
      this.roomState.hostId = peers[0].att.id;
      this.roomState.settings.hostDroneId = peers[0].att.droneId;
    }
  }

  _broadcastJson(obj, excludeWs = null) {
    const payload = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === excludeWs) continue;
      try {
        ws.send(payload);
      } catch {
        // Ignore closed socket
      }
    }
  }

  _broadcastRoomState() {
    const peers = this._getPeers();
    this._ensureHost(peers);
    this._persistState();
    this._broadcastJson({
      type: 'room_state',
      hostId: this.roomState.hostId,
      settings: this.roomState.settings,
      race: {
        phase: this.roomState.race.phase,
        laps: this.roomState.race.laps,
        startServerTime: this.roomState.race.startServerTime,
        standings: sortStandings(this.roomState.race.results),
      },
      dogfight: {
        active: Boolean(this.roomState.dogfight?.active),
        subMode: this.roomState.dogfight?.subMode || 'ffa',
        botCount: this.roomState.dogfight?.botCount || 0,
        botSkill: this.roomState.dogfight?.botSkill || 'ace',
        killLimit: this.roomState.dogfight?.killLimit || 10,
        winnerId: this.roomState.dogfight?.winnerId || null,
        scores: sortDogfightScores(this.roomState.dogfight?.scores),
        teamScores: this.roomState.dogfight?.teamScores || { blue: 0, red: 0 },
        wave: this.roomState.dogfight?.wave || 1,
        zoneIndex: this.roomState.dogfight?.zoneIndex || 0,
      },
      peers: peers.map((p) => p.att),
      serverTime: Date.now(),
    });
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426, headers: CORS_HEADERS });
    }

    const peers = this._getPeers();
    if (peers.length === 0) {
      this.roomState = defaultRoomState();
    }

    const slot = this._findFreeSlot(peers);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    if (slot < 0) {
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify({ type: 'error', message: 'Room is full (8/8 pilots).' }));
      server.close(4001, 'Room full');
      return new Response(null, { status: 101, webSocket: client });
    }

    const id = crypto.randomUUID().slice(0, 8);
    const att = {
      id,
      slot,
      callsign: `PILOT ${slot + 1}`,
      color: '#2ee6c5',
      droneId: 'whoop',
    };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(att);

    if (!this.roomState.hostId) {
      this.roomState.hostId = id;
    }
    this._persistState();

    server.send(
      JSON.stringify({
        type: 'welcome',
        id,
        slot,
        hostId: this.roomState.hostId,
        serverTime: Date.now(),
      })
    );

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    const att = ws.deserializeAttachment();
    if (!att || !att.id) return;

    // Hot path: 32-byte binary pose frame (type=1). Stamp slot byte and relay.
    if (message instanceof ArrayBuffer) {
      if (message.byteLength !== 32) return;
      const bytes = new Uint8Array(message);
      if (bytes[0] !== 1) return;
      bytes[1] = att.slot & 0xff;
      for (const peerWs of this.ctx.getWebSockets()) {
        if (peerWs === ws) continue;
        try {
          peerWs.send(bytes);
        } catch {
          // Ignore closed peer
        }
      }
      return;
    }

    if (typeof message !== 'string') return;
    let msg;
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', t: msg.t || 0, serverTime: Date.now() }));
      return;
    }

    if (msg.type === 'hello' || msg.type === 'update_profile') {
      att.callsign = sanitizeCallsign(msg.callsign);
      att.color = sanitizeColor(msg.color);
      att.droneId = sanitizeDroneId(msg.droneId);
      ws.serializeAttachment(att);
      if (this.roomState.hostId === att.id) {
        this.roomState.settings.hostDroneId = att.droneId;
      }
      if (this.roomState.dogfight?.active) {
        const sc = this.roomState.dogfight.scores;
        if (sc[att.id]) {
          sc[att.id].callsign = att.callsign;
          sc[att.id].color = att.color;
          sc[att.id].maxHp = getMaxHp(att.droneId);
        } else {
          const mhp = getMaxHp(att.droneId);
          sc[att.id] = {
            id: att.id,
            slot: att.slot,
            callsign: att.callsign,
            color: att.color,
            team: this.roomState.dogfight.subMode === 'tdm' ? (att.slot % 2 === 0 ? 'blue' : 'red') : this.roomState.dogfight.subMode === 'coop' ? 'blue' : 'none',
            kills: 0,
            deaths: 0,
            points: 0,
            hp: mhp,
            maxHp: mhp,
            alive: true,
          };
        }
      }
      this._broadcastRoomState();
      return;
    }

    if (msg.type === 'update_room') {
      if (this.roomState.hostId !== att.id) return;
      const next = msg.settings || {};
      const s = this.roomState.settings;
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
      s.hostDroneId = att.droneId;
      this._broadcastRoomState();
      return;
    }

    if (msg.type === 'race_start') {
      if (this.roomState.hostId !== att.id) return;
      const laps = Number.isFinite(msg.laps)
        ? Math.max(1, Math.min(5, Math.round(msg.laps)))
        : this.roomState.settings.laps;
      this.roomState.settings.laps = laps;
      this.roomState.settings.mode = 'race';
      this.roomState.settings.spawnMode = 'race';
      this.roomState.dogfight = {
        active: false,
        killLimit: this.roomState.dogfight?.killLimit || 10,
        winnerId: null,
        scores: {},
      };
      this.roomState.race = {
        phase: 'countdown',
        laps,
        startServerTime: Date.now() + 3400,
        results: {},
      };
      const peers = this._getPeers();
      for (const p of peers) {
        this.roomState.race.results[p.att.id] = {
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
      this._broadcastRoomState();
      return;
    }

    if (msg.type === 'race_abort') {
      if (this.roomState.hostId !== att.id) return;
      this.roomState.settings.mode = 'free';
      this.roomState.race = {
        phase: 'lobby',
        laps: this.roomState.settings.laps,
        startServerTime: 0,
        results: {},
      };
      this.roomState.dogfight = {
        active: false,
        killLimit: this.roomState.dogfight?.killLimit || 10,
        winnerId: null,
        scores: {},
      };
      this._broadcastRoomState();
      return;
    }

    if (msg.type === 'dogfight_start') {
      if (this.roomState.hostId !== att.id) return;
      const killLimit = Number.isFinite(msg.killLimit)
        ? Math.max(1, Math.min(25, Math.round(msg.killLimit)))
        : 10;
      const loadout =
        ['gunship', 'blackhawk', 'fighterjet', 'warthog', 'vtol'].includes(msg.loadout)
          ? msg.loadout
          : 'open';
      const subMode =
        ['ffa', 'tdm', 'coop', 'koth'].includes(msg.subMode) ? msg.subMode : 'ffa';
      const botCount = Number.isFinite(msg.botCount)
        ? Math.max(0, Math.min(6, Math.round(msg.botCount)))
        : 0;
      const botSkill =
        ['rookie', 'ace', 'topgun'].includes(msg.botSkill) ? msg.botSkill : 'ace';
      if (VALID_MAPS.has(msg.mapId)) {
        this.roomState.settings.mapId = msg.mapId;
        this.roomState.settings.courseCode = '';
        this.roomState.settings.courseName = 'Official Course';
      }
      this.roomState.settings.mode = 'dogfight';
      this.roomState.settings.spawnMode = 'free';
      if (loadout === 'open') {
        this.roomState.settings.classRule = 'open';
      } else {
        this.roomState.settings.classRule = 'match';
        this.roomState.settings.hostDroneId = loadout;
      }
      this.roomState.race = {
        phase: 'lobby',
        laps: this.roomState.settings.laps,
        startServerTime: 0,
        results: {},
      };
      const scores = {};
      for (const p of this._getPeers()) {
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
      this.roomState.dogfight = {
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
      this._broadcastRoomState();
      return;
    }

    if (msg.type === 'dogfight_hit') {
      const df = this.roomState.dogfight;
      if (!df?.active) return;
      const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
      if (!targetId || targetId === att.id) return;
      const target = df.scores[targetId];
      const attacker = df.scores[att.id];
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
        this._persistState();
        this._broadcastJson({
          type: 'dogfight_event',
          kind: 'kill',
          attackerId: att.id,
          attackerCallsign: att.callsign,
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
        this._persistState();
        this._broadcastJson({
          type: 'dogfight_event',
          kind: 'hit',
          attackerId: att.id,
          attackerCallsign: att.callsign,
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
      const df = this.roomState.dogfight;
      if (!df?.active || !df.scores[att.id]) return;
      const mhp = getMaxHp(att.droneId);
      df.scores[att.id].maxHp = mhp;
      df.scores[att.id].hp = mhp;
      df.scores[att.id].alive = true;
      this._persistState();
      this._broadcastJson({
        type: 'dogfight_event',
        kind: 'respawn',
        id: att.id,
        hp: mhp,
        maxHp: mhp,
        scores: sortDogfightScores(df.scores),
      });
      return;
    }

    if (msg.type === 'dogfight_repair') {
      const df = this.roomState.dogfight;
      if (!df?.active || !df.scores[att.id] || !df.scores[att.id].alive) return;
      const mhp = getMaxHp(att.droneId);
      df.scores[att.id].maxHp = mhp;
      df.scores[att.id].hp = Math.min(mhp, Math.max(df.scores[att.id].hp, Math.round(Number(msg.hp) || mhp)));
      this._persistState();
      this._broadcastJson({
        type: 'dogfight_event',
        kind: 'repair',
        id: att.id,
        hp: df.scores[att.id].hp,
        maxHp: mhp,
        scores: sortDogfightScores(df.scores),
      });
      return;
    }

    if (msg.type === 'koth_score') {
      const df = this.roomState.dogfight;
      if (!df?.active || df.subMode !== 'koth' || !df.scores[att.id]) return;
      const pts = Math.max(1, Math.min(5, Math.round(Number(msg.points) || 1)));
      df.scores[att.id].points = (df.scores[att.id].points || 0) + pts;
      const limitPts = (df.killLimit || 10) * 10;
      if (df.scores[att.id].points % 15 === 0) {
        df.zoneIndex = ((df.zoneIndex || 0) + 1) % 4;
      }
      if (df.scores[att.id].points >= limitPts) {
        df.winnerId = att.id;
        df.active = false;
      }
      this._persistState();
      this._broadcastJson({
        type: 'dogfight_event',
        kind: 'koth',
        zoneIndex: df.zoneIndex,
        winnerId: df.winnerId,
        scores: sortDogfightScores(df.scores),
      });
      return;
    }

    if (msg.type === 'combat_fx') {
      this._broadcastJson({ ...msg, senderId: att.id, senderSlot: att.slot }, ws);
      return;
    }

    if (msg.type === 'bot_sync') {
      if (this.roomState.hostId !== att.id) return;
      this._broadcastJson({ type: 'bot_sync', bots: Array.isArray(msg.bots) ? msg.bots.slice(0, 6) : [] }, ws);
      return;
    }

    if (msg.type === 'bot_hit') {
      this._broadcastJson({ ...msg, attackerId: att.id, attackerCallsign: att.callsign });
      return;
    }

    if (msg.type === 'destructible_hit') {
      this._broadcastJson({ ...msg, attackerId: att.id }, ws);
      return;
    }

    if (msg.type === 'race_progress') {
      const r = this.roomState.race;
      if (r.phase === 'countdown' && Date.now() >= r.startServerTime) {
        r.phase = 'racing';
      }
      if (r.phase !== 'racing' && r.phase !== 'countdown' && r.phase !== 'finished') return;

      r.results[att.id] = {
        id: att.id,
        slot: att.slot,
        callsign: att.callsign,
        color: att.color,
        droneId: att.droneId,
        lap: Math.max(1, Math.round(Number(msg.lap) || 1)),
        gateIndex: Math.max(0, Math.round(Number(msg.gateIndex) || 0)),
        gatesPassed: Math.max(0, Math.round(Number(msg.gatesPassed) || 0)),
        lapMs: Math.max(0, Math.round(Number(msg.lapMs) || 0)),
        totalMs: Math.max(0, Math.round(Number(msg.totalMs) || 0)),
        bestLapMs: Number.isFinite(msg.bestLapMs) ? Math.round(msg.bestLapMs) : null,
        finished: Boolean(msg.finished),
      };

      const peers = this._getPeers();
      const allDone =
        peers.length > 0 &&
        peers.every((p) => Boolean(r.results[p.att.id]?.finished));
      if (allDone) {
        r.phase = 'finished';
      }
      this._persistState();
      this._broadcastJson({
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
      this._broadcastJson(
        {
          type: 'event',
          id: att.id,
          slot: att.slot,
          callsign: att.callsign,
          color: att.color,
          kind: msg.kind,
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          trickName: typeof msg.trickName === 'string' ? msg.trickName.slice(0, 24) : '',
          points: Math.round(Number(msg.points) || 0),
        },
        ws
      );
    }
  }

  async webSocketClose(ws) {
    const att = ws.deserializeAttachment();
    if (att?.id && this.roomState.race?.results) {
      delete this.roomState.race.results[att.id];
    }
    if (att?.id && this.roomState.dogfight?.scores) {
      delete this.roomState.dogfight.scores[att.id];
    }
    this._broadcastRoomState();
  }

  async webSocketError(ws) {
    const att = ws.deserializeAttachment();
    if (att?.id && this.roomState.race?.results) {
      delete this.roomState.race.results[att.id];
    }
    if (att?.id && this.roomState.dogfight?.scores) {
      delete this.roomState.dogfight.scores[att.id];
    }
    try {
      ws.close(1011, 'Socket error');
    } catch {
      // Ignore
    }
    this._broadcastRoomState();
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (url.pathname === '/health') {
      return Response.json(
        { ok: true, service: 'whoop-sim-relay', version: 'v9' },
        { headers: CORS_HEADERS }
      );
    }
    const match = url.pathname.match(/^\/room\/([A-Za-z0-9]{4,8})$/);
    if (match) {
      const code = normalizeRoomCode(match[1]);
      if (!code) {
        return new Response('Invalid room code', { status: 400, headers: CORS_HEADERS });
      }
      const stub = env.WHOOP_ROOMS.getByName(code);
      return stub.fetch(request);
    }
    return new Response('Not found', { status: 404, headers: CORS_HEADERS });
  },
};
