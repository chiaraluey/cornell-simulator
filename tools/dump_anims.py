# Regenerates data/people/anims.json from tools/retarget.html (needs a local server on :8765).
import sys
from playwright.sync_api import sync_playwright
gen = sys.argv[1] if len(sys.argv) > 1 else 't1,f1,m2,f2'
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(); pg.on("pageerror", lambda e: print("pageerror", e))
    pg.goto(f"http://localhost:8765/tools/retarget.html?gen={gen}", timeout=120000)
    pg.wait_for_function("window.done", timeout=240000)
    import json
    d = json.loads(pg.evaluate("window.clipsJSON")); b.close()
    rnd = lambda v: [round(x, 4) for x in v] if isinstance(v, list) and v and isinstance(v[0], float) else v
    for k, cl in d.items():
        if k != "rest":
            for c in cl:
                for t in c["tracks"]: t["times"] = rnd(t["times"]); t["values"] = rnd(t["values"])
    json.dump(d, open("data/people/anims.json", "w"), separators=(",", ":"))
print("ok")
