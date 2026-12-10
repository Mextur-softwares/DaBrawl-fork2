const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');
const express = require('express');
const { WebSocketServer, WebSocket } = require('ws');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ROOT_DIR = __dirname;

const PUBLIC_FILES = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/manifest.json', 'manifest.json'],
  ['/icon.svg', 'icon.svg'],
  ['/sw.js', 'sw.js'],
  ['/firebase-applet-config.json', 'firebase-applet-config.json'],
]);

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'dabrawl-web' });
});

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const rel = PUBLIC_FILES.get(req.path);
  if (!rel) return next();
  res.sendFile(path.join(ROOT_DIR, rel));
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

const server = http.createServer(app);

// Lightweight ephemeral WebSocket relay for quickplay queue & 20Hz live match state
const channels = new Map();
const wss = new WebSocketServer({ noServer: true, maxPayload: 16384 });

function broadcastPresence(channelName) {
  const peers = channels.get(channelName);
  if (!peers) return;
  const members = [];
  for (const peer of peers) {
    if (peer.meta) members.push(peer.meta);
  }
  const packet = JSON.stringify({ type: 'presence', channel: channelName, members });
  for (const peer of peers) {
    if (peer.readyState === WebSocket.OPEN) peer.send(packet);
  }
}

server.on('upgrade', (req, socket, head) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname !== '/ws-relay') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const channel = (url.searchParams.get('channel') || '').trim().slice(0, 64);
    const clientId = (url.searchParams.get('clientId') || '').trim().slice(0, 64);
    if (!/^[a-zA-Z0-9_:\-]{2,64}$/.test(channel) || !/^[a-zA-Z0-9_:\-]{2,64}$/.test(clientId)) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, { channel, clientId });
    });
  } catch {
    socket.destroy();
  }
});

wss.on('connection', (ws, { channel, clientId }) => {
  ws.channelName = channel;
  ws.clientId = clientId;
  ws.meta = null;
  if (!channels.has(channel)) channels.set(channel, new Set());
  const peers = channels.get(channel);
  peers.add(ws);

  ws.send(JSON.stringify({ type: 'subscribed', channel }));
  broadcastPresence(channel);

  let windowStart = Date.now();
  let messageCount = 0;

  ws.on('message', (raw) => {
    const now = Date.now();
    if (now - windowStart >= 1000) {
      windowStart = now;
      messageCount = 0;
    }
    if (++messageCount > 120) {
      ws.close(1008, 'Rate limit exceeded');
      return;
    }
    try {
      const msg = JSON.parse(raw.toString());
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'track' && msg.payload && typeof msg.payload === 'object') {
        ws.meta = { ...msg.payload, clientId };
        broadcastPresence(channel);
        return;
      }
      if (msg.type === 'broadcast' && typeof msg.event === 'string') {
        const packet = JSON.stringify({
          type: 'broadcast',
          event: msg.event.slice(0, 64),
          payload: msg.payload ?? {},
          senderId: clientId,
        });
        for (const peer of peers) {
          if (peer !== ws && peer.readyState === WebSocket.OPEN) {
            peer.send(packet);
          }
        }
      }
    } catch {
      // Ignore malformed JSON frames
    }
  });

  const cleanup = () => {
    const set = channels.get(channel);
    if (!set) return;
    set.delete(ws);
    if (set.size === 0) channels.delete(channel);
    else broadcastPresence(channel);
  };

  ws.on('close', cleanup);
  ws.on('error', cleanup);
});

server.listen(PORT, HOST, () => {
  console.log(`DaBrawl web server listening on http://${HOST}:${PORT}`);
});
