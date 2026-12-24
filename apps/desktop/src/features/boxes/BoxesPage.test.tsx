import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { BoxesPage } from "./BoxesPage";

afterEach(cleanup);
const box = { id: 1, name: "抽屉盒", rows: 2, cols: 4, occupied_slots: ["A0"] };
const part = { id: "part-1", name: "10k", category: "resistor", package: "0603", manufacturer: "", mpn: "", lcsc_code: "", quantity: 8, box_id: 1, slot: "A0", note: "", version: 1 };

describe("BoxesPage", () => {
  it("splits box list and slot workspace and maps occupied slot details", async () => {
    const api = { listBoxes: vi.fn().mockResolvedValue([box]), listParts: vi.fn().mockResolvedValue([part]), createBox: vi.fn(), resizeBox: vi.fn() };
    render(<MemoryRouter><BoxesPage api={api} /></MemoryRouter>);
    expect((await screen.findAllByText("抽屉盒")).length).toBeGreaterThan(0);
    expect(screen.getByRole("complementary", { name: "收纳盒列表" })).toBeInTheDocument();
    expect(screen.getByLabelText("A0 已占用 10k 数量 8")).toBeInTheDocument();
    expect(screen.getByLabelText("A1 空闲")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "抽屉盒盒位分布" })).toBeVisible();
    expect(screen.getAllByRole("rowheader").map(row => row.textContent)).toEqual(["A", "B"]);
    expect(screen.getAllByRole("columnheader").map(col => col.textContent)).toEqual(["0", "1", "2", "3"]);
    expect(screen.getByText("2 行 × 4 列 · 共 8 格")).toBeVisible();
    expect(screen.getByLabelText("A0 已占用 10k 数量 8")).not.toHaveTextContent("已占用");
    expect(screen.getByLabelText("A1 空闲")).not.toHaveTextContent("空闲");
  });

  it("distinguishes reserved slots without details from empty slots when switching boxes", async () => {
    const second = { id: 2, name: "芯片盒", rows: 1, cols: 2, occupied_slots: ["A1"] };
    const api = { listBoxes: vi.fn().mockResolvedValue([box, second]), listParts: vi.fn().mockResolvedValue([part]), createBox: vi.fn(), resizeBox: vi.fn() };
    render(<MemoryRouter><BoxesPage api={api} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /芯片盒/ }));
    expect(screen.getByRole("button", { name: /芯片盒/ })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("cell", { name: "A1 已占用，器件详情不可用" })).toHaveClass("box-slot--occupied");
    expect(screen.getByRole("cell", { name: "A0 空闲" })).not.toHaveClass("box-slot--occupied");
    expect(screen.queryByText("10k")).not.toBeInTheDocument();
  });

  it("opens a dialog for create and retains backend resize occupancy errors", async () => {
    const api = { listBoxes: vi.fn().mockResolvedValue([box]), listParts: vi.fn().mockResolvedValue([]), createBox: vi.fn(), resizeBox: vi.fn().mockRejectedValue({ message: "目标规格包含不了已占用盒位 A0" }) };
    render(<MemoryRouter><BoxesPage api={api} /></MemoryRouter>);
    await screen.findAllByText("抽屉盒");
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    expect(screen.getByRole("dialog", { name: "编辑收纳盒" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("列"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("目标规格包含不了已占用盒位 A0")).toBeVisible();
    expect(api.resizeBox).toHaveBeenCalledWith(1, 2, 3);
  });

  it("routes dialog cancel through dirty confirmation", async () => {
    const api = { listBoxes: vi.fn().mockResolvedValue([box]), listParts: vi.fn().mockResolvedValue([]), createBox: vi.fn(), resizeBox: vi.fn() };
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<MemoryRouter><BoxesPage api={api} /></MemoryRouter>);
    await screen.findAllByText("抽屉盒");
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "修改中" } });
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByRole("dialog", { name: "编辑收纳盒" })).toBeVisible();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "编辑收纳盒" })).not.toBeInTheDocument());
  });

  it("validates maximum columns before calling backend", async () => {
    const api = { listBoxes: vi.fn().mockResolvedValue([box]), listParts: vi.fn().mockResolvedValue([]), createBox: vi.fn(), resizeBox: vi.fn() };
    render(<MemoryRouter><BoxesPage api={api} /></MemoryRouter>);
    await screen.findAllByText("抽屉盒");
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    fireEvent.change(screen.getByLabelText("列"), { target: { value: "101" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("列数不能超过 100")).toBeVisible();
    expect(api.resizeBox).not.toHaveBeenCalled();
  });
});
