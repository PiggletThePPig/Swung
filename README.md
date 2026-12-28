# SWUNG

A 3D first-person stretchy-arm swinging game built with Three.js & PeerJS.

▶ **Play live on itch.io:** https://pigglettheppig.itch.io/swung

## Game Modes
- **Endless** — Swing through 7 distinct realms as far as you can, discover hidden shortcuts, and hunt mystery cosmetic unlocks.
- **Crown Tag** — Grab rivals or share a rock to steal the Golden Crown and rack up points on the lobby scoreboard.
- **Challenge** — 10 hand-crafted precision stages packed with hazard traps and checkpoint islands.
- **Hide & Seek** — Pitch-black Void stealth on an arena of floating dark crags with customizable lobby timers.

## Local Development & Deploying
Serve the `game/` directory with any static HTTP server (e.g. `npx serve game`).

To push a new release to both **itch.io** (via Butler) and **GitHub** (commit + version tag + push):
```powershell
.\deploy-swung.ps1 -Version "7.12.2" -CommitMessage "Describe your update"
```
Use `-SkipGit` to push only to itch.io without committing or pushing to Git.
