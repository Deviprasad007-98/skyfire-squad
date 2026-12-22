const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');
const { MAPS } = require('./public/shared/constants.js');
const { GameSimulation } = require('./public/shared/simulation.js');

const PORT = process.env.PORT || 3000;
const app = express();

function getLanUrls() {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${PORT}`);
      }
    }
  }
  // Prefer typical Wi-Fi/LAN subnets (192.168.x.x, 10.x.x.x) over virtual adapters (172.x)
  urls.sort((a, b) => {
    const score = (u) =>
      u.includes('192.168.') ? 0 : u.includes('://10.') ? 1 : 2;
    return score(a) - score(b);
  });
  return urls;
}

// CORS for Capacitor Android WebView & external clients
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    rooms: rooms.size,
    uptime: Math.floor(process.uptime()),
  });
});

app.get('/api/info', (_req, res) => {
  res.json({
    port: PORT,
    lanUrls: getLanUrls(),
  });
});

app.get('/api/rooms', (_req, res) => {
  const list = [];
  for (const room of rooms.values()) {
    list.push({
      code: room.code,
      mapId: room.sim.mapId,
      mode: room.sim.mode,
      phase: room.sim.phase,
      players: room.clients.size,
      maxPlayers: 8,
    });
  }
  res.json({ rooms: list });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const rooms = new Map();
let nextClientId = 1;

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

function sendJson(ws, payload) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room, payload) {
  const msg = JSON.stringify(payload);
  for (const ws of room.clients.values()) {
    if (ws.readyState === 1) {
      ws.send(msg);
    }
  }
}

function buildLobbyInfo(room) {
  const players = [];
  for (const p of room.sim.players.values()) {
    players.push({
      id: p.id,
      name: p.name,
      colorIndex: p.colorIndex,
      team: p.team,
      isBot: p.isBot,
    });
  }
  return {
    type: 'room_state',
    code: room.code,
    hostId: room.hostId,
    mapId: room.sim.mapId,
    mode: room.sim.mode,
    durationSec: room.sim.durationSec,
    targetKills: room.sim.targetKills,
    botCount: room.sim.botCount,
    phase: room.sim.phase,
    players,
  };
}

function leaveCurrentRoom(client) {
  const room = client.room;
  if (!room) return;
  room.clients.delete(client.id);
  room.sim.removePlayer(client.id);
  client.room = null;

  if (room.clients.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === client.id) {
    room.hostId = room.clients.keys().next().value;
  }
  broadcastRoom(room, buildLobbyInfo(room));
}

wss.on('connection', (ws) => {
  const client = {
    id: `p_${nextClientId++}`,
    ws,
    room: null,
  };

  sendJson(ws, { type: 'welcome', playerId: client.id });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case 'create_room': {
        leaveCurrentRoom(client);
        const code = generateRoomCode();
        const sim = new GameSimulation({
          mapId: MAPS[msg.mapId] ? msg.mapId : 'outpost',
          mode: msg.mode === 'tdm' ? 'tdm' : 'ffa',
          durationSec: Number(msg.durationSec) || 180,
          botCount: msg.botCount !== undefined ? Number(msg.botCount) : 2,
        });
        const room = {
          code,
          hostId: client.id,
          sim,
          clients: new Map([[client.id, ws]]),
        };
        rooms.set(code, room);
        client.room = room;
        sim.addPlayer({
          id: client.id,
          name: msg.name || 'Soldier',
          colorIndex: Number(msg.colorIndex) || 0,
        });
        sim.syncBots();
        sendJson(ws, { type: 'joined_room', code, hostId: room.hostId, playerId: client.id });
        broadcastRoom(room, buildLobbyInfo(room));
        break;
      }

      case 'join_room': {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'error', message: `Room "${code}" not found.` });
          return;
        }
        if (room.clients.size >= 8) {
          sendJson(ws, { type: 'error', message: 'Room is full (max 8 players).' });
          return;
        }
        leaveCurrentRoom(client);
        room.clients.set(client.id, ws);
        client.room = room;
        room.sim.addPlayer({
          id: client.id,
          name: msg.name || 'Soldier',
          colorIndex: Number(msg.colorIndex) || room.clients.size,
        });
        sendJson(ws, { type: 'joined_room', code, hostId: room.hostId, playerId: client.id });
        broadcastRoom(room, buildLobbyInfo(room));
        if (room.sim.phase === 'playing') {
          sendJson(ws, { type: 'snapshot', data: room.sim.getSnapshot(false) });
        }
        break;
      }

      case 'update_room': {
        const room = client.room;
        if (!room || room.hostId !== client.id) return;
        room.sim.configure({
          mapId: msg.mapId,
          mode: msg.mode,
          durationSec: msg.durationSec,
          targetKills: msg.targetKills,
          botCount: msg.botCount,
        });
        room.sim.syncBots();
        broadcastRoom(room, buildLobbyInfo(room));
        break;
      }

      case 'start_match': {
        const room = client.room;
        if (!room || room.hostId !== client.id) return;
        room.sim.startMatch();
        broadcastRoom(room, buildLobbyInfo(room));
        break;
      }

      case 'leave_room': {
        leaveCurrentRoom(client);
        break;
      }

      case 'input': {
        const room = client.room;
        if (!room || room.sim.phase !== 'playing') return;
        room.sim.setInput(client.id, msg.data);
        break;
      }

      case 'ping': {
        sendJson(ws, { type: 'pong', t: msg.t });
        break;
      }
    }
  });

  ws.on('close', () => {
    leaveCurrentRoom(client);
  });
});

// Fixed 60 Hz physics simulation, 30 Hz network snapshots
const SIM_DT = 1 / 60;
let tickAccumulator = 0;

setInterval(() => {
  tickAccumulator++;
  const shouldSendSnapshot = tickAccumulator % 2 === 0;
  for (const room of rooms.values()) {
    if (room.sim.phase === 'playing') {
      room.sim.step(SIM_DT);
      if (shouldSendSnapshot || room.sim.phase === 'ended') {
        broadcastRoom(room, {
          type: 'snapshot',
          data: room.sim.getSnapshot(true),
        });
      }
    }
  }
}, 1000 / 60);

server.listen(PORT, '0.0.0.0', () => {
  const lanUrls = getLanUrls();
  console.log(`\n========================================`);
  console.log(`  SKYFIRE SQUAD server running!`);
  console.log(`  Local:   http://localhost:${PORT}`);
  if (lanUrls.length > 0) {
    lanUrls.forEach((u) => console.log(`  Phone:   ${u}`));
  }
  console.log(`========================================\n`);
});
