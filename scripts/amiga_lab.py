"""Frame-indexed SAE replay, RAM probes and paired browser engine captures."""

import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageChops, ImageStat, ImageDraw
from playwright.sync_api import sync_playwright
from inspect_disk import disks, firmware

ROOT = Path(__file__).resolve().parents[1]
SAE = ROOT / ".cache/sae"
REV = "8ebce7b8beb9ebe243e5ea7b5150b3f16f665303"
ORIGIN = "http://localhost"
BUTTONS = {"left": 1, "right": 2, "up": 4, "down": 8, "fire": 16, "fire2": 32}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def decode(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(",")[1]))).convert("RGB")


def emulate(browser, rom, media, plan):
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def route(request):
        path = request.request.url.split("?")[0].removeprefix(ORIGIN + "/")
        if path in media:
            return request.fulfill(
                body=media[path], content_type="application/octet-stream"
            )
        if path == "kick.rom":
            return request.fulfill(body=rom, content_type="application/octet-stream")
        file = (SAE / path).resolve()
        if (
            not file.is_relative_to(SAE)
            or file.suffix not in (".htm", ".js")
            or not file.is_file()
        ):
            return request.abort()
        if file.name == "cpu.js" and plan.get("breakpoints"):
            hook = "regs.opcode = regs.ir;"
            checks = " || ".join(f"regs.instruction_pc==={int(pc)}" for pc in plan["breakpoints"])
            script = file.read_text().replace(hook, hook + f" if ({checks}) window.recordPC(regs);")
            return request.fulfill(body=script, content_type="text/javascript")
        if file.name == "harness.js":
            hook = "var r = fw.apply(this, arguments);"
            script = file.read_text()
            if script.count(hook) != 1:
                raise ValueError("Unexpected SAE harness revision")
            script = script.replace(hook, hook + " window.probe(harnessFrames());")
            script = script.replace(
                "if (harnessFrames() >= stopFrame - 2)", "if (true)"
            )
            return request.fulfill(body=script, content_type="text/javascript")
        request.fulfill(path=file)

    page.route("**/*", route)
    page.add_init_script(
        "window.plan="
        + json.dumps(plan)
        + ";\n"
        + (ROOT / "scripts/sae_probe.js").read_text()
    )
    url = (
        ORIGIN
        + "/tests/browser/run.htm?det=1&turbo=1&video=canvas&compat=1&fast=0&chip=512&slow=512&rom=/kick.rom&adf=/0.adf"
    )
    if "1.adf" in media:
        url += "&df1=/1.adf"
    page.goto(url + "&stopframe=" + str(max(plan["frames"])))
    try:
        page.wait_for_function(
            "harnessState.error || harnessState.phase==='stopped' || window.failure",
            timeout=240000,
        )
        result = page.evaluate(
            "({captures,elapsed,practiceFrame:window.practiceFrame,instructions:window.instructions,trace:window.traceRows,paula:window.paula,problem:window.failure||harnessState.error})"
        )
        if result["problem"] or errors:
            raise RuntimeError([result["problem"], errors])
        if [c["frame"] for c in result["captures"]] != plan["frames"]:
            raise RuntimeError("Missed frame checkpoint")
        return result
    except Exception:
        print(errors[:3], page.locator("#log").inner_text()[-400:])
        raise
    finally:
        page.close()


def compare(browser, plan, result, out):
    engine = plan["engine"]
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    hashes = {}

    def route(request):
        path = request.request.url.split("?")[0].removeprefix(ORIGIN + "/")
        if path.startswith("library/"):
            root = ROOT.parent / "work/amiga-recovery"
            path = path[8:]
        else:
            root = ROOT / "assets/browser"
        file = (root / path).resolve()
        if not file.is_relative_to(root) or not file.is_file():
            return request.abort()
        if file.suffix == ".wav":
            return request.abort()
        hashes[path] = digest(file.read_bytes())
        request.fulfill(path=file)

    page.route("**/*", route)
    page.add_init_script(path=ROOT / "scripts/engine_probe.js")
    page.goto(ORIGIN + "/" + engine["page"], wait_until="domcontentloaded")
    page.wait_for_function("window.engineReady()", polling=50, timeout=15000)
    offset = engine["offset"]
    frames = [f - offset for f in plan["frames"] if f > offset]
    inputs = {str(k - offset): v for k, v in plan["inputs"].items() if k > offset}
    timeline = dict(
        frames=frames,
        inputs=inputs,
        keys=engine["keys"],
        canvas=engine.get("canvas", "canvas"),
    )
    actual = page.evaluate("plan=>playTrace(plan)", timeline)
    if errors:
        raise RuntimeError(errors)
    result["engine_files"] = hashes
    result["engine_ms"] = actual["elapsed"]
    result["engine_steps"] = frames[-1]
    result["engine_ms_per_step"] = actual["elapsed"] / frames[-1]
    refs = {c["frame"]: c for c in result["captures"]}
    sheet = None
    for i, entry in enumerate(actual["captures"]):
        c = refs[entry["frame"] + offset]
        target = decode(entry["png"])
        ref = Image.open(out / c["image"]).convert("RGB")
        x, y, w, h = engine["crop"]
        if x < 0 or y < 0 or x + w > ref.width or y + h > ref.height or min(w, h) < 1:
            raise ValueError("Reference crop is outside the SAE canvas")
        ref = ref.crop((x, y, x + w, y + h)).resize(
            target.size, Image.Resampling.NEAREST
        )
        diff = ImageChops.difference(ref, target)
        c["engine_frame"] = entry["frame"]
        c["mean_abs_rgb"] = sum(ImageStat.Stat(diff).mean) / 3
        c["exact_fraction"] = ImageChops.lighter(
            ImageChops.lighter(diff.getchannel(0), diff.getchannel(1)),
            diff.getchannel(2),
        ).histogram()[0] / (target.width * target.height)
        c["engine_pixel_sha256"] = digest(target.tobytes())
        target.save(out / f"engine-{c['frame']}.png")
        diff.save(out / f"diff-{c['frame']}.png")
        if sheet is None:
            sheet = Image.new(
                "RGB", (target.width * 3, (target.height + 20) * len(frames))
            )
        top = i * (target.height + 20)
        for column, (image, label) in enumerate(
            [
                (ref, "SAE " + str(c["frame"])),
                (target, "Engine " + str(entry["frame"])),
                (diff, "Difference"),
            ]
        ):
            left = target.width * column
            ImageDraw.Draw(sheet).text((left + 4, top + 2), label, fill="white")
            sheet.paste(image, (left, top + 20))
    sheet.save(out / "comparison.png")
    page.close()


def run(args, out):
    rev = subprocess.check_output(
        ["git", "-C", SAE, "rev-parse", "HEAD"], text=True
    ).strip()
    if rev != REV:
        raise ValueError("Use the pinned SAE revision in the lab guide")
    rom = firmware(args.rom)
    media = {f"{i}.adf": data for i, (_, data) in enumerate(disks(args.disk))}
    plan = json.loads(args.plan.read_text())
    if not 1 <= len(media) <= 2:
        raise ValueError("Supply one or two disks")
    if plan.get("ikPractice") and (plan["ikPractice"] not in ("balls","bombs")
                                  or 0xb4a not in plan.get("breakpoints", [])):
        raise ValueError("IK+ practice requires a mode and the $b4a dispatch probe")
    frames = plan["frames"]
    if not frames or frames != sorted(set(frames)) or min(frames) < 1:
        raise ValueError("Provide ascending positive frame numbers")
    if "engine" in plan and plan["engine"]["offset"] >= max(frames):
        raise ValueError("The engine offset must precede the final checkpoint")
    plan["inputs"] = {
        int(frame): sum(BUTTONS[k] for k in set(keys))
        for frame, keys in plan.get("inputs", {}).items()
    }
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        if args.reuse and (plan.get("breakpoints") or plan.get("paula") or plan.get("trace")):
            raise ValueError("Live tracing requires a fresh run")
        if args.reuse:
            reference = json.loads((args.reuse / "report.json").read_text())
            if (
                reference["rom"] != digest(rom)
                or reference["sae"] != rev
                or reference["disks"] != {k: digest(v) for k, v in media.items()}
                or any(
                    reference["plan"].get(k) != json.loads(json.dumps(plan.get(k)))
                    for k in ("frames", "inputs", "watch", "ikPractice", "keyboard")
                )
            ):
                raise ValueError(
                    "Reference inputs, timing, probes or disk identity differ"
                )
            result = dict(
                captures=[],
                elapsed=reference["elapsed"],
                reference_browser=reference.get(
                    "reference_browser", reference["chromium"]
                ),
                reused=True,
            )
            for original in reference["captures"]:
                c = {
                    k: original[k]
                    for k in ("frame", "buttons", "pc", "ram", "image", "pixel_sha256")
                }
                path = args.reuse / Path(c["image"]).name
                if (
                    digest(Image.open(path).convert("RGB").tobytes())
                    != c["pixel_sha256"]
                ):
                    raise ValueError("Reference image checksum mismatch")
                c["png"] = (
                    "data:image/png;base64,"
                    + base64.b64encode(path.read_bytes()).decode()
                )
                result["captures"].append(c)
        else:
            result = emulate(browser, rom, media, plan)
        result.update(
            sae=rev,
            chromium=browser.version,
            rom=digest(rom),
            disks={k: digest(v) for k, v in media.items()},
            plan=plan,
        )
        for c in result["captures"]:
            image = decode(c.pop("png"))
            c["image"] = f"sae-{c['frame']}.png"
            image.save(out / c["image"])
            c["pixel_sha256"] = digest(image.tobytes())
        if "engine" in plan:
            compare(browser, plan, result, out)
        browser.close()
    (out / "report.json").write_text(json.dumps(result, indent=2))
    if result.get("reused"):
        print("Verified cached reference")
    elif result["elapsed"] > 0:
        print(
            round(1000 * (max(frames) - 1) / result["elapsed"], 1), "emulated frames/s"
        )
    if "engine_ms_per_step" in result:
        print(round(result["engine_ms_per_step"], 4), "ms per browser step")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("disk", "rom", "plan", "out"):
        p.add_argument(name, type=Path)
    p.add_argument(
        "--reuse", type=Path, help="reuse verified reference images from a previous run"
    )
    args = p.parse_args()
    if args.out.exists():
        p.error("choose a new output directory")
    with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
        stage = Path(tmp) / "run"
        stage.mkdir()
        run(args, stage)
        stage.rename(args.out)
    print(args.out / "report.json")
