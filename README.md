# Amiga Assets Workbench

Bring a disk you own. Open the local library, choose a ZIP or ADF, then inspect the extracted assets, their source addresses and the code that uses them.

The repository contains source code, revision fingerprints, address maps, replay instructions and custom engines. Game disks, firmware, extracted data, compiled games and rendered examples stay local. Keep the collection private. No account, external server or Kickstart is needed for the catalog import.

## Start here

Use Python 3.11+ in a POSIX environment. Install Clang with a wasm32 target and wasm-ld (LLD or Rust's bundled linker) for the custom engines and scratchpad. A C compiler may be needed for machine68k. Node 22+ is useful for engine tests.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/serve_workbench.py
```

Open [the workbench](http://127.0.0.1:8001/). Select **Choose ZIP or ADF**. The browser sends bytes to this computer's loopback server. Use a standard DD or HD ADF, or a ZIP of 1–32 ADF members, up to 64 MiB per browser upload. Multiple known titles can share an archive. Disk hashes determine the title and order. The file names do not matter. Firmware ROMs, IPF, WHDLoad packages and nested ZIPs aren't disk inputs.

| Catalog entry | Recovered material | Local tools |
|---|---|---|
| Dogs of War | Three terrain banks, actors, mission transfers, effects and score | Frontier editor, custom engine and campaign |
| International Karate + | Arena, poses, animation groups, effects and score | Custom combat engine |
| Turrican II, Defjam two-disk set | 30 banks, 11 terrain layouts, 5 tilesets, actor and artwork previews | Gallery and level JSON. Supply both disks together |

The [address catalog](catalog/games.json) lists exact revisions, image bases, code entry points and data tables. Each adapter includes its own decoding logic. The disassembly view follows direct 68000 control flow for up to 128 instructions per entry. It records unresolved edges and pending work. This is targeted analysis of known revisions. Unknown disks never get a guessed offset map. Unmatched members in a mixed ZIP are ignored. An incomplete recognized two-disk set stops the import before writing.

## Inspect a world

Choose Dogs of War and open Frontier for the existing map editor, or select Missions in the library to inspect the decoded original terrain. The separate [Project ATLAS](https://github.com/guillaume7/project-atlas) research tools read this workbench’s local recovery files. The workbench runs independently.

## Command line

Run from the repository root with the virtual environment active.

```sh
python scripts/catalog.py                             # print all profiles
python scripts/catalog.py "/path/to/your disks.zip"  # also accepts --no-engine
python scripts/catalog.py --rebuild dogs-of-war       # or ik-plus
node scripts/dow_worlds.mjs .local/library 1 .local/frontier
```

Recovery publishes each title once under `.local/library/<id>/`. Existing folders are skipped. To test a different extraction use `--collection <new-directory>` and give the server that same directory as a positional argument. If a build fails, install the compiler and run the rebuild command. A missing compiler leaves the gallery usable. The engine sources depend on tables generated inside a temporary build directory from the matching local stage.

For an unrecognized disk, run `python scripts/inspect_disk.py game.zip --out .local/investigation` to inspect AmigaDOS, HUNK and standard media signatures. To add a generic gallery use `python scripts/add_game.py game.zip --collection .local/library --id my-game --title "My game"`. Use a new, non-catalog ID. Generic scanning does not decode proprietary engines.

The optional native-player audition step for owned IK+ and Dogs of War disks is `python scripts/player_audio.py .local/library`. Refresh afterwards. Turrican audio requires a separate decoder as described in [the adapter notes](references/turrican-audio.md). The optional original-machine lab needs your own firmware, the separate emulator harness and explicit `--roms` directory. Legacy investigation notes under `references/` use earlier collection paths and build commands. Follow the commands here for this repository.

## Verification and distribution

```sh
python -m unittest discover -s tests
DOW_ZIP="/path/to/game.zip" python -m unittest discover -s tests
# Optional with Playwright and its Chromium installed
DOW_ZIP="/path/to/game.zip" python tests/import_browser.py
# With the corresponding games imported
node tests/shooter.mjs
node tests/ik_engine.mjs
python scripts/dow_compare.py .local/library
sh tests/dow_sequences.sh .local/library
node scripts/dow_campaign.mjs .local/library
```

The test ZIP is never committed. The source allowlist ignores local products, including generated headers and WASM. Review staged files whenever adding a profile. Distribute a Git archive of a reviewed commit, never a compressed working directory. The third-party Turrican layout retains its [license](references/turrican-graphics.LICENSE). No license is granted here for any game or firmware.

## Residential neighborhoods

With the sibling Project ATLAS server running, open the cemetery study
from Frontier and download a local stamp. In The Orchard use Import.
Fit to street previews an approach on the existing map. Build new
neighborhood replaces the current map in memory and supports Undo.
Change Seed under World generation and build again to vary the housing,
side streets and orchard clearings. Use Export to keep alternative layouts.
The [study notes](https://github.com/guillaume7/project-atlas/blob/main/CEMETERY.md)
describe the source facades and the local campaign builder.
