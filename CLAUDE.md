# CLAUDE.md

## Project Overview

Murder at Ashworth Mansion is a multiplayer murder mystery game for classroom use (30+ students). Players explore a 2D 8-bit mansion and interrogate generative AI agents to solve a poisoning. Built for a Human-Centered AI course at Aarhus University.

## Architecture

```
murder-mansion/
├── server.js          # Express + Socket.IO server, Anthropic API integration
├── mystery.js         # Murder scenario: agent definitions, personalities, secrets, lies
├── map.js             # Tile map generation, room definitions, agent positions
├── public/
│   └── index.html     # Single-file client: Canvas renderer, input handling, chat UI
├── package.json
├── .env               # ANTHROPIC_API_KEY (not committed)
└── .env.example
```

Single-page app. No build step. No framework. Vanilla JS + Canvas on the client, Node.js + Socket.IO on the server.

## Key Design Decisions

- **No pathfinding:** Players navigate manually (WASD). Intentional — forces spatial awareness.
- **Agents are stationary:** They turn to face speakers but don't move. Simplifies state management.
- **Proximity-based chat:** Players must be within 4 tiles of an agent to talk. Nearby players overhear.
- **Memory per agent:** Each agent keeps a rolling buffer of 40 messages (20 exchanges). No persistence across server restarts.
- **No database:** All state in memory. Restart = fresh game.

## Development

```bash
npm install
cp .env.example .env   # Add ANTHROPIC_API_KEY
npm start              # http://localhost:3000
```

## Common Tasks

- **Change the mystery:** Edit `mystery.js` — agent personalities, knowledge, lies, secrets, systemPrompts.
- **Change the map:** Edit `map.js` — `generateMap()` function carves rooms from a wall grid. `ROOM_BOUNDS` and `AGENT_POSITIONS` must stay consistent.
- **Tune agent behavior:** In `server.js`, adjust `AGENT_RANGE` (proximity), `COOLDOWN_MS` (rate limit), `max_tokens` (response length).
- **Change the LLM model:** In `server.js`, change the `model` parameter in `getAgentResponse()`. Currently uses `claude-haiku-4-5-20251001`.

## Deployment

Target: DigitalOcean droplet ($6/month), Node.js image, PM2 for process management. See README.md for step-by-step instructions.

## Style Notes

- 8-bit pixel art aesthetic. All rendering via Canvas, no external sprite assets.
- "Press Start 2P" font for the retro look.
- Dark palette: blacks, dark browns, muted reds.