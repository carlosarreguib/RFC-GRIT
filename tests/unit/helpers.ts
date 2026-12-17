import {
  runEngine,
  type EngineInput,
  type EngineResult,
  type Product,
  type PurchaseInput,
  type SaleInput,
} from "@/engine";

export const product = (name: string, over: Partial<Product> = {}): Product => ({
  name,
  tradeName: null,
  safetyClass: null,
  category: "HFC",
  isStock: false,
  stockOrder: null,
  splitEuCn: false,
  defaultEuPct: null,
  gwp: 0,
  stdCost: null,
  recipe: {},
  aerosolGradeProduct: null,
  ...over,
});

export const PRODUCTS: Product[] = [
  product("R-134a", {
    isStock: true,
    stockOrder: 0,
    splitEuCn: true,
    defaultEuPct: 1,
    gwp: 1430,
    recipe: { "R-134a": 1 },
  }),
  product("R-410A", {
    isStock: true,
    stockOrder: 1,
    splitEuCn: true,
    defaultEuPct: 1,
    gwp: 2088,
    recipe: { "R-410A": 1 },
  }),
  product("R-1234ze", {
    isStock: true,
    stockOrder: 2,
    category: "HFO",
    gwp: 7,
    recipe: { "R-1234ze": 1 },
    aerosolGradeProduct: "R-1234ze (A)",
  }),
  product("R-1234ze (A)", {
    isStock: true,
    stockOrder: 3,
    category: "HFO",
    gwp: 7,
    recipe: { "R-1234ze": 1 },
  }),
  product("R-1234yf", {
    isStock: true,
    stockOrder: 4,
    category: "HFO",
    gwp: 1,
    recipe: { "R-1234yf": 1 },
  }),
  product("R-143a", { gwp: 4470 }),
  product("R-290", { category: "HC", gwp: 3 }),
  // mixture: 50 % R-134a, 20 % ze, 30 % R-143a (non-stock)
  product("MIX", { gwp: 1000, recipe: { "R-134a": 0.5, "R-1234ze": 0.2, "R-143a": 0.3 } }),
  // 10 % R-290 (≥ 5 %), 2 % R-143a (< 5 %), rest is the product itself (non-stock)
  product("HC-MIX", { category: "HC", gwp: 5, recipe: { "R-290": 0.1, "R-143a": 0.02 } }),
];

export const BASE_INPUT: EngineInput = {
  settings: { openingDate: "2027-01-01", pipelineThreshold: 0.6, quotas: { 2026: 100000 } },
  statuses: [
    { name: "Request", basis: "Pipeline", probability: 0.1 },
    { name: "Quotation", basis: "Pipeline", probability: 0.3 },
    { name: "Agreement", basis: "Pipeline", probability: 0.7 },
    { name: "Forecast", basis: "Forecast", probability: 1 },
    { name: "Purchase Order", basis: "Confirmed", probability: 1 },
    { name: "Delivered", basis: "Confirmed", probability: 1 },
    { name: "Lost", basis: "Lost", probability: 0 },
  ],
  markets: [
    { name: "ES/PT", channel: "Integration" },
    { name: "EU", channel: "Distribution" },
  ],
  products: PRODUCTS,
  purchases: [],
  sales: [],
};

let seq = 0;
export const purchase = (over: Partial<PurchaseInput> = {}): PurchaseInput => ({
  id: `P${++seq}`,
  type: "Purchase",
  rep: null,
  orderDate: null,
  deliveryDate: "2027-03-15",
  product: "R-134a",
  reclaimed: false,
  qty: 1000,
  origin: "EU",
  supplier: "Sup",
  price: 10,
  incoterm: null,
  status: "Delivered",
  prob: null,
  notes: null,
  ...over,
});

export const sale = (over: Partial<SaleInput> = {}): SaleInput => ({
  id: `S${++seq}`,
  type: "Sale",
  rep: null,
  date: "2027-03-10",
  product: "R-134a",
  reclaimed: false,
  qty: 500,
  market: "ES/PT",
  customer: "Cust",
  price: 20,
  incoterm: null,
  status: "Delivered",
  prob: null,
  euPct: {},
  aerosolPct: null,
  notes: null,
  ...over,
});

export const opening = (product: string, qty: number | null, over: Partial<PurchaseInput> = {}) =>
  purchase({
    type: "Opening",
    deliveryDate: "2027-01-01",
    product,
    qty,
    status: null,
    supplier: null,
    ...over,
  });

export function run(
  data: { purchases?: PurchaseInput[]; sales?: SaleInput[]; input?: Partial<EngineInput> },
  currentMonth = "2027-03-01",
  adjustmentsConsumeForecast = true,
): EngineResult {
  return runEngine(
    { ...BASE_INPUT, ...data.input, purchases: data.purchases ?? [], sales: data.sales ?? [] },
    { currentMonth, adjustmentsConsumeForecast },
  );
}

export const closing = (r: EngineResult, key: string) =>
  r.rfc.rows.find((x) => x.def.key === key)!.months.map((m) => m.closing);
export const rowOf = (r: EngineResult, key: string) => r.rfc.rows.find((x) => x.def.key === key)!;
