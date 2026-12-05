"""Screenshot the simulator headlessly: python3 tools/shot.py URL out.png [js-to-run-after-load] [wait-seconds]"""
import sys, time
from playwright.sync_api import sync_playwright
url, out = sys.argv[1], sys.argv[2]
js = sys.argv[3] if len(sys.argv) > 3 else ""
wait = float(sys.argv[4]) if len(sys.argv) > 4 else 6
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width": 1280, "height": 760})
    pg.on("console", lambda m: m.type in ("error", "warning") and print("console", m.type, m.text))
    pg.on("pageerror", lambda e: print("pageerror", e))
    pg.goto(url, timeout=120000)
    pg.wait_for_function("window.__sim", timeout=180000)
    if js:
        pg.evaluate(js)
    time.sleep(wait)
    print("frames", pg.evaluate("__sim.frame")); t0=time.time(); pg.screenshot(path=out, timeout=240000); print("shot", time.time()-t0, "frames", pg.evaluate("__sim.frame"))
    print(pg.evaluate("JSON.stringify({p: __sim.P.pos, mode: __sim.P.mode, place: document.getElementById('placeName').textContent})"))
    b.close()
