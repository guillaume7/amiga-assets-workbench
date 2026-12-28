# IK+ asset map

Run `python3 scripts/ik_assets.py /path/to/ik-stage2.bin > ik-assets.json` from the skill folder. Supply the output of ik_unpack.py. The analyzer checks the known stage SHA-256 before applying this revision's addresses. The report gives CPU addresses, file offsets, lengths and SHA-256 for each range. All addresses below use the unpacked image at CPU base 0x600.

## Sampled effects

At 0x159a, the request routine masks the ID with 31 and accepts values below 18. At 0x162c, the playback routine uses that ID to index two arrays of big-endian longs at 0x342ca and 0x3434a. It adds the first offset to 0x343ca and writes the aligned pointer to AUD3LC. It subtracts the first offset from the second, halves the difference, masks it with 0x7ffe and writes the result in words to AUD3LEN. The 18 resulting DMA spans cover 81,444 bytes in total. The unmasked table length is reported separately for each slot. A direct call at 0xb08 requests ID 15. Other observed callers load an ID from game state.

The playback routine writes 64 to AUD3VOL. State byte 0x678 selects the period. State 7 uses 358. State 5 uses 420 minus twice the unsigned byte at 0x69c plus the low three bits at 0x608 (word arithmetic). Other states add masked results from two calls to 0x785c to 314. A recording rate chosen for one state does not establish a fixed sample rate for all plays. Event names such as kicks or crowd reactions require a playback trace. Paula uses word-aligned sample addresses and word counts. [Commodore hardware reference](https://www.ikod.se/wp-content/uploads/2020/08/Amiga_Hardware_Reference_Manual_3rd_Edition.pdf#page=159)

## Four-channel music

0xd284 passes four state records and the audio register bases to the common routine at 0xd308. The fourth channel can be redirected to scratch storage at 0xfaf4 while an effect occupies it. The sequence reader at 0xd44c consumes a word. Values above 100 set the period and consume a following duration word. Lower values dispatch through the table at 0xd4ee. The implementation uses byte offsets into that longword table. Command 4 reads an instrument pointer, 8 advances the order list, and 12 changes the envelope pointer. Command 32 consumes a rest duration.

The initial order lists have 245, 237, 163 and 403 entries for channels 0 through 3. They reference 79 distinct pattern entry addresses. Parsing each until command 8 yields 15 instrument descriptor addresses. Mode zero supplies a single pointer and length. Mode one supplies an initial sample and a repeat region. The report gives each descriptor and DMA range, retaining odd stored pointers alongside the effective word-aligned address. Several descriptors share sample data. Pattern ranges can share suffixes. These are native sequence and instrument structures. Accurate musical timing and modulation still need replay verification.

## Graphics and animation

Startup calls 0x1bca, which passes three bank addresses to the in-place converter at 0x1bf8. It iterates over 200 rows and 20 groups per row. Within a group it reads four consecutive big-endian words, one per plane, then stores them 40 bytes apart. Each bank therefore contains 320 by 200 pixels in four planes (32,000 bytes). In the unpacked file, read one eight-byte group per sixteen horizontal pixels. After the converter, each 160-byte row consists of four 40-byte planes.

| CPU address | Independently observed consumer |
|---|---|
| 0x1ca5c | The draw path at 0x19b34 indexes 16-pixel columns using twice the frame selector and can add 0x8c0, exactly 14 rows. |
| 0x248ca | The routine at 0x5974 copies 20 bytes from each converted plane for 121 rows to a buffer beginning at 0x7190a. |
| 0x2c5ca | Multiple draw routines address this bank, including the code at 0xaf44. |

The atlas descriptor for 0x1ca5c covers a group of 20 columns with two 14-row variants, and a 12-column group starting at row 31 with four rows. Code at 0x1993a advances and wraps the latter's frame index, then draws from 0x1ddbc. Both paths call 0x1bb12. Its software drawing routine fetches four plane words and shifts by the horizontal position, providing evidence for software-rendered animation. These are source layouts and selector bounds; the subjects depicted, palette bindings and full animation state graph remain unverified. No level record format has been established by these routines.
