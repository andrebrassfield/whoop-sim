Read BRIEF.md in this repo. It is the entire context for this job: an FPV tinywhoop simulator for a MacBook, played with a DualSense Edge controller already paired over Bluetooth, playable tonight.

Do this in order:

1. Research (use your browser if you have it; otherwise reason from knowledge): confirm the current stable three.js release and its ES module + OrbitControls import paths, the exact Gamepad API behavior in Chrome and Safari on macOS for a DualSense (standard mapping axes 0-3, gamepadconnected event, Safari 16.4+ support), and Betaflight-style rate curves (RC rate, super rate, expo) so the acro mode feels like real whoop rates. Keep the research tight; the design spec in the brief is authoritative where it conflicts.

2. Design: a short DESIGN.md in this repo (max 120 lines): module layout, the physics update loop, the input pipeline (gamepad plus keyboard into one control state), the collision approach, and the file list. No em dashes in any prose.

3. Build the whole game to the brief's design spec: index.html, JS modules, vendored three.module.js plus any needed addons under vendor/, play.sh that starts a local static server and opens the default browser, and README.md with a 60-second quickstart (wake the controller by pressing the PS button, it is already paired; USB-C cable is the zero-setup fallback), the controller map, the keyboard map, and how to switch Angle and Acro. Keep all prose free of em dashes.

4. Self-verify what you can from the shell: node --check on every JS file you wrote, confirm vendor/three.module.js exists with a real byte size, confirm index.html references resolve to files that exist, and run a smoke check that the local server serves index.html with 200. Do not claim the flight feel is verified; a human with the controller does that.

5. Finish with the return format named in the brief: every file with its byte size, the launch one-liner, what you verified, what you could not.

Hard rules: everything stays inside this repo. No network calls at runtime. No credentials. No em dashes in any text the owner reads. Do not run destructive shell commands. The repo has no remote; do not create one.
