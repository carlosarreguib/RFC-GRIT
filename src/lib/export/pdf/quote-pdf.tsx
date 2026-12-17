import { Document, Image, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import type { ExportCtx } from "../context";
import { incotermText, longDate, type OfferDoc } from "../quote-doc";
import { PDF, PdfTable, type PdfCell } from "./base";
import { PDF_LOGO, PDF_LOGO_SRC } from "./logo";

/** Customer offer, A4 portrait, in the offer's language. No costs, margins or internal data. */
export async function offerPdf(doc: OfferDoc, ctx: ExportCtx): Promise<Buffer> {
  const inc = incotermText(doc);
  const t = (k: string) => ctx.t(`quotes.doc.${k}`, { incoterm: inc });
  // the price column names only the term (DAP), the place stays in the header
  const priceHeader = ctx.t("quotes.doc.price", { incoterm: doc.incoterm ?? "" });
  const { f } = ctx;
  const eur = (v: number) => `${f.n(v, 0)} €`;
  const meta: Array<[string, string]> = [
    [t("number"), doc.number ?? t("draft")],
    [t("date"), longDate(new Date(), doc.language)],
    [t("customer"), doc.customer],
    [t("incoterm"), inc],
    [t("expectedDate"), longDate(doc.expectedDate, doc.language)],
    [t("currency"), "EUR"],
  ];

  const columns = [
    { header: t("product"), w: 4 },
    { header: t("safetyClass"), w: 1.5 },
    { header: t("format"), w: 2.5 },
    { header: t("qty"), w: 2, align: "right" as const },
    { header: priceHeader, w: 2, align: "right" as const },
    { header: t("amount"), w: 2.5, align: "right" as const },
  ];
  const rows: Array<Array<string | PdfCell>> = doc.lines.map((l) => [
    l.tradeName ? `${l.product} (${l.tradeName})` : l.product,
    l.safetyClass ?? "—",
    l.format ?? "—",
    f.nMax(l.qty, 1),
    f.n(l.price, 2),
    f.n(l.total, 0),
  ]);
  rows.push([
    { text: t("total"), bold: true },
    "",
    "",
    { text: f.nMax(doc.totalKg, 1), bold: true },
    "",
    { text: eur(doc.total), bold: true },
  ]);

  const pdf = (
    <Document
      title={`${t("title")} ${doc.number ?? ""}`.trim()}
      author={ctx.user}
      creator="Refrigerants RFC"
      producer="Refrigerants RFC"
    >
      <Page
        size="A4"
        style={{
          paddingTop: 36,
          paddingBottom: 48,
          paddingHorizontal: 42,
          fontSize: 9,
          fontFamily: "Helvetica",
          color: PDF.text,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "flex-end",
            borderBottomWidth: 1.5,
            borderBottomColor: PDF.accent,
            paddingBottom: 8,
            marginBottom: 16,
          }}
        >
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
          <Image
            src={PDF_LOGO_SRC}
            style={{ width: 96, height: (96 * PDF_LOGO.height) / PDF_LOGO.width }}
          />
          <Text style={{ fontSize: 16, fontFamily: "Helvetica-Bold" }}>{t("title")}</Text>
        </View>

        <View style={{ marginBottom: 16 }}>
          {meta.map(([k, v]) => (
            <View key={k} style={{ flexDirection: "row", marginBottom: 2 }}>
              <Text style={{ width: 150, fontFamily: "Helvetica-Bold" }}>{k}</Text>
              <Text style={{ flex: 1 }}>{v}</Text>
            </View>
          ))}
        </View>

        <PdfTable columns={columns} rows={rows} fontSize={8.5} rowHeight={16} />
        <Text style={{ fontSize: 7.5, color: PDF.muted, marginTop: 4 }}>{t("unitNote")}</Text>
        <Text style={{ fontSize: 7.5, color: PDF.muted, marginTop: 2 }}>{t("feeNote")}</Text>
        {doc.lines.some((l) => l.safetyClass) && (
          <Text style={{ fontSize: 7.5, color: PDF.muted, marginTop: 2 }}>{t("safetyNote")}</Text>
        )}

        {doc.notes && (
          <View style={{ marginTop: 14 }}>
            <Text style={{ fontFamily: "Helvetica-Bold", marginBottom: 2 }}>{t("notes")}</Text>
            <Text>{doc.notes}</Text>
          </View>
        )}

        <View
          fixed
          style={{
            position: "absolute",
            bottom: 20,
            left: 42,
            right: 42,
            flexDirection: "row",
            justifyContent: "space-between",
            fontSize: 7,
            color: PDF.muted,
          }}
        >
          <Text>{doc.number ?? t("draft")}</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              ctx.t("export.page", { n: pageNumber, total: totalPages })
            }
          />
        </View>
      </Page>
    </Document>
  );
  return renderToBuffer(pdf);
}
