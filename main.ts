// Fastest Nested JSON Flattener to Dotted CSV.
// Strategy: JSON.parse (V8's C++ parser beats a JS scanner), then one walk
// over the parsed rows. Dotted column names are resolved through a trie of
// key segments, so each distinct path's full name string is built once and
// reused (its hash stays cached) instead of re-concatenating prefixes for
// every row -- this is what makes deep nesting and repeated nested shapes
// cheap. Cells are formatted during the walk and stored as flat
// (column-index, text) pairs; after sorting the column names with the
// default UTF-16 sort, each row is emitted either by scattering into a
// reused cell array (dense rows) or by gap-emitting sorted positions with
// cached comma runs (sparse rows in a wide table).
import { readdirSync, readFileSync, openSync, writeSync, closeSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const file = readdirSync(inDir).find((f) => f.endsWith('.in')) || readdirSync(inDir)[0];
const rows = JSON.parse(readFileSync(inDir + '/' + file, 'utf8'));

const NEEDS_QUOTE = /[",\n\r]/;
// Quote a string cell / header name exactly when it holds , " LF or CR.
function quote(s) {
  if (!NEEDS_QUOTE.test(s)) return s;
  return s.indexOf('"') >= 0 ? '"' + s.replace(/"/g, '""') + '"' : '"' + s + '"';
}
// An array cell is its compact JSON text: it can only hold , and " of the
// four quoting triggers (LF/CR inside strings are escaped by JSON.stringify).
function quoteArray(s) {
  const hasQuote = s.indexOf('"') >= 0;
  if (!hasQuote && s.indexOf(',') < 0) return s;
  return '"' + (hasQuote ? s.replace(/"/g, '""') : s) + '"';
}

const colMap = Object.create(null); // dotted name -> column index (first-seen)
const colNames = [];
const idxs = []; // flat column index per cell, row after row
const txts = []; // flat formatted cell text, parallel to idxs
const starts = new Int32Array(rows.length + 1);
// Trie node: kids = segment -> node (created lazily, only for objects),
// name = full dotted path, idx = cached column index (-1 = unresolved).
// A dotted key "a.b" and a nested a.b are different trie nodes but resolve
// through colMap to the same column, as required.
const root = { kids: Object.create(null), name: null, idx: -1 };

function walk(obj, node) {
  let kids = node.kids;
  if (kids === null) kids = node.kids = Object.create(null);
  for (const k in obj) {
    const v = obj[k];
    let ch = kids[k];
    if (ch === undefined) {
      ch = { kids: null, name: node.name === null ? k : node.name + '.' + k, idx: -1 };
      kids[k] = ch;
    }
    const t = typeof v;
    let cell;
    if (t === 'string') cell = quote(v);
    else if (t === 'number') cell = String(v); // == JSON.stringify for numbers
    else if (t === 'boolean') cell = v ? 'true' : 'false';
    else if (v === null) cell = ''; // null: empty cell, but names its column
    else if (Array.isArray(v)) cell = quoteArray(JSON.stringify(v));
    else { walk(v, ch); continue; } // nested plain object: flatten
    let i = ch.idx;
    if (i < 0) {
      i = colMap[ch.name];
      if (i === undefined) { i = colNames.length; colMap[ch.name] = i; colNames.push(ch.name); }
      ch.idx = i;
    }
    idxs.push(i);
    txts.push(cell);
  }
}
for (let r = 0; r < rows.length; r++) { starts[r] = idxs.length; walk(rows[r], root); }
starts[rows.length] = idxs.length;

const W = colNames.length;
const sorted = colNames.slice().sort(); // default sort: UTF-16 code units
const perm = new Int32Array(W); // first-seen index -> sorted position
const header = new Array(W);
for (let s = 0; s < W; s++) { perm[colMap[sorted[s]]] = s; header[s] = quote(sorted[s]); }

// Write in ~16 KiB pieces as rows are emitted: building one giant output
// string and encoding it in a single write measured slower on every shape.
const fd = openSync(outDir + '/' + file.replace(/\.in$/, '.out'), 'w');
let buf = header.join(',') + '\n';
const cells = new Array(W);
const commas = [''];
for (let i = 1; i <= W; i++) commas.push(commas[i - 1] + ',');
const ps = [], ts = []; // scratch for gap emission
for (let r = 0; r < rows.length; r++) {
  const a = starts[r], b = starts[r + 1], n = b - a;
  let line;
  if (n > 0 && n * 8 < W) {
    // Sparse row in a wide table: insertion-sort the few present positions
    // and emit comma runs for the empty stretches instead of joining W cells.
    ps.length = 0; ts.length = 0;
    for (let j = a; j < b; j++) {
      const p = perm[idxs[j]], t = txts[j];
      let m = ps.length;
      while (m > 0 && ps[m - 1] > p) { ps[m] = ps[m - 1]; ts[m] = ts[m - 1]; m--; }
      ps[m] = p; ts[m] = t;
    }
    line = '';
    let cur = 0;
    for (let m = 0; m < n; m++) {
      const p = ps[m];
      line += commas[p - cur + (cur ? 1 : 0)] + ts[m];
      cur = p + 1;
    }
    line += commas[W - cur];
  } else {
    cells.fill('');
    for (let j = a; j < b; j++) cells[perm[idxs[j]]] = txts[j];
    line = cells.join(',');
  }
  buf += line + '\n';
  if (buf.length > 16384) { writeSync(fd, buf); buf = ''; }
}
// Header always written; LF after every line including the last. With no
// rows this is a single LF; with no columns, one empty line per row + header.
if (buf) writeSync(fd, buf);
closeSync(fd);
