/**
 * Court hand — the page. Rules are in courthand.js.
 *
 * A line image is 128 px tall and about 3,600 wide, so it is cut into rows at
 * the gaps between words and stacked; scrolling sideways through one line of
 * a hand you are learning to read loses your place.
 */
import {
  POINTS, alignLine, columnInk, createDealer, datePoints, gapPoints, gradeWord,
  pickGaps, readLetters, tokens, wrapRows, yearRange,
} from "./courthand.js";
import { seededRandom } from "./deck.js";

const $ = (id) => document.getElementById(id);
const ROW_HEIGHT = { normal: 80, large: 120 };    // CSS px per row of writing
const COURT = { "CP 40": "Common Pleas", "KB 27": "King's Bench",
                "JUST 1": "justices in eyre and of assize" };
const PREFS = "court-prefs";

const saved = (() => {
  try { return JSON.parse(window.localStorage.getItem(PREFS)) ?? {}; } catch { return {}; }
})();

const state = {
  lines: [], deal: null, line: null, image: null, ink: null,
  mode: saved.mode === "date" ? "date" : "read",
  gaps: ["1", "3", "all"].includes(saved.gaps) ? saved.gaps : "1",
  large: Boolean(saved.large),
  gapAt: [], hinted: false, answered: false,
  score: 0, count: 0, range: { min: 1220, max: 1440 },
};

/** Blocked storage or a full quota loses the preference, never the click. */
function remember() {
  try {
    window.localStorage.setItem(
      PREFS, JSON.stringify({ mode: state.mode, gaps: state.gaps, large: state.large }));
  } catch { /* the choice still applies to this visit */ }
}

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

/* ----------------------------------------------------------- the line image */

function drawLine() {
  const box = $("line");
  if (!state.image || !state.ink) return;
  const rowH = state.large ? ROW_HEIGHT.large : ROW_HEIGHT.normal;
  const scale = rowH / state.image.height;
  // clientWidth includes the padding; a row drawn into it would be squeezed.
  const style = window.getComputedStyle?.(box);
  const pad = style ? parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) : 0;
  const width = (box.clientWidth || 640) - (pad || 0);
  const rows = wrapRows(state.ink, width / scale);
  const dpr = window.devicePixelRatio || 1;
  box.replaceChildren(...rows.map(([from, to]) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round((to - from) * scale * dpr);
    canvas.height = Math.round(rowH * dpr);
    canvas.style.width = `${(to - from) * scale}px`;
    canvas.style.height = `${rowH}px`;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(state.image, from, 0, to - from, state.image.height,
                  0, 0, canvas.width, canvas.height);
    return canvas;
  }));
}

function loadLine(line) {
  state.image = null;
  state.ink = null;
  $("line").replaceChildren();
  $("line-note").textContent = "Loading the line…";
  const img = new Image();
  img.onload = () => {
    if (state.line !== line) return;
    const probe = document.createElement("canvas");
    probe.width = img.width;
    probe.height = img.height;
    const ctx = probe.getContext("2d");
    ctx.drawImage(img, 0, 0);
    state.image = img;
    state.ink = columnInk(ctx.getImageData(0, 0, img.width, img.height));
    $("line-note").textContent = "";
    drawLine();
  };
  img.onerror = () => {
    if (state.line !== line) return;
    $("line-note").textContent = "This line did not load. Try another.";
  };
  img.src = `court/${line.id}.webp`;
}

/* ----------------------------------------------------------------- reading */

function setUpReading() {
  const words = tokens(state.line.text);
  const whole = state.gaps === "all";
  $("whole-field").hidden = !whole;
  $("gapped").hidden = whole;
  $("hint").hidden = whole;
  $("hint").disabled = false;
  $("whole").value = "";
  $("whole").readOnly = false;
  state.hinted = false;
  if (whole) {
    state.gapAt = [];
    return;
  }
  const rng = seededRandom(`${state.line.id}:${state.count}`);
  state.gapAt = pickGaps(words, Number(state.gaps), rng);
  const gaps = new Set(state.gapAt);
  const parts = [];
  words.forEach((word, i) => {
    if (i) parts.push(" ");
    if (!gaps.has(i)) { parts.push(word); return; }
    const input = el("input", {
      type: "text", className: "gap", size: Math.max(3, word.length),
      spellcheck: false, autocomplete: "off", autocapitalize: "off",
    });
    input.setAttribute("aria-label", `Word ${i + 1} of ${words.length}`);
    parts.push(input);
  });
  $("gapped").replaceChildren(...parts);
}

const gapInputs = () => [...$("gapped").querySelectorAll("input.gap")];

function showHints() {
  const words = tokens(state.line.text);
  // The first letter, not a pilcrow or a dot in front of it.
  gapInputs().forEach((input, k) => {
    input.placeholder = `${words[state.gapAt[k]].match(/[\p{L}\p{N}]/u)?.[0] ?? ""}…`;
  });
  state.hinted = true;
  $("hint").disabled = true;
}

function checkReading() {
  const words = tokens(state.line.text);
  let graded;
  let shown;
  if (state.gaps === "all") {
    shown = alignLine($("whole").value, state.line.text);
    graded = shown.filter((g) => g.grade);
    $("whole").readOnly = true;
  } else {
    graded = gapInputs().map((input, k) => {
      const word = words[state.gapAt[k]];
      const grade = gradeWord(input.value, word);
      input.readOnly = true;
      input.classList.add(`g-${grade}`);
      return { word, typed: input.value, grade };
    });
  }
  const earned = graded.reduce((n, g) => n + gapPoints(g.grade, state.hinted), 0);
  const gained = graded.length ? Math.round((100 * earned) / (POINTS.right * graded.length)) : 0;
  const right = graded.filter((g) => g.grade === "right").length;
  const short = graded.filter((g) => g.grade === "short").length;
  const tally = [`${right} of ${graded.length} read as transcribed`];
  if (short) tally.push(`${short} read but not expanded`);
  reveal(gained, tally.join(", ") + ".", markedText(shown ?? graded));
}

/** The transcription, each tested word marked with how it was read. */
function markedText(graded) {
  const byWord = state.gaps === "all"
    ? graded
    : tokens(state.line.text).map((word, i) => {
      const k = state.gapAt.indexOf(i);
      return k < 0 ? { word, grade: null } : graded[k];
    });
  const p = el("p", { className: "court-text" });
  byWord.forEach(({ word, typed, grade }, i) => {
    if (i) p.append(" ");
    if (!grade) { p.append(word); return; }
    const said = String(typed ?? "").trim();
    const letters = grade === "short" && readLetters(said, word);
    if (letters) {
      // The letters read in ink, what the abbreviation stood for in italic.
      p.append(el("span", { className: "w g-short" },
                  ...letters.map(({ text, read }) =>
                    (read ? text : el("em", { className: "expansion" }, text)))));
      return;
    }
    if (grade === "wrong") p.append(el("s", { className: "typed" }, said), " ");
    p.append(el("span", { className: `w g-${grade}` }, word));
  });
  return p;
}

/* ------------------------------------------------------------------ dating */

function checkDate() {
  const guess = Number($("court-year").value);
  const { year } = state.line;
  const off = Math.abs(guess - year);
  const middle = Math.round((state.range.min + state.range.max) / 2);
  const said = off ? `You said ${guess}: ${off} years out.` : `You said ${guess}: exactly.`;
  reveal(datePoints(guess, year),
         `${said} Guessing ${middle} every time would be ${Math.abs(middle - year)} out.`,
         el("p", { className: "court-text" }, state.line.text));
}

/* ------------------------------------------------------------------ reveal */

function reveal(gained, verdict, text) {
  const { line } = state;
  state.answered = true;
  state.score += gained;
  state.count += 1;
  $("score").textContent = state.score;
  $("count").textContent = state.count;
  $("read-form").hidden = true;
  $("date-form").hidden = true;

  const when = [line.term && `${line.term} term`, line.year].filter(Boolean).join(" ");
  const where = [line.roll, line.cite].filter(Boolean).join(", ");
  const next = el("button", { type: "button", id: "next-round", textContent: "Next line" });
  next.onclick = () => nextLine();
  $("reveal").replaceChildren(
    el("p", { className: `verdict ${gained >= 50 ? "right" : "wrong"}` }, `+${gained}`),
    el("h2", {}, `${when}, ${COURT[line.roll.split("/")[0]] ?? line.roll}`),
    el("p", { className: "when" }, verdict),
    text,
    el("p", { className: "links" },
       el("a", { href: line.aalt, target: "_blank", rel: "noopener" },
          `${where}: see the membrane at AALT`)),
    next,
  );
  $("reveal").hidden = false;
  next.focus();
}

/* -------------------------------------------------------------------- flow */

function render() {
  const reading = state.mode === "read";
  $("mode-read").setAttribute("aria-pressed", String(reading));
  $("mode-date").setAttribute("aria-pressed", String(!reading));
  $("read-setup").hidden = !reading;
  for (const n of ["1", "3", "all"]) {
    $(`gaps-${n}`).setAttribute("aria-pressed", String(state.gaps === n));
  }
  $("bigger").setAttribute("aria-pressed", String(state.large));
  $("read-form").hidden = !reading || state.answered;
  $("date-form").hidden = reading || state.answered;
}

function nextLine({ focus = true } = {}) {
  state.line = state.deal();
  state.answered = false;
  $("reveal").hidden = true;
  $("reveal").replaceChildren();
  loadLine(state.line);
  if (state.mode === "read") setUpReading();
  const mid = Math.round((state.range.min + state.range.max) / 10) * 5;
  $("court-year").value = mid;
  $("court-year-out").textContent = mid;
  render();
  // Not on arrival: focusing a field scrolls the page and opens a phone's keyboard.
  if (focus && state.mode === "read") (gapInputs()[0] ?? $("whole")).focus?.();
}

function choose(change) {
  change();
  remember();
  nextLine();
}

$("mode-read").onclick = () => choose(() => { state.mode = "read"; });
$("mode-date").onclick = () => choose(() => { state.mode = "date"; });
for (const n of ["1", "3", "all"]) {
  $(`gaps-${n}`).onclick = () => choose(() => { state.gaps = n; });
}
$("bigger").onclick = () => {
  state.large = !state.large;
  remember();
  render();
  drawLine();
};
$("skip").onclick = () => nextLine();
$("hint").onclick = showHints;
$("read-form").onsubmit = (e) => { e.preventDefault(); if (!state.answered) checkReading(); };
$("date-form").onsubmit = (e) => { e.preventDefault(); if (!state.answered) checkDate(); };
$("court-year").oninput = (e) => { $("court-year-out").textContent = e.target.value; };

// Enter moves to the next gap and checks only from the last one.
$("gapped").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const inputs = gapInputs();
  const at = inputs.indexOf(e.target);
  if (at >= 0 && at < inputs.length - 1) {
    e.preventDefault();
    inputs[at + 1].focus();
  }
});

let resizing = 0;
window.addEventListener("resize", () => {
  cancelAnimationFrame(resizing);
  resizing = requestAnimationFrame(drawLine);
});

async function boot() {
  try {
    const r = await fetch("data/court.json");
    if (!r.ok) throw new Error(`court.json: ${r.status}`);
    state.lines = await r.json();
    state.range = yearRange(state.lines);
    Object.assign($("court-year"), { min: state.range.min, max: state.range.max });
    state.deal = createDealer(state.lines, `${Date.now()}`);
    nextLine({ focus: false });
  } catch (err) {
    $("line-note").textContent = "The lines could not be loaded. Reload to try again.";
    console.error(err);
  }
}

boot();
