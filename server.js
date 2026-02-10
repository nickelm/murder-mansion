// server.js — Main server for Murder Mansion
require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const Anthropic = require('@anthropic-ai/sdk');
const { AGENTS, MYSTERY_BRIEFING } = require('./mystery');
const { MAP_WIDTH, MAP_HEIGHT, AGENT_POSITIONS, SPAWN_AREA, generateMap, getRoomAt } = require('./map');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 10000,
  pingTimeout: 30000,
});

app.use(express.static('public'));

// --- Admin reveal route ---
app.get('/admin/reveal', async (req, res) => {
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey) {
    return res.status(500).json({ error: 'ADMIN_KEY not configured in .env' });
  }
  if (req.query.key !== adminKey) {
    return res.status(403).json({ error: 'Invalid admin key.' });
  }
  if (revealData) {
    return res.status(400).json({ error: 'Reveal already triggered.', revealData });
  }
  if (accusations.size === 0) {
    return res.status(400).json({ error: 'No accusations filed yet.' });
  }

  // Group accusations by suspect
  const allAccusations = Array.from(accusations.values());
  const grouped = {};
  for (const acc of allAccusations) {
    if (!grouped[acc.suspectId]) {
      grouped[acc.suspectId] = { name: acc.suspectName, accusations: [] };
    }
    grouped[acc.suspectId].accusations.push({
      playerName: acc.playerName,
      justification: acc.justification,
    });
  }

  const killer = AGENTS.find(a => a.isKiller);
  const killerId = killer.id;
  const killerName = killer.name;

  const suspectCounts = AGENTS.map(a => ({
    id: a.id,
    name: a.name,
    role: a.role,
    sprite: a.sprite,
    count: grouped[a.id] ? grouped[a.id].accusations.length : 0,
    isKiller: a.isKiller || false,
  }));

  const correctAccusations = grouped[killerId]?.accusations || [];
  const correctPlayers = correctAccusations.map(a => a.playerName);

  // Generate AI summary
  let aiSummary = '';
  try {
    const correctJustifications = correctAccusations
      .map(a => `- ${a.playerName}: "${a.justification}"`)
      .join('\n');

    const wrongEntries = Object.entries(grouped).filter(([id]) => id !== killerId);
    const wrongSummary = wrongEntries
      .map(([, data]) => {
        const lines = data.accusations.map(a => `  - ${a.playerName}: "${a.justification}"`).join('\n');
        return `Accused ${data.name} (${data.accusations.length} vote(s)):\n${lines}`;
      })
      .join('\n');

    const prompt = `You are the narrator of a murder mystery game set in Ashworth Mansion. Lord Ashworth was poisoned with belladonna in his wine by the chef, Mrs. Blackwood.

The investigation is complete. Here are the players' accusations:

CORRECT ACCUSATIONS (accused Mrs. Blackwood, the true killer):
${correctJustifications || '(None — no one guessed correctly!)'}

INCORRECT ACCUSATIONS:
${wrongSummary || '(None — everyone guessed correctly!)'}

Write a dramatic 3-4 paragraph reveal in the style of an 8-bit mystery game narrator. Include:
1. A tense buildup acknowledging the investigation
2. Recognition of the incorrect accusations (briefly explain why those suspects were suspicious but innocent)
3. The dramatic reveal that Mrs. Blackwood poisoned the wine with belladonna from the garden
4. If anyone guessed correctly, praise their detective work and quote or paraphrase their best reasoning

Keep it under 250 words. Use dramatic, gothic language befitting a Victorian murder mystery. Do not use asterisks or action text.`;

    const response = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 400,
      system: 'You are a dramatic narrator for a murder mystery game. Write in a gothic, theatrical style.',
      messages: [{ role: 'user', content: prompt }],
    });
    aiSummary = response.content[0].text;
  } catch (error) {
    console.error('Error generating reveal summary:', error.message);
    aiSummary = 'The truth, though shrouded in shadow, has at last come to light. Mrs. Blackwood, the trusted chef of thirty years, laced Lord Ashworth\'s wine with deadly belladonna plucked from the very garden she tended. Driven to desperation by the threat of losing her home, she committed the unthinkable.';
  }

  revealData = {
    killerName,
    killerId,
    suspectCounts,
    aiSummary,
    correctPlayers,
    totalAccusations: allAccusations.length,
  };

  io.emit('reveal', revealData);
  console.log(`REVEAL triggered. ${correctPlayers.length}/${allAccusations.length} correct.`);
  res.json({ success: true, revealData });
});

// --- Anthropic client ---
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// --- Game state ---
const mapData = generateMap();
const players = new Map();       // socketId -> { id, name, x, y, color }
const agentMemories = new Map(); // agentId -> [{ role, content }]
const agentCooldowns = new Map(); // agentId -> timestamp (prevent spam)
const accusations = new Map();    // socketId -> { playerName, suspectId, suspectName, justification, timestamp }
let revealData = null;            // set once by /admin/reveal, then sent to late joiners

// Initialize agent memories
for (const agent of AGENTS) {
  agentMemories.set(agent.id, []);
}

// --- Helpers ---
const AGENT_RANGE = 4; // tiles — how close you need to be to talk to an agent
const COOLDOWN_MS = 2000; // minimum time between agent responses

function isWalkable(x, y) {
  if (x < 0 || x >= MAP_WIDTH || y < 0 || y >= MAP_HEIGHT) return false;
  const tile = mapData[y][x];
  return tile === 0 || tile === 2 || tile === 5 || tile === 7; // floor, door, garden, hallway
}

function getSpawnPosition() {
  // Random position in spawn area
  const x = SPAWN_AREA.x + Math.floor(Math.random() * SPAWN_AREA.w);
  const y = SPAWN_AREA.y + Math.floor(Math.random() * SPAWN_AREA.h);
  return { x, y };
}

function distanceBetween(x1, y1, x2, y2) {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2); // Manhattan distance
}

function findNearbyAgents(px, py) {
  const nearby = [];
  for (const agent of AGENTS) {
    const pos = AGENT_POSITIONS[agent.id];
    if (distanceBetween(px, py, pos.x, pos.y) <= AGENT_RANGE) {
      nearby.push(agent);
    }
  }
  return nearby;
}

function findNearbyPlayers(px, py, excludeId) {
  const nearby = [];
  for (const [, player] of players) {
    if (player.id === excludeId) continue;
    if (distanceBetween(px, py, player.x, player.y) <= AGENT_RANGE + 2) {
      nearby.push(player);
    }
  }
  return nearby;
}

// Get facing direction from agent to player
function getFacingDirection(agentX, agentY, playerX, playerY) {
  const dx = playerX - agentX;
  const dy = playerY - agentY;
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0 ? 'right' : 'left';
  }
  return dy > 0 ? 'down' : 'up';
}

// Assign a color to a player
const PLAYER_COLORS = [
  '#e74c3c', '#3498db', '#2ecc71', '#f39c12', '#9b59b6',
  '#1abc9c', '#e67e22', '#e84393', '#00b894', '#6c5ce7',
  '#fd79a8', '#00cec9', '#fab1a0', '#a29bfe', '#ffeaa7',
  '#dfe6e9', '#b2bec3', '#636e72', '#fdcb6e', '#e17055',
  '#0984e3', '#d63031', '#6ab04c', '#eb4d4b', '#7ed6df',
  '#f6e58d', '#badc58', '#30336b', '#95afc0', '#c7ecee',
];
let colorIndex = 0;

// --- LLM interaction ---
async function getAgentResponse(agent, playerName, message) {
  const memories = agentMemories.get(agent.id);

  // Build conversation history for context
  const messages = [];

  // Add memory of past conversations (keep last 20 exchanges)
  const recentMemories = memories.slice(-20);
  for (const mem of recentMemories) {
    messages.push(mem);
  }

  // Add current message
  messages.push({
    role: 'user',
    content: `[${playerName} says]: ${message}`,
  });

  try {
    const response = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 200,
      system: agent.systemPrompt + '\n\nYou are in Ashworth Mansion. A guest or investigator is speaking to you. Stay in character. Keep responses to 1-3 sentences unless the question warrants more detail. Never break character. Never mention that you are an AI.',
      messages: messages,
    });

    const rawReply = response.content[0].text;

    // Strip non-verbal asterisk actions (e.g., *adjusts glasses*)
    const cleanReply = rawReply.replace(/\*[^*]+\*/g, '').replace(/\s{2,}/g, ' ').trim();
    const reply = cleanReply || 'Hmm...';

    // Store in memory
    memories.push({ role: 'user', content: `[${playerName} says]: ${message}` });
    memories.push({ role: 'assistant', content: reply });

    // Trim memory if too long
    if (memories.length > 40) {
      memories.splice(0, memories.length - 40);
    }

    return reply;
  } catch (error) {
    console.error(`Error getting response from ${agent.name}:`, error.message);
    return `${agent.name} seems distracted and doesn't respond.`;
  }
}

// --- Socket.IO ---
io.on('connection', (socket) => {
  console.log(`Player connected: ${socket.id}`);

  socket.on('join', (data) => {
    const spawn = getSpawnPosition();
    const color = PLAYER_COLORS[colorIndex % PLAYER_COLORS.length];
    colorIndex++;

    const player = {
      id: socket.id,
      name: data.name || 'Detective',
      x: spawn.x,
      y: spawn.y,
      color: color,
      facing: 'down',
    };
    players.set(socket.id, player);

    // Send initial state to the joining player
    socket.emit('init', {
      player: player,
      map: mapData,
      agents: AGENTS.map(a => ({
        id: a.id,
        name: a.name,
        role: a.role,
        sprite: a.sprite,
        position: AGENT_POSITIONS[a.id],
      })),
      players: Array.from(players.values()),
      briefing: MYSTERY_BRIEFING,
      accusationCount: { filed: accusations.size, total: players.size },
      revealData: revealData,
    });

    // Notify others
    socket.broadcast.emit('playerJoined', player);

    console.log(`${player.name} joined at (${spawn.x}, ${spawn.y})`);
  });

  socket.on('move', (data) => {
    const player = players.get(socket.id);
    if (!player) return;

    const { x, y } = data;

    // Validate move: must be adjacent (1 tile) and walkable
    const dx = Math.abs(x - player.x);
    const dy = Math.abs(y - player.y);
    if ((dx + dy) !== 1) return; // Only 1-tile moves
    if (!isWalkable(x, y)) return;

    // Check no other player is on that tile
    for (const [, other] of players) {
      if (other.id !== player.id && other.x === x && other.y === y) return;
    }

    // Update facing direction
    if (x > player.x) player.facing = 'right';
    else if (x < player.x) player.facing = 'left';
    else if (y > player.y) player.facing = 'down';
    else if (y < player.y) player.facing = 'up';

    player.x = x;
    player.y = y;

    io.emit('playerMoved', { id: socket.id, x, y, facing: player.facing });

    // Check if player is near any agents — send proximity info
    const nearbyAgents = findNearbyAgents(x, y);
    if (nearbyAgents.length > 0) {
      socket.emit('nearAgents', nearbyAgents.map(a => ({
        id: a.id,
        name: a.name,
        role: a.role,
      })));
    } else {
      socket.emit('nearAgents', []);
    }
  });

  socket.on('chat', async (data) => {
    const player = players.get(socket.id);
    if (!player) return;

    const message = (data.message || '').trim();
    if (!message) return;
    if (message.length > 500) return; // Prevent abuse

    const room = getRoomAt(player.x, player.y);

    // Broadcast player's message to nearby players
    const nearbyPlayers = findNearbyPlayers(player.x, player.y, player.id);
    const chatMsg = {
      from: player.name,
      fromId: player.id,
      message: message,
      x: player.x,
      y: player.y,
      room: room,
      type: 'player',
    };

    // Send to the speaking player
    socket.emit('chatMessage', chatMsg);

    // Send to nearby players
    for (const np of nearbyPlayers) {
      io.to(np.id).emit('chatMessage', chatMsg);
    }

    // Check if any agents are nearby and should respond
    const nearbyAgents = findNearbyAgents(player.x, player.y);
    for (const agent of nearbyAgents) {
      // Check cooldown
      const lastResponse = agentCooldowns.get(agent.id) || 0;
      if (Date.now() - lastResponse < COOLDOWN_MS) continue;

      agentCooldowns.set(agent.id, Date.now());

      // Update agent facing direction
      const agentPos = AGENT_POSITIONS[agent.id];
      const newFacing = getFacingDirection(agentPos.x, agentPos.y, player.x, player.y);

      io.emit('agentFacing', { agentId: agent.id, facing: newFacing });

      // Get LLM response (async)
      const reply = await getAgentResponse(agent, player.name, message);

      const agentMsg = {
        from: agent.name,
        fromId: agent.id,
        message: reply,
        x: agentPos.x,
        y: agentPos.y,
        room: room,
        type: 'agent',
        agentRole: agent.role,
      };

      // Send agent response to nearby players
      socket.emit('chatMessage', agentMsg);
      for (const np of nearbyPlayers) {
        io.to(np.id).emit('chatMessage', agentMsg);
      }
    }
  });

  // Player-to-player whisper (direct message)
  socket.on('whisper', (data) => {
    const player = players.get(socket.id);
    if (!player) return;
    const { targetId, message } = data;
    if (!message || message.length > 500) return;

    const target = players.get(targetId);
    if (!target) return;

    const whisperMsg = {
      from: player.name,
      fromId: player.id,
      message: message,
      type: 'whisper',
    };

    socket.emit('chatMessage', { ...whisperMsg, to: target.name });
    io.to(targetId).emit('chatMessage', { ...whisperMsg, to: target.name });
  });

  // --- Accusation ---
  socket.on('accuse', (data) => {
    const player = players.get(socket.id);
    if (!player) return;

    if (revealData) {
      socket.emit('accuseError', { message: 'The case has already been revealed.' });
      return;
    }
    if (accusations.has(socket.id)) {
      socket.emit('accuseError', { message: 'You have already filed an accusation.' });
      return;
    }

    const suspectId = (data.suspectId || '').trim();
    const validAgent = AGENTS.find(a => a.id === suspectId);
    if (!validAgent) {
      socket.emit('accuseError', { message: 'Invalid suspect.' });
      return;
    }

    const justification = (data.justification || '').trim();
    if (!justification || justification.length > 200) {
      socket.emit('accuseError', { message: 'Justification must be 1-200 characters.' });
      return;
    }

    accusations.set(socket.id, {
      playerName: player.name,
      suspectId: suspectId,
      suspectName: validAgent.name,
      justification: justification,
      timestamp: Date.now(),
    });

    socket.emit('accuseConfirm', {
      suspectId: suspectId,
      suspectName: validAgent.name,
    });

    io.emit('accusationCount', {
      filed: accusations.size,
      total: players.size,
    });

    socket.emit('chatMessage', {
      type: 'system',
      message: `You have accused ${validAgent.name}. Your accusation has been filed.`,
    });

    console.log(`${player.name} accused ${validAgent.name}: "${justification}"`);
  });

  socket.on('disconnect', () => {
    const player = players.get(socket.id);
    if (player) {
      console.log(`${player.name} disconnected`);
      players.delete(socket.id);
      io.emit('playerLeft', { id: socket.id });
      io.emit('accusationCount', { filed: accusations.size, total: players.size });
    }
  });
});

// --- Start server ---
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Murder Mansion running on port ${PORT}`);
  console.log(`Open http://localhost:${PORT} in your browser`);
});