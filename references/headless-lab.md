# Headless Amiga lab

Use the lab for input replay, game-state probes, visual regression and CPU-side timing. The reference is [Scripted Amiga Emulator](https://github.com/naTmeg/ScriptedAmigaEmulator/tree/8ebce7b8beb9ebe243e5ea7b5150b3f16f665303) running its browser harness in Chromium. The runner routes local files privately through Playwright. No web server is required.

## Setup from the skill folder

The checkout and virtual environment are local dependencies. Keep firmware, disks and captures outside the portable skill.

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements-lab.txt
.venv/bin/playwright install chromium --only-shell
git clone https://github.com/naTmeg/ScriptedAmigaEmulator.git .cache/sae
git -C .cache/sae checkout 8ebce7b8beb9ebe243e5ea7b5150b3f16f665303
```

## IK+ paired replay

The engine reads the previously recovered collection at `../work/amiga-recovery`. Use the matched AmigaDOS release and a local raw or ZIP Kickstart. A duplicated 256 KiB ROM is folded to one copy.

```sh
roms="$HOME/Games/roms/commodore-amiga/roms"
.venv/bin/python scripts/amiga_lab.py "$roms/ikplus.zip" "$roms/kick13.zip" references/ik-replay.json /tmp/ik-reference
.venv/bin/python scripts/amiga_lab.py "$roms/ikplus.zip" "$roms/kick13.zip" references/ik-replay.json /tmp/ik-candidate --reuse /tmp/ik-reference
```

Choose new output directories. Reuse verifies the disk and firmware fingerprints, SAE revision, timeline, RAM probes and saved reference pixels. It skips boot for engine iterations. A fresh boot is required to test the emulator itself.

## Trace contract

Start another game with a JSON file such as the following. Omit the engine block for reference-only runs.

```json
{"frames":[250,1000,2000,3000],"inputs":{"2000":["fire"],"2010":[]},"watch":[[1536,16]]}
```

- The preset uses PAL A500, compatible CPU, 512 KiB chip RAM and 512 KiB slow RAM. The first two ADF members are mounted in DF0 and DF1. A title asking for a disk swap in DF0 needs a separate swap adapter.
- Each inputs entry sets the complete joystick state on port 1 until replaced. Accepted buttons are left, right, up, down, fire and fire2. An empty array releases all. SAE queues input at the frame boundary. Allow for the game's own polling delay.
- Each watch pair is a decimal chip RAM byte address and length, up to 4096 bytes. Report keys are hexadecimal. The sampled PC is a frame-boundary observation. Use the 68000 flow tool on the matching loaded image to investigate instruction paths.
- For a port, set engine.page to a workbench page and engine.keys to six browser key codes in the order above. Use engine.offset for the number of PAL frames before the port clock starts. Specify engine.crop as left, top, width, height in SAE canvas pixels. The IK+ profile uses a measured display crop and an approximate boot alignment. Adjust alignment by matching visual events before interpreting differences.
- Inspect comparison.png by row. Left is the cropped reference, center the port canvas, right the absolute RGB difference. report.json includes source and pixel hashes, timing, input masks, channel-averaged absolute error on 0–255 and exact pixel fraction. Shorter traces help isolate differences. Compare identical traces twice before assigning a regression to a code change.
- SAE elapsed time includes scheduling and display work between frame boundaries, excluding capture overhead. The engine benchmark measures synchronous animation callback time per 20 ms step, including JS and WASM calls. The game still uses its own internal simulation frequency. These measurements have different scopes. Audio and GPU presentation latency are outside this comparison.

## Interactive workbench and IK+ checks

Run `python3 scripts/serve_workbench.py ../work/amiga-recovery --port 8000` from the skill folder. Supply `--roms DIR` to override the local ROM folder. Keep the server on loopback. Only use trusted collections, since an optional `engine.html` in a game folder runs as same-origin code. Use sibling files and relative URLs. The default archive name is the collection ID plus .zip. The three existing games have explicit mappings in the server.

The Kickstart player runs the A500 with 512 KiB chip and 512 KiB slow RAM. Arrows and Z drive joystick port 1. The hybrid IK+ mode feeds SAE output to the PAL sampler in duel.wasm and leaves input, game logic and audio with SAE. The standalone IK+ simulation uses independent combat rules. Compare it with the paired replay, never with hybrid output as an independent accuracy score.

For register tracing add `"paula": 2900` to the top level of the replay plan and run without --reuse. The report's paula array holds up to 100000 writes as [frame, channel, register, value]. Combine LCH and LCL for the chip address and match against manifest.sfx[].data.address. LEN counts words. Register writes indicate programming intent, not measured output audio. For the supplied replay, fire at 3050 yields channel 3 slots 15, 9 and 2 at 3058, 3142 and 3148 with final periods 364, 358 and 325. Later hit assignments are tentative. Run `node tests/ik_engine.mjs` to check the opening cues and all PAL sample coordinates.
