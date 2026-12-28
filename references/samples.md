# Sample investigations

Both ZIPs contained one 901120-byte disk with a checksummed DOS boot block. Walking from the OFS root gave the following results.

| Disk | Reachable files | Startup sequence | First code segment in named program | Hardware candidates |
|---|---:|---|---:|---:|
| IntKaratePlus | 3 | add21k then ik | 235264 bytes | 2 |
| D.O.W. | 6 | D.O.W. | 2720 bytes | 11 |

IK is at header sector 967 and d.o.w. at 888. Hardware counts are aligned instruction-pattern hits. Execution, loading of further code, music playback, animation and level layouts remain unverified. In particular, inspect the Dogs of War loader before treating its short code segment as the engine.

The raw IK+ disk has a structurally plausible 43718-byte 8SVX at offset 462360 declaring 9016 Hz. It starts at the payload of OFS sector 903. The disk also contains an unreachable file header at sector 902 named destiny.sam. The contiguous raw carve includes intervening disk metadata. Its WAV preview is unsuitable as a recovered IK+ sound. None of the reachable files in either volume yielded a recognized contiguous media record. This search does not cover custom or packed formats.

Archive inspection parent evidence IDs from REA are ev_7cc16776960c7b61bb6654ad45908281857ca69198a9102e6c7237f09fbb3578 (ikplus.zip) and ev_083a12cae7de10738832b63f733da96a1ee7ac4ba9bf92f53b45846e981dc162 (DogsOfWar.zip). Local manifests bind the deeper findings to disk and reconstructed-file hashes.

## Recovered program stages

Run these commands from the skill folder. Output paths must be new.

    python3 scripts/ik_unpack.py investigation/disk-0/file-967/payload.bin ik-stage2.bin
    python3 scripts/dow_stage.py DogsOfWar.zip dow-stage2.bin

IK's loader at file offset 0x5c reads three big-endian longs at 0x144 (packed length, output length, XOR check). It refills a backwards bit reader and expands literal and backreference runs towards address 0x600. The decoder consumed exactly 0x395b8 packed bytes with zero residual checksum. The resulting 362496 bytes begin with a NOP and an absolute jump to 0xac0. At output offset 0x4c0, that target clears a word at 0x64c and jumps to 0x17a0. Output offsets 6843 onward include demo and belt status text. SHA-256 is 0040eb10593d1c8884506f952e6659c530554c3550498071c9e9fa0828d8f863. No supported MOD/IFF record was detected in this decoded stage.

Dogs of War file offsets 0x124–0x144 set up the read, call the loader and jump to 0x2001c. Offsets 0x5a6–0x5da configure disk DMA and the 0x4489 sync word. Offsets 0x600–0x662 decode odd/even sector data, skip sector ID 10 and advance the destination by 5120 bytes per track-side. Using decoded ADF sectors 0–9 on even track-sides 2, 4, …, 24 reconstructs 61440 bytes for the candidate load at 0x20000. The first word branches over a 28-byte header to the same entry offset used by the loader. That entry installs a trap vector and transfers control through TRAP #0. The image contains name and rank tables. SHA-256 is 0b6d60593f92811210ff8ccc508992ac9faf2307128d265b423433c8e309260b. This reconstruction is static; a RAM capture at the loader handoff would independently verify the full mapping.

### Following the recovered entries

The earlier Dogs of War mapping incorrectly alternated heads. The disk reader selects the head at loader file offset 0x588 before the read loop. The loop branches back to 0x59e after advancing the cylinder counter. In the revised image the startup BRA.W at offset 0x3c reaches 0x636e, the first of a series of four-byte branches. That first branch reaches 0xe074. In the earlier reconstruction the same branch landed inside an absolute hardware address. The short branch over the executable header verifies only the first sector and could not distinguish the two layouts.

At IK+ CPU address 0x17a0 the initializer installs a trap vector and enters supervisor setup. At 0x17c8 it loads eight longwords from 0x2a1a and writes the 32 bytes into the color register bank at 0xdff180. It also copies them to 0x2a5a. The call at 0x17e0 reaches 0x1a2c, which clears interrupt enables, interrupt requests and DMA enables. A nearby input routine at 0x1a48 tests bit 3 of INTREQR, reads CIA-A serial data, rotates and inverts the byte, and translates its low seven bits through the table at 0x1ade. That is a static keyboard input lead for a browser control adapter. Which keys reach which game actions requires tracing its consumers.

The Dogs of War routine at stage offset 0xe074 computes source offset 0x1c, copies 0x3a98 longwords (60000 bytes) to CPU address 0x2c00 and jumps to 0x2c24. This maps the jump destination back to stage offset 0x40. Use CPU address 0x2c00 for the slice starting at stage offset 0x1c when following the relocated engine.
