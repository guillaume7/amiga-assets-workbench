# Turrican II audio

This adapter uses the Defjam two-disk set with the Supplex and Legend trainer labels. The disk identities are in `scripts/turrican_banks.py`. The loader's directory at disk 1 offset 0x1600 identifies 30 banks. The adapter runs the matched game's 68000 depacker at CPU address 0xdcc on packed music data.

## Rebuild

From the skill directory, use Python with `machine68k` (see `requirements-m68k.txt`) and a built copy of libtfmxaudiodecoder 1.0.18. The adapter was verified against upstream revision `f3fae76359a8b08c5444865cda81f9c7be072fd0`. The upstream Autotools build produces `src/.libs/libtfmxaudiodecoder.so` on Linux. [Decoder source](https://github.com/mschwendt/libtfmxaudiodecoder/tree/f3fae76359a8b08c5444865cda81f9c7be072fd0)

```sh
# For a fresh collection, first create the game entry:
python3 scripts/add_game.py "/path/to/Turrican II.zip" --collection /path/to/collection --id turrican-ii --title "Turrican II"

.venv/bin/python scripts/turrican_banks.py "/path/to/Turrican II.zip" --out /path/to/banks
TFMX_DECODER_LIBRARY=/path/to/libtfmxaudiodecoder.so \
  .venv/bin/python scripts/turrican_audio.py /path/to/banks /path/to/collection/turrican-ii
```

Open the workbench with `?game=turrican-ii&collection=Music` or `?game=turrican-ii&collection=Sound%20effects`. Source bytes on a song downloads a TFMX container that selects the displayed subtune. Score and sample links expose the original loader-selected spans for the six MUS banks. Effect records identify the command bytes and bank offsets. Shared effect entries list the banks which produced the same audition for that selector.

## Playback evidence

* MUS0 contains the intro samples, TFMX score and resident player executable. INTR supplies the sample and score addresses. For MUS1 through MUS5, the world headers supply both pointers. The difference locates the score in each decompressed music bank. The loader tune uses its own small score in MAIN.
* INTR's six music-menu pages and selector tables provide 29 track names. The remaining entries use numbered cues and the disk-loader label. Music WAVs use the replay library's reported duration at 22,050 Hz stereo.
* Gameplay auditions invoke MAIN's four-channel player, dispatch via 0x1f04c, then call 0x1f014 at a nominal 50 Hz. The mono mixer samples Paula register state at tick boundaries for up to three seconds. The intro uses a separate mixer. Its effect previews replay the individual dispatched note and macro with TFMX. Some commands depend on prior voice state or produce no signal in isolation. Keep those descriptors available under Effect commands.
* The RA-I publisher module has a separate two-channel sound. The preview drives its display interrupt for eleven seconds. The boot branch in the supplied revision skips this presentation.
