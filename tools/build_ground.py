"""Paint a clean ground texture (data/ground.jpg) from NAIP land cover plus crisp OSM roads, paths, lawns, fields and water."""
import glob, json, math
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

RAW, OUT, N, SS = "data_raw", "data", 4096, 2
W = json.load(open(f"{OUT}/world.json"))
OLAT, OLON = W["origin"]; KX, KZ = W["k"]; X0, X1, Z0, Z1 = W["inner"]
px = lambda lon: (lon - OLON) * KX
pz = lambda lat: -(lat - OLAT) * KZ
M = N * SS
S = lambda x, z: ((x - X0) / (X1 - X0) * M, (z - Z0) / (Z1 - Z0) * M)
mpp = (X1 - X0) / M  # metres per supersampled pixel

nodes, ways = {}, {}
for f in sorted(glob.glob(f"{RAW}/osm_*.xml")):
    for el in ET.parse(f).getroot():
        if el.tag == "node":
            nodes[int(el.get("id"))] = S(px(float(el.get("lon"))), pz(float(el.get("lat"))))
        elif el.tag == "way":
            t = {c.get("k"): c.get("v") for c in el.findall("tag")}
            ways[int(el.get("id"))] = ([int(n.get("ref")) for n in el.findall("nd")], t)
def coords(refs):
    return [nodes[r] for r in refs if r in nodes]

# ---- land cover from NAIP: vegetation vs hard surfaces ----
A = np.asarray(Image.open(f"{RAW}/naip4000.jpg").convert("RGB").resize((N, N)), dtype=np.float32) / 255
r, g, b = A[..., 0], A[..., 1], A[..., 2]
lum = A.mean(-1)
veg = ndimage.gaussian_filter(((2 * g - r - b) > 0.035).astype(np.float32) + (lum < 0.16) * 0.6, 1.5)
veg = np.clip((veg - 0.35) * 3, 0, 1)
lowA = ndimage.gaussian_filter(A, (14, 14, 0))
woods = np.clip((0.26 - ndimage.gaussian_filter(lum, 10)) * 9, 0, 1) * veg
noise = ndimage.gaussian_filter(np.random.default_rng(3).random((N, N)).astype(np.float32), 6)
noise = (noise - noise.mean()) / (noise.std() + 1e-6)
lawn = np.array([0.37, 0.46, 0.25])[None, None] * (1 + 0.07 * noise[..., None])
lawn = lawn * 0.8 + lowA * np.array([0.55, 0.62, 0.5]) * 0.3
floor = np.array([0.25, 0.29, 0.18])[None, None] * (1 + 0.08 * noise[..., None])
grass = lawn * (1 - woods[..., None]) + floor * woods[..., None]
hard = ndimage.median_filter(A, size=(5, 5, 1))
hard = hard.mean(-1, keepdims=True) * 0.6 + hard * 0.4  # desaturate parking lots and roofs
hard = 0.42 + (hard - 0.42) * 0.55
base = grass * veg[..., None] + hard * (1 - veg[..., None])
img = Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8)).resize((M, M), Image.BILINEAR)
d = ImageDraw.Draw(img)

C = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
def poly(refs, col):
    p = coords(refs)
    if len(p) >= 3: d.polygon(p, fill=C(col))
def line(refs, w_m, col):
    p = coords(refs)
    if len(p) < 2: return
    w = max(1, int(round(w_m / mpp)))
    d.line(p, fill=C(col), width=w, joint="curve")
    for q in (p[0], p[-1]): d.ellipse([q[0] - w / 2, q[1] - w / 2, q[0] + w / 2, q[1] + w / 2], fill=C(col))

areas = [("leisure", {"pitch": "#5b7f3d", "golf_course": "#5f8040", "park": None, "track": "#a4553f"}),
         ("landuse", {"grass": "#5f7f3f", "recreation_ground": "#5f7f3f", "cemetery": "#5a773c", "meadow": "#6f8248"}),
         ("amenity", {"parking": "#55585c"})]
for refs, t in ways.values():
    if refs[0] != refs[-1]: continue
    for k, m in areas:
        col = m.get(t.get(k)) if t.get(k) in m else None
        if col: poly(refs, col)
    if t.get("highway") == "pedestrian" or t.get("area:highway"): poly(refs, "#bdb6a8")

ROAD = {"motorway": 12, "trunk": 11, "primary": 10, "secondary": 9, "tertiary": 8, "unclassified": 6.5, "residential": 6.5,
        "service": 4.2, "living_street": 5}
FOOT = {"footway": 2.6, "pedestrian": 4, "path": 1.8, "cycleway": 2.4, "steps": 2.4, "track": 3}
roads, foot = [], []
for refs, t in ways.values():
    hw = t.get("highway")
    if t.get("tunnel") == "yes": continue
    if hw in ROAD: roads.append((refs, ROAD[hw] * (0.85 if t.get("oneway") == "yes" else 1)))
    elif hw in FOOT: foot.append((refs, FOOT[hw], hw))
for refs, w, hw in foot:  # path edging
    if hw != "path": line(refs, w + 0.6, "#8f8a7e")
for refs, w, hw in foot:
    line(refs, w, "#a99a7a" if hw in ("path", "track") else "#cfc8b8")
for refs, w in roads: line(refs, w + 1.6, "#a7a39b")  # curb / sidewalk edge
for refs, w in roads: line(refs, w, "#45484d")
for refs, w in roads:
    if w >= 8: line(refs, 0.22, "#c9b25a")
for refs, t in ways.values():
    if refs[0] == refs[-1] and (t.get("natural") == "water" or t.get("water") or t.get("landuse") == "reservoir"): poly(refs, "#3b5560")

# ---- lamp posts: along footways and both sides of roads, thinned to one per ~22 m cell ----
lamps, seen = [], set()
def lamp_line(refs, side, step):
    p = [((x / M) * (X1 - X0) + X0, (z / M) * (Z1 - Z0) + Z0) for x, z in coords(refs)]
    carry = step * 0.5
    for (ax, az), (bx, bz) in zip(p, p[1:]):
        L = math.hypot(bx - ax, bz - az)
        if L < 1e-3: continue
        nx, nz = -(bz - az) / L, (bx - ax) / L
        t = carry
        while t < L:
            x, z = ax + (bx - ax) * t / L + nx * side, az + (bz - az) * t / L + nz * side
            k = (int(x // 22), int(z // 22))
            if X0 + 5 < x < X1 - 5 and Z0 + 5 < z < Z1 - 5 and k not in seen:
                seen.add(k); lamps.extend((round(x, 1), round(z, 1)))
            t += step
        carry = t - L
for refs, w, hw in foot:
    if hw in ("footway", "pedestrian", "steps", "cycleway"): lamp_line(refs, w / 2 + 0.6, 24)
for refs, w in roads:
    for sd in (1, -1): lamp_line(refs, sd * (w / 2 + 1.4), 34)
json.dump(lamps, open(f"{OUT}/lamps.json", "w"), separators=(",", ":"))
print("lamps", len(lamps) // 2)

img = img.resize((N, N), Image.LANCZOS)
img.save(f"{OUT}/ground.jpg", quality=86, optimize=True)
print("ground", img.size, len(roads), "roads", len(foot), "paths")
