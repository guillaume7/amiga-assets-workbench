"""Exercise the local Frontier editor, file round-trip and uninterrupted play."""
from playwright.sync_api import sync_playwright
import json
import sys
import tempfile
from pathlib import Path


def run(url):
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as temp:
        browser = pw.chromium.launch()
        p = browser.new_page(viewport={"width": 1270, "height": 895})
        p.set_default_timeout(6000)
        errors = []
        p.on("pageerror", lambda exc: errors.append(str(exc)))
        p.add_init_script("window.requestAnimationFrame = cb => { window.renderGame=cb; return 1 }")
        p.goto(url)
        p.wait_for_function("document.querySelector('#world').length===3",polling=50)
        def paint(x,y):
            p.evaluate("""([x,y])=>{
                const m=document.querySelector('#map'),b=m.getBoundingClientRect();
                const opts={clientX:b.left+(x+.5)*b.width/60,clientY:b.top+(y+.5)*b.height/58};
                window.point=[opts.clientX,opts.clientY];
            }""",[x,y])
            p.mouse.click(*p.evaluate("window.point"))
        p.select_option("#world","2")
        p.locator("#cards button").first.click()
        paint(1,1)
        p.click("#undo")
        p.click("#locate")
        assert p.is_visible("#original")
        p.select_option("#shelf",label="Micro tiles")
        assert p.locator("#cards button").count()==258
        p.select_option("#shelf",label="Detected groups")
        assert p.locator("#cards button").count()>100
        p.select_option("#shelf",label="Infantry")
        assert p.is_visible("#preview")
        p.get_by_role("button",name="Beacon",exact=True).click()
        paint(40,5)
        p.click("#save")
        assert "saved" in p.inner_text("#message")
        with p.expect_download() as save:
            p.click("#export")
        path=Path(temp)/"world.json"
        save.value.save_as(path)
        assert len(json.loads(path.read_text())["worlds"][2]["sites"])==5
        p.click("#undo")
        p.set_input_files("#import",path)
        p.wait_for_function("document.querySelector('#message').textContent.includes('loaded')",polling=50)
        p.click("#test")
        p.keyboard.down("ArrowRight")
        p.evaluate("()=>{window.clock=performance.now();for(let i=0;i<10;i++)renderGame(clock+=100)}")
        p.keyboard.up("ArrowRight")
        p.click("#pause")
        assert p.inner_text("#pause")=="Resume"
        p.click("#back")
        p.click("#watch")
        result=p.evaluate("""()=>{
            window.clock=performance.now();
            for(let i=0;i<3200;i++){
                renderGame(clock+=100);
                if(document.querySelector('#result').textContent.includes('complete'))break;
            }
            return [document.querySelector('#result').textContent,document.querySelector('#hud').textContent]
        }""")
        print(result)
        assert result[0]=="Campaign complete" and "5 / 5" in result[1]
        assert not errors,errors
        browser.close()


if __name__=="__main__":
    run(sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:8000/frontier.html")
