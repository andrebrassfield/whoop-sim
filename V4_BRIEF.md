# Whoop Sim v4: the best-in-class pass

## 1. Objective
Two parts, in order. First, fix what the owner hit live: a long-running browser tab can keep executing old v2 module code because the plain http server sends no cache headers, and the map cycler only applies when the settings panel closes, which read to the owner as "the new maps do not exist". Second, keep building toward the best FPV simulator available in a browser: a track editor, deeper flight feel, more maps, more drone classes, and content depth the desktop sims charge for. Still zero build, still offline, still 60 fps.

## 2. Paths
- Repo: the checkout this brief lives in, branch agent/agy/v4-best-in-class
- Commit all work on that branch. No remotes, no push, do not touch main.

## 3. Fixes first (the owner hit these live)
- serve.py: replace the plain `python3 -m http.server` inside play.sh with a small stdlib-only Python static server that always sends `Cache-Control: no-store` and correct Content-Type. play.sh keeps the same UX: first free port from 4173, bind 127.0.0.1, opens the browser, clean Ctrl-C stop. Verified with curl -I showing the header on every route.
- serve.ps1: send the same `Cache-Control: no-store` on every response.
- Map switching UX: applying a map must be immediate and obvious. Cycle the Map row, the map loads right away with a visible loading state, or the row clearly says staged with "applies when you fly" text. Prefer the first if 60 fps holds. The owner cycled to Flooded Quarry while the panel was open, nothing happened, and he concluded the new maps were missing.
- README: one line telling players the first load after pulling a new version should be a hard refresh (Cmd+Shift+R or Ctrl+F5), and that the bundled server then keeps every load fresh.

## 4. Then the ambition (build all of it)

### Track editor (the killer feature)
- In-game course editor available on every map: place, move, and delete gates, set gate direction, and a spawn point picker. Save custom courses per map in localStorage, race them with the full timer, ghost, splits, and medals pipeline, and share a custom course as a copy-paste code like the ghost codes. Navigable by controller and keyboard. This is the feature Velocidrone and Liftoff users pay for; make it feel native, not bolted on.

### Flight feel depth
- Prop wash and turbulence near structures, per-map wind gust profiles with a settings toggle, throttle punch behavior per drone class, small motor response lag option, and a pro rates preset matching real Betaflight defaults.

### Content
- Two more maps (8 total): one outdoor natural landscape (red rock canyon or coastal cliffs) and one dense interior (parking garage or subway station). Each with a full course, free flight, and its own atmosphere.
- Two more drone classes (5 total): a 7-inch long-range cruiser and a cinematic heavy (X8 or analog-style cruiser), each with its own rates, audio character, and camera profile.
- Retune medal times after the editor lands, and add a progression screen: medals per map, school completion, total laps flown.

### Presentation
- A second weather state on the outdoor maps (snow or storm), gate proximity glow, better crash debris, motor audio pop on punch.
- Map picker preview: when cycling maps in settings, a small live preview or instant hint of the map identity so choices are obvious. This directly answers the owner's discoverability complaint.
- Performance: hold 60 fps on integrated Apple Silicon at 1440x900; merge statics, instance gates, zero per-frame allocations; state the approach.

## 5. Constraints (hard)
- Zero build step, offline, no runtime network calls, repo under 30 MB, no paid assets, all content procedural or hand-authored.
- No em dashes in any text the owner reads.
- play.sh stays one command with the same behavior. DualSense Mode 2, the Bind Sticks system, keyboard mirror, and every v3 feature keep working.
- Work only on this branch. No remotes. No credentials. No destructive shell commands.

## 6. Verification (self-check before reporting)
- node --check on every JS file; local server HTTP 200 on every route; curl -I reads back Cache-Control: no-store.
- Headless render: boot on all 8 maps, open the editor on one map, move a gate, save, reload the course, and race it.
- Editor share code round-trips in Node (encode, decode, checksum reject).
- Return format: files with byte sizes, launch one-liner, perf approach in two lines, verified list, honest not-verified list, and one line on what you would build next pass.

## 7. Zero-history
This brief plus the existing repo are the entire context. v3 is committed on main and working; do not break it.
