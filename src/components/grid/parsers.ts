/**
 * Text <-> value conversion for the grids. Pasting from Excel gives the *displayed* text, so the
 * parsers must understand both Spanish (1.234,5 · 15/03/2027 · 70 %) and English (1,234.5 · 3/15/2027)
 * conventions, plus the ISO date.
 */
export type GridLocale = "es" | "en";

const clean = (s: string) => s.replace(/[\s\u00a0€$]/g, "");

/** "1.234,5" · "1,234.5" · "1234.5" · "12,5" · "-3" · "" → number | null (NaN → undefined) */
export function parseNumber(text: string, locale: GridLocale = "es"): number | null | undefined {
  const t = clean(text);
  if (t === "") return null;
  if (!/^[-+]?[\d.,]+$/.test(t)) return undefined;
  const lastDot = t.lastIndexOf(".");
  const lastComma = t.lastIndexOf(",");
  let normalized: string;
  if (lastDot >= 0 && lastComma >= 0) {
    // both present: the right-most one is the decimal separator
    const decimal = lastDot > lastComma ? "." : ",";
    const thousands = decimal === "." ? "," : ".";
    normalized = t.split(thousands).join("").replace(decimal, ".");
  } else if (lastComma >= 0) {
    // only commas: several → thousands; one → decimal in es, thousands only if "x,xxx" in en
    const parts = t.split(",");
    if (parts.length > 2) normalized = parts.join("");
    else
      normalized =
        locale === "en" && parts[1]!.length === 3 ? parts.join("") : `${parts[0]}.${parts[1]}`;
  } else if (lastDot >= 0) {
    const parts = t.split(".");
    if (parts.length > 2) normalized = parts.join("");
    // "1.234": thousands in es, decimal in en
    else normalized = locale === "es" && parts[1]!.length === 3 ? parts.join("") : t;
  } else normalized = t;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Fractions (0–1): "70 %" / "70%" → 0.7 · "0,7" → 0.7 · "0.7" → 0.7 · "1" → 1 (100 %) · "50" → 0.5.
 * A plain number ≤ 1 is already a fraction; a plain number in (1, 100] is a percentage.
 */
export function parseFraction(text: string, locale: GridLocale = "es"): number | null | undefined {
  const t = clean(text);
  if (t === "") return null;
  const hasPct = t.endsWith("%");
  const n = parseNumber(hasPct ? t.slice(0, -1) : t, locale);
  if (n === null || n === undefined) return n;
  if (hasPct) return n / 100;
  return n > 1 && n <= 100 ? n / 100 : n;
}

const pad = (n: number) => String(n).padStart(2, "0");
const validYmd = (y: number, m: number, d: number) => {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** ISO / dd/mm/yyyy (es) / mm/dd/yyyy (en) / d-m-yy → "YYYY-MM-DD" | null | undefined (invalid) */
export function parseDate(text: string, locale: GridLocale = "es"): string | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(t);
  if (match)
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])] as [number, number, number];
  else {
    match = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/.exec(t);
    if (!match) return undefined;
    const [a, b] = [Number(match[1]), Number(match[2])];
    let yy = Number(match[3]);
    if (match[3]!.length === 2) yy += 2000;
    [y, m, d] = locale === "es" ? [yy, b, a] : [yy, a, b];
  }
  return validYmd(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : undefined;
}

export function formatDate(iso: string | null | undefined, locale: GridLocale = "es"): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return locale === "es" ? `${d}/${m}/${y}` : iso;
}

export function formatNumber(
  n: number | null | undefined,
  locale: GridLocale,
  decimals?: number,
): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return new Intl.NumberFormat(locale, {
    useGrouping: "always",
    maximumFractionDigits: decimals ?? 6,
    minimumFractionDigits: decimals ?? 0,
  }).format(n);
}

/** Number as the user edits/copies it: no thousands separators, locale decimal mark. */
export function formatNumberRaw(n: number | null | undefined, locale: GridLocale): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  const s = String(Math.round(n * 1e9) / 1e9);
  return locale === "es" ? s.replace(".", ",") : s;
}

export function formatFraction(n: number | null | undefined, locale: GridLocale): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return `${formatNumber(n * 100, locale, undefined)} %`;
}

/** Matches pasted/typed text to one of the allowed options (case/accents/space insensitive). */
export function matchOption(text: string, options: readonly string[]): string | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  if (options.includes(t)) return t;
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const target = norm(t);
  return options.find((o) => norm(o) === target);
}

export function parseBoolean(text: string): boolean | undefined {
  const t = text.trim().toLowerCase();
  if (["yes", "sí", "si", "true", "1", "x", "y", "verdadero"].includes(t)) return true;
  if (["no", "false", "0", "", "n", "falso"].includes(t)) return false;
  return undefined;
}
