import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { ExportCtx } from "../context";
import { PDF_LOGO, PDF_LOGO_SRC } from "./logo";

/** Print palette (light surface): same categorical order as the screen charts. */
export const PDF = {
  text: "#111827",
  muted: "#6b7280",
  /** lighter than muted: general terms of sale of the offers */
  faint: "#9ca3af",
  line: "#d1d5db",
  head: "#e5f0d6",
  accent: "#94c257",
  band: "#f3f4f6",
  danger: "#b91c1c",
  warn: "#b45309",
  future: "#eaf2fc",
  current: "#dc2626",
  series: ["#257de0", "#f47230", "#00b894", "#f2a600"],
} as const;

/** A4 portrait in points; every report page uses it. */
export const PAGE = { width: 595.28, height: 841.89, padX: 36, padTop: 60, padBottom: 36 } as const;
/** Width available for content between the side margins. */
export const CONTENT_W = PAGE.width - 2 * PAGE.padX;
/** Table rows per page (header, title and footer included, rows of 13 pt). */
export const ROWS_PER_PAGE = 44;

export const styles = StyleSheet.create({
  page: {
    paddingTop: PAGE.padTop,
    paddingBottom: PAGE.padBottom,
    paddingHorizontal: PAGE.padX,
    fontSize: 8,
    fontFamily: "Helvetica",
    color: PDF.text,
  },
  header: {
    position: "absolute",
    top: 16,
    left: 36,
    right: 36,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    borderBottomWidth: 1.5,
    borderBottomColor: PDF.accent,
    paddingBottom: 4,
  },
  brand: { fontSize: 10, fontFamily: "Helvetica-Bold" },
  meta: { fontSize: 7, color: PDF.muted, textAlign: "right" },
  footer: {
    position: "absolute",
    bottom: 16,
    left: 36,
    right: 36,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: PDF.muted,
  },
  h1: { fontSize: 14, fontFamily: "Helvetica-Bold", marginBottom: 2 },
  h2: { fontSize: 10, fontFamily: "Helvetica-Bold", marginTop: 8, marginBottom: 4 },
  sub: { fontSize: 8, color: PDF.muted, marginBottom: 6 },
});

/** One A4-portrait page with the standard header (app name, who and when) and page numbers. */
export function ReportPage({
  ctx,
  title,
  children,
}: {
  ctx: ExportCtx;
  title: string;
  children: ReactNode;
}) {
  return (
    <Page size="A4" orientation="portrait" style={styles.page}>
      <View style={styles.header} fixed>
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
          <Image
            src={PDF_LOGO_SRC}
            style={{ width: 66, height: (66 * PDF_LOGO.height) / PDF_LOGO.width, marginRight: 10 }}
          />
          <View>
            <Text style={styles.brand}>{ctx.t("app.name")}</Text>
            <Text style={{ fontSize: 8, color: PDF.muted }}>{title}</Text>
          </View>
        </View>
        <View>
          <Text style={styles.meta}>
            {ctx.t("export.generated")}: {ctx.generated}
          </Text>
          <Text style={styles.meta}>
            {ctx.t("export.user")}: {ctx.user}
          </Text>
        </View>
      </View>
      {children}
      <View style={styles.footer} fixed>
        <Text>{ctx.t("app.name")}</Text>
        <Text
          render={({ pageNumber, totalPages }) =>
            ctx.t("export.page", { n: pageNumber, total: totalPages })
          }
        />
      </View>
    </Page>
  );
}

export function ReportDocument({
  title,
  author,
  children,
}: {
  title: string;
  author: string;
  children: ReactNode;
}) {
  return (
    <Document title={title} author={author} creator="Refrigerants RFC" producer="Refrigerants RFC">
      {children}
    </Document>
  );
}

export interface PdfColumn {
  header: string;
  /** relative width, used only by `sizing="flex"` tables (columns are otherwise sized to content) */
  w?: number;
  align?: "left" | "right";
  /** header cell background / text colour (e.g. to flag the current month) */
  headBg?: string;
  headColor?: string;
}

export interface PdfCell {
  text: string;
  /** paint the cell in the alarm colour */
  danger?: boolean;
  muted?: boolean;
  bg?: string;
  bold?: boolean;
  borderColor?: string;
}

/** A full-width band that opens a group of rows (e.g. the product category). */
export interface PdfGroupRow {
  group: string;
}
export type PdfRow = Array<string | PdfCell> | PdfGroupRow;
const isGroup = (r: PdfRow): r is PdfGroupRow => !Array.isArray(r);

// Helvetica advance widths (1/1000 em) of the characters the reports use; others count as 0.6 em
// (digits and most lower case letters are 556, most capitals 667).
const HELV: Record<string, number> = Object.fromEntries(
  (
    [
      [" \u00a0.,:;·/", 278],
      ["|", 260],
      ["-()", 333],
      ["%", 889],
      ["€_", 556],
      ["+", 584],
      ["*", 389],
      ["'", 191],
      ["&", 667],
      ["I", 278],
      ["J", 500],
      ["L", 556],
      ["FTZ", 611],
      ["M", 833],
      ["W", 944],
      ["OQG", 778],
      ["CDHNRU", 722],
      ["ijl", 222],
      ["ft", 278],
      ["r", 333],
      ["cksvxyz", 500],
      ["m", 833],
      ["w", 722],
    ] as const
  ).flatMap(([chars, w]) => [...chars].map((ch) => [ch, w])),
);
const charW = (ch: string) =>
  HELV[ch] ?? (/[0-9a-z]/.test(ch) ? 556 : /[A-Z]/.test(ch) ? 667 : 600);
/** Approximate printed width of a text in points (bold ≈ 6 % wider). */
export function textWidth(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of text) w += charW(ch);
  return (w / 1000) * size * (bold ? 1.06 : 1);
}

// Never split a word with a hyphen ("Stock mín-imo"): a long header wraps between words.
Font.registerHyphenationCallback((word) => [word]);

/** Keeps "< 0"-like comparisons of a header together when it wraps ("Primer mes < 0"). */
const headerText = (h: string) => h.replace(/ ([<>≤≥=]) /g, "\u00a0$1\u00a0");

const CELL_PAD = 2;
const MIN_FONT = 5.5;
const SLACK = 2 * CELL_PAD + 1.5;

/**
 * Column widths (points) and font size so the table fits `width`.
 * Each column needs the width of its longest value and of the longest word of its header; if the
 * sum is too wide the font shrinks step by step down to MIN_FONT. Spare room goes first to the
 * headers that would wrap (so "may 27" stays on one line), then, with `fill`, to every column in
 * proportion to its width.
 */
export function fitTable(
  columns: PdfColumn[],
  rows: PdfRow[],
  width: number,
  fontSize: number,
  fill: boolean,
): { widths: number[]; fontSize: number } {
  const data = rows.filter((r): r is Array<string | PdfCell> => !isGroup(r));
  const measure = (fs: number) =>
    columns.map((c, i) => {
      const head = headerText(c.header);
      const word = Math.max(0, ...head.split(/ +/).map((wd) => textWidth(wd, fs, true)));
      const cells = Math.max(
        0,
        ...data.map((r) => {
          const cell = r[i];
          const text = typeof cell === "string" ? cell : (cell?.text ?? "");
          const bold = typeof cell === "object" && (cell.bold || cell.danger);
          return textWidth(text, fs, !!bold);
        }),
      );
      // a free-text (left aligned) column may wrap: cap it at 40 % of the table
      const cap = c.align === "right" ? Infinity : width * 0.4;
      const min = Math.min(Math.max(word, cells) + SLACK, cap);
      const wish = Math.min(Math.max(textWidth(head, fs, true), cells) + SLACK, cap);
      return { min, wish: Math.max(min, wish) };
    });
  const total = (ws: number[]) => ws.reduce((a, b) => a + b, 0);
  let fs = fontSize;
  let m = measure(fs);
  while (total(m.map((x) => x.min)) > width && fs > MIN_FONT) {
    fs = Math.max(MIN_FONT, fs - 0.25);
    m = measure(fs);
  }
  let widths = m.map((x) => x.min);
  // headers on one line, as far as the room allows
  const spare = width - total(widths);
  const extra = total(m.map((x) => x.wish - x.min));
  if (spare > 0 && extra > 0) {
    const k = Math.min(1, spare / extra);
    widths = m.map((x) => x.min + (x.wish - x.min) * k);
  }
  const sum = total(widths);
  if (sum > width || fill) widths = widths.map((w) => (w * width) / sum);
  return { widths, fontSize: fs };
}

/**
 * Plain table drawn with Views (rows never split across pages). The columns are sized to their
 * content so nothing spills over the margins; `width` defaults to the full content width.
 */
export function PdfTable({
  columns,
  rows,
  fontSize = 7,
  rowHeight = 13,
  headBg = PDF.head,
  width = CONTENT_W,
  fill = true,
  sizing = "content",
}: {
  columns: PdfColumn[];
  rows: PdfRow[];
  fontSize?: number;
  rowHeight?: number;
  headBg?: string;
  width?: number;
  /** stretch to `width` (default) or keep the natural width of the content */
  fill?: boolean;
  /** "content": widths from the text, font shrinks to fit; "flex": proportional to `w` (offer) */
  sizing?: "content" | "flex";
}) {
  const norm = (c: string | PdfCell): PdfCell => (typeof c === "string" ? { text: c } : c);
  const fit = sizing === "content" ? fitTable(columns, rows, width - 1, fontSize, fill) : null;
  if (fit) fontSize = fit.fontSize;
  const size = (i: number) => (fit ? { width: fit.widths[i] } : { flex: columns[i]!.w ?? 1 });
  return (
    <View
      style={{
        borderWidth: 0.5,
        borderColor: PDF.line,
        ...(fit ? { alignSelf: "flex-start" as const } : {}),
      }}
    >
      <View style={{ flexDirection: "row", backgroundColor: headBg, minHeight: rowHeight }}>
        {columns.map((c, i) => (
          <Text
            key={i}
            style={{
              ...size(i),
              fontSize,
              fontFamily: "Helvetica-Bold",
              padding: 2,
              textAlign: c.align ?? "left",
              backgroundColor: c.headBg,
              color: c.headColor ?? PDF.text,
            }}
          >
            {fit ? headerText(c.header) : c.header}
          </Text>
        ))}
      </View>
      {rows.map((row, ri) =>
        isGroup(row) ? (
          <View
            key={ri}
            wrap={false}
            style={{
              minHeight: rowHeight,
              borderTopWidth: 0.5,
              borderTopColor: PDF.line,
              backgroundColor: PDF.band,
            }}
          >
            <Text style={{ fontSize, padding: CELL_PAD, fontFamily: "Helvetica-Bold" }}>
              {row.group}
            </Text>
          </View>
        ) : (
          <View
            key={ri}
            wrap={false}
            style={{
              flexDirection: "row",
              minHeight: rowHeight,
              borderTopWidth: 0.5,
              borderTopColor: PDF.line,
            }}
          >
            {row.map((raw, ci) => {
              const c = norm(raw);
              const col = columns[ci]!;
              return (
                <Text
                  key={ci}
                  style={{
                    ...size(ci),
                    fontSize,
                    padding: 2,
                    textAlign: col.align ?? "left",
                    color: c.danger ? PDF.danger : c.muted ? PDF.muted : PDF.text,
                    fontFamily: c.bold || c.danger ? "Helvetica-Bold" : "Helvetica",
                    backgroundColor: c.bg,
                    borderWidth: c.borderColor ? 1 : 0,
                    borderColor: c.borderColor,
                  }}
                >
                  {c.text}
                </Text>
              );
            })}
          </View>
        ),
      )}
    </View>
  );
}

/** Splits rows into pages of `size` so every page repeats the table header. */
export function chunk<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out.length > 0 ? out : [[]];
}
