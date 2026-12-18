import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  alignLine, columnInk, createDealer, datePoints, gapPoints, gradeWord, norm,
  pickGaps, readLetters, tokens, wrapRows, yearRange,
} from "../courthand.js";
import { seededRandom } from "../deck.js";

const lines = JSON.parse(readFileSync(new URL("../data/court.json", import.meta.url), "utf8"));

test("u/v, i/j, case and punctuation do not count against a reading", () => {
  assert.equal(gradeWord("Willelmus", "Willelmus"), "right");
  assert.equal(gradeWord("iohannes", "Johannes"), "right");
  assert.equal(gradeWord("uersus", "versus"), "right");
  assert.equal(gradeWord("etc", "etc."), "right");
  assert.equal(gradeWord("henricus", "¶Henricus"), "right");
  assert.equal(norm("¶"), "");
});

test("the letters on the membrane score as read but not expanded", () => {
  assert.equal(gradeWord("attorn", "attornatum"), "short");
  assert.equal(gradeWord("poit", "ponit"), "short", "a letter left out of the middle");
  assert.equal(gradeWord("Willmum", "Willelmum"), "short");
  assert.equal(gradeWord("oit", "ponit"), "wrong", "the first letter must be there");
  assert.equal(gradeWord("am", "attornatum"), "wrong", "two letters of ten is a guess");
  assert.equal(gradeWord("tipo", "ponit"), "wrong", "letters out of order");
  assert.equal(gradeWord("a", "attornatum"), "wrong", "one letter is a guess, not a reading");
  assert.equal(gradeWord("attornatus", "attornatum"), "wrong");
  assert.equal(gradeWord("", "attornatum"), "blank");
  assert.equal(gradeWord("   ", "attornatum"), "blank");
});

test("the reveal splits a word into the letters read and the expansion", () => {
  assert.deepEqual(readLetters("poit", "ponit"),
                   [{ text: "po", read: true }, { text: "n", read: false }, { text: "it", read: true }]);
  assert.deepEqual(readLetters("attorn", "attornatum"),
                   [{ text: "attorn", read: true }, { text: "atum", read: false }]);
  assert.deepEqual(readLetters("Henricus", "¶Henricus"), [{ text: "¶Henricus", read: true }]);
  assert.equal(readLetters("zz", "ponit"), null);
});

test("a hint halves a gap's points", () => {
  assert.equal(gapPoints("right", false), 2);
  assert.equal(gapPoints("right", true), 1);
  assert.equal(gapPoints("short", false), 1);
  assert.equal(gapPoints("wrong", true), 0);
});

test("gaps are real words, in line order, and never more than asked", () => {
  const words = tokens("¶ Willelmus de Childegate appellat per breve domini regis");
  for (let s = 0; s < 50; s++) {
    const gaps = pickGaps(words, 3, seededRandom(`g${s}`));
    assert.equal(gaps.length, 3);
    assert.deepEqual(gaps, [...gaps].sort((a, b) => a - b));
    assert.ok(!gaps.includes(0), "the pilcrow is not a word to read");
    assert.equal(new Set(gaps).size, 3);
  }
  assert.equal(pickGaps(tokens("¶ et"), 3, seededRandom("x")).length, 1);
});

test("a whole-line reading is matched word by word, not position by position", () => {
  const truth = "Et predictus Johannes venit per attornatum suum";
  // One word missed near the start must not mark every later word wrong.
  const out = alignLine("Et Johannes venit per attorn suum", truth);
  assert.deepEqual(out.map((w) => w.grade),
                   ["right", "blank", "right", "right", "right", "short", "right"]);
  assert.equal(out[5].typed, "attorn");
  // An extra word typed costs nothing but itself.
  const extra = alignLine("Et predictus dominus Johannes venit per attornatum suum", truth);
  assert.ok(extra.every((w) => w.grade === "right"));
  assert.ok(alignLine("", truth).every((w) => w.grade === "blank"));
});

test("a lone pilcrow is not a word, so a perfect reading is perfect", () => {
  const out = alignLine("Willelmus de Childegate appellat",
                        "¶ Willelmus de Childegate -- appellat");
  assert.deepEqual(out.map((w) => w.grade), [null, "right", "right", "right", null, "right"]);
  assert.deepEqual(out.map((w) => w.word), ["¶", "Willelmus", "de", "Childegate", "--", "appellat"]);
});

test("dating points fall with distance and never go negative", () => {
  assert.equal(datePoints(1320, 1320), 100);
  assert.ok(datePoints(1330, 1320) > datePoints(1350, 1320));
  assert.equal(datePoints(1290, 1320), datePoints(1350, 1320), "early and late cost the same");
  assert.ok(datePoints(1000, 1320) >= 0);
});

test("the slider spans every dated line", () => {
  const { min, max } = yearRange(lines);
  assert.ok(lines.every((l) => l.year > min && l.year < max));
  assert.equal(min % 10, 0);
  assert.equal(max % 10, 0);
});

test("a roll's lines do not repeat until all of that roll's have been dealt", () => {
  const deal = createDealer(lines, "seed");
  const size = new Map();
  for (const l of lines) size.set(l.roll, (size.get(l.roll) ?? 0) + 1);
  const dealt = new Map();
  for (let i = 0; i < 3000; i++) {
    const l = deal();
    const got = dealt.get(l.roll) ?? [];
    const sinceRefill = got.slice(got.length - (got.length % size.get(l.roll)));
    assert.ok(!sinceRefill.includes(l.id), `${l.id} again before ${l.roll} was spent`);
    got.push(l.id);
    dealt.set(l.roll, got);
  }
  assert.equal(dealt.size, size.size, "every roll is dealt");
});

test("the dealer spreads lines across decades rather than following the data's clumps", () => {
  const decade = (l) => Math.floor(l.year / 10);
  const decades = new Set(lines.map(decade));
  const deal = createDealer(lines, "spread");
  const counts = new Map();
  const n = decades.size * 6;
  for (let i = 0; i < n; i++) {
    const d = decade(deal());
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  // Drawn uniformly, the 1320s alone would be about 32% of lines.
  const biggest = Math.max(...counts.values()) / n;
  const share1320s = lines.filter((l) => decade(l) === 132).length / lines.length;
  assert.ok(share1320s > 0.25, `the data's clump is ${share1320s}`);
  assert.ok(biggest < share1320s, `one decade took ${biggest} of the deals`);
  assert.ok(counts.size >= decades.size - 1, `only ${counts.size} of ${decades.size} decades dealt`);
});

test("two lines running never come from the same roll, across several full cycles", () => {
  const deal = createDealer(lines, "runs");
  let last = deal();
  for (let i = 0; i < lines.length * 5; i++) {
    const line = deal();
    assert.notEqual(line.roll, last.roll, `two from ${line.roll} running`);
    last = line;
  }
});

test("rows break at the lightest column near the end of each row", () => {
  const ink = new Float32Array(1000).fill(100);
  ink.fill(0, 380, 390);                 // a word space
  ink.fill(0, 760, 770);
  const rows = wrapRows(ink, 400);
  assert.equal(rows.length, 3);
  assert.ok(rows[0][1] >= 380 && rows[0][1] < 390, `first break at ${rows[0][1]}`);
  assert.ok(rows[1][1] >= 760 && rows[1][1] < 770, `second break at ${rows[1][1]}`);
  assert.equal(rows.at(-1)[1], 1000);
  rows.forEach(([a, b], i) => {
    assert.ok(b - a <= 400);
    if (i) assert.equal(a, rows[i - 1][1], "rows join with nothing lost");
  });
});

test("a line narrower than the room is one row, and a tiny room still ends", () => {
  assert.deepEqual(wrapRows(new Float32Array(300), 400), [[0, 300]]);
  const rows = wrapRows(new Float32Array(50).fill(1), 0.2);
  assert.equal(rows.at(-1)[1], 50);
});

test("column ink is darkness summed down each column", () => {
  const width = 2;
  const height = 2;
  const data = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255,
                                      0, 0, 0, 255, 255, 255, 255, 255]);
  assert.deepEqual([...columnInk({ data, width, height })], [510, 0]);
});
