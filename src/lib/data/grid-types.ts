import type {
  Basis,
  Category,
  Channel,
  MarketDef,
  Origin,
  PurchaseType,
  SaleType,
  SalesOrigin,
  StatusDef,
  ValidationData,
} from "@/engine";
import type { Role } from "@/lib/permissions";

/** Client-safe shapes shared by the server (route handlers, pages) and the grids. */

export interface ProductMaster {
  name: string;
  category: Category;
  /** split EU/CN components of the recipe (sales ask for their % EU) */
  splitComponents: string[];
  /** the recipe contains ze (sales ask for the aerosol %) and the product is not itself ze */
  needsAerosolPct: boolean;
}

export interface GridMasters {
  products: ProductMaster[];
  /** every company with its role and the channel proposed on its sale lines */
  companies: Array<{ name: string; role: string | null; defaultChannel?: Channel | null }>;
  reps: string[];
  statuses: StatusDef[];
  markets: MarketDef[];
  incoterms: string[];
  /** the 5 components that have a % EU column in Sales */
  splitProducts: string[];
  validation: ValidationData;
  openingDate: string;
  currentMonth: string;
}

export interface PurchaseRow {
  id: string;
  /** `updated_at` as loaded (optimistic concurrency); null for a row that is not saved yet */
  updatedAt: string | null;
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
  // calculated by the engine (read-only)
  category: Category | "";
  basis: Basis | "";
  effProb: number;
  amount: number;
  countedKg: number;
  countedAmount: number;
  tco2eq: number;
  quotaTco2eq: number;
  positions: Record<string, number | null>;
}

export interface SaleRow {
  id: string;
  updatedAt: string | null;
  type: SaleType;
  rep: string | null;
  date: string | null;
  product: string;
  reclaimed: boolean;
  qty: number | null;
  market: string | null;
  customer: string | null;
  price: number | null;
  incoterm: string | null;
  status: string | null;
  prob: number | null;
  /** % EU per split component (0–1); missing/null = component default */
  euPct: Record<string, number | null>;
  aerosolPct: number | null;
  notes: string | null;
  /** editable; "" = the market's channel (the engine returns the effective one) */
  channel: Channel | "";
  // calculated by the engine (read-only)
  category: Category | "";
  productKey: string;
  basis: Basis | "";
  effProb: number;
  amount: number;
  weightedAmount: number;
  countedKg: number;
  countedAmount: number;
  positions: Record<string, number | null>;
  salesOrigin: SalesOrigin;
  cost: number | null;
  margin: number | null;
  marginPct: number | null;
}

export type GridRange = "current" | "all";

export interface GridPayload<R> {
  rows: R[];
  masters: GridMasters;
  role: Role;
  range: GridRange;
  /** rows in the table regardless of the range filter */
  total: number;
}
