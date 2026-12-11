import { describe, expect, it } from "vitest";
import { formats } from "@/i18n/formats";

const fmt = (locale: string, name: keyof typeof formats.number, n: number) =>
  new Intl.NumberFormat(locale, formats.number[name]).format(n);

describe("number formats", () => {
  it("es: 1.234,5", () => {
    expect(fmt("es", "decimal1", 1234.5)).toBe("1.234,5");
  });
  it("en: 1,234.5", () => {
    expect(fmt("en", "decimal1", 1234.5)).toBe("1,234.5");
  });
  it("es groups 4-digit integers too", () => {
    expect(fmt("es", "integer", 1234)).toBe("1.234");
  });
});

describe("message files", () => {
  it("es and en have identical keys", async () => {
    const keys = (o: object, p = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === "object" && v !== null ? keys(v, `${p}${k}.`) : [`${p}${k}`],
      );
    const es = (await import("@/i18n/messages/es.json")).default;
    const en = (await import("@/i18n/messages/en.json")).default;
    expect(keys(en).sort()).toEqual(keys(es).sort());
  });
});
