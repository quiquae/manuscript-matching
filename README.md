# Manuscript Matching

Four browser games that teach you to read a medieval manuscript by eye, built on the Bodleian
Libraries' open TEI catalogue ([bodleian/medieval-mss](https://github.com/bodleian/medieval-mss))
and on lines from the English plea rolls.

- **Arrange** — drag a handful of manuscripts into date order, oldest first. The **Daily** round
  deals everyone the same set, seeded from the date, and gives you a spoiler-free grid to paste.
  **Endless** lets you choose the slice (ancient papyri, medieval codices, illuminated, made in
  England) and the difficulty.
- **Look Closer** — a page under a near-black veil, opened at 9× on its busiest detail. Pan, zoom,
  spend five looks, then commit to a reading: when, where, on what, in which language — and name
  the hand, graded against the cataloguer's own description of it.
- **Court hand** — one line from the plea rolls of the king's courts, 1235 to 1423. Fill in one
  word, three, or the whole line; typing the letters on the membrane ("attorn", "poit") scores half
  and the answer shows the expansion. Or date the hand to the year. 733 lines from 40 rolls.
- **The Shelf** — everything you have met, by century and region, with the gaps named.
- **Search** — the whole corpus in the browser: 2,201 manuscripts by shelfmark, date, origin,
  support or language, each with its own page. No server and no index; the 110 KB play index is
  already in memory, so a query is a filter over an array.

Every round ends with a link back to the Bodleian's own catalogue record. That is the point:
the game is a front door to 2,201 manuscripts, not a destination.

## Court hand

The lines and their transcriptions are Glyph Machina's training set
([mzzhang2014/glyph_machina](https://huggingface.co/datasets/mzzhang2014/glyph_machina),
CC BY-SA 4.0): 4,030 lines from 193 membranes. `scripts/make_court.py` keeps up to four lines of
six or more words from each membrane whose roll it can name, turns each image from the
dataset's negative back to dark ink on light, and writes `site/court/*.webp` (128 px tall, about
20 KB each, 14 MB in all) and `site/data/court.json`. It needs pyarrow and Pillow, so it is run by hand:

```bash
python3 scripts/make_court.py data/cache/glyph_machina   # the dataset's data/*.parquet
```

Each roll's year and term come from AALT's own catalogue pages, one row per roll in
`build/court_rolls.tsv`. Each line links to its roll at AALT, or to the exact photograph when
AALT holds the image number the dataset's file name gives (36 lines; most such numbers are not
in AALT's folders, so those lines cite the roll only).

## The manuscript pages

`scripts/make_pages.py` writes one page per manuscript, plus `browse.html` and the sitemap.
Each page shows the catalogue's own words — contents, hand, layout, decoration, provenance,
acquisition — with the image, the shelfmark, links to the Bodleian record and Digital Bodleian,
and a note saying what came from where. Roles are MARC relator codes expanded against
id.loc.gov, and only cited as such when a code was actually found there. Language names are the
Bodleian's own `<textLang>` wording rather than any external list, because `xno` is
"Anglo-Norman" in the record the page is about and id.loc.gov does not hold the code at all.

The one claim on a page that is not the Bodleian's is labelled as ours: the integer date range
the game sorts by, which drops any *ante*, *post* or *circa* the cataloguer wrote. Each page says
so, and says to cite the catalogue.

`site/ms/` is gitignored — 2,201 files and 24 MB of derived HTML, written by CI before it
deploys. `site/browse.html` and `site/sitemap.xml` are committed, and a test fails if they go
stale.

## How it works

A Python build step turns 11,123 TEI records into JSON. A dependency-free static site consumes
it. There is no server, no database and no runtime cost.

The records are split by when the browser needs them. `puzzles.json` (88 KB gzipped) holds what
it takes to deal, filter, draw and score — so Arrange, which is the page people arrive on, is
playable after 103 KB. `details.json` (596 KB) holds the catalogue prose the reveal shows, and is
fetched once a round is dealt, while the player is still arranging. Before the split a single
file put all 708 KB in front of every first load, and 43% of that was one field: `decoration`,
whose entries run to paragraphs and which the game reads as a yes/no.

Each manuscript's page image is fetched once, and cropping it is a local canvas operation. That
is not an optimisation: Bodleian's image server timed out on roughly one request in five during
testing, so any code path that blocks the player on the network is a defect. The one exception
is Look Closer's zoom, which asks IIIF for a sharp crop of the region in view — debounced, and
optional: if it never arrives, the game carries on with the upscaled page.

## Build

```bash
python -m pytest tests/ -q                  # build-step tests
(cd site && node --test test/*.test.js)     # game logic tests

python scripts/warm_manifests.py    # once: ~7 min, caches 2,201 IIIF manifests
python -m build                     # writes site/data/*.json
python3 scripts/make_pages.py       # writes site/ms/, browse.html, sitemap.xml
```

Then serve the site and open http://localhost:8020/:

```bash
python3 scripts/serve.py 8020 site
```

Use this rather than `python -m http.server`, which sends no `Cache-Control` header — browsers
then keep stale ES modules and an edit appears not to have happened.

## Layout

    build/        the extraction pipeline (stdlib only)
    tests/        pytest
    scripts/      manifest warm-up, the link-preview card, and the no-cache dev server
    site/         the static site; this directory is what gets deployed
    site/data/    committed build output; puzzles.json is the play index, details.json the prose
    site/ms/      one page per manuscript; gitignored, written by make_pages.py
    site/court/   Court hand's line images, written by make_court.py
    site/og.png   the link-preview card; `python3 scripts/make_og.py` after a palette change
    data/cache/   downloaded corpus and manifest cache (gitignored)
    docs/specs/   the design
    docs/superpowers/plans/   the implementation plan

## Deploying

CI runs both test suites on every push. Deploying to GitHub Pages is manual — Actions →
*Test, and deploy on request* → Run workflow. It stays manual on purpose: publishing is a
deliberate act, not a side effect of saving work.

The published address is `https://quiquae.github.io/manuscript-matching/`, which is written into
every canonical URL, the sitemap, `robots.txt`, the JSON-LD block and `404.html`. Changing it
means changing it in all of them, and `site/test/seo.test.js` fails until they agree.

The repository is public, because GitHub Pages is unavailable on private repositories outside
Enterprise Cloud.

## Attribution and licensing

Manuscript images are served from Digital Bodleian under
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) and are credited in place.

Court hand's transcriptions are Glyph Machina's (Elise Wang, Charlotte Whatley, Michael Zhang,
Seth Strickland), under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/);
`site/data/court.json` is shared under the same licence. The line images are cut from AALT's
photographs of rolls at The National Archives, which are Crown copyright and may be used "only
for purposes of research, private study or education" (AALT's home page). The game is free and
educational, and carries the credit line AALT asks for.


