// Multiplayer Lobby modal and live race standings / countdown / podium UI for Whoop Sim v7.

import { DRONE_CLASSES, PILOT_COLORS } from './config.js';
import { MAP_ORDER, MAPS } from './maps.js';
import { generateRoomCode, normalizeRoomCode } from './net.js';
import { formatLapTime } from './race.js';

export class LobbyUI {
  constructor({
    settings,
    net,
    courseStore,
    onClose,
    onHostRoomUpdate,
    onStartRace,
    onStartDogfight,
    onSoloSkirmish,
    onStopSoloSkirmish,
    onSelectAircraft,
    onFreeFly,
    onProfileChange,
    onLeaveRoom,
  }) {
    this.settings = settings;
    this.net = net;
    this.courseStore = courseStore;
    this.onClose = onClose;
    this.onHostRoomUpdate = onHostRoomUpdate;
    this.onStartRace = onStartRace;
    this.onStartDogfight = onStartDogfight;
    this.onSoloSkirmish = onSoloSkirmish;
    this.onStopSoloSkirmish = onStopSoloSkirmish;
    this.onSelectAircraft = onSelectAircraft;
    this.onFreeFly = onFreeFly;
    this.onProfileChange = onProfileChange;
    this.onLeaveRoom = onLeaveRoom;

    this.open = false;
    this.podiumDismissed = false;
    this._trickToastTimer = 0;
    this._lastStandingsSig = '';
    this._lastPodiumSig = '';

    this.overlay = document.getElementById('lobby-overlay');
    this.statusBadge = document.getElementById('lobby-status-badge');
    this.btnClose = document.getElementById('btn-lobby-close');
    this.inputCallsign = document.getElementById('lobby-callsign');
    this.colorRow = document.getElementById('lobby-color-row');

    this.disconnectedView = document.getElementById('lobby-disconnected-view');
    this.btnCreate = document.getElementById('btn-lobby-create');
    this.inputJoinCode = document.getElementById('lobby-join-code');
    this.btnJoin = document.getElementById('btn-lobby-join');
    this.btnRelayToggle = document.getElementById('lobby-relay-toggle');
    this.relayWrap = document.getElementById('lobby-relay-wrap');
    this.inputRelayUrl = document.getElementById('lobby-relay-url');
    this.relayHint = document.getElementById('lobby-relay-hint');

    this.connectedView = document.getElementById('lobby-connected-view');
    this.elRoomCode = document.getElementById('lobby-room-code');
    this.btnCopyInvite = document.getElementById('btn-lobby-copy-invite');
    this.elRtt = document.getElementById('lobby-rtt');
    this.elPeerCount = document.getElementById('lobby-peer-count');
    this.elRoster = document.getElementById('lobby-roster');
    this.elHostPanel = document.getElementById('lobby-host-panel');
    this.elGuestSummary = document.getElementById('lobby-guest-summary');

    this.selMap = document.getElementById('lobby-map-select');
    this.selCourse = document.getElementById('lobby-course-select');
    this.selWeather = document.getElementById('lobby-weather-select');
    this.selMode = document.getElementById('lobby-mode-select');
    this.selSubMode = document.getElementById('lobby-submode-select');
    this.selLoadout = document.getElementById('lobby-loadout-select');
    this.selBots = document.getElementById('lobby-bots-select');
    this.selSkill = document.getElementById('lobby-skill-select');
    this.selLaps = document.getElementById('lobby-laps-select');
    this.selClassRule = document.getElementById('lobby-class-rule-select');
    this.aircraftRow = document.getElementById('lobby-aircraft-row');

    this.btnIronMesaDogfight = document.getElementById('btn-lobby-iron-mesa-df');
    this.btnCarrierFjordDogfight = document.getElementById('btn-lobby-carrier-fjord-df');
    this.btnStartDogfight = document.getElementById('btn-lobby-start-dogfight');
    this.btnSoloSkirmish = document.getElementById('btn-lobby-solo-skirmish');
    this.btnStopSkirmish = document.getElementById('btn-lobby-stop-skirmish');
    this.btnStartRace = document.getElementById('btn-lobby-start-race');
    this.btnFreeFly = document.getElementById('btn-lobby-free-fly');
    this.btnLeave = document.getElementById('btn-lobby-leave');
    this.btnFly = document.getElementById('btn-lobby-fly');
    this.elError = document.getElementById('lobby-error-msg');

    this.elHudLobbyBtn = document.getElementById('hud-lobby-btn');
    this.elCountdown = document.getElementById('mp-countdown');
    this.elCountdownText = document.getElementById('mp-countdown-text');
    this.elStandings = document.getElementById('mp-standings');
    this.elStandingsTitle = document.getElementById('mp-standings-title');
    this.elStandingsList = document.getElementById('mp-standings-list');
    this.elTrickToast = document.getElementById('mp-trick-toast');

    this.elPodium = document.getElementById('mp-podium');
    this.elPodiumTitle = document.getElementById('mp-podium-title');
    this.elPodiumMeta = document.getElementById('mp-podium-meta');
    this.elPodiumList = document.getElementById('mp-podium-list');
    this.btnPodiumRematch = document.getElementById('btn-podium-rematch');
    this.btnPodiumFree = document.getElementById('btn-podium-free');
    this.btnPodiumClose = document.getElementById('btn-podium-close');

    this._initControls();
  }

  _initControls() {
    if (this.selMap) {
      this.selMap.innerHTML = '';
      for (const id of MAP_ORDER) {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = MAPS[id].name;
        this.selMap.appendChild(opt);
      }
    }

    if (this.colorRow) {
      this.colorRow.innerHTML = '';
      for (const hex of PILOT_COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lobby-color-swatch';
        btn.style.background = hex;
        btn.dataset.color = hex;
        btn.title = hex;
        btn.addEventListener('click', () => {
          this.settings.set('pilotColor', hex);
          this._renderSwatches();
          this.onProfileChange?.();
        });
        this.colorRow.appendChild(btn);
      }
    }

    this.btnClose?.addEventListener('click', () => this.close());
    this.btnFly?.addEventListener('click', () => this.close());

    this.inputCallsign?.addEventListener('input', () => {
      const clean = String(this.inputCallsign.value || '')
        .replace(/[^A-Za-z0-9 _-]/g, '')
        .slice(0, 12);
      if (clean !== this.inputCallsign.value) {
        this.inputCallsign.value = clean;
      }
      this.settings.set('pilotCallsign', clean || 'PILOT');
      this.onProfileChange?.();
    });

    this.btnRelayToggle?.addEventListener('click', () => {
      if (this.relayWrap) {
        this.relayWrap.hidden = !this.relayWrap.hidden;
      }
    });

    this.inputRelayUrl?.addEventListener('change', () => {
      const val = (this.inputRelayUrl.value || '').trim();
      this.settings.set('relayUrl', val);
      this._syncRelayHint();
    });

    this.btnCreate?.addEventListener('click', () => {
      this.clearError();
      const code = generateRoomCode(4);
      this.connectToCode(code);
    });

    this.btnJoin?.addEventListener('click', () => {
      this.clearError();
      const code = normalizeRoomCode(this.inputJoinCode?.value || '');
      if (!code) {
        this.showError('Enter a valid 4 to 8 character room code or invite URL.');
        return;
      }
      this.connectToCode(code);
    });

    this.inputJoinCode?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.btnJoin?.click();
      }
    });

    this.btnCopyInvite?.addEventListener('click', async () => {
      if (!this.net.roomCode) return;
      const u = new URL(window.location.href);
      u.searchParams.set('room', this.net.roomCode);
      const customRelay = (this.settings.get('relayUrl') || '').trim();
      if (customRelay) u.searchParams.set('relay', customRelay);
      else u.searchParams.delete('relay');
      u.searchParams.delete('autoconnect');
      const link = u.toString();
      try {
        await navigator.clipboard.writeText(link);
        if (this.btnCopyInvite) this.btnCopyInvite.textContent = 'Copied Invite!';
      } catch {
        if (this.btnCopyInvite) this.btnCopyInvite.textContent = `Code: ${this.net.roomCode}`;
      }
      window.setTimeout(() => {
        if (this.btnCopyInvite) this.btnCopyInvite.textContent = 'Copy Invite Link';
      }, 1600);
    });

    const emitHostPatch = () => {
      if (!this.net.connected || !this.net.isHost) return;
      this.onHostRoomUpdate?.({
        mapId: this.selMap?.value,
        courseId: this.selCourse?.value || 'official',
        weatherMode: this.selWeather?.value || 'standard',
        mode: this.selMode?.value || 'free',
        spawnMode: this.selMode?.value === 'race' ? 'race' : 'free',
        laps: Number(this.selLaps?.value || 3),
        classRule: this.selClassRule?.value || 'open',
      });
    };

    this.selMap?.addEventListener('change', () => {
      this._populateCourses(this.selMap.value, 'official');
      emitHostPatch();
    });
    this.selCourse?.addEventListener('change', emitHostPatch);
    this.selWeather?.addEventListener('change', emitHostPatch);
    this.selMode?.addEventListener('change', emitHostPatch);
    this.selLaps?.addEventListener('change', emitHostPatch);
    this.selClassRule?.addEventListener('change', emitHostPatch);

    const aircraftBtns = this.aircraftRow?.querySelectorAll('[data-aircraft]') || [];
    for (const btn of aircraftBtns) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.aircraft;
        if (!id) return;
        this.onSelectAircraft?.(id);
        this.render();
      });
    }

    this.btnIronMesaDogfight?.addEventListener('click', () => {
      if (!this.net.connected || !this.net.isHost) return;
      this.podiumDismissed = false;
      this.onStartDogfight?.({
        killLimit: 10,
        loadout: this.selLoadout?.value || 'open',
        subMode: this.selSubMode?.value || 'ffa',
        botCount: Number(this.selBots?.value || 0),
        botSkill: this.selSkill?.value || 'ace',
        mapId: 'iron-mesa',
      });
    });

    this.btnCarrierFjordDogfight?.addEventListener('click', () => {
      if (!this.net.connected || !this.net.isHost) return;
      this.podiumDismissed = false;
      this.onStartDogfight?.({
        killLimit: 10,
        loadout: this.selLoadout?.value || 'open',
        subMode: this.selSubMode?.value || 'ffa',
        botCount: Number(this.selBots?.value || 0),
        botSkill: this.selSkill?.value || 'ace',
        mapId: 'carrier-fjord',
      });
    });

    this.btnStartDogfight?.addEventListener('click', () => {
      if (!this.net.connected || !this.net.isHost) return;
      this.podiumDismissed = false;
      this.onStartDogfight?.({
        killLimit: 10,
        loadout: this.selLoadout?.value || 'open',
        subMode: this.selSubMode?.value || 'ffa',
        botCount: Number(this.selBots?.value || 0),
        botSkill: this.selSkill?.value || 'ace',
      });
    });

    this.btnSoloSkirmish?.addEventListener('click', () => {
      this.podiumDismissed = false;
      const botCount = Math.max(1, Number(this.selBots?.value || 3));
      const botSkill = this.selSkill?.value || 'ace';
      const subMode = this.selSubMode?.value || 'ffa';
      this.onSoloSkirmish?.({
        mapId: this.settings.get('mapId'),
        subMode,
        botCount,
        botSkill,
      });
    });

    this.btnStopSkirmish?.addEventListener('click', () => {
      this.onStopSoloSkirmish?.();
      this.render();
    });

    this.btnStartRace?.addEventListener('click', () => {
      if (!this.net.connected || !this.net.isHost) return;
      const laps = Number(this.selLaps?.value || 3);
      this.podiumDismissed = false;
      this.onStartRace?.(laps);
    });

    this.btnFreeFly?.addEventListener('click', () => {
      if (!this.net.connected || !this.net.isHost) return;
      this.podiumDismissed = false;
      this.onFreeFly?.();
    });

    this.btnLeave?.addEventListener('click', () => {
      this.onLeaveRoom?.();
      this.render();
    });

    this.btnPodiumRematch?.addEventListener('click', () => {
      this.podiumDismissed = false;
      if (this.elPodium) this.elPodium.hidden = true;
      if (this.net.isHost) {
        if (this.net.roomSettings?.mode === 'dogfight' || this.net.roomDogfight?.winnerId) {
          const loadout = this.selLoadout?.value || 'open';
          this.onStartDogfight?.({ killLimit: this.net.roomDogfight?.killLimit || 10, loadout });
        } else {
          const laps = Number(this.selLaps?.value || this.net.roomSettings?.laps || 3);
          this.onStartRace?.(laps);
        }
      }
    });

    this.btnPodiumFree?.addEventListener('click', () => {
      this.podiumDismissed = true;
      if (this.elPodium) this.elPodium.hidden = true;
      if (this.net.isHost) {
        this.onFreeFly?.();
      }
    });

    this.btnPodiumClose?.addEventListener('click', () => {
      this.podiumDismissed = true;
      if (this.elPodium) this.elPodium.hidden = true;
    });
  }

  connectToCode(code) {
    const relayUrl = (this.settings.get('relayUrl') || '').trim();
    const callsign = this.settings.get('pilotCallsign') || 'PILOT';
    const color = this.settings.get('pilotColor') || '#2ee6c5';
    const droneId = this.settings.get('droneId') || 'whoop';
    this.net.connect({ relayUrl, roomCode: code, callsign, color, droneId });
    this.render();
  }

  prefillInvite({ roomCode = '', relayOverride = '' } = {}) {
    if (relayOverride && this.inputRelayUrl) {
      this.settings.set('relayUrl', relayOverride);
      this.inputRelayUrl.value = relayOverride;
      this._syncRelayHint();
    }
    if (roomCode && this.inputJoinCode) {
      this.inputJoinCode.value = roomCode;
    }
  }

  showError(msg) {
    if (!this.elError) return;
    this.elError.textContent = msg;
    this.elError.hidden = !msg;
  }

  clearError() {
    if (this.elError) {
      this.elError.hidden = true;
      this.elError.textContent = '';
    }
  }

  showTrickToast(callsign, trickName, points, color) {
    if (!this.elTrickToast) return;
    this.elTrickToast.textContent = `${callsign}: ${trickName.toUpperCase()} +${points}`;
    this.elTrickToast.style.borderColor = color || 'rgba(255, 94, 196, 0.55)';
    this.elTrickToast.hidden = false;
    this._trickToastTimer = 2.2;
  }

  show() {
    this.open = true;
    if (this.overlay) this.overlay.hidden = false;
    this.render();
  }

  close() {
    this.open = false;
    if (this.overlay) this.overlay.hidden = true;
    this.onClose?.();
  }

  toggle() {
    if (this.open) this.close();
    else this.show();
    return this.open;
  }

  _renderSwatches() {
    const activeColor = (this.settings.get('pilotColor') || '#2ee6c5').toLowerCase();
    const btns = this.colorRow?.querySelectorAll('.lobby-color-swatch') || [];
    for (const btn of btns) {
      btn.classList.toggle('active', btn.dataset.color === activeColor);
    }
  }

  _syncRelayHint() {
    const custom = (this.settings.get('relayUrl') || '').trim();
    if (this.relayHint) {
      this.relayHint.textContent = custom ? `Custom: ${custom}` : 'Default: Cloud Relay (Workers)';
    }
  }

  _populateCourses(mapId, selectedCourseId = 'official') {
    if (!this.selCourse) return;
    this.selCourse.innerHTML = '';
    const officialOpt = document.createElement('option');
    officialOpt.value = 'official';
    officialOpt.textContent = 'Official Course';
    this.selCourse.appendChild(officialOpt);
    const list = this.courseStore?.listCourses(mapId) || [];
    for (const c of list) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.name} (${c.gates.length}g)`;
      this.selCourse.appendChild(opt);
    }
    this.selCourse.value = this.selCourse.querySelector(`option[value="${selectedCourseId}"]`)
      ? selectedCourseId
      : 'official';
  }

  render() {
    if (this.inputCallsign && document.activeElement !== this.inputCallsign) {
      this.inputCallsign.value = this.settings.get('pilotCallsign') || 'PILOT';
    }
    if (this.inputRelayUrl && document.activeElement !== this.inputRelayUrl) {
      this.inputRelayUrl.value = this.settings.get('relayUrl') || '';
    }
    this._renderSwatches();
    this._syncRelayHint();
    const activeDroneId = this.settings.get('droneId');
    const aircraftBtns = this.aircraftRow?.querySelectorAll('[data-aircraft]') || [];
    for (const btn of aircraftBtns) {
      btn.classList.toggle('active', btn.dataset.aircraft === activeDroneId);
    }

    const status = this.net.status;
    if (this.statusBadge) {
      this.statusBadge.textContent = status.toUpperCase();
      this.statusBadge.dataset.state = status === 'connected' ? 'live' : 'none';
    }

    if (this.elHudLobbyBtn) {
      this.elHudLobbyBtn.classList.toggle('lobby-live', this.net.connected);
      this.elHudLobbyBtn.textContent = this.net.connected
        ? `LOBBY ${this.net.roomCode} (${this.net.peers.length})`
        : 'LOBBY';
    }

    if (!this.net.connected) {
      if (this.disconnectedView) this.disconnectedView.hidden = false;
      if (this.connectedView) this.connectedView.hidden = true;
      return;
    }

    if (this.disconnectedView) this.disconnectedView.hidden = true;
    if (this.connectedView) this.connectedView.hidden = false;
    if (this.elRoomCode) this.elRoomCode.textContent = this.net.roomCode;
    if (this.elRtt) this.elRtt.textContent = `PING ${this.net.rttMs || '--'}ms`;
    if (this.elPeerCount) this.elPeerCount.textContent = String(this.net.peers.length);

    if (this.elRoster) {
      this.elRoster.innerHTML = '';
      for (const peer of this.net.peers) {
        const li = document.createElement('li');
        li.className = 'lobby-peer-item';
        const left = document.createElement('div');
        left.className = 'lobby-peer-left';
        const dot = document.createElement('span');
        dot.className = 'lobby-peer-dot';
        dot.style.background = peer.color || '#2ee6c5';
        const name = document.createElement('span');
        const youTag = peer.id === this.net.localId ? ' (YOU)' : '';
        const hostTag = peer.id === this.net.hostId ? ' [HOST]' : '';
        name.textContent = `${peer.callsign}${youTag}${hostTag}`;
        left.append(dot, name);

        const meta = document.createElement('span');
        meta.className = 'lobby-peer-meta';
        meta.textContent = DRONE_CLASSES[peer.droneId]?.shortName || peer.droneId;
        li.append(left, meta);
        this.elRoster.appendChild(li);
      }
    }

    const rs = this.net.roomSettings || {};
    const isHost = this.net.isHost;
    if (this.elHostPanel) this.elHostPanel.hidden = !isHost;
    if (this.elGuestSummary) this.elGuestSummary.hidden = isHost;
    if (this.btnIronMesaDogfight) this.btnIronMesaDogfight.hidden = !isHost;
    if (this.btnStartDogfight) this.btnStartDogfight.hidden = !isHost;
    if (this.btnStartRace) this.btnStartRace.hidden = !isHost;
    if (this.btnFreeFly) this.btnFreeFly.hidden = !isHost;

    if (isHost) {
      if (this.selMap && rs.mapId) this.selMap.value = rs.mapId;
      const activeCourseId = this.courseStore?.getActiveCourseId(rs.mapId || this.settings.get('mapId')) || 'official';
      this._populateCourses(rs.mapId || this.settings.get('mapId'), activeCourseId);
      if (this.selWeather) this.selWeather.value = rs.weatherMode || 'standard';
      if (this.selMode) this.selMode.value = rs.mode || 'free';
      if (this.selLaps) this.selLaps.value = String(rs.laps || 3);
      if (this.selClassRule) this.selClassRule.value = rs.classRule || 'open';
    } else if (this.elGuestSummary) {
      const mapName = MAPS[rs.mapId]?.name || rs.mapId || 'Neon Bando';
      const courseName = rs.courseName || 'Official Course';
      const modeLabel =
        rs.mode === 'dogfight'
          ? 'Dogfight (WW2 Gunships)'
          : rs.mode === 'race'
            ? `Race (${rs.laps || 3} Laps)`
            : 'Free Fly';
      const classLabel = rs.classRule === 'match' ? `Match Host (${DRONE_CLASSES[rs.hostDroneId]?.shortName || 'WHOOP'})` : 'Open Class';
      this.elGuestSummary.textContent = `Map: ${mapName} | Course: ${courseName} | Mode: ${modeLabel} | Class: ${classLabel} | Waiting on host`;
    }
  }

  updateLive(dt, mpRace, gateCount, mpDogfight = null, soloSkirmish = null) {
    if (this._trickToastTimer > 0) {
      this._trickToastTimer = Math.max(0, this._trickToastTimer - dt);
      if (this._trickToastTimer === 0 && this.elTrickToast) {
        this.elTrickToast.hidden = true;
      }
    }

    if (this.btnStopSkirmish) {
      this.btnStopSkirmish.hidden = !soloSkirmish?.active;
    }

    if (this.elHudLobbyBtn) {
      this.elHudLobbyBtn.classList.toggle('lobby-live', this.net.connected);
      const nextLbl = this.net.connected
        ? `LOBBY ${this.net.roomCode} (${this.net.peers.length})`
        : 'LOBBY';
      if (this.elHudLobbyBtn.textContent !== nextLbl) {
        this.elHudLobbyBtn.textContent = nextLbl;
      }
    }

    const soloActive = Boolean(soloSkirmish?.active);
    if (!this.net.connected && !soloActive) {
      if (this.elCountdown) this.elCountdown.hidden = true;
      if (this.elStandings) this.elStandings.hidden = true;
      if (this.elPodium) this.elPodium.hidden = true;
      return;
    }

    if (soloActive && !this.net.connected) {
      if (this.elCountdown) this.elCountdown.hidden = true;
      if (this.elPodium) this.elPodium.hidden = true;
      if (this.elStandings) this.elStandings.hidden = false;
      if (this.elStandingsTitle) {
        this.elStandingsTitle.textContent =
          soloSkirmish.subMode === 'coop'
            ? `CO-OP WAVE ${soloSkirmish.wave} | BOTS: ${soloSkirmish.botsAlive}`
            : `SOLO SKIRMISH | ${soloSkirmish.kills}K / ${soloSkirmish.deaths}D`;
      }
      if (this.elStandingsList) {
        const sig = `solo|${soloSkirmish.wave}|${soloSkirmish.kills}|${soloSkirmish.deaths}|${soloSkirmish.botsAlive}`;
        if (sig !== this._lastStandingsSig) {
          this._lastStandingsSig = sig;
          this.elStandingsList.innerHTML = '';
          const li = document.createElement('li');
          li.className = 'mp-standing-row';
          li.textContent = `YOU: ${soloSkirmish.kills}K / ${soloSkirmish.deaths}D | HOSTILES UP: ${soloSkirmish.botsAlive}`;
          this.elStandingsList.appendChild(li);
        }
      }
      return;
    }

    // Countdown overlay
    if (mpRace.phase === 'countdown') {
      const remMs = mpRace.startServerTime - this.net.getServerTime();
      const sec = Math.max(1, Math.ceil(remMs / 1000));
      if (this.elCountdown) this.elCountdown.hidden = false;
      if (this.elCountdownText) {
        this.elCountdownText.textContent = remMs <= 200 ? 'GO!' : String(Math.min(3, sec));
        this.elCountdownText.classList.toggle('go', remMs <= 200);
      }
    } else if (mpRace.goBannerTimer > 0) {
      if (this.elCountdown) this.elCountdown.hidden = false;
      if (this.elCountdownText) {
        this.elCountdownText.textContent = 'GO!';
        this.elCountdownText.classList.add('go');
      }
    } else if (this.elCountdown) {
      this.elCountdown.hidden = true;
    }

    // Standings pill during Dogfight or Race
    const dfActive = Boolean(mpDogfight?.active);
    const dfFinished = Boolean(mpDogfight?.winnerId);
    const showRaceStandings =
      !dfActive &&
      (mpRace.phase === 'countdown' || mpRace.phase === 'racing' || mpRace.phase === 'finished');
    const showStandings = dfActive || showRaceStandings;

    if (this.elStandings) {
      this.elStandings.hidden = !showStandings;
    }
    if (showStandings && this.elStandingsList) {
      if (dfActive) {
        const rows = mpDogfight.scores || [];
        const sig = `df|${mpDogfight.subMode}|${mpDogfight.wave}|${mpDogfight.zoneIndex}|${mpDogfight.teamScores?.blue || 0}:${mpDogfight.teamScores?.red || 0}|${mpDogfight.killLimit}|${rows
          .map((r) => {
            const dId = this.net.peers.find((p) => p.id === r.id)?.droneId || '';
            return `${r.id}:${dId}:${r.kills}:${r.deaths}:${r.points || 0}:${r.hp}`;
          })
          .join(',')}`;
        if (sig !== this._lastStandingsSig) {
          this._lastStandingsSig = sig;
          if (this.elStandingsTitle) {
            if (mpDogfight.subMode === 'tdm') {
              this.elStandingsTitle.textContent = `TDM BLU ${mpDogfight.teamScores?.blue || 0} - ${mpDogfight.teamScores?.red || 0} RED | ${this.net.roomCode}`;
            } else if (mpDogfight.subMode === 'coop') {
              this.elStandingsTitle.textContent = `CO-OP WAVE ${mpDogfight.wave || 1} | ${this.net.roomCode}`;
            } else if (mpDogfight.subMode === 'koth') {
              this.elStandingsTitle.textContent = `KING OF SKY (TO ${(mpDogfight.killLimit || 10) * 10}) | ${this.net.roomCode}`;
            } else {
              this.elStandingsTitle.textContent = `DOGFIGHT (TO ${mpDogfight.killLimit}) | ${this.net.roomCode}`;
            }
          }
          this.elStandingsList.innerHTML = '';
          rows.forEach((r, idx) => {
            const peer = this.net.peers.find((p) => p.id === r.id);
            const clsTag = DRONE_CLASSES[peer?.droneId]?.shortName || '';
            const li = document.createElement('li');
            li.className = 'mp-standing-row';
            const left = document.createElement('span');
            left.className = 'mp-standing-name';
            const dot = document.createElement('span');
            dot.className = 'lobby-peer-dot';
            dot.style.background = r.color || '#2ee6c5';
            const txt = document.createElement('span');
            txt.textContent = `P${idx + 1} ${r.callsign}`;
            left.append(dot, txt);

            const meta = document.createElement('span');
            meta.className = 'mp-standing-meta';
            meta.textContent = `${clsTag ? `${clsTag} ` : ''}${r.kills}K / ${r.deaths}D`;
            li.append(left, meta);
            this.elStandingsList.appendChild(li);
          });
        }
      } else {
        const rows = mpRace.standings || [];
        const sig = `${mpRace.phase}|${mpRace.laps}|${rows
          .map((r) => `${r.id}:${r.lap}:${r.gateIndex}:${r.finished ? r.totalMs : r.gatesPassed}`)
          .join(',')}`;
        if (sig !== this._lastStandingsSig) {
          this._lastStandingsSig = sig;
          if (this.elStandingsTitle) {
            this.elStandingsTitle.textContent =
              mpRace.phase === 'finished'
                ? `ROOM ${this.net.roomCode} FINISHED`
                : `RACE ${mpRace.laps} LAPS | ${this.net.roomCode}`;
          }
          this.elStandingsList.innerHTML = '';
          rows.forEach((r, idx) => {
            const li = document.createElement('li');
            li.className = 'mp-standing-row';
            const left = document.createElement('span');
            left.className = 'mp-standing-name';
            const dot = document.createElement('span');
            dot.className = 'lobby-peer-dot';
            dot.style.background = r.color || '#2ee6c5';
            const txt = document.createElement('span');
            txt.textContent = `P${idx + 1} ${r.callsign}`;
            left.append(dot, txt);

            const meta = document.createElement('span');
            meta.className = 'mp-standing-meta';
            meta.textContent = r.finished
              ? formatLapTime(r.totalMs)
              : `L${r.lap} G${Math.min(gateCount, (r.gateIndex || 0) + 1)}`;
            li.append(left, meta);
            this.elStandingsList.appendChild(li);
          });
        }
      }
    }

    // Podium modal (Dogfight Victory or Race Results)
    const showRacePodium =
      !dfActive &&
      !dfFinished &&
      (mpRace.localFinished || mpRace.phase === 'finished') &&
      mpRace.phase !== 'lobby' &&
      mpRace.phase !== 'countdown';
    const showPodium = !this.podiumDismissed && (dfFinished || showRacePodium);
    if (this.elPodium) {
      this.elPodium.hidden = !showPodium;
    }
    if (showPodium && this.elPodiumList) {
      if (dfFinished) {
        const rows = mpDogfight.scores || [];
        const sig = `df_pod|${mpDogfight.winnerId}|${rows.map((r) => `${r.id}:${r.kills}:${r.deaths}`).join('|')}`;
        if (sig !== this._lastPodiumSig) {
          this._lastPodiumSig = sig;
          if (this.elPodiumTitle) this.elPodiumTitle.textContent = 'Dogfight Victory';
          if (this.elPodiumMeta) this.elPodiumMeta.textContent = `${this.net.roomCode} | TO ${mpDogfight.killLimit}`;
          if (this.btnPodiumRematch) this.btnPodiumRematch.hidden = !this.net.isHost;
          if (this.btnPodiumFree) this.btnPodiumFree.hidden = !this.net.isHost;
          this.elPodiumList.innerHTML = '';
          rows.forEach((r, idx) => {
            const row = document.createElement('div');
            row.className = `mp-podium-row${idx === 0 ? ' winner' : ''}`;
            const left = document.createElement('span');
            left.textContent = `P${idx + 1}  ${r.callsign}`;
            const right = document.createElement('span');
            right.textContent = `${r.kills} Kills / ${r.deaths} Deaths`;
            row.append(left, right);
            this.elPodiumList.appendChild(row);
          });
        }
      } else {
        const rows = mpRace.standings || [];
        const sig = rows.map((r) => `${r.id}:${r.finished}:${r.totalMs}:${r.gatesPassed}`).join('|');
        if (sig !== this._lastPodiumSig) {
          this._lastPodiumSig = sig;
          if (this.elPodiumTitle) this.elPodiumTitle.textContent = 'Race Results';
          if (this.elPodiumMeta) {
            this.elPodiumMeta.textContent = `${this.net.roomCode} | ${mpRace.laps} LAPS`;
          }
          if (this.btnPodiumRematch) this.btnPodiumRematch.hidden = !this.net.isHost;
          if (this.btnPodiumFree) this.btnPodiumFree.hidden = !this.net.isHost;
          this.elPodiumList.innerHTML = '';
          rows.forEach((r, idx) => {
            const row = document.createElement('div');
            row.className = `mp-podium-row${idx === 0 && r.finished ? ' winner' : ''}`;
            const left = document.createElement('span');
            left.textContent = `P${idx + 1}  ${r.callsign} (${DRONE_CLASSES[r.droneId]?.shortName || r.droneId})`;
            const right = document.createElement('span');
            right.textContent = r.finished
              ? `${formatLapTime(r.totalMs)}${r.bestLapMs ? ` (Best ${formatLapTime(r.bestLapMs)})` : ''}`
              : `Racing L${r.lap} G${(r.gateIndex || 0) + 1}`;
            row.append(left, right);
            this.elPodiumList.appendChild(row);
          });
        }
      }
    }
  }
}
