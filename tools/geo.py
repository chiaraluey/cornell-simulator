"""Georegistration of the raw rasters. The USGS/NAIP export services returned square-pixel images whose
latitude extent is larger than the requested bbox, so every raster is resampled onto the exact bounds here."""
import numpy as np
from PIL import Image

RAW = "data_raw"
INNER = (-76.500, -76.462, 42.432, 42.462)   # lon0, lon1, lat0, lat1
OUTER = (-76.580, -76.382, 42.385, 42.509)
# true extents (lon0, lon1, lat_bottom, lat_top); DEMs from their GeoTIFF tags, NAIP fitted to OSM footprints
NAIP_INNER = (-76.500, -76.462, 42.430, 42.468)
NAIP_OUTER = (-76.580, -76.382, 42.348, 42.546)


def tif_bounds(im):
    t = im.tag_v2; lon0, lat1 = t[33922][3], t[33922][4]; dx, dy = t[33550][0], t[33550][1]
    return lon0, lon0 + dx * im.size[0], lat1 - dy * im.size[1], lat1


def resample(arr, src, dst, shape):
    """Bilinear sample arr (rows north->south) with extent src onto a grid of pixel centres covering dst."""
    H, W = shape; slon0, slon1, slat0, slat1 = src; lon0, lon1, lat0, lat1 = dst
    r, c = arr.shape[:2]
    lon = lon0 + (np.arange(W) + 0.5) / W * (lon1 - lon0); lat = lat1 - (np.arange(H) + 0.5) / H * (lat1 - lat0)
    fc = np.clip((lon - slon0) / (slon1 - slon0) * c - 0.5, 0, c - 1.001); fr = np.clip((slat1 - lat) / (slat1 - slat0) * r - 0.5, 0, r - 1.001)
    c0 = fc.astype(int); r0 = fr.astype(int); tc = (fc - c0)[None, :]; tr = (fr - r0)[:, None]
    if arr.ndim == 3: tc, tr = tc[..., None], tr[..., None]
    a = arr[r0][:, c0]; b = arr[r0][:, c0 + 1]; d = arr[r0 + 1][:, c0]; e = arr[r0 + 1][:, c0 + 1]
    return a * (1 - tc) * (1 - tr) + b * tc * (1 - tr) + d * (1 - tc) * tr + e * tc * tr


def dem(name, dst, shape):
    im = Image.open(f"{RAW}/{name}")
    return resample(np.array(im, dtype=np.float32), tif_bounds(im), dst, shape).astype(np.float32)


def image(name, src, dst, n):
    """Crop/stretch an RGB image with true extent src to exactly dst, n x n pixels."""
    im = Image.open(f"{RAW}/{name}").convert("RGB"); w, h = im.size
    l0, l1, b0, b1 = src; lon0, lon1, lat0, lat1 = dst
    box = ((lon0 - l0) / (l1 - l0) * w, (b1 - lat1) / (b1 - b0) * h, (lon1 - l0) / (l1 - l0) * w, (b1 - lat0) / (b1 - b0) * h)
    return im.transform((n, n), Image.EXTENT, box, Image.BICUBIC)


naip_inner = lambda n=4096: image("naip4000.jpg", NAIP_INNER, INNER, n)
naip_outer = lambda n=2048: image("naip_outer.jpg", NAIP_OUTER, OUTER, n)
