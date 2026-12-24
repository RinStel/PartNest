import { describe, expect, it } from "vitest";
import type { BomGroup, Part } from "../../app/contracts";
import { createAnalysisRows } from "./bomAnalysis";

const group = (overrides: Partial<BomGroup> = {}): BomGroup => ({
  component_key: "lcsc:C123", name: "IC", value: "", package: "QFN", manufacturer: "",
  mpn: "", lcsc_code: "C123", quantity: 4, designators: [], placements: [], extra_fields: {}, ...overrides,
});
const part: Part = {
  id: "p", name: "IC", category: "", package: "QFN", manufacturer: "", mpn: "X1", lcsc_code: "C123",
  quantity: 5, box_id: 1, slot: "A0", note: "", version: 1,
};

describe("BOM analysis", () => {
  it("shares one stock quantity across LCSC and MPN matches", () => {
    const bom = { source_name: "test.csv", groups: [
      group({ lcsc_code: "c123" }),
      group({ component_key: "mpn:X1", lcsc_code: "", mpn: "X1" }),
    ] };
    const rows = createAnalysisRows(bom, [part]);
    expect(rows.map((row) => row.partId)).toEqual(["p", "p"]);
    expect(rows.map((row) => row.stock)).toEqual([5, 1]);
    expect(rows.map((row) => row.shortage)).toEqual([0, 3]);
  });

  it("does not reserve stock for unconfirmed candidates or label automatic matches as confirmed", () => {
    const bom = { source_name: "test.csv", groups: [
      group({ component_key: "candidate", lcsc_code: "" }),
      group(),
    ] };
    const unresolved = createAnalysisRows(bom, [part]);
    expect(unresolved.map((row) => row.shortage)).toEqual([4, 0]);
    expect(unresolved[0].status).toBe("candidate");
    const confirmed = createAnalysisRows(bom, [part], { candidate: "p" });
    expect(confirmed.map((row) => row.shortage)).toEqual([0, 3]);
    expect(confirmed.map((row) => row.confirmed)).toEqual([true, false]);
  });
});
