/**
 * Permission matrix (docs/PLAN.md). Single place for the app side; the database enforces the same
 * rules with RLS (supabase/migrations/*_rls.sql) – keep both in sync.
 */
/** `cotizador`: only the quotation tool (build and confirm offers) and their own account. */
export const ROLES = ["admin", "compras", "comercial", "consulta", "cotizador"] as const;
export type Role = (typeof ROLES)[number];

export type PurchaseType = "Purchase" | "Opening" | "Adjustment";
export type SaleType = "Sale" | "Adjustment";

export const PERMISSIONS = {
  purchaseTypes: {
    admin: ["Purchase", "Opening", "Adjustment"],
    compras: ["Purchase", "Adjustment"],
    comercial: [],
    consulta: [],
    cotizador: [],
  },
  saleTypes: {
    admin: ["Sale", "Adjustment"],
    compras: ["Adjustment"],
    comercial: ["Sale"],
    consulta: [],
    cotizador: [],
  },
  companies: { admin: true, compras: true, comercial: true, consulta: false, cotizador: false },
  masterData: { admin: true, compras: false, comercial: false, consulta: false, cotizador: false }, // products, recipes, lists, statuses, settings, quotas
  users: { admin: true, compras: false, comercial: false, consulta: false, cotizador: false },
  yearClose: { admin: true, compras: false, comercial: false, consulta: false, cotizador: false },
  // quotation tool (phase 12): calculate + confirm offers; the cost table is master data
  quotes: { admin: true, compras: false, comercial: true, consulta: false, cotizador: true },
  quoteCosts: { admin: true, compras: false, comercial: false, consulta: false, cotizador: false },
} as const satisfies {
  purchaseTypes: Record<Role, readonly PurchaseType[]>;
  saleTypes: Record<Role, readonly SaleType[]>;
  companies: Record<Role, boolean>;
  masterData: Record<Role, boolean>;
  users: Record<Role, boolean>;
  yearClose: Record<Role, boolean>;
  quotes: Record<Role, boolean>;
  quoteCosts: Record<Role, boolean>;
};

export const canEditPurchaseType = (role: Role, type: PurchaseType) =>
  (PERMISSIONS.purchaseTypes[role] as readonly PurchaseType[]).includes(type);
export const canEditSaleType = (role: Role, type: SaleType) =>
  (PERMISSIONS.saleTypes[role] as readonly SaleType[]).includes(type);
export const canEditCompanies = (role: Role) => PERMISSIONS.companies[role];
export const canEditMasterData = (role: Role) => PERMISSIONS.masterData[role];
export const canManageUsers = (role: Role) => PERMISSIONS.users[role];
export const canCloseYear = (role: Role) => PERMISSIONS.yearClose[role];
export const canEditQuotes = (role: Role) => PERMISSIONS.quotes[role];
export const canEditQuoteCosts = (role: Role) => PERMISSIONS.quoteCosts[role];

/**
 * The quote-only role sees the quotation tool without anything internal: no costs, margins, CN split,
 * quota or other screens. The server also withholds that data from the browser and the database
 * gives the role no read access (migration `role_cotizador`).
 */
export const isQuoteOnly = (role: Role) => role === "cotizador";
