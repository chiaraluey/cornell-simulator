"""Build the game data in data/ from OSM, USGS 3DEP (DEM + lidar) and USDA NAIP downloads in data_raw/."""
import glob, json, math, os, struct, gzip
import xml.etree.ElementTree as ET
import numpy as np
import geo
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import Delaunay, QhullError
from shapely.geometry import Polygon, LineString, MultiPolygon, Point
from shapely.ops import split, unary_union, linemerge, polygonize

RAW, OUT = "data_raw", "data"
LON0, LON1, LAT0, LAT1 = -76.500, -76.462, 42.432, 42.462
OLON0, OLON1, OLAT0, OLAT1 = -76.580, -76.382, 42.385, 42.509
OLAT, OLON = 42.4475, -76.4851  # McGraw Tower
phi = math.radians(OLAT)
KX = 111412.84 * math.cos(phi) - 93.5 * math.cos(3 * phi)
KZ = 111132.92 - 559.82 * math.cos(2 * phi) + 1.175 * math.cos(4 * phi)
px = lambda lon: (lon - OLON) * KX
pz = lambda lat: -(lat - OLAT) * KZ
X0, X1, Z0, Z1 = px(LON0), px(LON1), pz(LAT1), pz(LAT0)
os.makedirs(OUT, exist_ok=True)
print("world", X0, X1, Z0, Z1)

# ---------------- DEM ----------------
dem = geo.dem("dem4.tif", geo.INNER, (round((Z1 - Z0) / 4), round((X1 - X0) / 4)))  # rows north->south, pixel centres

R4, C4 = dem.shape


def sample(grid, x, z):
    r, c = grid.shape
    fc = (np.asarray(x) - X0) / (X1 - X0) * c - 0.5
    fr = (np.asarray(z) - Z0) / (Z1 - Z0) * r - 0.5
    fc = np.clip(fc, 0, c - 1.001); fr = np.clip(fr, 0, r - 1.001)
    c0 = fc.astype(int); r0 = fr.astype(int); tc = fc - c0; tr = fr - r0
    return (grid[r0, c0] * (1 - tc) * (1 - tr) + grid[r0, c0 + 1] * tc * (1 - tr)
            + grid[r0 + 1, c0] * (1 - tc) * tr + grid[r0 + 1, c0 + 1] * tc * tr)

ground = lambda x, z: sample(dem, x, z)

# ---------------- OSM ----------------
nodes, ways, rels = {}, {}, {}
for f in sorted(glob.glob(f"{RAW}/osm_*.xml")):
    for el in ET.parse(f).getroot():
        t = {c.get("k"): c.get("v") for c in el.findall("tag")}
        i = int(el.get("id")) if el.get("id") else None
        if el.tag == "node":
            nodes[i] = (px(float(el.get("lon"))), pz(float(el.get("lat"))), t)
        elif el.tag == "way":
            ways[i] = ([int(n.get("ref")) for n in el.findall("nd")], t)
        elif el.tag == "relation":
            rels[i] = ([(m.get("type"), int(m.get("ref")), m.get("role")) for m in el.findall("member")], t)
print("osm", len(nodes), len(ways), len(rels))

def way_coords(wid):
    refs = ways[wid][0]
    if any(r not in nodes for r in refs):
        return None
    return [(nodes[r][0], nodes[r][1]) for r in refs]

def area_features():
    """Yield (polygon, tags, id) for closed ways and multipolygon relations."""
    used = set()
    for rid, (mem, t) in rels.items():
        if t.get("type") not in ("multipolygon", "building"):
            continue
        outers, inners = [], []
        for typ, ref, role in mem:
            if typ != "way" or ref not in ways:
                continue
            c = way_coords(ref)
            if not c or len(c) < 2:
                continue
            (inners if role == "inner" else outers).append(LineString(c))
            used.add(ref)
        polys = list(polygonize(linemerge(outers))) if outers else []
        holes = list(polygonize(linemerge(inners))) if inners else []
        for p in polys:
            for h in holes:
                if p.contains(h):
                    p = p.difference(h)
            if p.is_valid and p.area > 4:
                yield p, t, rid
    for wid, (refs, t) in ways.items():
        if len(refs) < 4 or refs[0] != refs[-1] or not t:
            continue
        c = way_coords(wid)
        if not c:
            continue
        p = Polygon(c)
        if not p.is_valid:
            p = p.buffer(0)
        if p.area > 4:
            yield p, t, wid

# ---------------- lidar rasters (1 m) ----------------
W1, H1 = int(X1 - X0), int(Z1 - Z0)
dsm = np.full((H1, W1), -1e9, np.float32)
ROOF_STEP = 0.5
RW, RH = int(round((X1 - X0) / ROOF_STEP)), int(round((Z1 - Z0) / ROOF_STEP))
roof_dsm = np.full((RH, RW), -1e9, np.float32)
roof_class1_count = np.zeros((RH, RW), np.uint32)
roof_class1_multi_count = np.zeros((RH, RW), np.uint32)
roof_vegetation = np.zeros((RH, RW), bool)
vegret = np.zeros((H1, W1), np.uint16)
R = 6378137
gsum = np.zeros((R4, C4)); gcnt = np.zeros((R4, C4))
for f in glob.glob(f"{RAW}/lidar/*.npz"):
    d = np.load(f)
    lon = d["x"] / R * 180 / math.pi
    lat = (2 * np.arctan(np.exp(d["y"] / R)) - math.pi / 2) * 180 / math.pi
    x, z = px(lon), pz(lat)
    m = (d["c"] == 1) | (d["c"] == 17)
    ci = ((x - X0)).astype(int); ri = ((z - Z0)).astype(int)
    ok = m & (ci >= 0) & (ci < W1) & (ri >= 0) & (ri < H1)
    np.maximum.at(dsm, (ri[ok], ci[ok]), d["z"][ok])
    rci = ((x - X0) / ROOF_STEP).astype(int); rri = ((z - Z0) / ROOF_STEP).astype(int)
    roof_bounds = (rci >= 0) & (rci < RW) & (rri >= 0) & (rri < RH)
    roof_class1 = (d["c"] == 1) & roof_bounds
    np.add.at(roof_class1_count, (rri[roof_class1], rci[roof_class1]), 1)
    roof_multi = roof_class1 & (d["n"] > 1)
    np.add.at(roof_class1_multi_count, (rri[roof_multi], rci[roof_multi]), 1)
    roof_veg = np.isin(d["c"], (3, 4, 5, 17)) & roof_bounds
    roof_vegetation[rri[roof_veg], rci[roof_veg]] = True
    roof_ok = roof_class1 & (d["r"] == d["n"])
    np.maximum.at(roof_dsm, (rri[roof_ok], rci[roof_ok]), d["z"][roof_ok])
    mv = ok & (d["n"] > 1) & (d["r"] < d["n"])  # non-last returns: canopy
    np.add.at(vegret, (ri[mv], ci[mv]), 1)
    g = (d["c"] == 2) & (ci >= 0) & (ci < W1) & (ri >= 0) & (ri < H1)
    np.add.at(gsum, (ri[g] * R4 // H1, ci[g] * C4 // W1), d["z"][g]); np.add.at(gcnt, (ri[g] * R4 // H1, ci[g] * C4 // W1), 1)
# lidar bare-earth points refine the DEM; gaps under buildings get the smoothly interpolated correction
have = gcnt > 0
res = np.where(have, gsum / np.maximum(gcnt, 1) - dem, 0).astype(np.float32)
wsum = ndimage.gaussian_filter(have.astype(np.float32), 3)
fill = ndimage.gaussian_filter(res, 3) / np.maximum(wsum, 1e-3)
dem = dem + np.where(have, res, np.where(wsum > 0.02, fill, 0))
print("lidar ground cells", float(have.mean()))
gz1 = sample(dem, *np.meshgrid(X0 + 0.5 + np.arange(W1), Z0 + 0.5 + np.arange(H1)))
ndsm = np.where(dsm > -1e8, dsm - gz1, 0).astype(np.float32)
ndsm[(ndsm > 90) | (ndsm < -5)] = 0
print("lidar raster", W1, H1, float((dsm > -1e8).mean()))
print("roof lidar raster", RW, RH, float((roof_dsm > -1e8).mean()))

def mask_of(poly, buf=0.0):
    img = Image.new("L", (W1, H1), 0)
    dr = ImageDraw.Draw(img)
    geoms = poly.geoms if isinstance(poly, MultiPolygon) else [poly]
    for g in geoms:
        g = g.buffer(buf) if buf else g
        if g.is_empty:
            continue
        for gg in (g.geoms if isinstance(g, MultiPolygon) else [g]):
            dr.polygon([(x - X0, y - Z0) for x, y in gg.exterior.coords], fill=1)
            for h in gg.interiors:
                dr.polygon([(x - X0, y - Z0) for x, y in h.coords], fill=0)
    return np.array(img, bool)

def bbox_slice(poly, pad=2):
    a, b, c, d = poly.bounds
    return (slice(max(0, int(b - Z0) - pad), min(H1, int(d - Z0) + pad)),
            slice(max(0, int(a - X0) - pad), min(W1, int(c - X0) + pad)))

def local_mask(poly, sl, buf=0.0):
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    img = Image.new("L", (max(w, 1), max(h, 1)), 0)
    dr = ImageDraw.Draw(img)
    g = poly.buffer(buf) if buf else poly
    for gg in (g.geoms if isinstance(g, MultiPolygon) else [g]):
        if gg.is_empty:
            continue
        dr.polygon([(x - X0 - sl[1].start, y - Z0 - sl[0].start) for x, y in gg.exterior.coords], fill=1)
        for hh in gg.interiors:
            dr.polygon([(x - X0 - sl[1].start, y - Z0 - sl[0].start) for x, y in hh.coords], fill=0)
    return np.array(img, bool)

# ---------------- buildings ----------------
inner_bounds = Polygon([(X0, Z0), (X1, Z0), (X1, Z1), (X0, Z1)])
inside = inner_bounds.buffer(-5)
bmask = np.zeros((H1, W1), bool)
buildings, names = [], []
roof_candidates = []
ROOF_START_RADIUS = 1100
ROOF_MIN_RADIUS = 800
roof_skip_names = {
    "McGraw Tower", "Uris Library", "Willard Straight Hall", "Sage Chapel", "Goldwin Smith Hall",
    "Bailey Hall", "Morrill Hall", "McGraw Hall", "White Hall", "Sibley Hall", "Barnes Hall",
    "Lincoln Hall", "Baker Tower", "North Baker Hall", "South Baker Hall", "Founders Hall",
    "Boldt Hall", "Boldt Tower", "Lyon Hall", "McFaddin", "McFaddin Hall", "Mcfaddin Hall",
}
seen = set()
for poly, t, oid in area_features():
    if "building" not in t or t.get("building") in ("no",) or oid in seen:
        continue
    seen.add(oid)
    if not inside.contains(poly.centroid):
        continue
    if isinstance(poly, MultiPolygon):
        poly = max(poly.geoms, key=lambda g: g.area)
    poly = poly.simplify(0.25)
    if poly.area < 8:
        continue
    sl = bbox_slice(poly)
    lm = local_mask(poly, sl, -0.6 if poly.area > 60 else 0)
    if lm.sum() < 3:
        lm = local_mask(poly, sl)
    bmask[sl] |= local_mask(poly, sl, 1.5)
    vals = ndsm[sl][lm]
    cov = dsm[sl][lm] > -1e8
    ring = list(poly.exterior.coords)[:-1]
    gvals = ground(np.array([p[0] for p in ring]), np.array([p[1] for p in ring]))
    base = float(gvals.min())
    gmean = float(gvals.mean())
    lv = t.get("building:levels")
    h_tag = None
    try:
        h_tag = float(t.get("height", "").replace("m", "")) if t.get("height") else None
    except ValueError:
        pass
    v = vals[cov & (vals > 1.5)] if len(vals) else np.array([])
    if len(v) > max(4, 0.25 * lm.sum()):
        top = float(np.percentile(v, 85))
        p15 = float(np.percentile(v, 15))
    else:
        top = h_tag or (float(lv) * 3.4 + 1 if lv and lv.replace(".", "").isdigit() else (4 if poly.area < 60 else 8 + min(poly.area, 3000) / 600))
        p15 = top
    top = max(2.5, min(top, 70))
    b = {"r": [round(c, 1) for p in ring for c in p], "b": round(base - 0.6, 1), "t": round(gmean + top, 1)}
    # gable roofs on small pitched buildings
    if poly.area < 450 and len(v) > 10 and top - p15 > 1.8 and t.get("roof:shape", "gabled") not in ("flat",):
        rect = poly.minimum_rotated_rectangle
        rc = list(rect.exterior.coords)[:4]
        e0 = np.subtract(rc[1], rc[0]); e1 = np.subtract(rc[2], rc[1])
        long_e = e0 if np.hypot(*e0) >= np.hypot(*e1) else e1
        short = min(np.hypot(*e0), np.hypot(*e1))
        cx, cz = rect.centroid.x, rect.centroid.y
        u = long_e / np.hypot(*long_e)
        b["g"] = [round(cx, 1), round(cz, 1), round(float(u[0]), 3), round(float(u[1]), 3), round(short / 2, 2), round(gmean + max(2.2, p15 - 0.3), 1)]
    nm = t.get("name")
    if nm:
        b["n"] = nm
    kind = t.get("building")
    if kind in ("house", "detached", "residential", "apartments", "semidetached_house", "garage", "shed", "terrace"):
        b["k"] = 1
    elif kind in ("church", "chapel", "cathedral"):
        b["k"] = 2
    elif kind in ("greenhouse",):
        b["k"] = 3
    elif kind in ("university", "college", "school", "dormitory", "library", "public", "civic", "government"):
        b["k"] = 4
    b["id"] = oid
    buildings.append(b)
    normalized_name = (nm or "").replace(";", " / ")
    distance_from_origin = math.hypot(poly.centroid.x, poly.centroid.y)
    if poly.area >= 60 and distance_from_origin <= ROOF_START_RADIUS and inner_bounds.covers(poly) and normalized_name not in roof_skip_names:
        roof_candidates.append((oid, poly, b["b"], normalized_name, distance_from_origin))
print("buildings", len(buildings))

def roof_slice(poly, pad=0):
    a, b, c, d = poly.bounds
    c0 = max(0, int(math.floor((a - X0) / ROOF_STEP)) - pad)
    c1 = min(RW, int(math.ceil((c - X0) / ROOF_STEP)) + pad)
    r0 = max(0, int(math.floor((b - Z0) / ROOF_STEP)) - pad)
    r1 = min(RH, int(math.ceil((d - Z0) / ROOF_STEP)) + pad)
    return slice(r0, r1), slice(c0, c1)


def roof_mask(poly, sl, buf=0.0):
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    image = Image.new("L", (max(w, 1), max(h, 1)), 0)
    draw = ImageDraw.Draw(image)
    geom = poly.buffer(buf) if buf else poly
    if geom.is_empty:
        return np.zeros((h, w), bool)
    for part in (geom.geoms if isinstance(geom, MultiPolygon) else [geom]):
        if part.is_empty:
            continue
        draw.polygon([((x - X0) / ROOF_STEP - sl[1].start,
                       (z - Z0) / ROOF_STEP - sl[0].start) for x, z in part.exterior.coords], fill=1)
        for hole in part.interiors:
            draw.polygon([((x - X0) / ROOF_STEP - sl[1].start,
                           (z - Z0) / ROOF_STEP - sl[0].start) for x, z in hole.coords], fill=0)
    return np.asarray(image, dtype=bool)


def roof_ring(poly, spacing=1.5):
    dense = []
    coords = list(poly.exterior.coords)
    for i in range(len(coords) - 1):
        a, b = coords[i], coords[i + 1]
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        n = max(1, int(math.ceil(length / spacing)))
        for k in range(n):
            t = k / n
            dense.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return dense


def build_lidar_roof(oid, poly, base):
    sl = roof_slice(poly, 6)
    patch = roof_dsm[sl]
    footprint = roof_mask(poly, sl)
    footprint_cells = int(footprint.sum())
    if not footprint_cells:
        return None, "empty-footprint"
    multi_fraction = np.divide(
        roof_class1_multi_count[sl],
        roof_class1_count[sl],
        out=np.zeros_like(roof_class1_multi_count[sl], dtype=np.float32),
        where=roof_class1_count[sl] > 0,
    )
    vegetation = roof_vegetation[sl] | (multi_fraction > 0.25)
    known = (patch > -1e8) & footprint & ~vegetation
    coverage = float(known.sum()) / footprint_cells
    if coverage < 0.60:
        return None, "coverage"
    distance, indices = ndimage.distance_transform_edt(~known, sampling=ROOF_STEP, return_indices=True)
    nearest = patch[tuple(indices)]
    median = float(np.median(patch[known]))
    filled = np.where(distance <= 3.0, nearest, median)
    filled[~footprint] = median
    cleaned = ndimage.grey_opening(filled, size=3, mode="nearest")
    cleaned = ndimage.median_filter(cleaned, size=3, mode="nearest")
    low = base + 2.5
    p97 = max(low, float(np.percentile(cleaned[footprint], 97)))
    cleaned = np.clip(cleaned, low, p97)
    adjacent_pairs = 0
    steep_pairs = 0
    for axis in (0, 1):
        left = [slice(None)] * 2
        right = [slice(None)] * 2
        left[axis] = slice(None, -1)
        right[axis] = slice(1, None)
        left, right = tuple(left), tuple(right)
        pair_mask = footprint[left] & footprint[right]
        adjacent_pairs += int(pair_mask.sum())
        steep_pairs += int(np.sum(pair_mask & (np.abs(cleaned[left] - cleaned[right]) > 3.0)))
    steep_fraction = steep_pairs / max(1, adjacent_pairs)
    if steep_fraction > 0.15:
        return None, "steep"
    inside = roof_mask(poly, sl, -0.6)
    inset = roof_mask(poly, sl, -1.5)
    edge_band = footprint & ~inset
    r0, c0 = sl[0].start, sl[1].start
    vertices, points = [], {}

    def add_vertex(x, z, y):
        key = (round(x, 4), round(z, 4))
        if key not in points:
            points[key] = len(vertices)
            vertices.append((x, float(np.clip(y, low, p97)), z))
        return points[key]

    def ring_height(x, z):
        ci = int((x - X0) / ROOF_STEP) - c0
        ri = int((z - Z0) / ROOF_STEP) - r0
        vals = []
        for rr in range(max(0, ri - 3), min(cleaned.shape[0], ri + 4)):
            for cc in range(max(0, ci - 3), min(cleaned.shape[1], ci + 4)):
                if not edge_band[rr, cc]:
                    continue
                px = X0 + (c0 + cc + 0.5) * ROOF_STEP
                pz = Z0 + (r0 + rr + 0.5) * ROOF_STEP
                if math.hypot(px - x, pz - z) <= 1.5:
                    vals.append(float(cleaned[rr, cc]))
        if vals:
            return float(np.median(vals))
        if 0 <= ri < cleaned.shape[0] and 0 <= ci < cleaned.shape[1]:
            return float(cleaned[ri, ci])
        return median

    for x, z in roof_ring(poly):
        add_vertex(x, z, ring_height(x, z))

    first_r = r0 + (-r0 % 3)
    first_c = c0 + (-c0 % 3)
    plane_offsets = np.array([(x * 1.5, z * 1.5, 1.0) for z in (-1, 0, 1) for x in (-1, 0, 1)], dtype=np.float64)
    for rr in range(first_r, sl[0].stop, 3):
        lr = rr - r0
        for cc in range(first_c, sl[1].stop, 3):
            lc = cc - c0
            if not inside[lr, lc]:
                continue
            x = X0 + (cc + 0.5) * ROOF_STEP
            z = Z0 + (rr + 0.5) * ROOF_STEP
            y = float(cleaned[lr, lc])
            if lr >= 3 and lc >= 3 and lr + 3 < cleaned.shape[0] and lc + 3 < cleaned.shape[1]:
                rows = [lr + d * 3 for d in (-1, 0, 1)]
                cols = [lc + d * 3 for d in (-1, 0, 1)]
                neighbourhood = cleaned[np.ix_(rows, cols)].reshape(-1)
                usable = footprint[np.ix_(rows, cols)].all()
                if usable:
                    center = float(neighbourhood.mean())
                    sx = float(np.dot(plane_offsets[:, 0], neighbourhood - center) / 13.5)
                    sz = float(np.dot(plane_offsets[:, 1], neighbourhood - center) / 13.5)
                    residual = np.max(np.abs(plane_offsets[:, 0] * sx + plane_offsets[:, 1] * sz + center - neighbourhood))
                    if residual < 0.25 and ((rr // 3 + cc // 3) % 4):
                        continue
            add_vertex(x, z, y)

    coords = np.asarray([(v[0], v[2]) for v in vertices], dtype=np.float64)
    if len(coords) < 3:
        return None, "too-few-vertices"
    try:
        simplices = Delaunay(coords).simplices
    except QhullError:
        return None, "triangulation"
    triangles = []
    for tri in simplices:
        a, b, c = coords[tri]
        center = Point((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3)
        if poly.contains(center):
            triangles.append(tuple(int(i) for i in tri))
    if not triangles:
        return None, "no-interior-triangles"
    return {"id": oid, "vertices": vertices, "triangles": triangles, "coverage": coverage,
            "p97": p97, "steep_fraction": steep_fraction}, None


roof_records = []
roof_rejections = {}
for oid, poly, base, name, distance_from_origin in roof_candidates:
    record, rejection = build_lidar_roof(oid, poly, base)
    if record:
        record.update({"name": name, "distance": distance_from_origin})
        roof_records.append(record)
    elif rejection:
        roof_rejections[oid] = rejection
print("LiDAR roof coverage candidates", len(roof_candidates), "selected", len(roof_records))

selected_radius = ROOF_START_RADIUS
for radius in range(ROOF_START_RADIUS, ROOF_MIN_RADIUS - 1, -100):
    selected = [r for r in roof_records if r["distance"] <= radius]
    triangles = sum(len(r["triangles"]) for r in selected)
    size = 4 + sum(12 + len(r["vertices"]) * 12 + len(r["triangles"]) * 12 for r in selected)
    selected_radius = radius
    if (size <= 6_000_000 and triangles <= 450_000) or radius == ROOF_MIN_RADIUS:
        roof_records = selected
        break
roof_triangle_count = sum(len(r["triangles"]) for r in roof_records)
roof_vertex_count = sum(len(r["vertices"]) for r in roof_records)
roof_rejected_step4 = sum(
    1 for oid, _, _, _, distance in roof_candidates
    if distance <= selected_radius and roof_rejections.get(oid) in ("coverage", "steep")
)
with open(f"{OUT}/roofs.bin", "wb") as f:
    f.write(struct.pack("<I", len(roof_records)))
    for record in roof_records:
        vertices = np.asarray(record["vertices"], dtype="<f4")
        indices = np.asarray(record["triangles"], dtype="<u4")
        f.write(struct.pack("<III", record["id"], len(vertices), len(indices)))
        f.write(vertices.tobytes())
        f.write(indices.tobytes())
roof_size = os.path.getsize(f"{OUT}/roofs.bin")
print("LiDAR roof radius", selected_radius, "step-4 rejected", roof_rejected_step4)
print("LiDAR roofs", len(roof_records), "vertices", roof_vertex_count, "triangles", roof_triangle_count, "bytes", roof_size,
      "coverage", round(min((r["coverage"] for r in roof_records), default=0), 3),
      "max", round(max((r["coverage"] for r in roof_records), default=0), 3))
print("LiDAR roof rejection reasons", {reason: sum(value == reason for value in roof_rejections.values())
                                      for reason in ("coverage", "steep", "triangulation")})
building_by_id = {b["id"]: b for b in buildings}
for report_name in ("Mann Library", "Olin Library", "Rand Hall", "Kimball Hall", "Ives Hall"):
    record = next((r for r in roof_records if r["name"] == report_name), None)
    if record is None:
        print("LiDAR roof stats", report_name, "not selected")
        continue
    vertices = np.asarray(record["vertices"], dtype=np.float32)
    triangles = np.asarray(record["triangles"], dtype=np.uint32)
    faces = vertices[triangles]
    e1 = faces[:, 1] - faces[:, 0]
    e2 = faces[:, 2] - faces[:, 0]
    normals = np.cross(e1, e2)
    slopes = np.degrees(np.arctan2(np.hypot(normals[:, 0], normals[:, 2]), np.abs(normals[:, 1])))
    steep_faces = faces[slopes > 20]
    max_steep_y = float(steep_faces[:, :, 1].max()) if len(steep_faces) else None
    b = building_by_id[record["id"]]
    print("LiDAR roof stats", report_name, "p97", record["p97"],
          "vertices_above_p97_plus_0.5_pct", float(np.mean(vertices[:, 1] > record["p97"] + 0.5) * 100),
          "max_steep_face_y", max_steep_y,
          "max_steep_face_above_base", max_steep_y - b["b"] if max_steep_y is not None else None)

# ---------------- water ----------------
water = []
for poly, t, oid in area_features():
    if not (t.get("natural") == "water" or t.get("waterway") == "riverbank" or t.get("landuse") == "reservoir"):
        continue
    if poly.area > 2e6:
        continue
    poly = poly.intersection(inside.buffer(5))
    if poly.is_empty:
        continue
    for g in (poly.geoms if hasattr(poly, "geoms") else [poly]):
        if g.geom_type != "Polygon" or g.area < 20:
            continue
        g = g.simplify(0.5)
        xs, zs = np.array(g.exterior.coords).T
        lvl = float(np.percentile(ground(xs, zs), 10)) + 0.25
        sl = bbox_slice(g)
        inner = gz1[sl][local_mask(g, sl)]
        if len(inner):
            lvl = min(lvl, float(np.percentile(inner, 30)) + 0.3)
        water.append({"r": [round(c, 1) for p in list(g.exterior.coords)[:-1] for c in p],
                      "h": [[round(c, 1) for p in list(h.coords)[:-1] for c in p] for h in g.interiors],
                      "y": round(lvl, 2), "n": t.get("name", "")})
print("water", len(water))

# streams (lines)
streams = []
for wid, (refs, t) in ways.items():
    if t.get("waterway") in ("stream", "river", "canal") and t.get("tunnel") not in ("yes", "culvert"):
        c = way_coords(wid)
        if not c:
            continue
        ls = LineString(c).intersection(inside)
        for g in (ls.geoms if hasattr(ls, "geoms") else [ls]):
            if g.geom_type != "LineString" or g.length < 10:
                continue
            g = g.simplify(1.0)
            streams.append({"p": [round(v, 1) for p in g.coords for v in p], "w": 7 if t["waterway"] == "river" else 2.5})

# ---------------- bridges + paths ----------------
bridges, paths = [], []
for wid, (refs, t) in ways.items():
    hw = t.get("highway")
    if not hw or hw in ("proposed", "construction"):
        continue
    c = way_coords(wid)
    if not c:
        continue
    if t.get("bridge") in ("yes", "viaduct", "boardwalk") and len(c) >= 2:
        xs, zs = np.array(c).T
        L = LineString(c).length
        if L < 4 or L > 600:
            continue
        g = ground(xs, zs)
        foot = hw in ("footway", "path", "pedestrian", "steps", "cycleway")
        wdt = 3.0 if foot else (9.0 if hw in ("primary", "secondary", "tertiary", "trunk") else 7.0)
        bridges.append({"p": [round(v, 1) for p in c for v in p], "y0": round(float(g[0]) + 0.35, 2), "y1": round(float(g[-1]) + 0.35, 2), "w": wdt, "n": t.get("name", ""), "f": int(foot)})
    elif hw in ("footway", "pedestrian", "path", "steps") and t.get("tunnel") != "yes":
        ls = LineString(c).intersection(inside)
        for g in (ls.geoms if hasattr(ls, "geoms") else [ls]):
            if g.geom_type == "LineString" and g.length > 8:
                paths.append([round(v, 1) for p in g.simplify(0.8).coords for v in p])
print("bridges", len(bridges), "paths", len(paths))

# ---------------- trees from canopy height model ----------------
chm = ndimage.gaussian_filter(np.where(bmask, 0, ndsm), 1.2)
for b in bridges:
    ls = LineString(np.array(b["p"]).reshape(-1, 2))
    sl = bbox_slice(ls.buffer(b["w"]))
    chm[sl][local_mask(ls.buffer(b["w"] / 2 + 2), sl)] = 0
cmax = ndimage.maximum_filter(chm, size=7)
vegfrac = ndimage.uniform_filter(vegret.astype(np.float32), 7)
rng0 = np.random.default_rng(3)
gz_, gx_ = np.mgrid[3:H1 - 3:6, 3:W1 - 3:6]
gz_ = (gz_ + rng0.integers(-2, 3, gz_.shape)).ravel(); gx_ = (gx_ + rng0.integers(-2, 3, gx_.shape)).ravel()
ok = (chm[gz_, gx_] > 3.0) & (cmax[gz_, gx_] > 4.5) & (cmax[gz_, gx_] < 45) & (vegfrac[gz_, gx_] > 0.02) & ~bmask[gz_, gx_]
rr, cc = gz_[ok], gx_[ok]
hts_override = cmax[rr, cc]
aer = geo.naip_inner()
A = np.asarray(aer)
ax_ = ((cc + 0.5) / W1 * A.shape[1]).astype(int).clip(0, A.shape[1] - 1)
az_ = ((rr + 0.5) / H1 * A.shape[0]).astype(int).clip(0, A.shape[0] - 1)
col = A[az_, ax_].astype(np.float32)
hts = hts_override * (0.8 + 0.2 * np.random.default_rng(5).random(len(rr)))
rng = np.random.default_rng(7)
trees = bytearray()
for i in range(len(rr)):
    x, z = X0 + cc[i] + 0.5, Z0 + rr[i] + 0.5
    h = float(hts[i])
    rad = min(7.5, max(1.6, 0.22 * h + 0.8 + rng.normal(0, 0.4)))
    r_, g_, b_ = col[i]
    conifer = 1 if (g_ < 70 and b_ > r_ * 0.95 and rng.random() < 0.7) else 0
    trees += struct.pack("<hhBBBBB", int(round(x * 4)), int(round(z * 4)), min(255, int(h * 4)), min(255, int(rad * 10)),
                         int(min(255, r_)), int(min(255, g_)), int(min(255, b_)) & 0xFE | conifer)
print("trees", len(rr))
open(f"{OUT}/trees.bin", "wb").write(bytes(trees))

# ---------------- terrain + imagery ----------------
def write_h(grid, path):
    q = np.clip((grid - 100) * 50, 0, 65535).astype("<u2")
    open(path, "wb").write(struct.pack("<II", grid.shape[1], grid.shape[0]) + q.tobytes())

write_h(dem, f"{OUT}/terrain.bin")
dout = geo.dem("dem_outer.tif", geo.OUTER, (512, 512))
write_h(dout, f"{OUT}/outer.bin")
aer.save(f"{OUT}/aerial.jpg", quality=82, optimize=True, progressive=True)
aer.resize((1024, 1024), Image.LANCZOS).save(f"{OUT}/aerial_sm.jpg", quality=80)
geo.naip_outer().save(f"{OUT}/outer.jpg", quality=78, optimize=True)

world = {
    "origin": [OLAT, OLON], "k": [KX, KZ],
    "inner": [X0, X1, Z0, Z1], "outer": [px(OLON0), px(OLON1), pz(OLAT1), pz(OLAT0)],
    "lake": 116.6,
    "buildings": buildings, "water": water, "streams": streams, "bridges": bridges, "paths": paths,
}
s = json.dumps(world, separators=(",", ":"), ensure_ascii=False)
open(f"{OUT}/world.json", "w").write(s)
print("world.json", len(s) // 1024, "KB", "gz", len(gzip.compress(s.encode())) // 1024, "KB")
