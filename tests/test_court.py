"""Court hand: the committed lines, their images, and how each roll is named."""
import json
from pathlib import Path

from build.court import TNA, load_rolls, parse_membrane, spread

SITE = Path("site")
LINES = json.loads((SITE / "data" / "court.json").read_text())


def test_membranes_are_named_as_the_rolls_cite_them():
    assert parse_membrane("CP40-236m280") == {
        "series": "CP40", "piece": 236, "cite": "m. 280", "image": None}
    assert parse_membrane("JUST1-633m60d")["cite"] == "m. 60d"
    assert parse_membrane("CP40-236m131D")["cite"] == "m. 131d"
    assert parse_membrane("CP40-236m21Da")["cite"] == "m. 21d"
    assert parse_membrane("CP40-236m268b")["cite"] == "m. 268"
    assert parse_membrane("KB27-646m7REXa")["cite"] == "m. 7 rex"


def test_an_image_number_is_kept_but_not_cited_on_its_own():
    got = parse_membrane("KB27.345.aalt.5840.1")
    assert (got["series"], got["piece"], got["image"], got["cite"]) == ("KB27", 345, "5840", "")
    assert parse_membrane("kb27.356.dorses.8702")["image"] == "8702"


def test_a_file_naming_no_roll_is_left_out():
    for name in ("memb1", "norw3", "CP40", ""):
        assert parse_membrane(name) is None


def test_spread_keeps_both_ends_and_never_invents():
    assert spread(list(range(10)), 4) == [0, 3, 6, 9]
    assert spread([1, 2], 4) == [1, 2]
    assert spread([5, 6, 7], 1) == [5]


def test_every_line_has_its_image_and_every_image_its_line():
    ids = [r["id"] for r in LINES]
    assert len(ids) == len(set(ids)), "two lines share an id"
    images = {p.stem for p in (SITE / "court").glob("*.webp")}
    assert set(ids) == images


def test_every_line_is_dated_from_its_own_roll():
    rolls = {(TNA[s], p): v for (s, p), v in load_rolls().items()}
    for r in LINES:
        series, piece = r["roll"].split("/")
        roll = rolls[(series, int(piece))]
        assert (r["year"], r["term"]) == (roll["year"], roll["term"]), r["id"]


def test_each_line_says_where_to_see_it():
    for r in LINES:
        assert r["aalt"].startswith("http://aalt.law.uh.edu/"), r["id"]
        if r["cite"].startswith("AALT image"):
            assert r["aalt"].endswith(f"IMG_{r['cite'].split()[-1]}.htm"), r["id"]
        assert r["text"].strip() and len(r["text"].split()) >= 6, r["id"]
        assert r["h"] == 128 and r["w"] > r["h"], r["id"]
