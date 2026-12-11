import { describe, expect, it } from "vitest";
import { runEngine } from "@/engine";
import { CURRENT_MONTH, hasGoldenData, parsedWorkbook } from "./load";

describe.skipIf(!hasGoldenData)("performance", () => {
  it("full engine run with the real data takes < 300 ms", async () => {
    const { input } = await parsedWorkbook();
    runEngine(input, { currentMonth: CURRENT_MONTH }); // warm-up (JIT)
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      runEngine(input, { currentMonth: CURRENT_MONTH });
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    console.log(
      "engine ms (min/median/max):",
      times[0]!.toFixed(0),
      times[2]!.toFixed(0),
      times[4]!.toFixed(0),
    );
    expect(times[2]!).toBeLessThan(300);
  });
});
