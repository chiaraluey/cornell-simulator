# cornell-simulator

Walk, bike and fly around a 3D Cornell campus and Ithaca in your browser.

Built from real data: OpenStreetMap buildings and paths, USGS 3DEP elevation and LiDAR (trees and building heights), and USDA NAIP aerial photos. Unofficial, not affiliated with Cornell University.

## Run

No build step. Serve the folder and open it:

```sh
python3 -m http.server 8765
# http://localhost:8765/
```

Controls: `WASD` move, `Shift` run, `Space` jump, drag to look, `1/2/3` walk/bike/fly, `E` interact (climb McGraw Tower, play the chimes), `/` search, `M` map, `T` time and weather.

## Rebuild the data

`data/` is generated and committed. To rebuild it, download the raw sources into `data_raw/` (OSM tiles, USGS DEM, NAIP quadrants, and LiDAR via `tools/fetch_lidar.py`), then:

```sh
pip install numpy scipy pillow laspy
python3 tools/build_world.py
python3 tools/build_ground.py   # ground.jpg and lamps.json, after build_world
```

Students (`data/people/t1.glb`, `f1`, `m2`, `f2`) are built from the CC0 MakeHuman system assets with Blender 4.2 and the MPFB2 add-on: `tools/people/gen.sh`. `python3 tools/dump_anims.py` (with a local server on :8765) opens `tools/retarget.html`, which retargets the three.js Soldier walk and run onto them, adds a relaxed idle, and writes `anims.json`. `tools/avatar.html?m=t1,f1,m2,f2&c=Walk` previews them.

## Deploy

`.github/workflows/pages.yml` publishes the site to GitHub Pages on every push to `main`. Enable it once in Settings → Pages → Source: GitHub Actions.
