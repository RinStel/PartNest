import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { InventoryPage } from "../features/inventory/InventoryPage";
import { BomAnalysisTable } from "../features/projects/BomAnalysisTable";
import { ComponentTray } from "../features/welding/ComponentTray";
import type { ComponentProps } from "react";

afterEach(cleanup);

it("filters inventory without querying again and can return to the complete list", async () => {
  const part = { category: "", package: "", manufacturer: "", mpn: "", lcsc_code: "", note: "", version: 1 };
  const api = { listParts: vi.fn().mockResolvedValue([
    { ...part, id: "a", name: "MCU", quantity: 3, box_id: 1, slot: "A0" },
    { ...part, id: "b", name: "LED", quantity: 0, box_id: null, slot: null },
  ]), createPart: vi.fn(), updatePart: vi.fn(), adjustStock: vi.fn() };
  render(<MemoryRouter><InventoryPage api={api} /></MemoryRouter>);
  await screen.findByText("MCU");
  const filters = within(screen.getByRole("group", { name: "库存视图" }));
  expect(filters.getAllByRole("button")).toHaveLength(2);
  expect(filters.getByRole("button", { name: /全部器件\s*2/ })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(filters.getByRole("button", { name: /零库存\s*1/ }));
  expect(screen.queryByText("MCU")).not.toBeInTheDocument();
  expect(screen.getByText("LED")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "清除筛选" }));
  expect(screen.getByText("MCU")).toBeInTheDocument();
  expect(api.listParts).toHaveBeenCalledTimes(1);
});

it("narrows BOM analysis to actionable shortages or unconfirmed matches", () => {
  type Row = ComponentProps<typeof BomAnalysisTable>["rows"][number];
  const row: Row = { confirmed: false, componentKey: "", name: "", status: "none", value: "", package: "", required: 1, stock: 1, shortage: 0, match: { kind: "none" } };
  render(<BomAnalysisTable onConfirmMatch={vi.fn()} rows={[
    { ...row, componentKey: "a", name: "covered", status: "exact" },
    { ...row, componentKey: "b", name: "missing", status: "exact", shortage: 1 },
    { ...row, componentKey: "c", name: "review", status: "candidate" },
  ]} />);
  const filters = within(screen.getByRole("group", { name: "分析视图" }));
  fireEvent.click(filters.getByRole("button", { name: /缺料/ }));
  expect(screen.getByText("missing")).toBeInTheDocument();
  expect(screen.queryByText("covered")).not.toBeInTheDocument();
  fireEvent.click(filters.getByRole("button", { name: /待核对/ }));
  expect(screen.getByText("review")).toBeInTheDocument();
  expect(screen.queryByText("missing")).not.toBeInTheDocument();
});

it("finds an actual designator and preserves the existing keyboard selection path", () => {
  const select = vi.fn();
  const group = { component_key:"a", name:"LED", value:"", package:"0603", manufacturer:"", mpn:"", lcsc_code:"", quantity:1, designators:["D17"], placements:[], extra_fields:{} };
  render(<ComponentTray groups={[group, { ...group, component_key:"b", designators:["D20"] }]}
    side="top" activeComponentKey={null} widths={{component:160,package:90,quantity:80,side:80}}
    onResizeStart={vi.fn()} onResizeKey={vi.fn()} onSelectDesignators={select} collapsed={false} onToggle={vi.fn()} />);
  const search = screen.getByRole("searchbox", {name:"筛选 BOM 器件"});
  fireEvent.change(search, {target:{value:"d17"}});
  expect(screen.queryByTestId("tray-row-b")).not.toBeInTheDocument();
  fireEvent.keyDown(screen.getByTestId("tray-row-a"), { key:"Enter" });
  expect(select).toHaveBeenCalledWith(["D17"]);
  fireEvent.change(search,{target:{value:"absent"}});
  expect(screen.getByText("没有匹配的器件")).toBeInTheDocument();
});
