import { z } from "zod";

/** What the calculator sends (confirm and draft export): inputs only, the server recomputes. */
const money = z.number().finite().min(0).max(1e6);
const fraction = z.number().finite().min(0).max(1);

export const quoteHeaderSchema = z.object({
  companyId: z.string().uuid(),
  language: z.enum(["es", "en"]),
  incoterm: z.string().trim().min(1).max(10).nullable(),
  place: z.string().trim().max(80).nullable(),
  expectedDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((s) => s >= "2020-01-01" && s <= "2040-12-31"),
  notes: z.string().trim().max(500).nullable(),
  /** freight of the whole offer, € (0 = included) */
  freightEur: money,
  /** general terms and conditions of sale of this offer (the company's text unless changed) */
  terms: z.string().max(8000),
});

export const quoteLineSchema = z.object({
  product: z.string().min(1).max(100),
  formatCode: z.string().max(20).nullable(),
  /** kg = packages × kgPerPackage (the server derives it) */
  packages: z.number().int().gt(0).max(1e5),
  kgPerPackage: z.number().finite().gt(0).max(1e5),
  /** gas price per kg, EU quota fee and IGF excluded */
  gasPrice: money,
  chargeFee: z.boolean(),
  chargeIgf: z.boolean(),
  royalty: money,
  containers: z.number().finite().min(0).max(1000),
  costPerContainer: money,
  cnPct: z.record(z.string().max(100), fraction),
  aerosolPct: fraction.nullable(),
  include: z.boolean(),
});

export const quotePayloadSchema = z.object({
  header: quoteHeaderSchema,
  lines: z.array(quoteLineSchema).min(1).max(60),
});

export type QuotePayload = z.infer<typeof quotePayloadSchema>;
export type QuoteLinePayload = z.infer<typeof quoteLineSchema>;
