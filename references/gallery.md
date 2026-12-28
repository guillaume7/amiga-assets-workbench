# Extending a game gallery

A game directory created by `scripts/add_game.py` has a `game.json` descriptor, an `inspection.json` disk inventory, a private `inspection/` tree of extracted files, and flat source and preview files. The collection server reads descriptors on each index request. Use a lowercase alphanumeric, hyphen-separated folder name. The title appears on the game button.

Each entry in the descriptor's `assets` array has the following shape. Replace illustrative values with verified data.

```json
{
  "category": "Actors",
  "label": "Walk cycle",
  "description": "Two decoded poses in animation-table order.",
  "file": "walk.bin",
  "sources": [{"disk": 0, "source": "file-812", "offset": 96, "length": 128}],
  "previews": ["walk-00.png", "walk-01.png"]
}
```

Source offsets are bytes from the start of the named inventory source, and disks are zero-indexed. If a custom depacker changes the address space, record the packed input range and explain the unpacked offset and transform in the description or associated recovery notes. Retain the source hash when available. `previews` accepts decoded PNG frames in display order or a WAV for playback. An empty list exposes the original file for download. Use plain filenames in the same game directory. Choose a category appropriate to the evidence, such as Artwork, Actors, Scenery, Animation, Music or Sound effects. The browser builds the collection menu from those values.

The IK+ and Dogs of War galleries use dedicated native layouts, sequencers and mission renderers. Their builders remain the examples for a new title that needs frame-aware rendering or interactive map controls.
