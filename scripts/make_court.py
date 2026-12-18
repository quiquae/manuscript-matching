"""Write the Court hand game's lines: site/court/*.webp and site/data/court.json.

    python3 scripts/make_court.py data/cache/glyph_machina

The argument is a download of Glyph Machina's training set
(huggingface.co/datasets/mzzhang2014/glyph_machina, CC BY-SA 4.0): its three
parquet files under data/. Needs pyarrow and Pillow, unlike the rest of the
build, so it is run by hand and its output committed.

Every line comes from a plea roll at The National Archives, photographed by
AALT. The dates are AALT's own, one row per roll in build/court_rolls.tsv.
"""
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

import pyarrow.parquet as pq
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from build.court import AALT, TNA, load_rolls, parse_membrane, spread  # noqa: E402

OUT_IMG = ROOT / "site" / "court"
OUT_JSON = ROOT / "site" / "data" / "court.json"
UA = {"User-Agent": "manuscript-matching-build/1.0"}

PER_MEMBRANE = 4     # lines kept from each membrane
MIN_WORDS = 6        # shorter lines are fragments: a heading, a marginal name
QUALITY = 50         # WebP; at 128 px no different from 65 by eye, 20% smaller


def get(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
            return r.read().decode("latin-1")
    except Exception:                                  # noqa: BLE001
        return None


def roll_folder(folder):
    """The roll's AALT folder URL that answers. The catalogue writes some with
    an `AALT1/` prefix the server no longer serves."""
    for cand in (folder, re.sub(r"^AALT\d/", "", folder)):
        url = f"{AALT}{cand}/"
        page = get(url)
        if page and "index.htm" in page:
            return url, page
    return None, None


def image_pages(folder_url, folder_page):
    """{image number: page URL} across a roll's sub-folders."""
    found = {}
    for sub in re.findall(r'href="([^"]+/index\.htm)"', folder_page or ""):
        base = folder_url + sub.rsplit("/", 1)[0] + "/"
        for img in re.findall(r'href="IMG_(\d+)\.htm"', get(base + "index.htm") or ""):
            found[img] = f"{base}IMG_{img}.htm"
    return found


def trim_edges(im, dark=64, solid=0.85):
    """Cut near-solid black columns off either end: the photograph's
    background beyond the membrane, left in by the crop. No pen stroke fills
    85% of a column's height."""
    w, h = im.size
    px = im.load()
    is_bar = lambda x: sum(px[x, y] < dark for y in range(h)) >= solid * h  # noqa: E731
    left, right = 0, w
    while left < right - 1 and is_bar(left):
        left += 1
    while right > left + 1 and is_bar(right - 1):
        right -= 1
    return im if (left, right) == (0, w) else im.crop((left, 0, right, h))


def main(src):
    rolls = load_rolls()
    by_membrane = {}
    for f in sorted(Path(src, "data").glob("*.parquet")):
        for batch in pq.ParquetFile(f).iter_batches(batch_size=200):
            for r in batch.to_pylist():
                name = r["xml_filename"].split("/")[-1].removesuffix(".xml")
                n = int(re.search(r"line_(\d+)_", r["file_name"]).group(1))
                by_membrane.setdefault(name, []).append((n, r["text"], r["image"]["bytes"]))

    links = {}
    out, skipped = [], {"no roll": 0, "short": 0}
    OUT_IMG.mkdir(parents=True, exist_ok=True)
    for name in sorted(by_membrane):
        where = parse_membrane(name)
        key = (where["series"], where["piece"]) if where else None
        if key not in rolls:
            skipped["no roll"] += len(by_membrane[name])
            continue
        roll = rolls[key]
        if key not in links:
            url, page = roll_folder(roll["folder"])
            links[key] = (url, image_pages(url, page) if url else {})
        folder_url, images = links[key]
        page = images.get(where["image"])

        lines = sorted(by_membrane[name])
        usable = [x for x in lines if len(x[1].split()) >= MIN_WORDS]
        skipped["short"] += len(lines) - len(usable)
        for n, text, raw in spread(usable, PER_MEMBRANE):
            ident = re.sub(r"[^a-z0-9]+", "-", f"{name}-l{n}".lower()).strip("-")
            im = Image.open(io.BytesIO(raw)).convert("L")
            # The dataset stores every line as a negative, light ink on black,
            # because that is what the model reads. Turned back for people.
            im = trim_edges(ImageOps.autocontrast(ImageOps.invert(im), cutoff=0.5))
            im.save(OUT_IMG / f"{ident}.webp", "WEBP", quality=QUALITY, method=6)
            out.append({
                "id": ident,
                "text": " ".join(text.split()),
                "roll": f"{TNA[where['series']]}/{where['piece']}",
                "cite": f"AALT image {where['image']}" if page else where["cite"],
                "source": name,
                "year": roll["year"],
                "term": roll["term"],
                "aalt": page or folder_url or roll["catalogue"],
                "w": im.size[0], "h": im.size[1],
            })

    OUT_JSON.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    stale = {p.stem for p in OUT_IMG.glob("*.webp")} - {r["id"] for r in out}
    print(f"{len(out)} lines from {len({r['roll'] for r in out})} rolls; skipped {skipped}")
    print(f"links: {sum('IMG_' in r['aalt'] for r in out)} to an image page, "
          f"{sum(r['aalt'].endswith('/') for r in out)} to a roll folder, "
          f"{sum(r['aalt'].endswith('.html') for r in out)} to a catalogue page")
    if stale:
        print(f"{len(stale)} images no longer listed; move them aside: {sorted(stale)[:5]}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ROOT / "data" / "cache" / "glyph_machina")
