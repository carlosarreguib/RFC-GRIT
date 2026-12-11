import type { PositionDef, Product, RfcRowDef, TotalDef } from "./types";

export const NON_STOCK_BASE_COMPONENTS = [
  "CO2",
  "R-143a",
  "R-152a",
  "R-290",
  "R-600",
  "R-600a",
  "R-601a",
] as const;

export interface PositionModel {
  /** RFC rows in display order (positions interleaved with their Totals) */
  rows: RfcRowDef[];
  positions: PositionDef[];
  /** stock components (recipe-level names, e.g. R-1234ze but not R-1234ze (A)) */
  stockComponents: Set<string>;
  /** product name → total key (if the product has a Total row) */
  totals: TotalDef[];
}

/**
 * Derives the stock positions from the master data (DOMAIN_RULES §3.1):
 * - stock product with split EU/CN → "<p> EU", "<p> CN" + Total
 * - stock product with an aerosol grade → "<p>", "<aerosol grade>" + Total
 * - other stock products → "<p>"
 * Stock products that are the aerosol grade of another product get no position of their own.
 */
export function buildPositions(products: Product[]): PositionModel {
  const aerosolGrades = new Set(
    products.map((p) => p.aerosolGradeProduct).filter((x): x is string => !!x),
  );
  const rows: RfcRowDef[] = [];
  const positions: PositionDef[] = [];
  const totals: TotalDef[] = [];
  const stockComponents = new Set<string>();

  const ordered = [...products].sort(
    (a, b) =>
      (a.stockOrder ?? Number.MAX_SAFE_INTEGER) - (b.stockOrder ?? Number.MAX_SAFE_INTEGER) ||
      a.name.localeCompare(b.name),
  );
  for (const p of ordered) {
    if (!p.isStock || aerosolGrades.has(p.name)) continue;
    stockComponents.add(p.name);

    const add = (key: string, kind: PositionDef["kind"], totalKey: string | null) => {
      const def: PositionDef = { key, product: p.name, kind, totalKey };
      positions.push(def);
      rows.push({ isTotal: false, ...def });
      return key;
    };

    if (p.splitEuCn) {
      const totalKey = `${p.name} Total`;
      const members = [add(`${p.name} EU`, "EU", totalKey), add(`${p.name} CN`, "CN", totalKey)];
      const total: TotalDef = { key: totalKey, product: p.name, members };
      totals.push(total);
      rows.push({ isTotal: true, ...total });
    } else if (p.aerosolGradeProduct) {
      const totalKey = `${p.name} Total`;
      const members = [
        add(p.name, "refrigerant", totalKey),
        add(p.aerosolGradeProduct, "aerosol", totalKey),
      ];
      const total: TotalDef = { key: totalKey, product: p.name, members };
      totals.push(total);
      rows.push({ isTotal: true, ...total });
    } else {
      add(p.name, "simple", null);
    }
  }
  return { rows, positions, stockComponents, totals };
}
