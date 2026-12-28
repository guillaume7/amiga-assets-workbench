"""Render seed 1 through the workbench's actual terrain renderer."""
import base64
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page()
    page.goto("http://127.0.0.1:8000/frontier.html?seed=1&map=orchard")
    page.wait_for_function("document.querySelector('#world').value==='1'")
    images = page.evaluate("""async()=>{
        const {source,catalog}=await import('./dow_terrain.js');
        const {generate,paintWorld}=await import('./dow_worlds.js');
        const {banks,missions}=await source(), book=catalog(missions);
        const c=document.createElement('canvas');
        c.width=960;c.height=928;
        return banks.map(({tiles},i)=>{
            paintWorld(c.getContext('2d'),tiles,generate(book,i,1));
            return c.toDataURL();
        });
    }""")
    for name, image in zip(["desert","country","town"],images):
        Path(f"references/frontier/{name}-map.png").write_bytes(base64.b64decode(image.split(",")[1]))
    browser.close()
