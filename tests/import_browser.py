"""Optional end-to-end UI test with a supplied game disk and disposable collection."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    server = subprocess.Popen([sys.executable,root/"scripts/serve_workbench.py",temp,"--port","0"],
                              stdout=subprocess.PIPE,text=True)
    try:
        url=server.stdout.readline().strip().split()[-1]
        browser=pw.chromium.launch()
        page=browser.new_page()
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on("response",lambda r: errors.append(r.url) if r.status>=400 else None)
        page.goto(url)
        page.wait_for_selector("#catalog details",state="attached")
        page.locator("#disk").set_input_files(os.environ["DOW_ZIP"])
        page.wait_for_selector("#editor",timeout=60000)
        assert page.locator("#games").input_value()=="dogs-of-war"
        for name in ("dow.html","frontier.html","bench.html"):
            page.goto(url+name)
            page.wait_for_load_state("networkidle")
        assert not errors,errors
        browser.close()
        print("Browser import, engine, editor and scratchpad passed")
    finally:
        server.terminate()
        server.wait()
