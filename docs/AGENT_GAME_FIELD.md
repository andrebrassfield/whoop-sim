# Agent game field, 17 December 2026

Notes for Whoop Sim, fetched 17 December 2026. Search-blurb star counts and prices are left out.[unverified] Revenue numbers below are the creator's own claim, not an audit.[6]

## What we keep

Whoop stays a zero-build Three.js r187 game on WebGL.[unverified] That matches the late-2026 browser field, not a guess.[4]

A guide that counted 90 browser games released from 1 November 2026 through 3 December 2026 found 64 on Three.js.[4] Of the 85 pages that said the game was built with AI, 61 named Three.js.[4] Babylon.js, PlayCanvas, Phaser, and Godot were absent from that month's list.[4] The same page says the current Three.js release is r187, dated 30 October 2026, and tells a 3D browser game to start on Three.js with the standard WebGL renderer.[4]

WebGPU is real and already in that index: 15 of the 64 Three.js games draw with it, against 49 on WebGL 2.[4] A related measurement on the same site timed eleven WebGPU games and found the first start froze the picture for 1.8 to 110 seconds.[4] Whoop does not take that hitch.[unverified] Fast tier stays pixel ratio 1, shadows off, fog and weather off.[unverified]

Rapier showed up in five of those 90 games.[4] The guide's advice is to add it only when the game needs real rigid-body collisions.[4] Whoop's flight model is already a fixed 120 Hz step.[unverified] A second physics library is out.[unverified]

## Games worth opening

The curated list below is playable games whose authors say an agent wrote most of the code.[1] It is a directory, not a lab report.[1]

Closest to what we are building:

- [fly.pieter.com](https://fly.pieter.com/) is the early proof.[6] Pieter Levels says he started it on 22 February 2025 and made a flight simulator "100% with Cursor in I'd say 3 hours."[6] He also says it reached $1M ARR in 17 days.[6] Treat both as his account.[6] The directory lists the same game as Cursor, Grok 3, and Three.js.[1] The useful lesson is the loop: one sentence, play it, tell the agent the next sentence.[5] The useful warning is that a viral first hour is not a handling model.[5]
- [NightClub: Drift & Speed](https://www.nightclub-driftspeed.xyz/) is a night-road time trial with a ghost of a server-verified run, built with Claude Code and Three.js.[1] Ghost of a best run is the feature neighbors already shipped.[1]
- [Neon Zenith](https://zenith.billpwchan.art/) flies a hover car through a generated city the page counts at 9,373 buildings, Claude Code and Three.js.[1] Scope like that is how draw calls explode.[unverified] We do not copy the city.[unverified]
- [Kart Rush](https://stevkazt.github.io/kart-rush/) is a phone-browser kart racer, Claude Code, Three.js, cannon-es, models and sound generated in code.[1] Procedural art is the path that does not need a paid 3D API.[2]
- [Rose & Blade](https://danielv8.itch.io/rose-and-blade) is mouse-driven sword physics on Three.js and Rapier, including peer-to-peer fights, Claude Code.[1] Rapier fits ragdolls.[unverified] It does not fit our drone.[unverified]
- [Three.js Quake](https://mrdoob.github.io/three-quake/) is the Three.js author's own Quake shareware port, listed as Claude plus Three.js.[1] Even the library author used an agent.[1] The engine pin still has to be ours.[5]

Vibe Jam, on that same directory, is an annual browser jam that requires AI to write most of the code, with over 2,000 entries across 2025 and 2026.[1] A workflow article says the 2026 edition raised the AI-written bar to 90%, and that the viral games had a person steering, a tiny scope, and a lot of playtesting.[5]

## Skill packs, and what we will not vendor

Two packs matter.[2][3] Neither gets copied into this repo.[unverified]

`majidmanzarpour/threejs-game-skills` is ten skills for Codex, Claude Code, and Antigravity.[2] A director skill routes gameplay, graphics, VFX, UI, assets, audio, debug, and QA.[2] Games it generates are supposed to ship with deterministic test hooks, a seeded RNG, and Playwright templates for smoke tests, screenshots, and bot playtests.[2] Antigravity is told to read `~/.gemini/config/skills` and workspace `.agents/skills`.[2] Paid Tripo, Gemini image, and ElevenLabs keys are optional.[2] The core path is procedural if the keys are missing.[2]

`gamedev-skills/awesome-gamedev-agent-skills` says the router picks from 82 skills across 12 engines, including three.js, and that Game Loop 3.0 builds a playable game and then refines it by playing it.[3] In an existing project it keeps the engine and the version.[3] Install is `npx skills add`, plus one line in `AGENTS.md` that tells the agent to load the router first.[3]

We do not install either pack here.[unverified] A router whose job is to point at sibling skills fights the way this repo already works, and `npx` is a network install we do not want on a zero-build game.[unverified] The rules we take are the ones that fit Whoop:[unverified]

- Pin the version in the skill.[5] We are on r187.[4] An agent without that pin writes old Three.js.[5]
- Build one change, then play the running page.[3] Game Loop's point is the replay, not the compile.[3]
- Put test hooks on `window` and read them from a headless browser.[2] The Three.js pack's Playwright and seeded-RNG pattern is the same idea as `__WHOOP_SIM_STATE`.[2]
- Keep feel numbers in one config object.[5] The workflow article says the agent cannot feel a floaty jump, so the human tunes the numbers.[5]
- Art direction and a playable scene come before more maps.[2] The director skill says that, and our map list is already eight.[2][unverified]

## What this does not decide

No new engine.[unverified] No WebGPU pass.[4] No asset API.[2] No multiplayer.[unverified] The next Whoop pass still lands on `skills/browser-sim-stack/SKILL.md` and `skills/whoop-sim-pass/SKILL.md`, with this file as the field check.[unverified]

## Sources

[1] https://github.com/lappemic/awesome-ai-built-games
    > "Flight Simulator 2025 - Multiplayer flight sim where you take off, fly over a shared world and dogfight other players. Built with Cursor, Grok 3 · Three.js."
    > "NightClub: Drift & Speed - Slide through drift zones and floor it through speed zones on night roads, then race the ghost of any server-verified leaderboard run. Built with Claude Code · Three.js."
    > "Vibe Jam - Annual browser game jam where AI must write most of the code, with over 2,000 entries across 2025 and 2026."
[2] https://github.com/majidmanzarpour/threejs-game-skills
    > "Self-contained Codex, Claude Code, and Antigravity skills for building playable, polished Three.js browser games."
    > "Generated games ship with deterministic test hooks, a seeded RNG, and Playwright templates for smoke tests, visual-regression baselines, and bot playtests so agents can verify their own work end to end."
[3] https://github.com/gamedev-skills/awesome-gamedev-agent-skills
    > "The router picks what your project needs from 82 skills across 12 engines: Godot, Unity, Unreal, Bevy, Phaser, three.js, Roblox and more."
[4] https://browsergaming.com/guides/choose-a-browser-game-stack
    > "On Dec 3, 2026 our index held 90 games released since Nov 1, 2026."
    > "The latest release is r187, from Oct 30, 2026."
    > "For a 3D browser game in late 2026, start with Three.js and its standard WebGL renderer."
    > "Three.js is on 61 of the 85 pages of games built with AI."
    > "The first start stopped the picture for 1.8 to 110 seconds, the second for 0 to 7.8."
[5] https://threejsresources.com/blog/make-a-3d-game-with-ai
    > "Give the agent rules and live documentation, or it writes outdated Three.js."
    > "AI won't design the fun or fix performance on phones for you."
    > "The 2026 edition raised the bar to 90%."
[6] https://levels.io/fly-pieter-com-vibecoded-flight-simulator
    > "I've never ever made a game before and just made my own flight simulator 100% with Cursor in I'd say 3 hours by just telling it what I wanted"
    > "I started building it on 22 February 2025, mostly live on 𝕏, and it reached $1M ARR in just 17 days."
