import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatFraction,
  formatNumber,
  matchOption,
  parseBoolean,
  parseDate,
  parseFraction,
  parseNumber,
} from "@/components/grid/parsers";

describe("parseNumber", () => {
  it.each([
    ["1.234,5", "es", 1234.5],
    ["1,234.5", "en", 1234.5],
    ["1234.5", "en", 1234.5],
    ["12,5", "es", 12.5],
    ["1.234", "es", 1234], // thousands in Spanish
    ["1.234", "en", 1.234], // decimal in English
    ["1,234", "en", 1234],
    ["1.234.567", "es", 1234567],
    ["1,234,567.89", "en", 1234567.89],
    ["-3,5", "es", -3.5],
    ["  27 ", "es", 27],
    ["27 €", "es", 27],
    ["0,75", "es", 0.75],
  ] as const)("%s (%s) → %s", (text, locale, expected) => {
    expect(parseNumber(text, locale)).toBe(expected);
  });
  it("empty → null, garbage → undefined", () => {
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("   ")).toBeNull();
    expect(parseNumber("abc")).toBeUndefined();
    expect(parseNumber("12a")).toBeUndefined();
  });
});

describe("parseFraction", () => {
  it.each([
    ["70 %", 0.7],
    ["70%", 0.7],
    ["0,7", 0.7],
    ["0.7", 0.7],
    ["1", 1],
    ["50", 0.5],
    ["1%", 0.01],
    ["100%", 1],
    ["0", 0],
  ] as const)("%s → %s", (text, expected) => {
    expect(parseFraction(text, "es")).toBeCloseTo(expected, 10);
  });
  it("above 100 stays out of range so validation can flag it", () => {
    expect(parseFraction("150")).toBe(150);
    expect(parseFraction("")).toBeNull();
    expect(parseFraction("x")).toBeUndefined();
  });
});

describe("parseDate / formatDate", () => {
  it.each([
    ["2027-03-15", "es", "2027-03-15"],
    ["15/03/2027", "es", "2027-03-15"],
    ["5/3/2027", "es", "2027-03-05"],
    ["15-03-2027", "es", "2027-03-15"],
    ["15.03.27", "es", "2027-03-15"],
    ["3/15/2027", "en", "2027-03-15"],
    ["2027-03-15T00:00:00", "en", "2027-03-15"],
  ] as const)("%s (%s) → %s", (text, locale, expected) => {
    expect(parseDate(text, locale)).toBe(expected);
  });
  it("rejects impossible dates", () => {
    expect(parseDate("31/02/2027", "es")).toBeUndefined();
    expect(parseDate("32/01/2027", "es")).toBeUndefined();
    expect(parseDate("hoy")).toBeUndefined();
    expect(parseDate("")).toBeNull();
  });
  it("formats per locale", () => {
    expect(formatDate("2027-03-15", "es")).toBe("15/03/2027");
    expect(formatDate("2027-03-15", "en")).toBe("2027-03-15");
    expect(formatDate(null)).toBe("");
  });
});

describe("formatting and options", () => {
  it("numbers follow the locale", () => {
    expect(formatNumber(1234.5, "es", 1)).toBe("1.234,5");
    expect(formatNumber(1234.5, "en", 1)).toBe("1,234.5");
    expect(formatNumber(1234, "es")).toBe("1.234");
    expect(formatNumber(null, "es")).toBe("");
  });
  it("fractions show as percentages", () => {
    expect(formatFraction(0.7, "es")).toBe("70 %");
    expect(formatFraction(0.255, "es")).toBe("25,5 %");
  });
  it("matchOption is lenient with case and accents, strict otherwise", () => {
    expect(matchOption("purchase order", ["Purchase Order", "Delivered"])).toBe("Purchase Order");
    expect(matchOption("Cámara", ["Camara"])).toBe("Camara");
    expect(matchOption("nope", ["a", "b"])).toBeUndefined();
    expect(matchOption("", ["a"])).toBeNull();
  });
  it("booleans", () => {
    expect(parseBoolean("Yes")).toBe(true);
    expect(parseBoolean("sí")).toBe(true);
    expect(parseBoolean("No")).toBe(false);
    expect(parseBoolean("maybe")).toBeUndefined();
  });
});
