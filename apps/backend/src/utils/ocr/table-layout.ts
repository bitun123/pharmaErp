// Turns OCR words (with boxes) into table rows, split into cells by the column headers.
// Pure geometry: no OCR call and no database. The meaning of each cell is decided in row-interpreter.ts.

export type OcrWord = {
  text: string;
  box: { x: number; y: number; width: number; height: number };
  confidence: number;
};
export type OcrLine = OcrWord[];

export type ColumnRole =
  | "serial"
  | "qty"
  | "pack"
  | "unit"
  | "name"
  | "hsn"
  | "batch"
  | "mfr"
  | "expiry"
  | "mrp"
  | "rate"
  | "disc"
  | "netRate"
  | "taxable"
  | "tax"
  | "amount"
  | "other";

export type Token = {
  text: string;
  x0: number;
  x1: number;
  cx: number;
  cy: number;
  h: number;
  confidence: number;
};

export type TableColumn = { role: ColumnRole; label: string; x0: number; x1: number };

export type TableRow = {
  /** Tokens of the row, grouped by column role, top-to-bottom then left-to-right. */
  cells: Partial<Record<ColumnRole, Token[]>>;
  /** Every token of the row in reading order (used for the row text). */
  tokens: Token[];
};

export type TableLayout = {
  columns: TableColumn[];
  rows: TableRow[];
};

const DECIMAL_TOKEN = /^-?\d[\d,]*\.\d{1,2}$/;
const HEADER_STOP_WORDS = new Set(["of", "and", "the", "in", "no"]);
const MIN_HEADER_ROLES = 3;

const ROLE_RULES: Array<[ColumnRole, RegExp]> = [
  ["netRate", /netrate/],
  ["taxable", /taxa/],
  ["tax", /gst|^tax$/],
  ["serial", /^(sr|sl|srno|slno|sn)$/],
  ["qty", /^(qty|gty|qnty|quantity|qt)$/],
  ["pack", /^(pack|packs|packing|pkg|pk)$/],
  ["unit", /^unit$/],
  ["name", /product|descr|item|particular|goods|^name$/],
  ["hsn", /^(hsn|hsv|hsnsac|sac|hsncode)$/],
  ["batch", /batch|^bno$/],
  ["mfr", /^(mfg|mkt|mfr|mfd|mktr|company|mfgr)$/],
  ["expiry", /^(exp|exg|expiry|expdt|ex|expdate)$/],
  ["mrp", /mrp|^mr$/],
  ["rate", /^(rate|ptr|pts|prate)$/],
  ["disc", /^(dis|disc|discount)$/],
  ["amount", /^(amount|amoun|amt|total|netamount)$/],
];

const TOTALS_BLOCK = /^(subtotal|grandtotal|grossamount|grossamt|netamt|netamount|totalitems|invtotal|thankyou|rupees|amtinwords|lessdiscount)/;

export function letters(text: string): string {
  return text.toLowerCase().replace(/[^a-z]/g, "");
}

export function isDecimalToken(text: string): boolean {
  return DECIMAL_TOKEN.test(text);
}

export function roleOfHeaderLabel(label: string): ColumnRole {
  const norm = letters(label);
  if (!norm) return "other";
  for (const [role, pattern] of ROLE_RULES) {
    if (pattern.test(norm)) return role;
  }
  return "other";
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** One OCR word can hold several words ("STRIP DE1026002A", "128.05 2.50"). Split it and spread the pieces over the box. */
function splitWord(word: OcrWord): Token[] {
  const text = word.text.replace(/[^\x20-\x7E]/g, " ");
  const total = Math.max(text.length, 1);
  const { x, y, width, height } = word.box;
  const pieces: Token[] = [];
  for (const match of text.matchAll(/\S+/g)) {
    const start = match.index ?? 0;
    const x0 = x + (width * start) / total;
    const x1 = x + (width * (start + match[0].length)) / total;
    pieces.push({
      text: match[0],
      x0,
      x1,
      cx: (x0 + x1) / 2,
      cy: y + height / 2,
      h: height,
      confidence: word.confidence,
    });
  }
  return pieces;
}

function lineRoleCount(tokens: Token[]): number {
  return new Set(tokens.map((t) => roleOfHeaderLabel(t.text)).filter((r) => r !== "other")).size;
}

type HeaderZone = { tokens: Token[]; bottom: number };

function findHeaderZone(lineTokens: Token[][]): HeaderZone | null {
  const index = lineTokens.findIndex((tokens) => lineRoleCount(tokens) >= MIN_HEADER_ROLES);
  if (index < 0) return null;

  const zone = [...lineTokens[index]];
  const lineH = median(zone.map((t) => t.h)) || 20;
  let bottom = Math.max(...zone.map((t) => t.cy + t.h / 2));

  // The header can run on to a second printed line. Take the next line only if it is also mostly header words
  // and sits right under the first one.
  const next = lineTokens[index + 1];
  if (next && lineRoleCount(next) >= 2) {
    const nextTop = Math.min(...next.map((t) => t.cy - t.h / 2));
    if (nextTop - bottom < lineH * 1.5) {
      zone.push(...next);
      bottom = Math.max(bottom, ...next.map((t) => t.cy + t.h / 2));
    }
  }
  return { tokens: zone, bottom };
}

function buildColumns(headerTokens: Token[]): TableColumn[] {
  const words = headerTokens.filter((t) => !HEADER_STOP_WORDS.has(letters(t.text)) && /[A-Za-z%]/.test(t.text));
  words.sort((a, b) => a.x0 - b.x0);

  // Words printed one above the other ("Net" over "Rate", "Old Mrp" over "Mrp") share the same x range: one column.
  const groups: Token[][] = [];
  for (const token of words) {
    const group = groups.find((g) =>
      g.some((other) => {
        const overlap = Math.min(other.x1, token.x1) - Math.max(other.x0, token.x0);
        const narrower = Math.min(other.x1 - other.x0, token.x1 - token.x0);
        return overlap > 0.4 * narrower && Math.abs(other.cy - token.cy) > other.h * 0.4;
      }),
    );
    if (group) group.push(token);
    else groups.push([token]);
  }

  const raw = groups
    .map((group) => {
      const ordered = [...group].sort((a, b) => a.cy - b.cy);
      const label = ordered.map((t) => t.text).join(" ");
      const x0 = Math.min(...group.map((t) => t.x0));
      const x1 = Math.max(...group.map((t) => t.x1));
      return { role: roleOfHeaderLabel(label), label, x0, x1 };
    })
    .sort((a, b) => a.x0 - b.x0);

  // "Description of Goods" prints as separate words with one meaning: join neighbours that share a role.
  const merged: TableColumn[] = [];
  for (const column of raw) {
    const last = merged[merged.length - 1];
    if (last && last.role === column.role && column.role !== "other") {
      last.x1 = Math.max(last.x1, column.x1);
      last.label = `${last.label} ${column.label}`;
    } else {
      merged.push({ ...column });
    }
  }

  // A role can only live in one column. A repeated header word becomes an unnamed column.
  const seen = new Set<ColumnRole>();
  return merged.map((column) => {
    if (column.role === "other") return column;
    if (seen.has(column.role)) return { ...column, role: "other" as const };
    seen.add(column.role);
    return column;
  });
}

/** A column owns everything between the middle of the gap on its left and the middle of the gap on its right. */
function assignColumn(token: Token, columns: TableColumn[]): ColumnRole | null {
  // Data is usually printed from the same left edge as its header but can be wider, so look at a point a little right of the left edge.
  const key = token.x0 + 0.35 * (token.x1 - token.x0);
  const first = columns[0];
  const last = columns[columns.length - 1];
  const reach = Math.max(last.x1 - last.x0, 60) * 1.5;
  if (key < first.x0 - reach || key > last.x1 + reach) return null;
  for (let i = 0; i < columns.length; i++) {
    // Text runs on to the right of its header; numbers sit close to theirs.
    const right =
      i === columns.length - 1
        ? Infinity
        : columns[i].role === "name"
          ? columns[i + 1].x0 - 4
          : (columns[i].x1 + columns[i + 1].x0) / 2;
    if (key < right) return columns[i].role;
  }
  return last.role;
}

function lineY(line: Token[]): number {
  return line.reduce((sum, t) => sum + t.cy, 0) / line.length;
}

function isRowStart(line: Token[]): boolean {
  return line.filter((t) => isDecimalToken(t.text)).length >= 2;
}

function isTotalsBlock(line: Token[]): boolean {
  const norm = letters(line.map((t) => t.text).join(" "));
  if (TOTALS_BLOCK.test(norm)) return true;
  return line.length <= 3 && /^tot/.test(norm);
}

type RowLine = { a: number; b: number }; // y = a + b * x along one printed row

/** A printed row on a tilted or curved page runs along its own slanted line. Fit that line from the row's tokens. */
function fitRowLine(tokens: Token[], fallbackSlope: number): RowLine {
  const meanX = tokens.reduce((sum, t) => sum + t.cx, 0) / tokens.length;
  const meanY = tokens.reduce((sum, t) => sum + t.cy, 0) / tokens.length;
  let num = 0;
  let den = 0;
  for (const t of tokens) {
    num += (t.cx - meanX) * (t.cy - meanY);
    den += (t.cx - meanX) ** 2;
  }
  const raw = tokens.length >= 4 && den > 0 ? num / den : fallbackSlope;
  const b = Math.max(fallbackSlope - 0.015, Math.min(fallbackSlope + 0.015, raw));
  return { a: meanY - b * meanX, b };
}

function predictY(line: RowLine, x: number): number {
  return line.a + line.b * x;
}

/**
 * Finds the item table. Returns null when no header row is recognised or no item row follows it,
 * so the caller can fall back to the older text parser.
 */
export function parseTableLayout(ocrLines: OcrLine[]): TableLayout | null {
  const lineTokens = ocrLines
    .map((line) => line.flatMap(splitWord))
    .filter((tokens) => tokens.length > 0)
    .sort((a, b) => lineY(a) - lineY(b));

  const zone = findHeaderZone(lineTokens);
  if (!zone) return null;

  const columns = buildColumns(zone.tokens);
  if (columns.filter((c) => c.role !== "other").length < MIN_HEADER_ROLES) return null;

  const headerSet = new Set(zone.tokens);
  const bodyLines = lineTokens
    .map((tokens) => tokens.filter((t) => !headerSet.has(t)))
    .filter((tokens) => tokens.length > 0 && lineY(tokens) > zone.bottom - 1);
  const lineHeight = median(bodyLines.flat().map((t) => t.h)) || 20;

  // Pass 1: the lines with at least two prices are item rows. The block ends at the totals or at a big gap.
  const starts: Token[][] = [];
  const extras: Token[][] = [];
  let pitchY = 0;
  for (const line of bodyLines) {
    if (isTotalsBlock(line) && starts.length > 0) break;
    if (isRowStart(line)) {
      if (starts.length >= 2) {
        pitchY = median(starts.slice(1).map((s, i) => lineY(s) - lineY(starts[i])));
        if (lineY(line) - lineY(starts[starts.length - 1]) > pitchY * 2.5) break;
      } else if (starts.length === 1 && lineY(line) - lineY(starts[0]) > lineHeight * 6) {
        break;
      }
      starts.push(line);
    } else if (starts.length > 0) {
      extras.push(line);
    }
  }
  if (starts.length === 0) return null;
  if (starts.length === 1) pitchY = lineHeight * 2;

  // Pass 2: put leftover tokens (a second line of a cell, a price that drifted off its row) into a row.
  const slopes = starts.filter((s) => s.length >= 6).map((s) => fitRowLine(s, 0).b);
  const pageSlope = median(slopes);
  const rowLines = starts.map((s) => fitRowLine(s, pageSlope));
  const members: Token[][] = starts.map((s) => [...s]);
  const reach = Math.max(pitchY * 0.9, lineHeight * 2.5);
  for (const token of extras.flat()) {
    // Same printed line as a row (after allowing for the tilt): that row owns it.
    let owner = -1;
    let best = lineHeight * 0.35;
    rowLines.forEach((rowLine, i) => {
      const distance = Math.abs(token.cy - predictY(rowLine, token.cx));
      if (distance < best) {
        owner = i;
        best = distance;
      }
    });
    // Otherwise it is a second line under a row: the closest row above it.
    if (owner < 0) {
      let below = reach;
      rowLines.forEach((rowLine, i) => {
        const gap = token.cy - predictY(rowLine, token.cx);
        if (gap > 0 && gap < below) {
          owner = i;
          below = gap;
        }
      });
    }
    if (owner >= 0) members[owner].push(token);
  }

  const rows: TableRow[] = members.map((tokens, i) => {
    // Reading order: top to bottom along the row's own line, then left to right.
    const ordered = [...tokens].sort((a, b) => {
      const da = Math.round((a.cy - predictY(rowLines[i], a.cx)) / (lineHeight * 0.6));
      const db = Math.round((b.cy - predictY(rowLines[i], b.cx)) / (lineHeight * 0.6));
      return da - db || a.cx - b.cx;
    });
    const cells: TableRow["cells"] = {};
    for (const token of ordered) {
      const role = assignColumn(token, columns);
      if (!role) continue;
      (cells[role] ??= []).push(token);
    }
    return { cells, tokens: ordered };
  });

  return { columns, rows };
}

const AMOUNT_VALUE = /^\d[\d,]*(?:\.\d{1,2})?$/;

/**
 * The number printed to the right of a label on the same row ("INV TOTAL ....... 1089.00").
 * Text order from OCR can put a label and its number on different lines, so this works from the boxes.
 */
export function findAmountRightOfLabel(ocrLines: OcrLine[], label: RegExp): number | null {
  const words = ocrLines.flat();
  for (const labelWord of words) {
    if (!label.test(letters(labelWord.text))) continue;
    const { x, y, width, height } = labelWord.box;
    const rowTolerance = Math.max(height, 12);
    const value = words
      .filter((w) => w !== labelWord && w.box.x > x + width * 0.5 && Math.abs(w.box.y - y) <= rowTolerance)
      .filter((w) => AMOUNT_VALUE.test(w.text.trim()))
      .sort((a, b) => a.box.x - b.box.x)[0];
    if (value) {
      const parsed = Number.parseFloat(value.text.replace(/,/g, ""));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}
