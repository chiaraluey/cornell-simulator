"""Build the game data in data/ from OSM, USGS 3DEP (DEM + lidar) and USDA NAIP downloads in data_raw/."""
import glob, json, math, os, struct, gzip
import xml.etree.ElementTree as ET
import numpy as np
import geo
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import Delaunay, QhullError
from shapely.geometry import Polygon, LineString, MultiPolygon, MultiPoint, Point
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
ROOF_STEP = 1.0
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
ROOF_START_RADIUS = 1400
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


def geometry_polygons(geom):
    if geom.geom_type == "Polygon":
        return [geom]
    if geom.geom_type == "MultiPolygon":
        return list(geom.geoms)
    if geom.geom_type == "GeometryCollection":
        return [part for item in geom.geoms for part in geometry_polygons(item)]
    return []


def geometry_lines(geom):
    if geom.geom_type == "LineString":
        return [geom]
    if geom.geom_type == "MultiLineString":
        return list(geom.geoms)
    if geom.geom_type == "GeometryCollection":
        return [part for item in geom.geoms for part in geometry_lines(item)]
    return []


def densify_ring(poly, spacing):
    dense = []
    for part in geometry_polygons(poly):
        for ring in [part.exterior, *part.interiors]:
            coords = list(ring.coords)
            for i in range(len(coords) - 1):
                a, b = coords[i], coords[i + 1]
                length = math.hypot(b[0] - a[0], b[1] - a[1])
                n = max(1, int(math.ceil(length / spacing)))
                for k in range(n):
                    t = k / n
                    dense.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return dense


def append_line_points(points, line, spacing):
    for part in geometry_lines(line):
        coords = list(part.coords)
        for i in range(len(coords) - 1):
            a, b = coords[i], coords[i + 1]
            length = math.hypot(b[0] - a[0], b[1] - a[1])
            n = max(1, int(math.ceil(length / spacing)))
            for k in range(n + 1):
                t = k / n
                points.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))


def build_lidar_roof(oid, poly, base):
    sl = roof_slice(poly, 4)
    patch = roof_dsm[sl]
    footprint = roof_mask(poly, sl)
    eroded = roof_mask(poly, sl, -1.0)
    denominator = int(eroded.sum())
    if denominator == 0:
        return None, "empty-eroded-footprint"
    multi_fraction = np.divide(
        roof_class1_multi_count[sl],
        roof_class1_count[sl],
        out=np.zeros_like(roof_class1_multi_count[sl], dtype=np.float32),
        where=roof_class1_count[sl] > 0,
    )
    vegetation = roof_vegetation[sl] | (multi_fraction > 0.25)
    valid = (patch > -1e8) & footprint & ~vegetation
    coverage = float((valid & eroded).sum()) / denominator
    if coverage < 0.50:
        return None, "coverage"
    measured = valid & eroded
    if not measured.any():
        return None, "no-valid-cells"
    distance, indices = ndimage.distance_transform_edt(~valid, sampling=ROOF_STEP, return_indices=True)
    nearest = patch[tuple(indices)]
    median = float(np.median(patch[valid]))
    filled = np.where(distance <= 3.0, nearest, median)
    filled[~footprint] = median
    cleaned = ndimage.grey_opening(filled, size=3, mode="nearest")
    cleaned = ndimage.median_filter(cleaned, size=3, mode="nearest")
    low, high = base + 2.5, base + 75.0
    cleaned = np.clip(cleaned, low, high)
    roof_cells = measured & (cleaned > low)
    if int(roof_cells.sum()) < 6:
        return None, "no-roof-cells"
    rows, cols = np.nonzero(roof_cells)
    r0, c0 = sl[0].start, sl[1].start
    xs = X0 + (c0 + cols + 0.5) * ROOF_STEP
    zs = Z0 + (r0 + rows + 0.5) * ROOF_STEP
    heights = cleaned[roof_cells].astype(np.float64)
    eave = float(np.percentile(heights, 15))
    top = float(np.percentile(heights, 97))
    if top < eave:
        return None, "invalid-height-range"
    fit_heights = np.clip(heights, eave, top)
    flat_height = float(np.median(fit_heights))
    flat_rms = float(np.sqrt(np.mean((flat_height - fit_heights) ** 2)))

    rectangle = poly.minimum_rotated_rectangle
    corners = list(rectangle.exterior.coords)[:4]
    edge0 = np.subtract(corners[1], corners[0])
    edge1 = np.subtract(corners[2], corners[1])
    length0, length1 = float(np.hypot(*edge0)), float(np.hypot(*edge1))
    if min(length0, length1) < 0.1:
        return None, "invalid-oriented-rectangle"
    long_edge = edge0 if length0 >= length1 else edge1
    axis_u = long_edge / np.hypot(*long_edge)
    axis_v = np.array([-axis_u[1], axis_u[0]])
    center = np.array([rectangle.centroid.x, rectangle.centroid.y])
    half_a, half_b = max(length0, length1) / 2, min(length0, length1) / 2
    delta_x, delta_z = xs - center[0], zs - center[1]
    coord_u = delta_x * axis_u[0] + delta_z * axis_u[1]
    coord_v = delta_x * axis_v[0] + delta_z * axis_v[1]

    def pitched_fit(model_type, distance_from_ridge, offset=None):
        denom = float(np.dot(distance_from_ridge, distance_from_ridge))
        if denom < 1e-8:
            return None
        slope = float(np.dot(distance_from_ridge, top - fit_heights) / denom)
        pitch = math.degrees(math.atan(slope))
        if pitch < 15.0 or pitch > 60.0:
            return None
        predicted = np.clip(top - slope * distance_from_ridge, eave, top)
        rms = float(np.sqrt(np.mean((predicted - fit_heights) ** 2)))
        return {"type": model_type, "slope": slope, "pitch": pitch, "offset": offset,
                "rms": rms, "e": eave, "t": top, "flat_rms": flat_rms}

    pitched_models = []
    for v0 in np.arange(-half_b / 2, half_b / 2 + 0.251, 0.5):
        candidate = pitched_fit("gable-long", np.abs(coord_v - v0), float(v0))
        if candidate:
            pitched_models.append(candidate)
    for u0 in np.arange(-half_a / 2, half_a / 2 + 0.251, 0.5):
        candidate = pitched_fit("gable-short", np.abs(coord_u - u0), float(u0))
        if candidate:
            pitched_models.append(candidate)
    hip_distance = np.maximum(np.abs(coord_v), np.abs(coord_u) - (half_a - half_b))
    candidate = pitched_fit("hip", hip_distance)
    if candidate:
        pitched_models.append(candidate)

    if top - eave < 1.5:
        selected_model = {"type": "flat", "slope": 0.0, "pitch": 0.0, "offset": None,
                          "height": flat_height, "rms": flat_rms, "flat_rms": flat_rms,
                          "e": eave, "t": top}
    elif pitched_models:
        best = min(pitched_models, key=lambda model: model["rms"])
        if best["rms"] < 1.0 and best["rms"] < 0.7 * flat_rms:
            selected_model = best
        else:
            selected_model = {"type": "flat", "slope": 0.0, "pitch": 0.0, "offset": None,
                              "height": flat_height, "rms": flat_rms, "flat_rms": flat_rms,
                              "e": eave, "t": top}
    else:
        selected_model = {"type": "flat", "slope": 0.0, "pitch": 0.0, "offset": None,
                          "height": flat_height, "rms": flat_rms, "flat_rms": flat_rms,
                          "e": eave, "t": top}

    def model_height(x, z):
        delta = np.asarray([x - center[0], z - center[1]])
        u = float(np.dot(delta, axis_u))
        v = float(np.dot(delta, axis_v))
        model_type = selected_model["type"]
        if model_type == "flat":
            height = selected_model["height"]
        elif model_type == "gable-long":
            height = top - selected_model["slope"] * abs(v - selected_model["offset"])
        elif model_type == "gable-short":
            height = top - selected_model["slope"] * abs(u - selected_model["offset"])
        else:
            distance = max(abs(v), abs(u) - (half_a - half_b))
            height = top - selected_model["slope"] * distance
        return float(np.clip(height, eave, top))

    roof_model_grid = np.asarray([model_height(x, z) for x, z in zip(xs, zs)])
    structure_mask = np.zeros_like(roof_cells)
    structure_mask[rows, cols] = cleaned[roof_cells] > roof_model_grid + 2.5
    labels, component_count = ndimage.label(structure_mask, structure=np.ones((3, 3), np.uint8))
    component_sizes = np.bincount(labels.ravel())
    components = []
    for label_id, component_slice in enumerate(ndimage.find_objects(labels), 1):
        if component_slice is None:
            continue
        cell_count = int(component_sizes[label_id])
        if cell_count * ROOF_STEP * ROOF_STEP < 15.0:
            continue
        component_cells = labels[component_slice] == label_id
        local_rows, local_cols = np.nonzero(component_cells)
        global_rows = local_rows + component_slice[0].start + r0
        global_cols = local_cols + component_slice[1].start + c0
        component_x = X0 + (global_cols + 0.5) * ROOF_STEP
        component_z = Z0 + (global_rows + 0.5) * ROOF_STEP
        rect = MultiPoint(list(zip(component_x, component_z))).minimum_rotated_rectangle
        clip = rect.intersection(poly)
        if clip.is_empty or not geometry_polygons(clip):
            continue
        values = cleaned[component_slice][component_cells]
        components.append({"geometry": clip, "top": float(np.percentile(values, 90)),
                           "cells": cell_count})
    components.sort(key=lambda component: component["cells"], reverse=True)
    structures = components[:6]

    vertices, triangles, point_indices = [], [], {}

    def add_model_vertex(x, z):
        key = (round(x, 4), round(z, 4))
        if key not in point_indices:
            point_indices[key] = len(vertices)
            vertices.append((x, model_height(x, z), z))
        return point_indices[key]

    points = [*densify_ring(poly, 1.5)]
    if selected_model["type"] == "gable-long":
        v0 = selected_model["offset"]
        endpoints = [
            (center[0] - half_a * axis_u[0] + v0 * axis_v[0],
             center[1] - half_a * axis_u[1] + v0 * axis_v[1]),
            (center[0] + half_a * axis_u[0] + v0 * axis_v[0],
             center[1] + half_a * axis_u[1] + v0 * axis_v[1]),
        ]
        append_line_points(points, LineString(endpoints).intersection(poly), 0.5)
    elif selected_model["type"] == "gable-short":
        u0 = selected_model["offset"]
        endpoints = [
            (center[0] + u0 * axis_u[0] - half_b * axis_v[0],
             center[1] + u0 * axis_u[1] - half_b * axis_v[1]),
            (center[0] + u0 * axis_u[0] + half_b * axis_v[0],
             center[1] + u0 * axis_u[1] + half_b * axis_v[1]),
        ]
        append_line_points(points, LineString(endpoints).intersection(poly), 0.5)
    elif selected_model["type"] == "hip":
        ridge_half = half_a - half_b
        ridge_ends = []
        for u0 in (-ridge_half, ridge_half):
            ridge_ends.append((center[0] + u0 * axis_u[0], center[1] + u0 * axis_u[1]))
        append_line_points(points, LineString(ridge_ends).intersection(poly), 0.5)
        for end, sign_u in zip(ridge_ends, (-1, 1)):
            for sign_v in (-1, 1):
                corner = (center[0] + sign_u * half_a * axis_u[0] + sign_v * half_b * axis_v[0],
                          center[1] + sign_u * half_a * axis_u[1] + sign_v * half_b * axis_v[1])
                append_line_points(points, LineString([end, corner]).intersection(poly), 0.5)

    min_x, min_z, max_x, max_z = poly.bounds
    grid_spacing = 3.0 if selected_model["type"] == "flat" else 1.5
    gx0 = math.floor(min_x / grid_spacing) * grid_spacing + grid_spacing / 2
    gz0 = math.floor(min_z / grid_spacing) * grid_spacing + grid_spacing / 2
    gx = np.arange(gx0, max_x, grid_spacing)
    gz = np.arange(gz0, max_z, grid_spacing)
    for z in gz:
        for x in gx:
            if poly.contains(Point(float(x), float(z))):
                points.append((float(x), float(z)))
    for x, z in points:
        add_model_vertex(x, z)
    coords = np.asarray([(vertex[0], vertex[2]) for vertex in vertices[:len(point_indices)]], dtype=np.float64)
    if len(coords) < 3:
        return None, "too-few-mesh-points"
    try:
        roof_simplices = Delaunay(coords).simplices
    except QhullError:
        return None, "triangulation"
    for tri in roof_simplices:
        center_point = Point(float(coords[tri, 0].mean()), float(coords[tri, 1].mean()))
        if poly.contains(center_point):
            triangles.append(tuple(int(i) for i in tri))
    if not triangles:
        return None, "no-interior-triangles"

    for structure in structures:
        for part in geometry_polygons(structure["geometry"]):
            surface_points = []
            surface_keys = set()
            for ring in [part.exterior, *part.interiors]:
                for x, z in ring.coords[:-1]:
                    key = (round(x, 4), round(z, 4))
                    if key not in surface_keys:
                        surface_keys.add(key)
                        surface_points.append((float(x), float(z)))
            bx0, bz0, bx1, bz1 = part.bounds
            for z in np.arange(math.floor(bz0 / 1.5) * 1.5 + 0.75, bz1, 1.5):
                for x in np.arange(math.floor(bx0 / 1.5) * 1.5 + 0.75, bx1, 1.5):
                    if part.contains(Point(float(x), float(z))):
                        key = (round(float(x), 4), round(float(z), 4))
                        if key not in surface_keys:
                            surface_keys.add(key)
                            surface_points.append((float(x), float(z)))
            if len(surface_points) < 3:
                continue
            surface_coords = np.asarray(surface_points, dtype=np.float64)
            try:
                surface_simplices = Delaunay(surface_coords).simplices
            except QhullError:
                continue
            surface_index = {(round(x, 4), round(z, 4)): i for i, (x, z) in enumerate(surface_points)}
            top_indices, bottom_indices = [], []
            for x, z in surface_points:
                top_indices.append(len(vertices))
                vertices.append((x, structure["top"], z))
                bottom_indices.append(len(vertices))
                vertices.append((x, model_height(x, z), z))
            for tri in surface_simplices:
                centroid = Point(float(surface_coords[tri, 0].mean()), float(surface_coords[tri, 1].mean()))
                if not part.contains(centroid):
                    continue
                triangles.append(tuple(int(top_indices[i]) for i in tri))
                triangles.append((int(bottom_indices[tri[0]]), int(bottom_indices[tri[2]]), int(bottom_indices[tri[1]])))
            for ring in [part.exterior, *part.interiors]:
                ring_coords = list(ring.coords)
                winding = 1 if ring.is_ccw else -1
                for i in range(len(ring_coords) - 1):
                    a, b = ring_coords[i], ring_coords[i + 1]
                    key_a, key_b = (round(a[0], 4), round(a[1], 4)), (round(b[0], 4), round(b[1], 4))
                    ia, ib = surface_index[key_a], surface_index[key_b]
                    ta, tb = top_indices[ia], top_indices[ib]
                    ba, bb = bottom_indices[ia], bottom_indices[ib]
                    if winding > 0:
                        triangles.extend(((ta, tb, bb), (ta, bb, ba)))
                    else:
                        triangles.extend(((tb, ta, ba), (tb, ba, bb)))

    return {
        "id": oid,
        "vertices": vertices,
        "triangles": triangles,
        "coverage": coverage,
        "model_type": selected_model["type"],
        "e": eave,
        "t": top,
        "pitch": selected_model["pitch"],
        "rms": selected_model["rms"],
        "structures": len(structures),
    }, None


roof_records = []
roof_rejections = {}
for oid, poly, base, name, distance_from_origin in roof_candidates:
    record, rejection = build_lidar_roof(oid, poly, base)
    if record:
        record.update({"name": name, "distance": distance_from_origin})
        roof_records.append(record)
    elif rejection:
        roof_rejections[oid] = rejection
print("LiDAR parametric roof candidates", len(roof_candidates), "fitted", len(roof_records))

all_roof_records = roof_records
selected_radius = ROOF_START_RADIUS
for radius in range(ROOF_START_RADIUS, ROOF_MIN_RADIUS - 1, -100):
    selected = [record for record in all_roof_records if record["distance"] <= radius]
    triangle_count = sum(len(record["triangles"]) for record in selected)
    size = 4 + sum(12 + len(record["vertices"]) * 12 + len(record["triangles"]) * 12 for record in selected)
    selected_radius = radius
    if (size <= 6_000_000 and triangle_count <= 450_000) or radius == ROOF_MIN_RADIUS:
        roof_records = selected
        break
roof_triangle_count = sum(len(record["triangles"]) for record in roof_records)
roof_vertex_count = sum(len(record["vertices"]) for record in roof_records)
budget_dropped = len(all_roof_records) - len(roof_records)
roof_model_counts = {name: sum(record["model_type"] == name for record in roof_records)
                     for name in ("flat", "gable-long", "gable-short", "hip")}
roof_structure_count = sum(record["structures"] for record in roof_records)
with open(f"{OUT}/roofs.bin", "wb") as f:
    f.write(struct.pack("<I", len(roof_records)))
    for record in roof_records:
        vertices = np.asarray(record["vertices"], dtype="<f4")
        indices = np.asarray(record["triangles"], dtype="<u4")
        f.write(struct.pack("<III", record["id"], len(vertices), len(indices)))
        f.write(vertices.tobytes())
        f.write(indices.tobytes())
roof_size = os.path.getsize(f"{OUT}/roofs.bin")
print("LiDAR roof radius", selected_radius, "budget-dropped", budget_dropped)
print("LiDAR roofs", len(roof_records), "vertices", roof_vertex_count, "triangles", roof_triangle_count,
      "bytes", roof_size, "structures", roof_structure_count)
print("LiDAR roof model counts", roof_model_counts)
rejection_reasons = ("empty-eroded-footprint", "coverage", "no-valid-cells", "no-roof-cells",
                     "invalid-height-range", "invalid-oriented-rectangle", "too-few-mesh-points",
                     "triangulation", "no-interior-triangles")
print("LiDAR roof rejection counts", {reason: sum(value == reason for value in roof_rejections.values())
                                     for reason in rejection_reasons})
for report_name in ("Mann Library", "Olin Library", "Stimson Hall", "Rockefeller Hall", "Day Hall",
                    "Statler Hall", "Balch Hall", "Kimball Hall", "Rand Hall", "Ives Hall"):
    record = next((item for item in roof_records if item["name"] == report_name), None)
    if record is None:
        candidate = next((item for item in roof_candidates if item[3] == report_name), None)
        rejection = roof_rejections.get(candidate[0], "outside selected budget radius") if candidate else "not eligible"
        print("LiDAR roof fit", report_name, "not selected", rejection)
        continue
    print("LiDAR roof fit", report_name, "type", record["model_type"], "e", round(record["e"], 3),
          "t", round(record["t"], 3), "pitch", round(record["pitch"], 3), "rms", round(record["rms"], 3),
          "structures", record["structures"])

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
