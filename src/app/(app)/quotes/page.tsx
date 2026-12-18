import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { loadQuoteContext, loadQuotes } from "@/lib/data/quotes";
import { pageTitle } from "@/lib/page-title";
import { canEditQuotes } from "@/lib/permissions";
import { QuoteCalculator } from "./quote-calculator";
import type { QuotePayload } from "./schema";

export const generateMetadata = () => pageTitle("nav.quotes");

/** Calculator. `?from=<quote id>` opens a confirmed offer as a new draft (duplicate). */
export default async function QuoteCalculatorPage({ searchParams }: PageProps<"/quotes">) {
  const user = await requireUser({ allowQuoteOnly: true });
  const sp = await searchParams;
  const from =
    typeof sp.from === "string" && z.string().uuid().safeParse(sp.from).success ? sp.from : null;
  const [ctx, source] = await Promise.all([
    loadQuoteContext(user.role),
    from ? loadQuotes({ id: from, viewer: user }) : Promise.resolve([]),
  ]);
  const q = source[0];
  const prefill: QuotePayload | null = q
    ? {
        header: {
          companyId: q.companyId,
          language: q.language,
          incoterm: q.incoterm,
          place: q.place,
          expectedDate: q.expectedDate,
          notes: q.notes,
          freightEur: q.freightEur,
          terms: q.terms ?? "",
        },
        lines: q.lines.map((l) => ({
          product: l.product,
          formatCode: l.formatCode,
          // offers saved before packages existed: one package with all the kg
          packages: l.packages ?? 1,
          kgPerPackage: l.kgPerPackage ?? l.qty,
          gasPrice: l.gasPrice,
          chargeFee: l.chargeFee,
          chargeIgf: l.chargeIgf,
          royalty: l.royalty,
          containers: l.containers,
          costPerContainer: l.costPerContainer,
          cnPct: l.cnSplit,
          aerosolPct: l.aerosolPct,
          include: true,
        })),
      }
    : null;
  return (
    <QuoteCalculator
      // a new key resets the calculator when duplicating another offer
      key={q?.id ?? "new"}
      ctx={ctx}
      canEdit={canEditQuotes(user.role)}
      prefill={prefill}
    />
  );
}
