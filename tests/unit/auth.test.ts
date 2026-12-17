import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import {
  createUserSchema,
  loginSchema,
  newPasswordSchema,
  updateUserSchema,
} from "@/lib/auth/schemas";
import {
  PERMISSIONS,
  canCloseYear,
  canEditPurchaseType,
  canEditQuoteCosts,
  canEditQuotes,
  canEditSaleType,
  canManageUsers,
  isQuoteOnly,
} from "@/lib/permissions";

describe("safeNextPath", () => {
  it("allows same-site relative paths", () => {
    expect(safeNextPath("/rfc?year=2027")).toBe("/rfc?year=2027");
  });
  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "javascript:alert(1)",
    "",
    null,
    undefined,
    5,
  ])("rejects %s", (v) => expect(safeNextPath(v)).toBe("/dashboard"));
  it("never redirects back into the auth pages", () => {
    expect(safeNextPath("/login")).toBe("/dashboard");
    expect(safeNextPath("/auth/callback?code=1")).toBe("/dashboard");
  });
});

describe("auth schemas", () => {
  it("login needs a valid email and a password", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "nope", password: "x" }).success).toBe(false);
  });
  it("new password: min 8 and confirmation", () => {
    expect(newPasswordSchema.safeParse({ password: "12345678", confirm: "12345678" }).success).toBe(
      true,
    );
    expect(newPasswordSchema.safeParse({ password: "1234567", confirm: "1234567" }).success).toBe(
      false,
    );
    const r = newPasswordSchema.safeParse({ password: "12345678", confirm: "87654321" });
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0]!.message).toBe("passwordMismatch");
  });
  it("create user only accepts known roles", () => {
    const base = { email: "a@b.co", password: "12345678" };
    expect(createUserSchema.safeParse({ ...base, role: "comercial" }).success).toBe(true);
    expect(createUserSchema.safeParse({ ...base, role: "superuser" }).success).toBe(false);
  });
  it("update user validates ids", () => {
    expect(updateUserSchema.safeParse({ id: "not-a-uuid", active: false }).success).toBe(false);
    expect(updateUserSchema.safeParse({ id: crypto.randomUUID(), repId: null }).success).toBe(true);
  });
});

describe("permission matrix", () => {
  it("purchases", () => {
    expect(canEditPurchaseType("admin", "Opening")).toBe(true);
    expect(canEditPurchaseType("compras", "Opening")).toBe(false);
    expect(canEditPurchaseType("compras", "Purchase")).toBe(true);
    expect(canEditPurchaseType("comercial", "Purchase")).toBe(false);
    expect(canEditPurchaseType("consulta", "Adjustment")).toBe(false);
  });
  it("sales", () => {
    expect(canEditSaleType("comercial", "Sale")).toBe(true);
    expect(canEditSaleType("comercial", "Adjustment")).toBe(false);
    expect(canEditSaleType("compras", "Adjustment")).toBe(true);
    expect(canEditSaleType("compras", "Sale")).toBe(false);
  });
  it("only admin manages users and closes the year", () => {
    for (const r of ["compras", "comercial", "consulta"] as const) {
      expect(canManageUsers(r)).toBe(false);
      expect(canCloseYear(r)).toBe(false);
    }
    expect(canManageUsers("admin") && canCloseYear("admin")).toBe(true);
    expect(PERMISSIONS.companies.consulta).toBe(false);
  });
  it("cotizador: quotation tool only, nothing else", () => {
    expect(canEditQuotes("cotizador")).toBe(true);
    expect(isQuoteOnly("cotizador")).toBe(true);
    expect(isQuoteOnly("comercial")).toBe(false);
    expect(canEditQuoteCosts("cotizador")).toBe(false);
    expect(canEditPurchaseType("cotizador", "Purchase")).toBe(false);
    expect(canEditSaleType("cotizador", "Sale")).toBe(false);
    expect(canManageUsers("cotizador") || canCloseYear("cotizador")).toBe(false);
    expect(PERMISSIONS.companies.cotizador || PERMISSIONS.masterData.cotizador).toBe(false);
  });
});
