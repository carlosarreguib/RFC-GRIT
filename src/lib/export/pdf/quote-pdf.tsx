import { Document, Image, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import type { ExportCtx } from "../context";
import { incotermText, longDate, offerNotes, type OfferDoc } from "../quote-doc";
import { PDF, PdfTable, type PdfCell } from "./base";
import { PDF_LOGO, PDF_LOGO_SRC } from "./logo";

/** Customer offer, A4 portrait, in the offer's language. No costs, margins or internal data. */
export async function offerPdf(doc: OfferDoc, ctx: ExportCtx): Promise<Buffer> {
  const inc = incotermText(doc);
  // the price column names only the term (DAP), the place stays in the header
  const t = (k: string, v: Record<string, string | number> = {}) =>
    ctx.t(`quotes.doc.${k}`, { incoterm: doc.incoterm ?? "", ...v });
  const { f } = ctx;
  const eur = (v: number) => `${f.n(v, 0)} €`;
  const perKg = (v: number | null) => (v === null ? "—" : f.n(v, 2));
  const meta: Array<[string, string]> = [
    [t("number"), doc.number ?? t("draft")],
    [t("date"), longDate(new Date(), doc.language)],
    [t("customer"), doc.customer],
    [t("incoterm"), inc],
    [t("expectedDate"), longDate(doc.expectedDate, doc.language)],
    [t("currency"), "EUR"],
  ];

  // Producto · Seguridad · Formato · Nº de envases · Precio gas · [Tasa UE] · [IGF]
  const columns = [
    { header: t("product"), w: 4 },
    { header: t("safetyClass"), w: 1.4 },
    { header: t("format"), w: 2.4 },
    { header: t("packages"), w: 2.2, align: "right" as const },
    { header: t("gasPrice"), w: 2, align: "right" as const },
    ...(doc.showFee ? [{ header: t("fee"), w: 1.6, align: "right" as const }] : []),
    ...(doc.showIgf ? [{ header: t("igf"), w: 1.6, align: "right" as const }] : []),
  ];
  const rows: Array<Array<string | PdfCell>> = doc.lines.map((l) => [
    l.tradeName ? `${l.product} (${l.tradeName})` : l.product,
    l.safetyClass ?? "—",
    l.format ?? "—",
    `${f.nMax(l.packages, 0)} × ${f.nMax(l.kgPerPackage, 1)} kg`,
    f.n(l.gasPrice, 2),
    ...(doc.showFee ? [perKg(l.fee)] : []),
    ...(doc.showIgf ? [perKg(l.igf)] : []),
  ]);
  // below the gases: deposit of the packages per type, then the freight (no totals)
  const extras: Array<[string, string]> = [
    ...doc.deposits.map((d): [string, string] => [
      t("deposit"),
      t("depositLine", {
        format: d.format,
        count: d.packages,
        unit: f.n(d.unitEur, 0),
        amount: f.n(d.amount, 0),
      }),
    ]),
    [t("freight"), doc.freightEur > 0 ? eur(doc.freightEur) : t("freightIncluded")],
  ];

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

        <PdfTable columns={columns} rows={rows} fontSize={8.5} rowHeight={16} sizing="flex" />
        <View style={{ marginTop: 10, marginBottom: 8 }}>
          {extras.map(([k, v], i) => (
            <View key={i} style={{ flexDirection: "row", marginBottom: 2 }}>
              <Text style={{ width: 150, fontFamily: "Helvetica-Bold" }}>{k}</Text>
              <Text style={{ flex: 1 }}>{v}</Text>
            </View>
          ))}
        </View>
        {offerNotes(doc, ctx).map((note, i) => (
          <Text key={i} style={{ fontSize: 7.5, color: PDF.muted, marginTop: 2 }}>
            {note}
          </Text>
        ))}

        {doc.notes && (
          <View style={{ marginTop: 14 }}>
            <Text style={{ fontFamily: "Helvetica-Bold", marginBottom: 2 }}>{t("notes")}</Text>
            <Text>{doc.notes}</Text>
          </View>
        )}

        {doc.terms?.trim() && (
          // general terms of sale: last, smaller and lighter than the notes
          <View style={{ marginTop: 16, color: PDF.faint }}>
            <Text style={{ fontSize: 7.5, fontFamily: "Helvetica-Bold", marginBottom: 3 }}>
              {t("terms")}
            </Text>
            <Text style={{ fontSize: 7, lineHeight: 1.35 }}>{doc.terms.trim()}</Text>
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
