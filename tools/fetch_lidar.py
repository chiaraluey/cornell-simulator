"""Download USGS 3DEP lidar (NY_FingerLakes_1_2020, EPT on AWS) for the campus bbox and save the points as .npz."""
import json, math, os, sys, urllib.request, concurrent.futures as cf
import numpy as np, laspy

BASE = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/NY_FingerLakes_1_2020/"
LON0, LON1, LAT0, LAT1 = -76.500, -76.462, 42.432, 42.462
MAXD = int(sys.argv[1]) if len(sys.argv) > 1 else 20
OUT = sys.argv[2] if len(sys.argv) > 2 else "data_raw/lidar"
R = 6378137
mx = lambda lon: lon * math.pi / 180 * R
my = lambda lat: math.log(math.tan((90 + lat) * math.pi / 360)) * R
BX0, BX1, BY0, BY1 = mx(LON0), mx(LON1), my(LAT0), my(LAT1)

def get(url):
    for _ in range(4):
        try:
            return urllib.request.urlopen(url, timeout=60).read()
        except Exception as e:
            err = e
    raise err

ept = json.loads(get(BASE + "ept.json"))
b = ept["bounds"]

def node_bounds(d, x, y):
    w = (b[3] - b[0]) / 2 ** d
    return b[0] + x * w, b[1] + y * w, b[0] + (x + 1) * w, b[1] + (y + 1) * w

def overlaps(d, x, y):
    x0, y0, x1, y1 = node_bounds(d, x, y)
    return x0 < BX1 and x1 > BX0 and y0 < BY1 and y1 > BY0

nodes = []
def walk_hier(key):
    h = json.loads(get(BASE + f"ept-hierarchy/{key}.json"))
    subs = []
    for k, n in h.items():
        d, x, y, z = map(int, k.split("-"))
        if d > MAXD or not overlaps(d, x, y):
            continue
        if n == -1:
            if k != key:
                subs.append(k)
        elif n > 0:
            nodes.append(k)
    for s in subs:
        walk_hier(s)

walk_hier("0-0-0-0")
nodes = sorted(set(nodes))
print("nodes", len(nodes), flush=True)
os.makedirs(OUT, exist_ok=True)

def fetch(k):
    p = f"{OUT}/{k}.npz"
    if os.path.exists(p):
        return k
    data = get(BASE + f"ept-data/{k}.laz")
    las = laspy.read(__import__("io").BytesIO(data))
    X, Y = np.asarray(las.x), np.asarray(las.y)
    m = (X > BX0) & (X < BX1) & (Y > BY0) & (Y < BY1)
    np.savez(p, x=X[m].astype(np.float64), y=Y[m].astype(np.float64), z=np.asarray(las.z)[m].astype(np.float32),
             c=np.asarray(las.classification)[m].astype(np.uint8), r=np.asarray(las.return_number)[m].astype(np.uint8),
             n=np.asarray(las.number_of_returns)[m].astype(np.uint8))
    return k

done = 0
with cf.ThreadPoolExecutor(16) as ex:
    for k in ex.map(fetch, nodes):
        done += 1
        if done % 50 == 0:
            print(done, "/", len(nodes), flush=True)
print("done")
