# IK+ standalone combat

Run from the skill folder. Use the unpacked stage from the supplied disk. The generator checks its SHA-256 before exporting data. No emulator, RAM replay, capture or Kickstart is needed at runtime.

```sh
python3 scripts/ik_combat.py ../work/amiga-recovery/ik-stage2.bin > /tmp/ik_tables.h
cmp /tmp/ik_tables.h assets/browser/ik_tables.h
sh assets/browser/build.sh duel
node tests/ik_engine.mjs
roms="$HOME/Games/roms/commodore-amiga/roms"
.venv/bin/python scripts/amiga_lab.py "$roms/ikplus.zip" "$roms/kick13.zip" references/ik-joystick.json /tmp/ik-stick
node scripts/ik_compare.mjs /tmp/ik-stick/report.json
```

Repeat with ik-combat.json in a fresh directory for a longer bout. Both plans start their trace with first fire at 3050. Each trace row has frame number, physical button mask and bytes concatenated in watch order. Comparison begins eight frames after first fire. Each state triple is pose ($67d+i), X in two-pixel units ($680+i), and facing ($683+i). The comparison runs the WASM simulation with only button masks. The reference state is never injected. Screen scores include shared scenery and must be read alongside these counts.

## Controls and evidence

Use arrows alone or with Z. X aliases fire for older key bindings. Fire alone starts the match or selects neutral in ordinary combat. Relative to the fighter, up through up-back clockwise facing right select 1 through 8. Holding fire adds 8 to a non-neutral direction. Up-forward is a straight punch. Forward plus fire is a side kick. Back plus fire performs a flip. Some poses hold until release.

- $1b5e..$1bc6 reads JOY1DAT and CIA port A into $850. Bits 0..3 are active-low up, down, left and right. Bit 4 is active-high fire.
- $6d4e..$6e42 selects from four maps at $6e6c, $6e8c, $6eac and $6ecc. Facing XOR turn selects the normal map. The close-threat test can replace retreat with guard. Its standalone opponent selection remains approximate.
- $9844, $9a46..$9c60 index starts, pose, signed X motion and flags at $9e0a, $9e34, $9f28, $a01c. The bow is action 28. The observed normal cadence is five PAL fields per pose. $9b4c holds contact on unchanged input. $9bf6 flips orientation.
- $7402, $78d2..$7c30 test a strike against six masked zones. $751c selects reaction by strike and facing. $7d44 uses BCD score increments. Knockdown duration, reversal flags, AI, interruptions, round progression and scoring thresholds need further work.
- $b7a2 initializes shield state 3. $c3ec..$c4bc updates seven states from the direction nibble. $c848 calls regular combat motion. $c88a accepts poses 32 and 21 with hold count below 3 and uses $98a2 for kick reach. Projectile paths, collision tolerance, spawning, shield artwork and bonus timing are approximations.
- Check channel 3 in report.paula against manifest.sfx. On the joystick plan frame 3143 programs slot 2 at period 380, and 3204 programs slot 8 at 335. The browser uses sampled cues and does not model Paula DMA or the full variation in period and voice priority.


## Opponent and RNG checks

Run ik-ai.json, ik-ai-stick.json and ik-holdout.json through the same lab command as above. Keep separate output directories. Run both checks on each generated report.

```sh
node scripts/ik_rng_check.mjs /tmp/ik-ai/report.json
node scripts/ik_compare.mjs /tmp/ik-stick/report.json
```

The instruction probe records frame, PC, return address, D0–D7, the next stack longword and the pcWatch bytes. The arithmetic check initializes the three words and counter once, then provides the clock byte from each entry at $786a. It checks every return at $78b8. The game itself uses a PAL clock, a measured first-match seed and an 8192-byte window of the original code with 100 extra bytes for indexed reads. Repetition beyond the window and later-round seeding are approximations.

The standalone state comparison consumes only input masks. $6f42 supplies target priority, $7024..$72a0 select moves, $73de rejects out-of-range draws, and $16b4 consumes RNG values when Paula effects are programmed. Decision order matters because blue sees red's newly selected pose. $9d48 bounds the visible pose on each side. The longer combat trace ends at 3900. The separate AI trace extends into the referee scene and attract mode. Scores for those two time spans are not interchangeable. The third input plan was subsequently used for tuning.

The referee routine at $8194 uses the cycle $8190, costume offset $617 and position $874. The observed one-player loss shows a three-line verdict followed by MATCH OVER. The bubble uses the disk fonts with approximate geometry. The two practice buttons start independent bonus simulations with a skippable briefing. The bonus projectile simulation has not been validated against a complete original bonus round.

## Local regression suite

Run `sh tests/ik_regression.sh ../work/amiga-recovery` after rebuilding duel.wasm. The three strict pose comparisons use ik-combat-check, ik-joystick-final and ik-holdout. The corresponding RNG checks use ik-ai-check, ik-ai-stick and ik-holdout. All three input plans have now informed fixes. A new play style needs an independent recording. Use ik-ai-replay.json with --reuse against ik-ai-check for quick image checks.

The original high-score initials at $16f2 are split into three 51-byte arrays in live RAM ($a27, $a5a, $a8d). The code at $a9bc compares packed BCD hundreds against $a9e4, then selects the eight-character belt record at $aa12. The browser shows the original defaults and a simulated exhibition. It does not record new entries. Use ik-scores.json to inspect the live table and referee scenes. The ending and scoring paths remain incomplete beyond the sampled one-player loss.

## PAL video and audio checks

Generate ik-scenery with references/ik-scenery.json and run
`node scripts/ik_av_check.mjs ../work/amiga-recovery --verbose`.
The test feeds only joystick masks to WASM. It compares all 21 word offsets at
$188e8 after the first water update, then compares channel 3 starts against
ik-ai-check by sample address and final period. Repeated register programming
within a field counts once. The audio comparison is diagnostic.

* $18c7e advances phases. At byte overflow $191a0 adds a correction to $18869
  once, leaving the rates at $1887e alone. All 55,482 row offsets matched.
  The sparkle overlay and display timing still differ.
* $af56, $af90 and $b012..$b404 clear, combine and skew the shadow plane.
  HUD fonts come from $8e9e and $909e. In ik-render-5 the mismatched pixels
  out of 64,000 at fields 3100, 3300, 3500 and 3900 were 82, 80, 334 and 88.
  All four HUD and floor bands matched. The result at 4500 differed by 799
  pixels. Exhibition fields 4900, 5300 and 5700 differed by 5063, 6413 and 5116.
* Channel 3 uses signed sample bytes with PAL clock divided by period.
  11 of 20 original starts matched field and slot, one also matched period.
  This compares control events and does not measure rendered audio latency.
* references/ik-balls.json and ik-bombs.json are controlled experiments.
  At field 3973 the probe replaced the result selector at $678 once, at
  $b4a, with 5 or 7. These captures cannot establish normal round progression.
  $c452 selects two separate X coordinates and $b97a draws a 24-line shield.
  Projectile paths, simultaneous bombs and exit timing still need validation.
* $8fa counts down from 49 at 4696 to zero at 4960. The browser estimates
  the scroll cadence. Exhibition AI, table compositing and title return
  still differ from the original.

## Bonus and verdict follow-up

Run `node scripts/ik_bonus_check.mjs ../work/amiga-recovery` with the controlled
ik-balls and ik-bombs captures. Align to first active slot, not the briefing.
The first 160 PAL fields of the ball round give 236 active positions across
two objects. The first 236 bomb fields compare position and fuse counter.
All 472 checks and four channel 3 starts (including final periods) match.
These are tuning captures. Later waves, impacts and exit timing are unverified.

$BCDC integrates 8.8 coordinates and reflects only the integer Y byte.
$C2E8 selects a spinning ball cell. $D0B8 draws the bomb and overlays a fuse
from $CB60, clamping cell 36 to 35. $CCF2 supplies blast poses 73 through 81.
$C88A checks poses 21 and 32. The kick test walks left then uses down-left
and checks outgoing velocity and score. Kick flight and fall recovery are
approximations. $1680 selects a fixed bomb period and a variable ball period.

The ik-verdict capture measures $692 changing at 4080, 4330 and 4540.
$8194 gates mouth animation through $89FE and indexes $8190 with $930.
The exhibition opens with blue's sequence 16 and uses opponent targeting
between red and blue. In ik-render-6 the three exhibition frames differ by
4782, 4581 and 5319 pixels respectively. The opening, later decisions and
score overlay are still approximate.
