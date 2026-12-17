---
name: agent-game-field
description: Use 2026 field notes before a Whoop pass.
version: 0.1.0
author: Andre Brassfield, Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [whoop-sim, threejs, research, agents]
    related_skills: [browser-sim-stack, whoop-sim-pass]
---

# Agent game field

What the late-2026 browser games and agent skill packs change about how we build Whoop Sim. The sourced notes are `docs/AGENT_GAME_FIELD.md`. This skill is the short rule set. Do not install outside skill packs into this repo.

## When to Use

- A pass adds a feature, a renderer change, or a new game skill.
- Someone asks what other agent-built games do.
- Don't use for: flight-model numbers, share codecs, or a Pages deploy.

## Rules

1. Stay on vendored Three.js r187 and `WebGLRenderer`. A December 2026 index of new browser games is mostly Three.js, and most of those still draw with WebGL 2. WebGPU's first start can freeze the picture for seconds. That is the wrong trade for a Windows laptop.
2. Do not add Rapier, cannon-es, or a second physics stack. Whoop already has a 120 Hz flight model. Those libraries show up when a game needs rigid bodies. Ours does not.
3. One playable change per pass. Play it in a browser before the next prompt. A syntax check is not a playtest.
4. Feel numbers stay in `src/config.js`. Do not bury rates, expo, or camera lag in a new file.
5. Fast tier stays the default. Fog, weather particles, wind streaks, and starfields stay off unless Graphics is Full. Pixel ratio stays 1 on Fast.
6. New skills in this repo are short and specific. Do not add a router skill whose only job is to point at other skills. Do not vendor the 10-skill Three.js pack or the 82-skill engine pack. Read them. Copy a rule only when this file or `docs/AGENT_GAME_FIELD.md` names it.
7. Antigravity reads workspace skills from `.agents/skills` and also from `skills/` when the pass prompt names the file. Put Whoop skills in `skills/<name>/SKILL.md`. Do not launch `agy --agent flight-dev` for a code pass. That mode drops edit and shell.
8. No paid asset APIs, no new npm packages, no CDN at runtime, no push, unless the owner names that step.

## Verification

The pass names a browser observation: map, graphics tier, one thing that changed on screen, and the command that loaded the page. `node --check` is extra, not the proof.
