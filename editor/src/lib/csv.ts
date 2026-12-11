// VoidEngine tilemap CSV: rows separated by newlines, ids separated by commas.
// Tile id 0 is empty. We keep the line ending and trailing newline of the
// source so that load -> save is byte-for-byte lossless for canonical files.

export interface Grid {
  width: number;
  height: number;
  tiles: Int32Array; // row-major
}

export interface CsvFormat {
  eol: "\n" | "\r\n";
  trailingNewline: boolean;
}

export const DEFAULT_FORMAT: CsvFormat = { eol: "\n", trailingNewline: true };

export function createGrid(width: number, height: number, fill = 0): Grid {
  return { width, height, tiles: new Int32Array(width * height).fill(fill) };
}

export function parseCsv(text: string): { grid: Grid; format: CsvFormat } {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const rows = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .map((l) => l.split(","));
  if (rows.length === 0) throw new Error("CSV has no tile data");
  // Same rule as the engine: width comes from the first row, extra cells are
  // dropped, missing cells and cells that are not whole integers are 0.
  const width = rows[0].length;
  const grid = createGrid(width, rows.length);
  rows.forEach((cells, y) => {
    for (let x = 0; x < Math.min(cells.length, width); x++) {
      grid.tiles[y * width + x] = parseTileId(cells[x].trim());
    }
  });
  return { grid, format: { eol, trailingNewline: /\n\s*$/.test(text) } };
}

const I64_MIN = -(1n << 63n);
const I64_MAX = (1n << 63n) - 1n;

// Odin's strconv.parse_int (base 0), which the engine's tilemap_load_csv uses:
// optional sign, optional 0b/0o/0d/0z/0x prefix, '_' separators, and the whole
// cell must be consumed. Anything else (e.g. "1.5", "12abc", "1e3") is 0, not a
// numeric prefix as with Number.parseInt. The engine stores the value as i32.
// Values outside i64 are 0, as in the CI toolchain (dev-2026-12).
export function parseTileId(cell: string): number {
  let s = cell;
  if (s === "") return 0;
  let neg = false;
  if (s.length > 1 && (s[0] === "-" || s[0] === "+")) {
    neg = s[0] === "-";
    s = s.slice(1);
  }
  let base = 10n;
  if (s.length > 2 && s[0] === "0") {
    const b = ({ b: 2n, o: 8n, d: 10n, z: 12n, x: 16n } as Record<string, bigint>)[s[1]];
    if (b !== undefined) {
      base = b;
      s = s.slice(2);
    }
  }
  let value = 0n;
  let digits = 0;
  for (const ch of s) {
    if (ch === "_") continue;
    const d = /[0-9]/.test(ch) ? ch.charCodeAt(0) - 48
      : /[a-z]/i.test(ch) ? ch.toLowerCase().charCodeAt(0) - 87 : 16;
    if (BigInt(d) >= base) return 0;
    value = value * base + BigInt(d);
    digits++;
  }
  if (digits === 0) return 0;
  if (neg) value = -value;
  if (value < I64_MIN || value > I64_MAX) return 0;
  return Number(BigInt.asIntN(32, value));
}

export function serializeCsv(grid: Grid, format: CsvFormat = DEFAULT_FORMAT): string {
  const lines: string[] = [];
  for (let y = 0; y < grid.height; y++) {
    lines.push(Array.from(grid.tiles.subarray(y * grid.width, (y + 1) * grid.width)).join(","));
  }
  return lines.join(format.eol) + (format.trailingNewline ? format.eol : "");
}

export function getTile(g: Grid, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= g.width || y >= g.height) return 0;
  return g.tiles[y * g.width + x];
}

export function resizeGrid(g: Grid, width: number, height: number): Grid {
  const out = createGrid(width, height);
  for (let y = 0; y < Math.min(height, g.height); y++)
    for (let x = 0; x < Math.min(width, g.width); x++) out.tiles[y * width + x] = g.tiles[y * g.width + x];
  return out;
}
