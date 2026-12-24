import { useEffect, useMemo, useRef, useState } from "react";
import { confirm as confirmDialog } from "@tauri-apps/plugin-dialog";
import { Box, DesktopApi, desktopApi, errorMessage, LcscPartInfo, normalizePart, Part, PartInput } from "../../app/tauri";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";
import { usePageActions } from "../../app/AppShell";
import { ListFilters } from "../../components/ui/ListFilters";
import { PartDrawer } from "./PartDrawer";

const blankPart: PartInput = { name: "", category: "", package: "", manufacturer: "", mpn: "", lcsc_code: "", quantity: 0, box_id: null, slot: null, note: "" };
type InventoryApi = Pick<DesktopApi, "listParts" | "createPart" | "updatePart" | "adjustStock"> & Partial<Pick<DesktopApi, "deletePart" | "listBoxes" | "lookupLcsc">>;
const toInput = (part: Part): PartInput => ({ ...part, category: part.category ?? "", package: part.package ?? "", manufacturer: part.manufacturer ?? "", mpn: part.mpn ?? "", lcsc_code: part.lcsc_code ?? "", note: part.note ?? "" });

export function InventoryPage({ api = desktopApi }: { api?: InventoryApi }): JSX.Element {
  const [parts, setParts] = useState<Part[]>([]);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [view, setView] = useState<"all" | "empty">("all");
  const [loading, setLoading] = useState(true);
  const requestId = useRef(0);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<PartInput>(blankPart);
  const [editing, setEditing] = useState<Part | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerCloseRef = useRef<(() => Promise<boolean>) | null>(null);
  const [adjustment, setAdjustment] = useState<Record<string, string>>({});
  const [morePartId, setMorePartId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (morePartId === null) return;
    const dismiss = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMorePartId(null); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [morePartId]);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [quantityText, setQuantityText] = useState("0");
  const load = async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const [partResult, boxResult] = await Promise.all([api.listParts(search), api.listBoxes ? api.listBoxes() : Promise.resolve([])]);
      if (id !== requestId.current) return;
      setParts(partResult.map(normalizePart));
      setBoxes(boxResult);
      setLoadFailed(false);
    } catch {
      if (id === requestId.current) setLoadFailed(true);
    } finally { if (id === requestId.current) setLoading(false); }
  };
  useEffect(() => { void load(); return () => { ++requestId.current; }; }, [search, api]);
  const setField = (field: keyof PartInput, value: string | number | null) => setForm((current) => ({ ...current, [field]: value }));
  const beginCreate = () => { setEditing(null); setForm({ ...blankPart }); setQuantityText("0"); setError(""); setDrawerOpen(true); };
  const openCreate = () => {
    if (drawerOpen) { const requestClose = drawerCloseRef.current; if (requestClose) void requestClose().then((closed) => { if (closed) beginCreate(); }); return; }
    beginCreate();
  };
  const openEdit = (part: Part, quantity = part.quantity) => { setEditing(part); setForm(toInput(part)); setQuantityText(String(quantity)); setError(""); setDrawerOpen(true); };
  const closeDrawer = () => { setDrawerOpen(false); setEditing(null); setForm({ ...blankPart }); setQuantityText("0"); };
  const boxNames = useMemo(() => new Map(boxes.map((box) => [box.id, box.name])), [boxes]);
  async function save() {
    setError("");
    try {
      if (!/^\d+$/.test(quantityText) || !Number.isSafeInteger(Number(quantityText))) { setError("数量必须是非负整数"); return; }
      const input = { ...form, quantity: Number(quantityText) };
      if (input.quantity > 0 && (input.box_id === null || !input.slot)) { setError("有库存的器件必须选择收纳盒和盒位"); return; }
      const saved = normalizePart(editing ? await api.updatePart(editing.id, editing.version, input) : await api.createPart(input));
      setParts((current) => editing ? current.map((part) => part.id === saved.id ? saved : part) : [...current, saved]);
      if (api.listBoxes) {
        try { setBoxes(await api.listBoxes()); } catch { /* 保存已完成，盒位刷新失败时保留当前数据 */ }
      }
      setAdjustment((current) => ({ ...current, [saved.id]: "" }));
      closeDrawer();
    } catch (cause) { setError(errorMessage(cause)); }
  }
  async function adjust(part: Part) {
    const text = adjustment[part.id] ?? "";
    const delta = Number(text);
    if (!/^[+-]?\d+$/.test(text) || !Number.isSafeInteger(delta) || delta === 0) { setError("请输入非零整数，正数增加库存，负数减少库存"); return; }
    const nextQuantity = part.quantity + delta;
    if (!Number.isSafeInteger(nextQuantity)) { setError("库存数量超出范围"); return; }
    if (nextQuantity < 0) { setError("库存数量不能为负数"); return; }
    if (nextQuantity > 0 && (part.box_id === null || !part.slot)) {
      openEdit(part, nextQuantity);
      return;
    }
    setError("");
    try {
      const updated = normalizePart(await api.adjustStock(part.id, delta, "手工调整"));
      setParts((current) => current.map((item) => item.id === updated.id ? updated : item));
      setAdjustment((current) => ({ ...current, [part.id]: "" }));
      if (api.listBoxes) {
        try { setBoxes(await api.listBoxes()); } catch { /* 调整已完成，保留当前盒位数据 */ }
      }
    } catch (cause) { setError(errorMessage(cause)); }
  }
  async function remove(part: Part) {
    if (!api.deletePart) return;
    setError("");
    try {
      // Use the supported async plugin API, not the legacy window.confirm bridge.
      const accepted = await confirmDialog(`删除器件“${part.name}”？剩余库存 ${part.quantity} 将移出可用库存，盒位将释放。历史流水和焊接记录保留，但该器件的历史取用将无法撤销。`, {
        title: "删除器件", kind: "warning", okLabel: "删除", cancelLabel: "取消",
      });
      if (!accepted) return;
      await api.deletePart(part.id);
    } catch (cause) {
      setError(errorMessage(cause));
      return;
    }
    setParts((current) => current.filter((item) => item.id !== part.id));
    if (api.listBoxes) {
      try { setBoxes(await api.listBoxes()); }
      catch { setError("器件已删除，但盒位刷新失败，请刷新页面后重试"); }
    }
  }
  async function lookupLcsc() {
    if (!api.lookupLcsc) { setError("LCSC 查询不可用"); return; }
    setError("");
    try {
      const info: LcscPartInfo = await api.lookupLcsc(form.lcsc_code);
      setForm((current) => ({ ...current, name: current.name.trim() ? current.name : info.name, category: current.category.trim() ? current.category : info.category, package: current.package.trim() ? current.package : info.package, manufacturer: current.manufacturer.trim() ? current.manufacturer : info.manufacturer, mpn: current.mpn.trim() ? current.mpn : info.mpn, lcsc_code: info.lcsc_code }));
    } catch (cause) { setError(errorMessage(cause)); }
  }
  const columns = useMemo<DataColumn<Part>[]>(() => [
    { id: "name", header: "名称", width: 178, cell: (part) => <strong className="pn-item-name" title={part.name}>{part.name}</strong> },
    { id: "spec", header: "规格", width: 180, cell: (part) => { const spec = [part.category, part.package, part.mpn].filter(Boolean).join(" · "); return <span title={spec}>{spec || "—"}</span>; } },
    { id: "lcsc", header: "LCSC ID", width: 110, cell: (part) => part.lcsc_code || "—" },
    { id: "box", header: "盒位", width: 150, cell: (part) => `${part.box_id === null ? "未分配" : (boxNames.get(part.box_id) || `盒子 #${part.box_id}`)}${part.slot ? ` / ${part.slot}` : ""}` },
    { id: "quantity", header: "库存", width: 70, cell: (part) => <span className="stock-number" data-empty={part.quantity === 0 || undefined}>{part.quantity}</span> },
    { id: "actions", header: "操作", width: 250, cell: (part) => <div className="inventory-actions">
      <form className="inventory-adjust" onSubmit={(event) => { event.preventDefault(); void adjust(part); }}>
        <input className="pn-control" aria-label={`${part.name}调整数量`} title="正数增加库存，负数减少库存" placeholder="±数量" type="number" step="1" required value={adjustment[part.id] ?? ""} onChange={(event) => setAdjustment((current) => ({ ...current, [part.id]: event.target.value }))} />
        <button className="pn-button pn-button--secondary" type="submit">调整库存</button>
      </form>
      <div className="inventory-more" ref={morePartId === part.id ? menuRef : undefined}><button className="pn-button pn-button--icon pn-button--ghost" type="button" aria-label={`${part.name}更多操作`} aria-haspopup="menu" aria-expanded={morePartId === part.id} onClick={() => setMorePartId((current) => current === part.id ? null : part.id)}>…</button>{morePartId === part.id && <div className="inventory-more__menu" role="menu"><button type="button" role="menuitem" onClick={() => { setMorePartId(null); openEdit(part); }}>编辑资料</button>{api.deletePart && <button type="button" role="menuitem" className="inventory-more__danger" onClick={() => { setMorePartId(null); void remove(part); }}>删除器件</button>}</div>}</div>
    </div> },
  ], [adjustment, api, boxNames, morePartId]);
  const toolbarActions = useMemo(() => <><input className="pn-control" aria-label="搜索库存" placeholder="搜索名称、MPN 或 LCSC" value={search} onChange={(event) => setSearch(event.target.value)} /><button className="pn-button pn-button--primary" type="button" onClick={openCreate}>新增器件</button></>, [search, drawerOpen]);
  const inShell = usePageActions(toolbarActions);
  const zero = parts.filter(p => p.quantity === 0);
  const visible = view === "empty" ? zero : parts;
  const reset = () => { setSearch(""); setView("all"); };
  return <section className="inventory-page inventory-page--workspace" aria-label="库存管理">
    {!inShell && <div className="inventory-local-toolbar">{toolbarActions}</div>}
    {loadFailed && <div className="pn-inline-error inventory-load-error" role="alert">读取库存失败 <button className="pn-button pn-button--ghost" type="button" onClick={() => void load()}>重试</button></div>}
    {error && !drawerOpen && <p className="pn-inline-error" role="alert">{error}</p>}
    <div className="pn-list-bar"><ListFilters label="库存视图" value={view} onChange={setView} options={[
      { value: "all", label: "全部器件", count: parts.length },
      { value: "empty", label: "零库存", count: zero.length },
    ]} />{(search || view !== "all") && <button className="pn-text-action" type="button" onClick={reset}>清除筛选</button>}</div>
    <DataTable label="器件列表" rows={visible} columns={columns} rowKey={(part) => part.id} emptyText={loading ? "正在读取库存…" : loadFailed ? "库存暂不可用" : search || view !== "all" ? "没有符合条件的器件" : "暂无器件，点击「新增器件」开始入库。"} />
    <PartDrawer open={drawerOpen} editing={editing} form={form} boxes={boxes} quantityText={quantityText} error={error} onChange={setField} onQuantityChange={setQuantityText} onLookupLcsc={() => void lookupLcsc()} onSave={() => void save()} onRequestClose={closeDrawer} onRequestCloseReady={(request) => { drawerCloseRef.current = request; }} />
  </section>;
}
