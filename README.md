# Knight: Aura Arena

A multiplayer Roblox-style knight sword battle on a moonlit mountain battlefield, in the browser.

- **Lobbies:**
  - **Public Lobby:** the main lobby everyone joins with PLAY. If 20 real players are in it, the server automatically opens Public Lobby 2, 3 and so on, so nobody is turned away.
  - **Private lobbies:** CREATE PRIVATE LOBBY gives a 5-letter code. Friends type the code, or open the invite link (`/?code=XXXXX`), to join.
  - Every lobby has up to **20 knights**. Bots fill the empty slots, and each human who joins takes a bot's place. Empty extra lobbies close after 60 seconds.
- **First-person sword combat:** you see your own gauntlets and sword.
  - Light slashes alternate direction (right-to-left, left-to-right, overhead) and leave a glowing trail.
  - Hold to wind up a heavy swing.
  - Block with your sword. A heavy swing breaks a block and staggers the enemy.
  - You get camera shake, sparks and a red damage flash.
- **Finishing moves:** get an enemy below 30 HP and close in front of you, then press F (or FINISH on a phone). The camera switches to a cinematic shot with movie bars for one of 3 finishers (overhead slam, spin slash, thrust), and you heal 30 HP. Bots do finishers too.
- **Cross-play:** PC, Chromebook, phone and tablet all play in the same lobbies.
  - **PC and Chromebook:** WASD to move, the mouse to look (click to lock the mouse), left click to slash (hold for a heavy swing), right click or Shift to block, F for a finisher, 1–4 for abilities.
  - **Phone and tablet:** left thumb is a joystick, right thumb looks around, ⚔ slashes (hold for a heavy swing), 🛡 blocks, FINISH appears when a finisher is possible, and you tap the ability buttons.
  - **Graphics setting:** Auto, High or Low. Auto picks Low on phones and weaker computers.
- 100 HP, 25 damage per hit, knockback, a 3-second respawn, slow regeneration out of combat, a kill feed and a leaderboard.
- **20 abilities.** Every life you get 4 random ones on keys 1–4: Dash, Whirlwind, Shockwave, Heal, Shield, Sprint, Leap Slam,
  Fireball, Ice Bolt, Lightning, Vanish, Rage, Vampire, Ground Spikes, Teleport, Freeze Nova, Meteor, Thorns, Chain Hook, Giant.
  Bots use them too.
- Built with Three.js (graphics) and a Node.js + WebSocket game server.

## Run it on your PC

```
npm install
npm start
```

Then open http://localhost:3000.

## Deploy on Render

1. Put this folder on GitHub (everything except `node_modules`).
2. On Render, choose **New → Blueprint** and pick the repo. `render.yaml` sets everything up.
   You can also choose **New → Web Service** and set:
   - Runtime: Node
   - Build command: `npm install`
   - Start command: `npm start`
3. Open the `.onrender.com` link and share it with friends.

On Render's free plan the server sleeps after about 15 minutes with no visitors. The first visit after that takes about 30–60 seconds to wake it up.

## Files

- `server.js`: the game server (match, bots, combat, respawns) and the web page host
- `shared/terrain.js`: map shape, used by both the server and the browser
- `public/`: the game in the browser (`index.html`, `style.css`, `js/main.js`, `js/world.js`, `js/knight.js`)
