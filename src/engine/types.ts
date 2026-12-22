// ---------- Master data & inputs (what the database stores) ----------

export type Basis = "Confirmed" | "Forecast" | "Pipeline" | "Lost" | "Opening" | "Adjustment";
export type Origin = "EU" | "CN";
export type Category = "HFC" | "HFO" | "HC" | "Others";
export type PurchaseType = "Purchase" | "Opening" | "Adjustment";
export type SaleType = "Sale" | "Adjustment";
export type Channel = "Integration" | "Distribution";

export interface StatusDef {
  name: string;
  basis: Exclude<Basis, "Opening" | "Adjustment">;
  probability: number;
}

export interface MarketDef {
  name: string;
  channel: Channel;
}

export interface Product {
  name: string;
  tradeName: string | null;
  /** ISO 817 / ASHRAE 34 safety class (A1, A2L, A2, A3); null = not filled in yet */
  safetyClass: string | null;
  category: Category;
  isStock: boolean;
  /** display order of stock positions in the RFC (null = after the ordered ones, by name) */
  stockOrder: number | null;
  splitEuCn: boolean;
  /** 0–1 */
  defaultEuPct: number | null;
  gwp: number | null;
  stdCost: number | null;
  /** component name → share (0–1). Stock and base non-stock components. */
  recipe: Record<string, number>;
  /** Name of the aerosol-grade product of this product (R-1234ze → R-1234ze (A)). */
  aerosolGradeProduct: string | null;
}

export interface PurchaseInput {
  id: string;
  type: PurchaseType;
  rep: string | null;
  orderDate: string | null;
  deliveryDate: string | null;
  product: string;
  reclaimed: boolean;
  qty: number | null;
  origin: Origin | null;
  supplier: string | null;
  price: number | null;
  incoterm: string | null;
  status: string | null;
  prob: number | null;
  notes: string | null;
  /** origin of the line (Excel column AS), informational */
  source?: string | null;
  /** `updated_at` of the stored row (optimistic concurrency); absent for lines not yet saved */
  updatedAt?: string | null;
}

export interface SaleInput {
  id: string;
  type: SaleType;
  rep: string | null;
  date: string | null;
  product: string;
  reclaimed: boolean;
  qty: number | null;
  market: string | null;
  /** the line's channel; null/absent = the market's channel */
  channel?: Channel | null;
  customer: string | null;
  price: number | null;
  incoterm: string | null;
  status: string | null;
  prob: number | null;
  /** % EU per split component (component name → 0–1); absent/null = use default */
  euPct: Record<string, number | null>;
  aerosolPct: number | null;
  notes: string | null;
  /** `updated_at` of the stored row (optimistic concurrency) */
  updatedAt?: string | null;
}

export interface Settings {
  /** `YYYY-MM-DD` (first day of the RFC year) */
  openingDate: string;
  /** `YYYY-MM-DD` override of the current month (null/absent = use today) */
  currentMonthOverride?: string | null;
  /** null = disabled */
  pipelineThreshold: number | null;
  /** year → annual F-Gas quota in tCO2eq (null/absent = not set) */
  quotas: Record<number, number | null>;
}

export interface EngineInput {
  settings: Settings;
  statuses: StatusDef[];
  markets: MarketDef[];
  products: Product[];
  purchases: PurchaseInput[];
  sales: SaleInput[];
}

export interface EngineOptions {
  /** First day of the current month, `YYYY-MM-01`. Injectable for determinism. */
  currentMonth: string;
  /**
   * Whether Adjustment lines consume Forecast lines of the same key (business decision
   * 2026-12-11, DOMAIN_RULES R5). The original Excel did not do this; golden tests use `false`.
   */
  adjustmentsConsumeForecast?: boolean;
}

// ---------- Computed lines ----------

/** kg per stock position; `null` = pending (e.g. missing Opening qty or aerosol %). */
export type PositionKg = Record<string, number | null>;

export interface PurchaseLine extends PurchaseInput {
  category: Category | "";
  monthKey: string | null;
  year: number | null;
  month: number | null;
  basis: Basis | "";
  effProb: number;
  amount: number;
  weightedAmount: number;
  countedKg: number;
  countedAmount: number;
  tco2eq: number;
  quotaTco2eq: number;
  positions: PositionKg;
}

export type SalesOrigin = "EU" | "CN" | "Mixed" | "n/a";

export interface SaleLine extends Omit<SaleInput, "channel"> {
  /** effective channel: the line's own, else the market's */
  channel: Channel | "";
  category: Category | "";
  productKey: string;
  monthKey: string | null;
  year: number | null;
  month: number | null;
  basis: Basis | "";
  effProb: number;
  amount: number;
  weightedAmount: number;
  countedKg: number;
  countedAmount: number;
  tco2eq: number;
  quotaTco2eq: number;
  positions: PositionKg;
  salesOrigin: SalesOrigin;
  /** false when the recipe contains ze and the aerosol fraction is not a number in [0,1] */
  zeValid: boolean;
  cost: number | null;
  margin: number | null;
  marginPct: number | null;
}

// ---------- Positions & RFC ----------

export interface PositionDef {
  key: string;
  /** stock product the position belongs to */
  product: string;
  kind: "EU" | "CN" | "simple" | "refrigerant" | "aerosol";
  /** key of the Total row it belongs to, if any */
  totalKey: string | null;
}

export interface TotalDef {
  key: string;
  product: string;
  members: string[];
}

export type RfcRowDef = ({ isTotal: false } & PositionDef) | ({ isTotal: true } & TotalDef);

export type MonthStatus =
  "Pending opening stock" | "Pending aerosol %" | "Pending cost" | "BREAK" | "OK";

export interface MonthFlow {
  monthKey: string;
  /** all in tonnes (t) except wac (€/kg) and stockValue (k€) */
  opening: number | null;
  purchasesConfirmed: number | null;
  purchasesForecast: number | null;
  adjustmentsIn: number | null;
  salesConfirmed: number | null;
  salesForecast: number | null;
  adjustmentsOut: number | null;
  reclaimedSales: number | null;
  closing: number | null;
  wac: number | null;
  stockValue: number | null;
  status: MonthStatus;
}

export interface RfcSummary {
  /** first month with round(closing, 3) < 0 */
  firstBreakMonth: string | null;
  minStock: number | null;
  minMonth: string | null;
}

export interface RfcRow {
  def: RfcRowDef;
  months: MonthFlow[];
  wacOpen: number | null;
  /** true when an Opening line exists but every Opening qty is 0 (stock pending inventory) */
  openingPendingInventory: boolean;
  summary: RfcSummary;
}

export interface RfcResult {
  months: string[];
  rows: RfcRow[];
  /** positions only (no totals) */
  positions: PositionDef[];
}

// ---------- Products ----------

export interface ProductCalc {
  name: string;
  costRef: number | null;
  nonStockCost: number | null;
  selfPct: number;
  recipeTotal: number;
}

// ---------- Movements ----------

export type MovementType = "Purchase" | "Opening" | "Adjustment in" | "Sale" | "Adjustment out";

export interface Movement {
  source: "Purchases" | "Sales";
  lineId: string;
  type: MovementType;
  date: string;
  monthKey: string;
  year: number;
  month: number;
  product: string;
  productKey: string;
  category: Category | "";
  reclaimed: boolean;
  company: string | null;
  rep: string | null;
  market: string | null;
  channel: Channel | "";
  origin: string | null;
  incoterm: string | null;
  status: string | null;
  basis: Basis | "";
  qtyKg: number;
  price: number | null;
  amount: number;
  countedKg: number;
  countedAmount: number;
  weightedAmount: number;
  cost: number | null;
  margin: number | null;
  tco2eq: number;
  quotaTco2eq: number;
  notes: string | null;
}
