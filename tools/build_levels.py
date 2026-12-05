"""Build OSM building-level data for buildings present in data/world.json."""
import glob
import json
import xml.etree.ElementTree as ET
from pathlib import Path


world = json.loads(Path("data/world.json").read_text())
building_ids = {str(int(building["id"])) for building in world["buildings"]}
levels = {}

for filename in sorted(glob.glob("data_raw/osm_*.xml")):
    for element in ET.parse(filename).getroot():
        if element.tag not in ("way", "relation"):
            continue
        tags = {tag.get("k"): tag.get("v") for tag in element.findall("tag")}
        if "building" not in tags or element.tag == "relation" and tags.get("type") not in ("multipolygon", "building"):
            continue
        value = tags.get("building:levels")
        if value is None:
            continue
        try:
            count = int(float(value))
        except (TypeError, ValueError, OverflowError):
            continue
        osm_id = element.get("id")
        if 1 <= count <= 40 and osm_id in building_ids:
            levels[osm_id] = count

Path("data/levels.json").write_text(json.dumps(levels, indent=2, sort_keys=True) + "\n")
print(f"world buildings with numeric building:levels: {len(levels)}")
