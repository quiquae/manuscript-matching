/**
 * Court hand: reading and dating single lines from the plea rolls.
 *
 * The transcriptions write abbreviations out in full, so a reader who types
 * the letters on the membrane ("attorn", "poit") has read it and not expanded it.
 * That earns half, and the reveal shows the expansion: it is the step a
 * beginner most needs to see.
 */
import { seededRandom } from "./deck.js";
import { fold } from "./find.js";

/** A word reduced to what reading it correctly means: case, punctuation and
 *  the u/v and i/j spellings do not count against the reader. */
export function norm(word) {
  return fold(word).replace(/\s+/g, "").replace(/v/g, "u").replace(/j/g, "i");
}

export const tokens = (text) => String(text ?? "").split(/\s+/).filter(Boolean);

/**
 * The transcribed word split into the letters the reader typed, in order, and
 * the ones they left out: what the abbreviation stood for. null when the
 * typed letters are not all there in that order.
 */
export function readLetters(typed, truth) {
  const t = norm(typed);
  const parts = [];
  let k = 0;
  for (const ch of String(truth ?? "")) {
    const c = norm(ch);
    const read = !c || (k < t.length && c === t[k]);
    if (c && read) k++;
    const last = parts.at(-1);
    if (last && last.read === read) last.text += ch;
    else parts.push({ text: ch, read });
  }
  return k === t.length ? parts : null;
}

/**
 * right: as transcribed. short: the letters written on the membrane without
 * the expansion, as in "attorn" for attornatum or "poit" for ponit: the same
 * first letter, the rest in order, and at least a third of the word. wrong,
 * or blank.
 */
export function gradeWord(typed, truth) {
  const t = norm(typed);
  const g = norm(truth);
  if (!t) return "blank";
  if (t === g) return "right";
  if (t.length >= 2 && t[0] === g[0] && t.length * 3 >= g.length && readLetters(t, g)) {
    return "short";
  }
  return "wrong";
}

export const POINTS = { right: 2, short: 1, wrong: 0, blank: 0 };

/** Points for one gap. A first-letter hint halves it. */
export const gapPoints = (grade, hinted) => POINTS[grade] / (hinted ? 2 : 1);

/** Which words to hide: n of those with two or more letters, in line order.
 *  A pilcrow or a lone mark is no test of reading. */
export function pickGaps(words, n, rng) {
  const open = words.map((w, i) => i).filter((i) => norm(words[i]).length >= 2);
  for (let i = open.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [open[i], open[j]] = [open[j], open[i]];
  }
  return open.slice(0, Math.max(0, n)).sort((a, b) => a - b);
}

/**
 * Match a typed line against the transcription, word by word.
 *
 * A weighted longest common subsequence: an exact word scores 2, its opening
 * letters 1, so a skipped or added word costs only itself and not every word
 * after it. Returns, for each transcribed word, what the reader typed there
 * (or "") and its grade. A lone mark ("¶", "--") is no word to read: it is
 * returned with grade null.
 */
export function alignLine(typedText, truthText) {
  const a = tokens(typedText);
  const all = tokens(truthText);
  const at = all.map((w, k) => k).filter((k) => norm(all[k]));
  const b = at.map((k) => all[k]);
  const score = (i, j) => POINTS[gradeWord(a[i], b[j])];
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const s = score(i, j);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], s ? s + best[i + 1][j + 1] : 0);
    }
  }
  const out = b.map((word) => ({ word, typed: "", grade: "blank" }));
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const s = score(i, j);
    if (s && best[i][j] === s + best[i + 1][j + 1]) {
      out[j] = { word: b[j], typed: a[i], grade: gradeWord(a[i], b[j]) };
      i++; j++;
    } else if (best[i + 1][j] >= best[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  const full = all.map((word) => ({ word, typed: "", grade: null }));
  at.forEach((k, n) => { full[k] = out[n]; });
  return full;
}

/** Points for a dated line: 100 when exact, about a third at 30 years out. */
export const datePoints = (guess, year) =>
  Math.round(100 * Math.exp(-Math.abs(guess - year) / 30));

/** The slider's ends: the data's first and last decades, one decade wider. */
export function yearRange(lines) {
  const years = lines.map((l) => l.year);
  return {
    min: Math.floor(Math.min(...years) / 10) * 10 - 10,
    max: Math.ceil(Math.max(...years) / 10) * 10 + 10,
  };
}

/**
 * Deal lines spread across the period, never the same roll twice running.
 *
 * 432 of the 733 lines are from the 1250s and 1320s, so drawing uniformly
 * would mostly teach two decades. Instead: a decade at random, a roll in it
 * other than the last one dealt, then a line on that roll not yet seen.
 *
 * Each roll refills on its own once its lines are spent. A shared pool did
 * not: the small decades ran out first and every cycle ended on 8 to 68
 * lines of JUST 1/734 in a row, each giving away the last answer.
 */
export function createDealer(lines, seed) {
  const rng = seededRandom(seed);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const decades = new Map();
  for (const l of lines) {
    const d = Math.floor(l.year / 10);
    if (!decades.has(d)) decades.set(d, new Map());
    const rolls = decades.get(d);
    if (!rolls.has(l.roll)) rolls.set(l.roll, []);
    rolls.get(l.roll).push(l);
  }
  const seen = new Set();
  let lastRoll = null;
  const others = (rolls) => [...rolls.keys()].filter((r) => r !== lastRoll);
  return function next() {
    if (!lines.length) return null;
    const open = [...decades.keys()].filter((d) => others(decades.get(d)).length);
    const rolls = decades.get(pick(open.length ? open : [...decades.keys()]));
    const roll = pick(others(rolls).length ? others(rolls) : [...rolls.keys()]);
    const pool = rolls.get(roll);
    let unseen = pool.filter((l) => !seen.has(l.id));
    if (!unseen.length) {
      pool.forEach((l) => seen.delete(l.id));
      unseen = pool;
    }
    const line = pick(unseen);
    seen.add(line.id);
    lastRoll = roll;
    return line;
  };
}

/**
 * Where to break a long line image into rows that fit the screen.
 *
 * `ink` is the darkness of each pixel column. Each break falls at the
 * lightest column in the last 40% of the room available. Over all 733 lines
 * that puts 100% of desktop breaks and 90% at phone width with large rows in
 * a space; the last quarter managed 99% and 78%. Returns [start, end) pairs.
 */
export function wrapRows(ink, maxWidth) {
  const width = ink.length;
  const room = Math.max(1, Math.floor(maxWidth));
  const rows = [];
  let start = 0;
  while (width - start > room) {
    let cut = start + room;
    let lightest = Infinity;
    // From at least one column in, so every row moves forward.
    for (let x = start + Math.max(1, Math.floor(room * 0.6)); x < start + room; x++) {
      let sum = 0;
      for (let k = -3; k <= 3; k++) sum += ink[Math.min(width - 1, Math.max(0, x + k))];
      if (sum < lightest) { lightest = sum; cut = x; }
    }
    rows.push([start, cut]);
    start = cut;
  }
  rows.push([start, width]);
  return rows;
}

/** Column darkness from canvas pixels (grey, so the red channel serves). */
export function columnInk({ data, width, height }) {
  const ink = new Float32Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) ink[x] += 255 - data[(y * width + x) * 4];
  }
  return ink;
}
