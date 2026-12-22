(function () {
  const { PLAYER_COLORS, WEAPONS } = window.SkyfireConstants;
  const { GameSimulation } = window.SkyfireSimulation;

  const canvas = document.getElementById('gameCanvas');
  const renderer = new GameRenderer(canvas);
  const sound = new SoundEngine();

  // UI refs
  const menuOverlay = document.getElementById('menuOverlay');
  const settingsOverlay = document.getElementById('settingsOverlay');
  const lobbyOverlay = document.getElementById('lobbyOverlay');
  const hud = document.getElementById('hud');
  const touchControls = document.getElementById('touchControls');
  const scoreboardOverlay = document.getElementById('scoreboardOverlay');
  const endOverlay = document.getElementById('endOverlay');

  const playerNameInput = document.getElementById('playerName');
  const colorSwatches = document.getElementById('colorSwatches');
  const mapSelect = document.getElementById('mapSelect');
  const modeSelect = document.getElementById('modeSelect');
  const roomCodeInput = document.getElementById('roomCodeInput');
  const menuStatus = document.getElementById('menuStatus');
  const inviteBanner = document.getElementById('inviteBanner');
  const inviteLinkBox = document.getElementById('inviteLinkBox');
  const lobbyStatus = document.getElementById('lobbyStatus');
  const serverUrlInput = document.getElementById('serverUrlInput');
  const rotateHint = document.getElementById('rotateHint');
  let dismissRotate = false;
  let cachedLanUrl = null;

  const lobbyCodeEl = document.getElementById('lobbyCode');
  const lobbyPlayersEl = document.getElementById('lobbyPlayers');
  const lobbyMapSelect = document.getElementById('lobbyMapSelect');
  const lobbyModeSelect = document.getElementById('lobbyModeSelect');
  const lobbyBotSelect = document.getElementById('lobbyBotSelect');
  const lobbyTimeSelect = document.getElementById('lobbyTimeSelect');
  const btnStartMatch = document.getElementById('btnStartMatch');
  const hostControls = document.getElementById('hostControls');

  const hudHpFill = document.getElementById('hudHpFill');
  const hudHpText = document.getElementById('hudHpText');
  const hudFuelFill = document.getElementById('hudFuelFill');
  const hudFuelText = document.getElementById('hudFuelText');
  const hudTimer = document.getElementById('hudTimer');
  const hudScoreLeft = document.getElementById('hudScoreLeft');
  const hudScoreRight = document.getElementById('hudScoreRight');
  const hudWeaponName = document.getElementById('hudWeaponName');
  const hudAmmo = document.getElementById('hudAmmo');
  const hudGrenades = document.getElementById('hudGrenades');
  const killFeedEl = document.getElementById('killFeed');
  const respawnBanner = document.getElementById('respawnBanner');
  const respawnTime = document.getElementById('respawnTime');
  const scoreboardBody = document.getElementById('scoreboardBody');
  const sbModeLabel = document.getElementById('sbModeLabel');
  const winnerText = document.getElementById('winnerText');
  const endScoreBody = document.getElementById('endScoreBody');

  // State
  let selectedColor = Number(localStorage.getItem('skyfire_color') || 0) % PLAYER_COLORS.length;
  playerNameInput.value = localStorage.getItem('skyfire_name') || `Pilot${Math.floor(10 + Math.random() * 89)}`;
  let customServerUrl = localStorage.getItem('skyfire_server_url') || '';
  serverUrlInput.value = customServerUrl;

  let ws = null;
  let localPlayerId = 'local';
  let currentRoomCode = null;
  let hostId = null;
  let isOfflineMode = false;
  let offlineSim = null;
  let inGame = false;
  let latestSnapshot = null;
  let prevSnapshot = null;
  let lastSnapshotTime = performance.now();
  let targetZoom = 1.0;

  let showTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  let scoreboardVisible = false;

  // Input state
  const keys = {};
  const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2, down: false, active: false };
  const inputState = {
    moveX: 0,
    moveY: 0,
    jump: false,
    aimAngle: 0,
    shoot: false,
    grenade: false,
    melee: false,
    reload: false,
    switchWeapon: false,
    selectSlot: -1,
  };

  // Virtual touch sticks
  const moveStickState = { id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
  const aimStickState = { id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
  const moveStickEl = document.getElementById('moveStick');
  const moveKnobEl = document.getElementById('moveKnob');
  const aimStickEl = document.getElementById('aimStick');
  const aimKnobEl = document.getElementById('aimKnob');

  // Build color swatches
  PLAYER_COLORS.forEach((col, i) => {
    const btn = document.createElement('button');
    btn.className = `swatch${i === selectedColor ? ' active' : ''}`;
    btn.style.background = col.body;
    btn.title = col.name;
    btn.addEventListener('click', () => {
      selectedColor = i;
      localStorage.setItem('skyfire_color', String(i));
      document.querySelectorAll('.swatch').forEach((el, idx) => {
        el.classList.toggle('active', idx === i);
      });
    });
    colorSwatches.appendChild(btn);
  });

  function saveProfile() {
    const name = playerNameInput.value.trim().slice(0, 14) || 'Soldier';
    localStorage.setItem('skyfire_name', name);
    return name;
  }

  function getWsUrl() {
    if (customServerUrl && customServerUrl.trim()) {
      return customServerUrl.trim().replace(/^http/, 'ws');
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host || 'localhost:3000';
    return `${proto}//${host}`;
  }

  function connectWebSocket() {
    return new Promise((resolve, reject) => {
      if (ws && ws.readyState === WebSocket.OPEN) return resolve(ws);
      if (ws) {
        try {
          ws.close();
        } catch {}
      }
      const url = getWsUrl();
      menuStatus.textContent = `Connecting to ${url}...`;
      const socket = new WebSocket(url);
      ws = socket;

      const timer = setTimeout(() => {
        if (socket.readyState !== WebSocket.OPEN) {
          socket.close();
          reject(new Error('Could not reach multiplayer server. Check URL or play Offline vs Bots.'));
        }
      }, 5000);

      socket.onopen = () => {
        clearTimeout(timer);
        menuStatus.textContent = '';
        resolve(socket);
      };

      socket.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Server unreachable. Play Offline vs Bots or check Server Settings.'));
      };

      socket.onclose = () => {
        if (!isOfflineMode && currentRoomCode) {
          menuStatus.textContent = 'Disconnected from server.';
          returnToMenu();
        }
      };

      socket.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        handleServerMessage(msg);
      };
    });
  }

  function sendWs(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function handleServerMessage(msg) {
    switch (msg.type) {
      case 'welcome':
        localPlayerId = msg.playerId;
        break;
      case 'joined_room':
        currentRoomCode = msg.code;
        hostId = msg.hostId;
        localPlayerId = msg.playerId;
        menuOverlay.classList.add('hidden');
        lobbyOverlay.classList.remove('hidden');
        endOverlay.classList.add('hidden');
        lobbyStatus.textContent = '';
        break;
      case 'room_state':
        updateLobbyUI(msg);
        break;
      case 'snapshot':
        handleSnapshot(msg.data);
        break;
      case 'error':
        menuStatus.textContent = msg.message || 'Error joining room.';
        lobbyStatus.textContent = msg.message || '';
        break;
    }
  }

  function updateLobbyUI(state) {
    hostId = state.hostId;
    lobbyCodeEl.textContent = state.code;
    const inviteUrl = getInviteUrl(state.code);
    inviteLinkBox.textContent = `Invite link: ${inviteUrl}`;
    inviteLinkBox.classList.remove('hidden');
    const isHost = localPlayerId === hostId;
    hostControls.style.opacity = isHost ? '1' : '0.6';
    [lobbyMapSelect, lobbyModeSelect, lobbyBotSelect, lobbyTimeSelect].forEach((el) => {
      el.disabled = !isHost;
    });
    btnStartMatch.disabled = !isHost;
    btnStartMatch.textContent = isHost ? 'Start Match' : 'Waiting for Host...';

    lobbyMapSelect.value = state.mapId;
    lobbyModeSelect.value = state.mode;
    lobbyBotSelect.value = String(state.botCount);
    lobbyTimeSelect.value = String(state.durationSec);

    lobbyPlayersEl.innerHTML = '';
    for (const p of state.players) {
      const col = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
      const div = document.createElement('div');
      div.className = 'player-pill';
      div.innerHTML = `<span class="player-dot" style="background:${col.body}"></span><span>${escapeHtml(
        p.name
      )}${p.id === state.hostId ? ' ★' : ''}</span>`;
      lobbyPlayersEl.appendChild(div);
    }

    if (state.phase === 'playing') {
      lobbyOverlay.classList.add('hidden');
      endOverlay.classList.add('hidden');
      hud.classList.remove('hidden');
      inGame = true;
      updateTouchVisibility();
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function handleSnapshot(data) {
    prevSnapshot = latestSnapshot;
    latestSnapshot = data;
    lastSnapshotTime = performance.now();

    if (data.events && data.events.length > 0) {
      processEvents(data.events, data.players);
    }

    if (data.phase === 'ended' && inGame) {
      showMatchEnd(data);
    }
  }

  function processEvents(events, players) {
    const me = players.find((p) => p.id === localPlayerId);
    const mx = me ? me.x : renderer.camX;
    const my = me ? me.y : renderer.camY;

    for (const ev of events) {
      const d = ev.x !== undefined ? Math.hypot(ev.x - mx, ev.y - my) : 0;
      const distScale = Math.max(0, 1 - d / 1150);

      switch (ev.type) {
        case 'shoot':
          sound.playShoot(ev.weapon, distScale);
          renderer.spawnMuzzleFlash(ev.x, ev.y, ev.angle, ev.weapon);
          if (ev.playerId === localPlayerId) {
            renderer.addShake(ev.weapon === 'rpg' || ev.weapon === 'sniper' ? 5.5 : ev.weapon === 'shotgun' ? 4.5 : 1.6);
          }
          break;
        case 'hit_spark':
          renderer.spawnParticles(
            ev.x,
            ev.y,
            ev.flesh ? 6 : 5,
            ev.flesh ? '#ef4444' : '#fde047',
            50,
            210,
            2,
            4.5,
            0.14,
            0.34
          );
          break;
        case 'explosion':
          sound.playExplosion(Math.max(0, 1 - d / 1500));
          renderer.spawnExplosion(ev.x, ev.y, ev.radius);
          renderer.addShake(Math.max(3, 14 * Math.max(0, 1 - d / 900)));
          break;
        case 'damage':
          if (ev.attackerId === localPlayerId && ev.targetId !== localPlayerId) {
            renderer.triggerHitMarker();
            sound.playHitMarker();
            renderer.spawnFloatingText(ev.x, ev.y, `-${ev.amount}`, '#fde047');
          } else if (ev.targetId === localPlayerId) {
            renderer.addShake(4.2);
            renderer.triggerDamageVignette(0.78);
            haptic(28);
          }
          break;
        case 'kill':
          renderer.spawnParticles(ev.x, ev.y, 18, '#ef4444', 80, 320, 3, 7, 0.28, 0.65);
          if (ev.killerId === localPlayerId && ev.victimId !== localPlayerId) {
            sound.playKill();
            renderer.spawnFloatingText(ev.x, ev.y - 38, 'KILL!', '#4ade80');
            haptic(45);
          }
          break;
        case 'pickup':
          if (ev.playerId === localPlayerId) sound.playPickup();
          renderer.spawnParticles(ev.x, ev.y, 10, '#4ade80', 40, 160, 3, 5, 0.2, 0.45, -60);
          break;
        case 'melee':
          sound.playMelee();
          break;
        case 'grenade_throw':
          if (distScale > 0.2) sound.playGrenadeThrow();
          break;
        case 'reload':
          if (ev.playerId === localPlayerId) sound.playReload();
          break;
      }
    }
  }

  function startOfflineBots() {
    sound.unlock();
    const name = saveProfile();
    isOfflineMode = true;
    localPlayerId = 'local';
    offlineSim = new GameSimulation({
      mapId: mapSelect.value,
      mode: modeSelect.value,
      durationSec: 180,
      botCount: 5,
    });
    offlineSim.addPlayer({
      id: localPlayerId,
      name,
      colorIndex: selectedColor,
      isBot: false,
    });
    offlineSim.startMatch();

    menuOverlay.classList.add('hidden');
    lobbyOverlay.classList.add('hidden');
    endOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
    inGame = true;
    latestSnapshot = offlineSim.getSnapshot(false);
    updateTouchVisibility();
  }

  function showMatchEnd(data) {
    inGame = false;
    touchControls.classList.add('hidden');
    scoreboardOverlay.classList.add('hidden');
    endOverlay.classList.remove('hidden');
    winnerText.textContent = data.winner === 'DRAW' ? 'DRAW!' : `${data.winner} WINS!`;
    renderScoreRows(endScoreBody, data.players);
  }

  function renderScoreRows(tbody, players) {
    const sorted = [...players].sort((a, b) => b.k - a.k || a.d - b.d);
    tbody.innerHTML = sorted
      .map((p) => {
        const kd = p.d === 0 ? p.k.toFixed(1) : (p.k / p.d).toFixed(2);
        const col = PLAYER_COLORS[p.c % PLAYER_COLORS.length];
        return `<tr style="${p.id === localPlayerId ? 'background:rgba(245,158,11,0.14);font-weight:800;' : ''}">
          <td><span class="player-dot" style="display:inline-block;margin-right:7px;background:${col.body}"></span>${escapeHtml(p.name)}</td>
          <td>${p.k}</td>
          <td>${p.d}</td>
          <td>${kd}</td>
        </tr>`;
      })
      .join('');
  }

  function returnToMenu() {
    inGame = false;
    isOfflineMode = false;
    offlineSim = null;
    if (currentRoomCode) {
      sendWs({ type: 'leave_room' });
      currentRoomCode = null;
    }
    hud.classList.add('hidden');
    touchControls.classList.add('hidden');
    lobbyOverlay.classList.add('hidden');
    scoreboardOverlay.classList.add('hidden');
    endOverlay.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
  }

  function updateTouchVisibility() {
    touchControls.classList.toggle('hidden', !inGame || !showTouch);
  }

  // Buttons wiring
  document.getElementById('btnCreateRoom').addEventListener('click', async () => {
    sound.unlock();
    const name = saveProfile();
    try {
      await connectWebSocket();
      isOfflineMode = false;
      sendWs({
        type: 'create_room',
        name,
        colorIndex: selectedColor,
        mapId: mapSelect.value,
        mode: modeSelect.value,
        botCount: 2,
        durationSec: 180,
      });
    } catch (err) {
      menuStatus.textContent = err.message;
    }
  });

  document.getElementById('btnJoinRoom').addEventListener('click', async () => {
    sound.unlock();
    const code = roomCodeInput.value.trim().toUpperCase();
    if (!code) {
      menuStatus.textContent = 'Enter a room code first.';
      return;
    }
    const name = saveProfile();
    try {
      await connectWebSocket();
      isOfflineMode = false;
      sendWs({
        type: 'join_room',
        code,
        name,
        colorIndex: selectedColor,
      });
    } catch (err) {
      menuStatus.textContent = err.message;
    }
  });

  document.getElementById('btnOfflineBots').addEventListener('click', startOfflineBots);

  function haptic(ms = 14) {
    if (navigator.vibrate) {
      try {
        navigator.vibrate(ms);
      } catch {}
    }
  }

  function getInviteUrl(code) {
    const isLocalHost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const base =
      isLocalHost && cachedLanUrl ? cachedLanUrl : window.location.origin;
    return `${base}/?join=${encodeURIComponent(code)}`;
  }

  function checkRotateHint() {
    const isPortraitPhone = window.innerHeight > window.innerWidth && window.innerWidth < 760;
    rotateHint.classList.toggle('hidden', dismissRotate || !isPortraitPhone);
  }

  window.addEventListener('resize', checkRotateHint);
  window.addEventListener('orientationchange', checkRotateHint);
  document.getElementById('btnDismissRotate').addEventListener('click', () => {
    dismissRotate = true;
    rotateHint.classList.add('hidden');
  });
  checkRotateHint();

  // Fetch LAN URL when running on localhost so phone invite links work directly
  fetch('/api/info')
    .then((r) => (r.ok ? r.json() : null))
    .then((info) => {
      if (info && info.lanUrls && info.lanUrls.length > 0) {
        cachedLanUrl = info.lanUrls[0];
        if (currentRoomCode) {
          inviteLinkBox.textContent = `Invite link: ${getInviteUrl(currentRoomCode)}`;
        }
      }
    })
    .catch(() => {});

  // Auto-read ?join=CODE invite link
  const joinParam = new URLSearchParams(window.location.search).get('join');
  if (joinParam) {
    const cleaned = joinParam.trim().toUpperCase().slice(0, 6);
    roomCodeInput.value = cleaned;
    inviteBanner.textContent = `Invited to Room ${cleaned}! Enter your callsign & tap JOIN.`;
    inviteBanner.classList.remove('hidden');
  }

  document.getElementById('btnFullscreen').addEventListener('click', () => {
    const docEl = document.documentElement;
    if (!document.fullscreenElement && docEl.requestFullscreen) {
      docEl.requestFullscreen().catch(() => {});
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  });

  document.getElementById('btnShareInvite').addEventListener('click', async () => {
    if (!currentRoomCode) return;
    const url = getInviteUrl(currentRoomCode);
    const shareText = `Join my Skyfire Squad match! Room code: ${currentRoomCode}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Skyfire Squad Invite', text: shareText, url });
        return;
      } catch {}
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(`${shareText}\n${url}`).catch(() => {});
    }
    lobbyStatus.textContent = `Invite link copied! Send it to your friends.`;
  });

  document.getElementById('btnCopyCode').addEventListener('click', () => {
    if (currentRoomCode && navigator.clipboard) {
      navigator.clipboard.writeText(currentRoomCode).catch(() => {});
      lobbyStatus.textContent = `Copied "${currentRoomCode}"! Share it with friends.`;
    }
  });

  function sendRoomUpdate() {
    if (localPlayerId !== hostId) return;
    sendWs({
      type: 'update_room',
      mapId: lobbyMapSelect.value,
      mode: lobbyModeSelect.value,
      botCount: Number(lobbyBotSelect.value),
      durationSec: Number(lobbyTimeSelect.value),
    });
  }

  [lobbyMapSelect, lobbyModeSelect, lobbyBotSelect, lobbyTimeSelect].forEach((el) => {
    el.addEventListener('change', sendRoomUpdate);
  });

  btnStartMatch.addEventListener('click', () => {
    sound.unlock();
    sendWs({ type: 'start_match' });
  });

  document.getElementById('btnLeaveRoom').addEventListener('click', returnToMenu);
  document.getElementById('btnExitMatch').addEventListener('click', returnToMenu);
  document.getElementById('btnBackMenu').addEventListener('click', returnToMenu);

  document.getElementById('btnRematch').addEventListener('click', () => {
    if (isOfflineMode) {
      startOfflineBots();
    } else if (localPlayerId === hostId) {
      sendWs({ type: 'start_match' });
    } else {
      endOverlay.classList.add('hidden');
      lobbyOverlay.classList.remove('hidden');
    }
  });

  document.getElementById('btnSettings').addEventListener('click', () => {
    serverUrlInput.value = customServerUrl;
    settingsOverlay.classList.remove('hidden');
  });
  document.getElementById('btnCloseSettings').addEventListener('click', () => {
    settingsOverlay.classList.add('hidden');
  });
  document.getElementById('btnSaveSettings').addEventListener('click', () => {
    customServerUrl = serverUrlInput.value.trim();
    localStorage.setItem('skyfire_server_url', customServerUrl);
    settingsOverlay.classList.add('hidden');
    if (ws) {
      try {
        ws.close();
      } catch {}
      ws = null;
    }
  });
  document.getElementById('btnResetSettings').addEventListener('click', () => {
    customServerUrl = '';
    serverUrlInput.value = '';
    localStorage.removeItem('skyfire_server_url');
  });

  document.getElementById('btnMute').addEventListener('click', (e) => {
    sound.muted = !sound.muted;
    e.currentTarget.textContent = sound.muted ? '🔇' : '🔊';
  });

  document.getElementById('btnToggleTouch').addEventListener('click', () => {
    showTouch = !showTouch;
    updateTouchVisibility();
  });

  document.getElementById('btnScoreboard').addEventListener('click', () => {
    scoreboardVisible = !scoreboardVisible;
    scoreboardOverlay.classList.toggle('hidden', !scoreboardVisible);
  });

  document.getElementById('hudWeapon').addEventListener('click', () => {
    inputState.switchWeapon = true;
  });

  // Desktop keyboard & mouse
  window.addEventListener('keydown', (e) => {
    const code = e.code;
    keys[code] = true;
    if (!inGame) return;
    if (code === 'KeyG') inputState.grenade = true;
    if (code === 'KeyF' || code === 'KeyE') inputState.melee = true;
    if (code === 'KeyR') inputState.reload = true;
    if (code === 'KeyQ') inputState.switchWeapon = true;
    if (code === 'Digit1') inputState.selectSlot = 0;
    if (code === 'Digit2') inputState.selectSlot = 1;
    if (code === 'KeyZ' || code === 'ShiftLeft') {
      targetZoom = targetZoom > 1.1 ? 1.0 : 1.32;
    }
    if (code === 'Tab') {
      e.preventDefault();
      scoreboardVisible = true;
      scoreboardOverlay.classList.remove('hidden');
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'Tab') {
      scoreboardVisible = false;
      scoreboardOverlay.classList.add('hidden');
    }
  });

  canvas.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
  });
  canvas.addEventListener('mousedown', (e) => {
    sound.unlock();
    if (!inGame) return;
    if (e.button === 0) mouse.down = true;
    if (e.button === 2) inputState.grenade = true;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.down = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', () => {
    if (inGame) inputState.switchWeapon = true;
  });

  // Touch virtual thumbsticks
  function bindStick(zoneEl, state, stickEl, knobEl) {
    const maxR = 46;
    zoneEl.addEventListener(
      'touchstart',
      (e) => {
        sound.unlock();
        const t = e.changedTouches[0];
        if (state.id !== null) return;
        state.id = t.identifier;
        state.ox = t.clientX;
        state.oy = t.clientY;
        state.dx = 0;
        state.dy = 0;
        stickEl.style.left = `${t.clientX}px`;
        stickEl.style.top = `${t.clientY}px`;
        stickEl.classList.remove('hidden');
        knobEl.style.transform = `translate(-50%, -50%)`;
        e.preventDefault();
      },
      { passive: false }
    );

    zoneEl.addEventListener(
      'touchmove',
      (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === state.id) {
            let dx = t.clientX - state.ox;
            let dy = t.clientY - state.oy;
            const len = Math.hypot(dx, dy);
            if (len > maxR) {
              dx = (dx / len) * maxR;
              dy = (dy / len) * maxR;
            }
            state.dx = dx / maxR;
            state.dy = dy / maxR;
            knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
            e.preventDefault();
          }
        }
      },
      { passive: false }
    );

    const endHandler = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === state.id) {
          state.id = null;
          state.dx = 0;
          state.dy = 0;
          stickEl.classList.add('hidden');
        }
      }
    };
    zoneEl.addEventListener('touchend', endHandler);
    zoneEl.addEventListener('touchcancel', endHandler);
  }

  bindStick(document.getElementById('moveZone'), moveStickState, moveStickEl, moveKnobEl);
  bindStick(document.getElementById('aimZone'), aimStickState, aimStickEl, aimKnobEl);

  document.getElementById('touchGrenade').addEventListener('touchstart', (e) => {
    e.preventDefault();
    haptic(18);
    inputState.grenade = true;
  });
  document.getElementById('touchMelee').addEventListener('touchstart', (e) => {
    e.preventDefault();
    haptic(16);
    inputState.melee = true;
  });
  document.getElementById('touchSwap').addEventListener('touchstart', (e) => {
    e.preventDefault();
    haptic(10);
    inputState.switchWeapon = true;
  });
  document.getElementById('touchReload').addEventListener('touchstart', (e) => {
    e.preventDefault();
    haptic(10);
    inputState.reload = true;
  });
  document.getElementById('touchZoom').addEventListener('touchstart', (e) => {
    e.preventDefault();
    haptic(10);
    targetZoom = targetZoom > 1.1 ? 1.0 : 1.32;
  });

  // Format timer
  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function gatherInput(me) {
    let moveX = 0;
    let moveY = 0;
    let jump = false;
    let shoot = false;

    if (keys['KeyA'] || keys['ArrowLeft']) moveX -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) moveX += 1;
    if (keys['KeyW'] || keys['ArrowUp'] || keys['Space']) jump = true;
    if (keys['KeyS'] || keys['ArrowDown']) moveY += 1;

    if (moveStickState.id !== null) {
      moveX = moveStickState.dx;
      moveY = moveStickState.dy;
      if (moveStickState.dy < -0.35) jump = true;
    }

    if (aimStickState.id !== null) {
      const mag = Math.hypot(aimStickState.dx, aimStickState.dy);
      if (mag > 0.18) {
        inputState.aimAngle = Math.atan2(aimStickState.dy, aimStickState.dx);
      }
      if (mag > 0.42) shoot = true;
    } else if (me && mouse.active) {
      const worldMouse = renderer.screenToWorld(mouse.x, mouse.y);
      inputState.aimAngle = Math.atan2(worldMouse.y - (me.y - 5), worldMouse.x - me.x);
      shoot = mouse.down;
    }

    inputState.moveX = moveX;
    inputState.moveY = moveY;
    inputState.jump = jump;
    inputState.shoot = shoot;

    const out = { ...inputState };
    // Clear one-shot actions
    inputState.grenade = false;
    inputState.melee = false;
    inputState.reload = false;
    inputState.switchWeapon = false;
    inputState.selectSlot = -1;
    return out;
  }

  function updateHUD(snapshot, me) {
    hudTimer.textContent = formatTime(snapshot.timeLeft);
    if (snapshot.mode === 'tdm') {
      hudScoreLeft.classList.remove('hidden');
      hudScoreRight.classList.remove('hidden');
      hudScoreLeft.textContent = snapshot.teamScores[0];
      hudScoreRight.textContent = snapshot.teamScores[1];
    } else {
      hudScoreLeft.classList.add('hidden');
      hudScoreRight.classList.add('hidden');
    }

    if (me) {
      hudHpFill.style.width = `${Math.max(0, Math.min(100, me.hp))}%`;
      hudHpText.textContent = Math.max(0, Math.round(me.hp));
      hudFuelFill.style.width = `${Math.max(0, Math.min(100, me.f))}%`;
      hudFuelText.textContent = `${Math.round(me.f)}%`;

      const w = WEAPONS[me.w] || WEAPONS.rifle;
      hudWeaponName.textContent = w.name.toUpperCase();
      hudAmmo.textContent = me.rl ? 'RLD...' : `${me.am}/${w.magSize}`;
      hudGrenades.textContent = `💣 ${me.gn}`;

      if (!me.al) {
        respawnBanner.classList.remove('hidden');
        respawnTime.textContent = Math.max(0, me.rt).toFixed(1);
      } else {
        respawnBanner.classList.add('hidden');
      }
    }

    killFeedEl.innerHTML = (snapshot.killFeed || [])
      .slice(-4)
      .map(
        (kf) =>
          `<div class="kill-item">${escapeHtml(kf.killer)} <span style="color:#fbbf24;">[${escapeHtml(
            kf.cause
          )}]</span> ${escapeHtml(kf.victim)}</div>`
      )
      .join('');

    if (scoreboardVisible) {
      sbModeLabel.textContent = snapshot.mode === 'tdm' ? 'TEAM DEATHMATCH' : 'FREE-FOR-ALL';
      renderScoreRows(scoreboardBody, snapshot.players);
    }
  }

  // Idle background preview simulation for main menu
  const previewSim = new GameSimulation({ mapId: 'outpost', mode: 'ffa', botCount: 4, durationSec: 9999 });
  previewSim.startMatch();

  let lastFrame = performance.now();
  let sendAccum = 0;

  function loop(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    if (inGame) {
      let snap = latestSnapshot;
      if (isOfflineMode && offlineSim) {
        const meObj = offlineSim.players.get(localPlayerId);
        offlineSim.setInput(localPlayerId, gatherInput(meObj));
        offlineSim.step(1 / 60);
        snap = offlineSim.getSnapshot(true);
        handleSnapshot(snap);
      } else if (snap) {
        sendAccum += dt;
        const me = snap.players.find((p) => p.id === localPlayerId);
        if (sendAccum >= 1 / 30) {
          sendAccum = 0;
          sendWs({ type: 'input', data: gatherInput(me) });
        }
      }

      if (snap) {
        const me = snap.players.find((p) => p.id === localPlayerId);
        updateHUD(snap, me);
        const aimPos = !showTouch && mouse.active ? { x: mouse.x, y: mouse.y } : null;
        renderer.render(snap, localPlayerId, targetZoom, aimPos, dt);
      }
    } else {
      previewSim.step(dt);
      const snap = previewSim.getSnapshot(false);
      previewSim.drainEvents();
      renderer.render(snap, snap.players[0] ? snap.players[0].id : null, 1.08, null, dt);
    }

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
