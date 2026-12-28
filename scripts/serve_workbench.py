"""Serve the workbench and an explicitly selected local recovery collection."""

import argparse
import subprocess
from io import BytesIO
from inspect_disk import disks
from zipfile import ZipFile, BadZipFile
from tempfile import TemporaryDirectory
from threading import Lock
from catalog import CATALOG, GAMES, ingest, ROOT

import json
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

IMPORT_LOCK = Lock()
LIMIT = 64 * 1024 * 1024
UI = Path(__file__).resolve().parents[1] / "assets/browser"
GAME_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
BUILTINS = {"ik-plus": "International Karate +", "dogs-of-war": "Dogs of War"}


def describe(folder):
    if not GAME_ID.fullmatch(folder.name) or folder.is_symlink() or not folder.is_dir():
        return None
    descriptor = folder / "game.json"
    if descriptor.is_file() and not descriptor.is_symlink():
        try:
            data = json.loads(descriptor.read_text())
            if isinstance(data, dict) and isinstance(data.get("title"), str) and isinstance(data.get("assets"), list):
                return dict(id=folder.name, title=data["title"], format="media")
        except (OSError, ValueError):
            return None
    if folder.name in BUILTINS and (folder / "manifest.json").is_file():
        return dict(id=folder.name, title=BUILTINS[folder.name], format="native")
    return None


SAE = UI.parents[1] / ".cache/sae"
ARCHIVES = {"ik-plus": "ikplus.zip", "dogs-of-war": "DogsOfWar.zip",
            "turrican-ii": "Turrican_II_(1991)(Rainbow_Arts).zip"}


def launch_info(game, collection, roms):
    key = game["id"]
    if (collection / key / "engine.html").is_file() and not (collection / key / "engine.html").is_symlink():
        game["engine"] = f"/library/{key}/engine.html"
    elif (profile := GAMES.get(key)) and "engine" in profile:
        if (collection / key / (profile["engine"]+".wasm")).is_file():
            game["engine"] = profile["play"]
            game["editor"] = profile.get("editor")
    game["disassembly"] = (collection / key / "disassembly.json").is_file()
    if not roms:
        return game
    archive = roms / ARCHIVES.get(key, key + ".zip")
    if (archive.is_file() and (roms / "kick13.zip").is_file()
            and (SAE / "tests/browser/harness.js").is_file()):
        with ZipFile(archive) as z:
            game["disks"] = sum(n.lower().endswith(".adf") for n in z.namelist())
    return game


class Library(SimpleHTTPRequestHandler):
    def __init__(self, *args, collection, roms=None, **kwargs):
        self.collection = collection
        self.roms = roms
        super().__init__(*args, directory=str(UI), **kwargs)

    def parse_request(self):
        if not super().parse_request():
            return False
        port = self.server.server_port
        if self.headers.get("Host") not in {f"127.0.0.1:{port}",f"localhost:{port}"}:
            self.send_error(403)
            return False
        return True

    def do_POST(self):
        def reply(code, message):
            data = json.dumps(message).encode()
            self.send_response(code)
            self.send_header("Content-Type","application/json")
            self.send_header("Content-Length",str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        if self.path != "/import":
            return self.send_error(404)
        if (self.headers.get("Origin") != "http://" + self.headers["Host"]
                or self.headers.get("X-Workbench") != "import"):
            return reply(403, {"error":"Use the local import page."})
        length = self.headers.get("Content-Length","")
        if not length.isdecimal() or len(length)>9 or not 0<int(length)<=LIMIT:
            return reply(413, {"error":"Choose a file up to 64 MiB."})
        if not IMPORT_LOCK.acquire(blocking=False):
            return reply(409, {"error":"Another import is in progress."})
        try:
            self.connection.settimeout(45)
            with TemporaryDirectory() as tmp:
                source = Path(tmp) / "upload"
                data = self.rfile.read(int(length))
                if len(data)!=int(length):
                    raise ValueError("Incomplete upload")
                source.write_bytes(data)
                result = ingest(source, self.collection)
            reply(200, result)
        except (ValueError, BadZipFile, RuntimeError, EOFError) as err:
            reply(400, {"error":str(err)})
        except Exception as err:
            self.log_error("Import error: %r", err)
            reply(500, {"error":"Import failed. Check dependencies and the server log."})
        finally:
            IMPORT_LOCK.release()

    def translate_path(self, request):
        path = unquote(urlsplit(request).path)
        root = UI
        if path.startswith("/library/"):
            root = self.collection
            parts = path.split("/")[2:]
            if (len(parts) != 2 or not GAME_ID.fullmatch(parts[0]) or not parts[1]
                    or parts[1].startswith(".") or "\x00" in parts[1]):
                return str(UI / ".missing")
            folder = root / parts[0]
            target = folder / parts[1]
            if not describe(folder) or target.is_symlink() or not target.is_file():
                return str(UI / ".missing")
        else:
            parts = path.lstrip("/").split("/")
        target = root.joinpath(*parts).resolve()
        return str(target if target.is_relative_to(root) else UI / ".missing")

    def list_directory(self, path):
        self.send_error(404)
        return None

    def send_head(self):
        path = urlsplit(self.path).path
        if path == "/catalog.json":
            return self.payload(json.dumps(CATALOG).encode(), "application/json")
        if path in ("/shooter.wasm","/duel.wasm"):
            name = "dogs-of-war" if path == "/shooter.wasm" else "ik-plus"
            self.path = "/library/" + name + path
        if re.fullmatch(r"/sae/[a-z0-9_]+\.js", path):
            file = SAE / path[1:]
            if path in ("/sae/harness.js", "/sae/determinism.js"):
                file = SAE / "tests/browser" / file.name
            return self.payload(file.read_bytes(), "text/javascript") if file.is_file() else self.send_error(404)
        if path.startswith("/play/"):
            if not self.roms or self.headers.get("Sec-Fetch-Site", "none") not in ("none", "same-origin"):
                return self.send_error(403)
            if path == "/play/kick.rom":
                from inspect_disk import firmware
                return self.payload(firmware(self.roms / "kick13.zip"))
            match = re.fullmatch(r"/play/([a-z0-9-]+)/(\d{1,2})\.adf", path)
            if match and describe(self.collection / match[1]):
                archive = self.roms / ARCHIVES.get(match[1], match[1] + ".zip")
                if archive.is_file():
                    for i, (_, data) in enumerate(disks(archive)):
                        if i == int(match[2]):
                            return self.payload(data)
            return self.send_error(404)
        if path != "/library/index.json":
            return super().send_head()
        folders = sorted(self.collection.iterdir(), key=lambda p: (
            list(BUILTINS).index(p.name) if p.name in BUILTINS else len(BUILTINS), p.name))
        games = [game for folder in folders if (game := describe(folder))]
        return self.payload(json.dumps([launch_info(g, self.collection, self.roms)
                                        for g in games]).encode(), "application/json")

    def payload(self, data, mime="application/octet-stream"):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        return BytesIO(data)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("collection", type=Path, nargs="?", default=ROOT / ".local/library")
    p.add_argument("--port", type=int, default=8001)
    p.add_argument("--roms", type=Path)
    args = p.parse_args()
    args.collection.mkdir(parents=True, exist_ok=True)
    root = args.collection.resolve(strict=True)
    if not (UI / "core.wasm").exists():
        try:
            subprocess.run(["sh", UI / "build.sh"],check=True)
        except (OSError,subprocess.CalledProcessError):
            print("Scratchpad unavailable. Install Clang and wasm-ld.")
    server = ThreadingHTTPServer(
        ("127.0.0.1", args.port), partial(Library, collection=root, roms=args.roms)
    )
    print(f"Workbench at http://127.0.0.1:{server.server_port}/", flush=True)
    server.serve_forever()
