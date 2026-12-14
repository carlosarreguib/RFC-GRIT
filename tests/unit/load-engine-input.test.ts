import { describe, expect, it } from "vitest";
import { PAGE_SIZE, fetchAll } from "@/lib/data/load-engine-input";

/** A fake PostgREST table: returns at most PAGE_SIZE rows per request, like the real one. */
const fakeTable = (total: number) => {
  const calls: Array<[number, number]> = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    const rows = Array.from(
      { length: Math.max(0, Math.min(to, total - 1) - from + 1) },
      (_, i) => from + i,
    );
    return { data: rows, error: null, count: total };
  };
  return { page, calls };
};

describe("fetchAll (PostgREST returns at most 1000 rows per request)", () => {
  it("returns every row of a table bigger than one page, in order", async () => {
    const t = fakeTable(7091);
    const rows = await fetchAll(t.page);
    expect(rows).toHaveLength(7091);
    expect(rows).toEqual(Array.from({ length: 7091 }, (_, i) => i));
    expect(t.calls).toHaveLength(8);
  });
  it("makes a single request for a small table", async () => {
    const t = fakeTable(66);
    expect(await fetchAll(t.page)).toHaveLength(66);
    expect(t.calls).toEqual([[0, PAGE_SIZE - 1]]);
  });
  it("handles an exact multiple of the page size and an empty table", async () => {
    expect(await fetchAll(fakeTable(2000).page)).toHaveLength(2000);
    expect(await fetchAll(fakeTable(0).page)).toEqual([]);
  });
  it("propagates database errors", async () => {
    await expect(
      fetchAll(async () => ({ data: null, error: { message: "boom" }, count: null })),
    ).rejects.toThrow("boom");
  });
});
