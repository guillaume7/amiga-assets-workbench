# Recovery library

All IK+ addresses are CPU addresses in the stage at 0x600. Dogs of War code locations below are offsets in the corrected 61440-byte stage.

## IK+

The single arena occupies 320 × 200 pixels at 0x2c5ca. The workbench reads the display window and palette moves from the static Copper list beginning at 0xbf0. The viewer shows the arena and extracted animation frames separately. Game-time Copper changes and animation scheduling can change their appearance.

The three actor draw paths at 0x93d4, 0x94d4 and 0x95da share 96 pointers at 0x48220. There are 85 nonempty pose slots. The converter at 0x1d92 remaps strip displacements into interleaved destination rows. Each strip has a 16-pixel span and three plane words per scanline. The renderer exposes three observed mappings into the four screen planes. Its palette preview samples the arena near the actor baseline. The initialized game can mirror records for the opposite facing. The inspection catalog displays their stored orientation. Separate 80 × 8 shadow masks are indexed by pose at 0xaf90.

The dialogue path at 0x8194 saves pose, facing and position. At 0x81a8 it selects pose 70 plus the costume offset at 0x617. At 0x81d0 it can substitute the sequence 70, 71, 72, 71. The offset toggles between zero and twelve at 0x68f4. At 0x81fa the game calls the shared actor renderer and then restores the saved state. Together with the distinct visible figure, this identifies six referee poses. The frame cycling button is an inspection speed.

## Dogs of War

The initializer at 0xcd3e converts the bank at 0x3119c and the bank at 0x46fb6. The extracted sources contain 92 frames at 32 × 25 and six frames at 32 × 32. The library includes the smaller object and effect banks established by the draws at 0x2988, 0x36de, 0x3956 and 0x3de2, plus mission portraits. Some objects retain address-based names because the code establishes geometry before it establishes a gameplay role.

Stage offsets 0x651a–0x655a select section pointers in a mission body. The terrain path at 0x864c reads a base cell and optional overlays. At 0x887e the engine uses a 1024-byte base tile, and at 0x86f6 it uses a 128-byte overlay with transparent color zero. The library verified four streams of 108 cells and their end markers for each of ten missions. Each strip can be viewed with the first stream row at either end. The viewer renders terrain and static overlays. Special commands carry additional state and entity placement. The mission selection routine patches color 14, and 0x53ba expands colors for display.

The transfers for zero-based slots 8 and 10 contain OFS data blocks owned by header sector 881 throughout. A search of both fixed-head streams found the ten intact mission headers and the three small graphics headers, with no second set of mission bodies matching that header layout.

At 0xc33e the presentation routine requests 17 cylinders from cylinder 13, head 0, to CPU 0x6154c. Calls at 0xc386 and 0xc39c establish a 320 × 200 five-plane image and 32 stored colors. The descriptors beginning at 0xc53e provide nine image rectangles. The movement paths beginning at 0xc5aa reference two further animation groups. At 0xc3ac the game converts the presentation sample to signed PCM, and at 0xc438 it programs a 1393-word sample on Paula channel 3 with period 499. This adds one effect to the nine table-selected samples.

## Music playback

The IK+ sequence export follows the initial four order lists and 15 instrument descriptors. The Dogs of War initializer at CPU 0x517c0 indexes eight ten-byte subtune descriptors. Its music data contains ten sample records. Each score exposes note periods, channel, initial sample selection and source address for inspection.

The WAVs come from running the original player callbacks on a Musashi 68000 core. The harness calls IK+ at 0xd284 with master gain 16. For Dogs of War it calls 0x51762 with the selector in D0, then ticks 0x51770. The mixer captures pointer, sample length, period, volume and DMA enable writes. It mixes signed PCM into PAL stereo at 22050 Hz. The duration is the decoded first order pass bounded by the chosen render limit. The harness assumes 50 callbacks per second and applies register changes at tick boundaries. Cycle-level DMA timing, analogue filtering and in-game sound-effect arbitration remain outside the preview. [Musashi binding](https://github.com/cnvogelg/machine68k)
