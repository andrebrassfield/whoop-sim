// Zero-build native WebSocket multiplayer client for Whoop Sim v7.
// Connects only when the pilot creates or joins a room (solo flight stays 100% offline).

import { DEFAULT_RELAY_URL, DRONE_CLASS_ORDER } from './config.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const POSE_PACKET_BYTES = 32;
const POSE_SEND_INTERVAL_S = 0.05; // 20 Hz pose stream

function clampInt16(v) {
  return Math.max(-32767, Math.min(32767, Math.round(v)));
}

export function generateRoomCode(len = 4) {
  let code = '';
  for (let i = 0; i < len; i += 1) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return code;
}

export function normalizeRoomCode(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  try {
    if (/^https?:\/\//i.test(str) || str.includes('room=')) {
      const u = new URL(str.startsWith('http') ? str : `https://local.test/?${str.replace(/^\?/, '')}`);
      const q = u.searchParams.get('room');
      if (q) {
        const clean = q.toUpperCase().replace(/[^A-Z0-9]/g, '');
        return clean.length >= 4 && clean.length <= 8 ? clean : '';
      }
      const m = u.pathname.match(/\/room\/([A-Za-z0-9]{4,8})/);
      if (m) return m[1].toUpperCase();
    }
  } catch {
    // Fall through to raw normalization
  }
  const clean = str.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length >= 4 && clean.length <= 8 ? clean : '';
}

export function parseRoomInviteFromLocation() {
  if (typeof window === 'undefined' || !window.location) {
    return { roomCode: '', relayOverride: '', autoconnect: false };
  }
  const params = new URLSearchParams(window.location.search || '');
  const roomCode = normalizeRoomCode(params.get('room') || '');
  const relayRaw = (params.get('relay') || '').trim();
  const relayOverride = /^wss?:\/\//i.test(relayRaw) ? relayRaw : '';
  const autoconnect = params.get('autoconnect') === '1';
  return { roomCode, relayOverride, autoconnect };
}

export function resolveRelayWsUrl(relayUrlSetting, roomCode) {
  let base = (relayUrlSetting || '').trim() || DEFAULT_RELAY_URL;
  base = base.replace(/\/+$/, '');
  if (base.startsWith('https://')) base = `wss://${base.slice(8)}`;
  else if (base.startsWith('http://')) base = `ws://${base.slice(7)}`;
  if (!/^wss?:\/\//i.test(base)) base = DEFAULT_RELAY_URL;
  return `${base}/room/${roomCode}`;
}

export class MultiplayerClient {
  constructor({
    onStatus = null,
    onRoomState = null,
    onPose = null,
    onStandings = null,
    onDogfightEvent = null,
    onCombatFx = null,
    onBotSync = null,
    onBotHit = null,
    onDestructibleHit = null,
    onEvent = null,
    onError = null,
  } = {}) {
    this.onStatus = onStatus;
    this.onRoomState = onRoomState;
    this.onPose = onPose;
    this.onStandings = onStandings;
    this.onDogfightEvent = onDogfightEvent;
    this.onCombatFx = onCombatFx;
    this.onBotSync = onBotSync;
    this.onBotHit = onBotHit;
    this.onDestructibleHit = onDestructibleHit;
    this.onEvent = onEvent;
    this.onError = onError;

    this.ws = null;
    this.status = 'offline'; // 'offline' | 'connecting' | 'connected' | 'reconnecting'
    this.connected = false;
    this.roomCode = '';
    this.relayBaseUrl = '';
    this.localId = '';
    this.localSlot = 0;
    this.hostId = '';
    this.isHost = false;
    this.peers = [];
    this.roomSettings = null;
    this.roomRace = null;
    this.roomDogfight = null;

    this.rttMs = 0;
    this.serverTimeOffsetMs = 0;
    this._pingTimer = 0;
    this._reconnectTimer = 0;
    this._reconnectAttempts = 0;
    this._manualClose = false;
    this._connectGen = 0;

    this._profile = {
      callsign: 'PILOT',
      color: '#2ee6c5',
      droneId: 'whoop',
    };

    // Pre-allocated 32-byte binary pose buffer (zero GC in flight loop)
    this._txBuf = new ArrayBuffer(POSE_PACKET_BYTES);
    this._txView = new DataView(this._txBuf);
    this._txSeq = 0;
    this._poseAccum = 0;

    // Reusable RX scratch object
    this._rxPose = {
      slot: 0,
      seq: 0,
      x: 0,
      y: 0,
      z: 0,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      vx: 0,
      vy: 0,
      vz: 0,
      throttle: 0,
      flags: 0,
      isFiring: false,
      droneId: 'whoop',
    };
  }

  getServerTime() {
    return Date.now() + this.serverTimeOffsetMs;
  }

  _setStatus(next) {
    this.status = next;
    this.connected = next === 'connected';
    this.onStatus?.(next);
  }

  connect({ relayUrl = '', roomCode, callsign = 'PILOT', color = '#2ee6c5', droneId = 'whoop' }) {
    const code = normalizeRoomCode(roomCode);
    if (!code) {
      this.onError?.('Enter a valid 4 to 8 character room code.');
      return false;
    }

    this._cleanupSocketOnly();
    this._manualClose = false;
    this._reconnectAttempts = 0;
    this.roomCode = code;
    this.relayBaseUrl = relayUrl || '';
    this._profile = {
      callsign: String(callsign || 'PILOT').slice(0, 12),
      color: color || '#2ee6c5',
      droneId: droneId || 'whoop',
    };
    this._openSocket();
    return true;
  }

  _openSocket() {
    const gen = ++this._connectGen;
    const url = resolveRelayWsUrl(this.relayBaseUrl, this.roomCode);
    this._setStatus(this._reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    let ws;
    try {
      ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
    } catch (err) {
      this.onError?.(err?.message || 'Could not open WebSocket.');
      this._setStatus('offline');
      return;
    }
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (gen !== this._connectGen) return;
      this._reconnectAttempts = 0;
      this._sendJson({
        type: 'hello',
        callsign: this._profile.callsign,
        color: this._profile.color,
        droneId: this._profile.droneId,
      });
      this._sendPing();
      this._startPingLoop();
    });

    ws.addEventListener('message', (event) => {
      if (gen !== this._connectGen) return;
      if (event.data instanceof ArrayBuffer) {
        this._handleBinary(event.data);
      } else if (typeof event.data === 'string') {
        this._handleJson(event.data);
      }
    });

    ws.addEventListener('close', (event) => {
      if (gen !== this._connectGen) return;
      this._stopTimers();
      this.ws = null;
      if (this._manualClose || event.code === 4001) {
        this._resetSessionState();
        this._setStatus('offline');
        return;
      }
      if (this._reconnectAttempts < 4) {
        this._reconnectAttempts += 1;
        const delayMs = Math.min(5000, 800 * Math.pow(2, this._reconnectAttempts - 1));
        this._setStatus('reconnecting');
        this._reconnectTimer = window.setTimeout(() => {
          if (!this._manualClose && gen === this._connectGen) {
            this._openSocket();
          }
        }, delayMs);
      } else {
        this._resetSessionState();
        this._setStatus('offline');
        this.onError?.('Disconnected from lobby relay.');
      }
    });

    ws.addEventListener('error', () => {
      if (gen !== this._connectGen) return;
      if (!this.connected && this._reconnectAttempts === 0) {
        this.onError?.('Unable to reach multiplayer relay.');
      }
    });
  }

  _resetSessionState() {
    this.localId = '';
    this.localSlot = 0;
    this.hostId = '';
    this.isHost = false;
    this.peers = [];
    this.roomSettings = null;
    this.roomRace = null;
    this.roomDogfight = null;
  }

  _stopTimers() {
    if (this._pingTimer) {
      window.clearInterval(this._pingTimer);
      this._pingTimer = 0;
    }
    if (this._reconnectTimer) {
      window.clearTimeout(this._reconnectTimer);
      this._reconnectTimer = 0;
    }
  }

  _cleanupSocketOnly() {
    this._connectGen += 1;
    this._stopTimers();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Reconnect');
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }

  disconnect() {
    this._manualClose = true;
    this._cleanupSocketOnly();
    this.roomCode = '';
    this._resetSessionState();
    this._setStatus('offline');
  }

  _startPingLoop() {
    if (this._pingTimer) window.clearInterval(this._pingTimer);
    this._pingTimer = window.setInterval(() => {
      this._sendPing();
    }, 2000);
  }

  _sendPing() {
    this._sendJson({ type: 'ping', t: Date.now() });
  }

  _sendJson(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  _handleJson(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'pong') {
      const now = Date.now();
      const rtt = Math.max(0, Math.min(2000, now - (msg.t || now)));
      this.rttMs = this.rttMs > 0 ? Math.round(this.rttMs * 0.65 + rtt * 0.35) : Math.round(rtt);
      if (Number.isFinite(msg.serverTime)) {
        const estOffset = msg.serverTime - (now - rtt * 0.5);
        this.serverTimeOffsetMs =
          this.serverTimeOffsetMs !== 0
            ? Math.round(this.serverTimeOffsetMs * 0.7 + estOffset * 0.3)
            : Math.round(estOffset);
      }
      return;
    }

    if (msg.type === 'welcome') {
      this.localId = msg.id || '';
      this.localSlot = Number(msg.slot) || 0;
      this.hostId = msg.hostId || '';
      this.isHost = Boolean(this.localId && this.localId === this.hostId);
      if (Number.isFinite(msg.serverTime)) {
        this.serverTimeOffsetMs = Math.round(msg.serverTime - Date.now());
      }
      this._setStatus('connected');
      return;
    }

    if (msg.type === 'room_state') {
      this.hostId = msg.hostId || '';
      this.isHost = Boolean(this.localId && this.localId === this.hostId);
      this.peers = Array.isArray(msg.peers) ? msg.peers : [];
      this.roomSettings = msg.settings || null;
      this.roomRace = msg.race || null;
      this.roomDogfight = msg.dogfight || null;
      const me = this.peers.find((p) => p.id === this.localId);
      if (me) this.localSlot = me.slot;
      this.onRoomState?.(msg);
      return;
    }

    if (msg.type === 'race_standings') {
      if (this.roomRace) {
        this.roomRace.phase = msg.phase;
        this.roomRace.laps = msg.laps;
        this.roomRace.startServerTime = msg.startServerTime;
        this.roomRace.standings = msg.standings;
      }
      this.onStandings?.(msg);
      return;
    }

    if (msg.type === 'dogfight_event') {
      if (this.roomDogfight && Array.isArray(msg.scores)) {
        this.roomDogfight.scores = msg.scores;
      }
      if (this.roomDogfight && msg.winnerId !== undefined) {
        this.roomDogfight.winnerId = msg.winnerId;
        if (msg.winnerId) this.roomDogfight.active = false;
      }
      if (this.roomDogfight && msg.teamScores) {
        this.roomDogfight.teamScores = msg.teamScores;
      }
      if (this.roomDogfight && Number.isFinite(msg.zoneIndex)) {
        this.roomDogfight.zoneIndex = msg.zoneIndex;
      }
      this.onDogfightEvent?.(msg);
      return;
    }

    if (msg.type === 'combat_fx') {
      this.onCombatFx?.(msg);
      return;
    }

    if (msg.type === 'bot_sync') {
      this.onBotSync?.(msg);
      return;
    }

    if (msg.type === 'bot_hit') {
      this.onBotHit?.(msg);
      return;
    }

    if (msg.type === 'destructible_hit') {
      this.onDestructibleHit?.(msg);
      return;
    }

    if (msg.type === 'event') {
      this.onEvent?.(msg);
      return;
    }

    if (msg.type === 'error') {
      this.onError?.(msg.message || 'Room error.');
    }
  }

  _handleBinary(buf) {
    if (buf.byteLength !== POSE_PACKET_BYTES) return;
    const dv = new DataView(buf);
    if (dv.getUint8(0) !== 1) return;

    const p = this._rxPose;
    p.slot = dv.getUint8(1);
    p.seq = dv.getUint16(2, true);
    p.x = dv.getFloat32(4, true);
    p.y = dv.getFloat32(8, true);
    p.z = dv.getFloat32(12, true);
    p.qx = dv.getInt16(16, true) / 32767;
    p.qy = dv.getInt16(18, true) / 32767;
    p.qz = dv.getInt16(20, true) / 32767;
    const qSq = p.qx * p.qx + p.qy * p.qy + p.qz * p.qz;
    p.qw = Math.sqrt(Math.max(0, 1 - qSq));
    p.vx = dv.getInt16(22, true) / 256;
    p.vy = dv.getInt16(24, true) / 256;
    p.vz = dv.getInt16(26, true) / 256;
    p.throttle = dv.getUint8(28) / 255;
    p.flags = dv.getUint8(29);
    p.isFiring = (p.flags & 8) !== 0;
    p.isSmoking = (p.flags & 16) !== 0;
    p.isVtolJetMode = (p.flags & 32) !== 0;
    const droneIdx = dv.getUint8(30);
    p.droneId = DRONE_CLASS_ORDER[droneIdx] || 'whoop';
    p.vtolBlend = dv.getUint8(31) / 255;
    this.onPose?.(p);
  }

  sendPose(dt, physics, droneId, isRacing = false, isFiring = false, isSmoking = false, force = false) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this._poseAccum += dt;
    if (!force && this._poseAccum < POSE_SEND_INTERVAL_S) return;
    this._poseAccum = 0;

    let qx = physics.quaternion.x;
    let qy = physics.quaternion.y;
    let qz = physics.quaternion.z;
    if (physics.quaternion.w < 0) {
      qx = -qx;
      qy = -qy;
      qz = -qz;
    }

    const flags =
      (physics.crashed ? 1 : 0) |
      (physics.mode === 'acro' ? 2 : 0) |
      (isRacing ? 4 : 0) |
      (isFiring ? 8 : 0) |
      (isSmoking ? 16 : 0) |
      (physics.vtolJetMode ? 32 : 0);
    const droneIdx = Math.max(0, DRONE_CLASS_ORDER.indexOf(droneId));

    const dv = this._txView;
    this._txSeq = (this._txSeq + 1) & 0xffff;
    dv.setUint8(0, 1);
    dv.setUint8(1, this.localSlot & 0xff);
    dv.setUint16(2, this._txSeq, true);
    dv.setFloat32(4, physics.position.x, true);
    dv.setFloat32(8, physics.position.y, true);
    dv.setFloat32(12, physics.position.z, true);
    dv.setInt16(16, clampInt16(qx * 32767), true);
    dv.setInt16(18, clampInt16(qy * 32767), true);
    dv.setInt16(20, clampInt16(qz * 32767), true);
    dv.setInt16(22, clampInt16(physics.velocity.x * 256), true);
    dv.setInt16(24, clampInt16(physics.velocity.y * 256), true);
    dv.setInt16(26, clampInt16(physics.velocity.z * 256), true);
    dv.setUint8(28, Math.max(0, Math.min(255, Math.round((physics.throttle || 0) * 255))));
    dv.setUint8(29, flags);
    dv.setUint8(30, droneIdx);
    dv.setUint8(31, Math.max(0, Math.min(255, Math.round((physics.vtolBlend || 0) * 255))));

    try {
      this.ws.send(this._txBuf);
    } catch {
      // Ignore send errors on closing socket
    }
  }

  sendProfile({ callsign, color, droneId }) {
    this._profile = {
      callsign: String(callsign || this._profile.callsign).slice(0, 12),
      color: color || this._profile.color,
      droneId: droneId || this._profile.droneId,
    };
    return this._sendJson({ type: 'update_profile', ...this._profile });
  }

  sendRoomUpdate(settingsPatch) {
    return this._sendJson({ type: 'update_room', settings: settingsPatch });
  }

  sendRaceStart(laps = 3) {
    return this._sendJson({ type: 'race_start', laps });
  }

  sendRaceAbort() {
    return this._sendJson({ type: 'race_abort' });
  }

  sendRaceProgress(progress) {
    return this._sendJson({ type: 'race_progress', ...progress });
  }

  sendEvent(eventData) {
    return this._sendJson({ type: 'event', ...eventData });
  }

  sendDogfightStart(opts = 10) {
    if (typeof opts === 'number') {
      return this._sendJson({ type: 'dogfight_start', killLimit: opts, loadout: 'open' });
    }
    return this._sendJson({
      type: 'dogfight_start',
      killLimit: opts?.killLimit || 10,
      loadout: opts?.loadout || 'open',
      subMode: opts?.subMode || 'ffa',
      botCount: opts?.botCount ?? 0,
      botSkill: opts?.botSkill || 'ace',
      mapId: opts?.mapId || '',
    });
  }

  sendDogfightHit({ targetId, dmg = 20, x = 0, y = 0, z = 0 }) {
    return this._sendJson({ type: 'dogfight_hit', targetId, dmg, x, y, z });
  }

  sendDogfightRespawn() {
    return this._sendJson({ type: 'dogfight_respawn' });
  }

  sendDogfightRepair(hp) {
    return this._sendJson({ type: 'dogfight_repair', hp });
  }

  sendCombatFx(fxData) {
    return this._sendJson({ type: 'combat_fx', ...fxData });
  }

  sendBotSync(bots) {
    return this._sendJson({ type: 'bot_sync', bots });
  }

  sendBotHit({ botId, dmg = 20, x = 0, y = 0, z = 0 }) {
    return this._sendJson({ type: 'bot_hit', botId, dmg, x, y, z });
  }

  sendDestructibleHit({ id, dmg = 20, destroyed = false }) {
    return this._sendJson({ type: 'destructible_hit', id, dmg, destroyed });
  }

  sendKothScore(points = 1) {
    return this._sendJson({ type: 'koth_score', points });
  }
}
