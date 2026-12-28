"""Accelerated browser smoke test against a running local workbench."""
import sys
from playwright.sync_api import sync_playwright


def campaign(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.add_init_script("""
            window.requestAnimationFrame = fn => { window.renderGame = fn; return 1; };
            const instantiate = WebAssembly.instantiate;
            WebAssembly.instantiate = async (...args) => {
                const result = await instantiate(...args);
                window.game = result.instance.exports;
                return result;
            };
        """)
        page.goto(url)
        page.wait_for_function("!!window.renderGame", polling=50)
        page.click("#sound")
        page.click("#watch")
        slots = set()
        for i in range(10):
            page.wait_for_function(
                "n=>game.status(2)===0&&document.querySelector('#mission').selectedIndex===n&&document.querySelector('#notice').textContent.includes('Armoury')",
                arg=i, polling=50)
            slot = page.input_value("#mission")
            assert slot not in slots
            slots.add(slot)
            result = page.evaluate("""() => {
                const a=new Int32Array(game.memory.buffer,game.entities(),8);
                window.clockMs ??= 0;
                for(let f=0;f<26000&&!game.status(2);f+=5){
                    renderGame(window.clockMs+=100);
                    if(a[4]!==3||game.kit(5,0)>=0)throw Error("Hit at "+game.status(5));
                }
                return [game.status(5),game.status(6),game.status(1),game.kit(0,0),game.status(2)];
            }""")
            print(slot, result, flush=True)
            assert result[-1] == 1
            assert not errors, errors
        assert "CAMPAIGN COMPLETE" in page.inner_text("#notice")
        browser.close()


if __name__ == "__main__":
    campaign(sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:8000/dow.html")
