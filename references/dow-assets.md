# Dogs of War asset map

Run `python3 scripts/dow_assets.py DogsOfWar.zip --out dow-resources`. This profile checks the ADF identity and reconstructs the first stage before reading its resource descriptors. Offsets below refer to that stage unless prefixed with “CPU”. Each record in manifest.json identifies its source cylinder, head, transfer length, output length and SHA-256.

## Graphics

The four ARC method-4 resources decode to MAINGRAF.PRG (103788 bytes), DESBACS, CUNTBACS and TOWN.DAT (33056 bytes each). Every decode matched the archive's declared size and CRC16. The mission selector at 0xdeda indexes the eight-byte rows at 0xdf46. Its first two words select a background and a smaller graphics bank. The latter three available banks have 4488-byte bodies. Palette associations and individual sprite boundaries within MAINGRAF remain open.

## Missions and editability

The third word of each row selects one of twelve six-byte transfers through 0xe094. Ten transfers have a 28-byte header and a bounded body. The other two (mission slots 8 and 10, zero-based) have a different prefix. Their original bytes are preserved.

At 0x650c and 0x6512 the counters start at -1. At 0x6544–0x655a the code increments the second counter, indexes big-endian words beginning eight bytes into the body and stores body plus that signed offset into state field 0x1e40. The dispatch at 0x8e82 compares the first stream byte to a state byte and handles 0xff as a stop. For ordinary opcodes it consumes two more operand bytes, applies distinct sign-extension thresholds and adds 100 before dispatch. The manifest includes the first stream's ordinary events with byte offsets and the values delivered in D5/D6. Parsing stops at the first special opcode, terminator or body boundary. Coordinates in an editor, subsequent segment counts and the meanings of individual opcodes still need validation. The raw transfers include sector padding.

## Audio

The descriptor at 0xd728 loads cylinder 62, head 1, for five cylinders into CPU address 0x4b91e. At 0xcd04–0xcd12 the startup path toggles the high bit of 0x5e28 bytes beginning at 0x4b93a. The two selector routines at 0x8e02 and 0x8e1e index the start/end address pairs at 0x8e3a. The playback routines at 0x50dc and 0x5180 compute the word length from the pointer difference and program Paula channels 3 and 2. Nine signed PCM spans occupy 24018 bytes. WAV previews use the observed period 699 and a PAL clock. Trigger names and the effects of alternate sample processing paths are unverified.

The transfer at 0xd732 supplies 66560 bytes at CPU 0x51762. The interrupt handler calls 0x52ee, which conditionally calls CPU 0x51770. A static trace from that entry reaches code setting up four register bases at 0x52a4e and following. At CPU 0x52ad6–0x52ae8 a common routine copies a sample pointer, word length, period and volume to channel registers before enabling DMA. The transfer includes the custom player. Individual song boundaries, playback timing and a tracker export remain open.

## Standalone path and field checks

Build with `sh assets/browser/build.sh shooter`. Regenerate the immutable
tables with `python3 scripts/dow_tables.py ../work/amiga-recovery/dow-stage.bin >assets/browser/dow_tables.h`.
Run the following checks from the workbench directory.

* `.venv/bin/python scripts/dow_compare.py ../work/amiga-recovery` calls the
  original $8f76, $8e82 and $925a routines under machine68k. It compares all
  25 ordinary slots and the stream cursor at every update with one controlled
  pixel of scroll. This excludes blitter culling and combat.
* `node scripts/dow_field.mjs ../work/amiga-recovery` consumes the two SAE
  runs named dow-field and dow-gun, generated with amiga_lab.py and their
  corresponding reference plans. Digit 1 selects one player. The route moves
  the map cursor to slot zero and exits the store. Fields 7001–7273 check
  player coordinates, scrolling, event pointer and first soldier. The second
  comparison isolates one hostile shot, fields 7141–7191, with player shots
  suppressed in WASM. The original purchase replay has zero ammunition in
  the selected weapon. Player firing equivalence has not been measured.

Stage offsets are relative to CPU $2be4. A5 is zero. $651a starts each
northbound section and $1bc6 starts the intervening horizontal sections.
The current port reads the four vertical streams. The path table at $107e
indexes $115e. $fc retains animation, $fd/$fe fire, $ff removes the actor.
$90e2 indexes the cycles at $90fc. $5d40 rearranges mission-specific 16×22
infantry from the small bank, and $5cba sets plane three. $86d4 marks
overlay codes 1–125 as solid. $8b7e tests a 17×22 hit area and awards 50.
$9534 sets the objective drawn from $44d36 by $3912. $8226 awards 2000.

Remaining differences include horizontal sections, special units and their
attachments, grenades, player terrain probes, weapon inventory, shop, lives
and HUD. The browser uses a fixed automatic weapon and stationary aiming.

## Standalone shop and crossings

The engine now alternates four northbound legs with three horizontal crossings.
The first mission's lateral dispatch can be checked with
`sh tests/dow_sequences.sh ../work/amiga-recovery` from the workbench.
This runs the 68000 routines with controlled scroll steps and compares spawn
slots, eight player death sequences and 18 weapon records to WASM. If a
dow-shop replay exists, it also compares the 32,000 bytes at $62de8 and the
player balance at $3ba at fields 5350 and 5600. See references/dow-shop.json.

The shop image starts at byte $189c of transfer (66,0,13). Weapon records
are at $72ca, prices at $acde and pack sizes at $af08. Graphics bank zero
at offset $1894a contains 29 three-plane 16×9 projectile and effect frames.
Ordinary bullets use a 2×2 mark. The default SA80 and 1,000 rounds are a
paid convenience loadout. Before starting, Clear kit restores the full starting balance.

The dispatch comparison does not test horizontal terrain or attack logic.
Some special attackers still substitute bullets for explosives. Vertical
specials, launcher damage, flame behaviour and respawns need further tracing.

## Flame stream, M203 and optional autopilot

The loader at $cd5e transposes twelve 16×16 four-plane frames from $487e8
(graphics-0.bin + $18f68) into $4b2ba. The replay in dow-flames.json
checks the 1,536 bytes at fields 7000 and 7400. $6970 reads signed
velocities from $7cce, $9578 allocates the packet, and $973c expires it
after twelve updates. The custom stream keeps moving through infantry.

$6a06 selects M16 ammo 1 or M203 ammo 9 in G mode. $7f62 reads $7fc4
and $818c counts down fourteen updates. $80b4 handles contact, $3d20
creates debris and $7a3a checks nearby enemies. The standalone M203
adds three diminishing arcs, wall reflections, a 24×20 pixel half-extent
for splash and a one-grenade-per-fuse firing limit. G toggles launcher
mode while the M16 + M203 is equipped.

Autopilot is opt-in. It predicts shots over ten movement updates, scores
available weapons and reserves scarce ammunition via a cost penalty.
Manual movement or fire overrides it. Auto-shop can be disabled independently. The route
search sees the current playfield. Enemy motion estimates use patrol
state or the current scripted velocity. No mission completion guarantee.
Run node scripts/dow_pilot.mjs ../work/amiga-recovery 0 for mission one.

## Ten-mission autopilot benchmark

Run `node scripts/dow_pilot.mjs ../work/amiga-recovery` after rebuilding
the shooter. The test uses all ten playable slots, normal terrain, enhanced patrols,
the standard starting kit and automatic purchases. It checks every tick
for a hit or life loss, verifies all seven legs, enforces the credit
reserve and checks the requested third on actual scrolling updates.
It also checks each opening with automatic spending disabled. Pass slot numbers after the library path to narrow the run.

The browser and benchmark share dow_coach.mjs. Every twelve ticks it
copies live WASM memory into a separate instance and projects the next
48 ticks. If a hit is predicted, it compares eight movement directions
and waiting for 8, 16 or 24 ticks. Only controls cross back to the live
game. This models the full deterministic game state, including upcoming
spawns, so the pilot has more information than a screen-only bot.
Auto-shop uses the manual purchase routine and reserves 1,200 credits.
A new run, manual input and shop changes invalidate the current plan.
The pilot camera starts scrolling at y=158, x=149 westbound or x=35
eastbound. The manual camera and weapons use their previous settings.

The pilot walks until it reaches the inside edge of its preferred band,
then waits for the map to carry it back. Combat, obstacles and the final
objective can take it outside that band. The benchmark subtracts camera
scroll when counting walking steps at 25 Hz. A single is a walking run
lasting just one movement update between stops. Coverage counts only
scrolling updates and is expressed as a percentage per direction.

The checked-in dow-pilot-results.json reports the default ten-slot run.
The browser smoke test is tests/dow_campaign.py and takes an optional
workbench game URL. It clicks Watch all 10 missions once with sound muted and
steps the browser clock by 100 ms per render. The separate WASM benchmark
checks each 20 ms simulation tick and records coverage, kills and ammunition.

## Continuous campaign

The Watch all 10 missions button starts a fresh run in playable slot order
0–7, 9, 11. The pilot buys through the normal armoury before deployment.
The first contract includes the paid SA80 starting kit. Each mission pays
half its contract on entry and the rest at the objective. The armoury tops
up M134 ammunition to 1,000 and SA80 ammunition to 500 using whole packs,
subject to the $1,200 reserve. Score, kills, credits, equipment, unspent
rounds and remaining lives stay in WASM until exit or a new campaign.
Progress is in memory only. P pauses and resumes, including briefings.

Run `node scripts/dow_campaign.mjs ../work/amiga-recovery` to check the
continuous run. The separate dow_pilot.mjs benchmark still starts each
mission independently. The browser test is `.venv/bin/python tests/dow_campaign.py`.
The camera and actors share two 25 Hz endpoints. view() returns interpolated
8.8 coordinates without changing gameplay. The canvas uses three display
pixels per source pixel. tests/dow_sequences.sh checks intermediate
positions and carryover after an actual death sequence.
