import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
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

export const styles = StyleSheet.create({
  page: {
    paddingTop: 60,
    paddingBottom: 36,
    paddingHorizontal: 36,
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

/** One A4-landscape page with the standard header (app name, who and when) and page numbers. */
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
    <Page size="A4" orientation="landscape" style={styles.page}>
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
  /** relative width (flex) */
  w: number;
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

/** Plain table drawn with Views (rows never split across pages). */
export function PdfTable({
  columns,
  rows,
  fontSize = 7,
  rowHeight = 13,
  headBg = PDF.head,
}: {
  columns: PdfColumn[];
  rows: Array<Array<string | PdfCell>>;
  fontSize?: number;
  rowHeight?: number;
  headBg?: string;
}) {
  const norm = (c: string | PdfCell): PdfCell => (typeof c === "string" ? { text: c } : c);
  return (
    <View style={{ borderWidth: 0.5, borderColor: PDF.line }}>
      <View style={{ flexDirection: "row", backgroundColor: headBg, minHeight: rowHeight }}>
        {columns.map((c, i) => (
          <Text
            key={i}
            style={{
              flex: c.w,
              fontSize,
              fontFamily: "Helvetica-Bold",
              padding: 2,
              textAlign: c.align ?? "left",
              backgroundColor: c.headBg,
              color: c.headColor ?? PDF.text,
            }}
          >
            {c.header}
          </Text>
        ))}
      </View>
      {rows.map((row, ri) => (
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
                  flex: col.w,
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
      ))}
    </View>
  );
}

/** Splits rows into pages of `size` so every page repeats the table header. */
export function chunk<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out.length > 0 ? out : [[]];
}
