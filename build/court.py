"""Court hand: naming each line's roll and membrane. Stdlib only, so CI can test it.

The image work is in scripts/make_court.py, which needs pyarrow and Pillow.
"""
import re
from pathlib import Path

ROLLS = Path(__file__).resolve().parent / "court_rolls.tsv"
AALT = "http://aalt.law.uh.edu/"

# The National Archives writes its series with a space.
TNA = {"CP40": "CP 40", "KB27": "KB 27", "JUST1": "JUST 1"}


def load_rolls(path=ROLLS):
    """{(series, piece): {year, term, folder, catalogue}} from AALT's catalogue pages."""
    rolls = {}
    for line in Path(path).read_text().splitlines()[1:]:
        series, piece, year, term, folder, page = line.split("\t")
        rolls[(series, int(piece))] = {"year": int(year), "term": term,
                                       "folder": folder, "catalogue": AALT + page}
    return rolls


def parse_membrane(name):
    """Roll and membrane from a dataset file name, or None if it names no roll.

    Two schemes are in use. `CP40-236m280`, `JUST1-633m60d`, `KB27-646m7REXa`
    carry the membrane; a trailing a/b/c only splits one photograph into parts.
    `KB27.345.aalt.5840.1` carries an image number instead, which is cited only
    once AALT is seen to hold it: CP 40/355's folders skip from 3695 to 4179,
    and its dataset file names image 4070.
    """
    m = re.match(r"^(CP40|KB27|JUST1)-(\d+)m(\d+)(.*)$", name)
    if m:
        series, piece, num, rest = m.groups()
        if rest[:1] in ("d", "D"):
            cite = f"m. {num}d"
        elif rest.startswith("REX"):
            cite = f"m. {num} rex"
        else:
            cite = f"m. {num}"
        return {"series": series, "piece": int(piece), "cite": cite, "image": None}
    m = re.match(r"^(CP40|KB27)\.(\d+)\.(?:aalt|dorses)\.(\d+)", name, re.I)
    if m:
        series, piece, img = m.groups()
        return {"series": series.upper(), "piece": int(piece), "cite": "", "image": img}
    return None


def spread(items, k):
    """k items evenly spaced through a list, first and last included."""
    if len(items) <= k:
        return list(items)
    if k == 1:
        return [items[0]]
    return [items[round(i * (len(items) - 1) / (k - 1))] for i in range(k)]
