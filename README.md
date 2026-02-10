# Murder at Ashworth Mansion

A multiplayer murder mystery game where 30+ students explore a mansion and interrogate generative AI agents to solve a murder. Built for classroom use in a Human-Centered AI course.

## The Mystery

Lord Ashworth has been poisoned at his own dinner party. Six suspects are scattered throughout the mansion. Players must talk to each suspect, compare testimonies, and identify the killer.

The agents lie, deflect, and reveal information strategically. Solving the case requires cross-referencing multiple testimonies.

## Architecture

- **Server:** Node.js + Express + Socket.IO (real-time multiplayer)
- **Client:** Vanilla HTML/JS with Canvas (8-bit pixel art aesthetic)
- **AI Agents:** Anthropic Claude Haiku via API (fast, cheap responses)
- **No database.** All state lives in memory. Restarting the server resets the game.

## Quick Start (Local)

```bash
git clone <this-repo>
cd murder-mansion
npm install
cp .env.example .env
# Edit .env and add your ANTHROPIC_API_KEY
npm start
# Open http://localhost:3000
```

## Deploy to DigitalOcean

### 1. Create a Droplet

- Go to https://cloud.digitalocean.com
- Create Droplet → Marketplace → **Node.js** (Ubuntu 22.04)
- Choose the **$6/month** plan (1 vCPU, 1GB RAM — more than enough)
- Choose a datacenter near you (e.g., Frankfurt for EU)
- Add your SSH key or use a password
- Create the droplet. Note the IP address.

### 2. SSH In and Set Up

```bash
ssh root@YOUR_DROPLET_IP

# Clone the repo (or scp the files)
cd /opt
git clone <your-repo-url> murder-mansion
cd murder-mansion

# Install dependencies
npm install

# Create environment file
cp .env.example .env
nano .env
# Add your ANTHROPIC_API_KEY

# Test it works
node server.js
# Ctrl+C to stop
```

### 3. Run with PM2 (keeps it alive)

```bash
# PM2 is pre-installed on the Node.js droplet
pm2 start server.js --name murder-mansion
pm2 save
pm2 startup
```

### 4. Set Up Nginx (HTTPS + domain, optional)

If you have a domain:

```bash
apt install -y certbot python3-certbot-nginx

# Edit nginx config
nano /etc/nginx/sites-available/default
```

Replace contents with:

```nginx
server {
    listen 80;
    server_name yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Then:

```bash
nginx -t
systemctl restart nginx
certbot --nginx -d yourdomain.com
```

### 5. Without a Domain (IP only)

Just access `http://YOUR_DROPLET_IP:3000` directly. For classroom use this is fine.

To allow port 3000 through the firewall:

```bash
ufw allow 3000
```

## Controls

- **WASD / Arrow Keys:** Move around the mansion
- **Enter / Tab:** Focus chat input
- **Type + Enter:** Speak (agents nearby will hear and respond)
- **Speech appears as bubbles** on the map and in the chat log

## Agent Behavior

Each agent has:
- A fixed personality and backstory
- Knowledge of specific events and details
- Lies they tell and secrets they hide
- Memory of past conversations (within the session)

Agents respond when a player speaks within 4 tiles of them. They turn to face the speaker.

## Customization

### Modify the Mystery

Edit `mystery.js` to change:
- Agent personalities, knowledge, lies, and secrets
- The systemPrompt for each agent (controls LLM behavior)
- Who the killer is

### Modify the Map

Edit `map.js` to change:
- Room layout and connections
- Agent positions
- Spawn area

### Tune Parameters

In `server.js`:
- `AGENT_RANGE`: How close players must be to talk to agents (default: 4 tiles)
- `COOLDOWN_MS`: Minimum time between agent responses (default: 2000ms)
- `max_tokens`: How long agent responses can be (default: 200)

## Cost Estimate

With Claude Haiku and 30 students playing for ~60 minutes:
- Assume each student sends ~30 messages to agents
- That's ~900 API calls, each ~200 tokens in, ~100 tokens out
- Estimated cost: **well under $1** for the entire session

## Troubleshooting

- **Agents not responding:** Check your ANTHROPIC_API_KEY in .env
- **Can't connect:** Check firewall (`ufw allow 3000`) and that the server is running (`pm2 status`)
- **Slow responses:** Claude Haiku is fast, but if many students talk simultaneously, responses queue up. The 2-second cooldown prevents overload.
- **Reset the game:** `pm2 restart murder-mansion` — clears all state and agent memories