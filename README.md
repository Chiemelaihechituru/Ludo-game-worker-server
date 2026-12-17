# Ludo Royale server on Cloudflare Workers

One Worker + one Durable Object (`Lobby`) that holds the matchmaking queue and runs every match.

## Deploy
    npm install
    npx wrangler login
    npx wrangler deploy

Wrangler prints your URL, e.g. https://ludo-royale-server.YOURNAME.workers.dev
In the game's index.html set `MP` (near the top) to `wss://ludo-royale-server.YOURNAME.workers.dev`
and re-zip the game for CrazyGames. The game client needs no other change.

## Local test
    npx wrangler dev
Open the game with `?mp=ws://localhost:8787` in two tabs. To let two tabs from the same machine match,
set `"ALLOW_SAME_IP": "1"` in wrangler.jsonc while testing (set it back to "0" before deploying).

## Settings (wrangler.jsonc "vars")
- BOT_FILL_SECONDS: a player who waits this long gets empty seats filled with CPUs. "0" = human-only (long waits early on).
- ALLOW_SAME_IP: "0" = never put two connections from one IP in the same match.

## Notes
- Max 3 simultaneous connections per IP.
- `npm test` simulates full 2- and 4-player matches, idle-player replacement and the matchmaking rules.
- Everything runs in a single Durable Object, which is fine for launch. If traffic grows, move each match into its own object.
