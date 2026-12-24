import { useEffect, useMemo, useRef, useState } from "react";
import { Box, DesktopApi, desktopApi, errorMessage, normalizePart, Part } from "../../app/tauri";
import { usePageActions } from "../../app/AppShell";
import { BoxDialog, type BoxDraft } from "./BoxDialog";

type BoxesApi = Pick<DesktopApi, "listBoxes" | "createBox" | "resizeBox"> & Partial<Pick<DesktopApi, "updateBox" | "deleteBox" | "listParts">>;
const emptyDraft: BoxDraft = { name: "", rows: 4, cols: 4 };
function BoxMap({ box, parts }: { box: Box; parts: Map<string, Part> }) {
  const occupied = new Set([...box.occupied_slots, ...parts.keys()]);
  const cols = Array.from({ length: box.cols }, (_, i) => i);
  return <>
    <div className="box-map-key">
      <span className="box-key-filled">已占用 <strong>{occupied.size}</strong> 格</span>
      <span className="box-key-empty">空闲 <strong>{box.rows * box.cols - occupied.size}</strong> 格</span>
    </div>
    <div className="box-grid" style={{ "--box-cols": box.cols } as React.CSSProperties} tabIndex={0} role="region" aria-label={`${box.name}盒位网格`}>
      <table aria-label={`${box.name}盒位分布`}>
        <thead><tr><td aria-hidden="true" />{cols.map(col => <th key={col} scope="col">{col}</th>)}</tr></thead>
        <tbody>{Array.from({ length: box.rows }, (_, i) => {
          const row = String.fromCharCode(65 + i);
          return <tr key={row}><th scope="row">{row}</th>{cols.map(col => {
            const slot = `${row}${col}`;
            const part = parts.get(slot);
            const filled = occupied.has(slot);
            const description = part ? `已占用 ${part.name} 数量 ${part.quantity}` : filled ? "已占用，器件详情不可用" : "空闲";
            return <td key={col} className={filled ? "box-slot box-slot--occupied" : "box-slot"} aria-label={`${slot} ${description}`} title={`${slot} · ${description}`}>
              <div className="box-slot__line"><span className="box-slot__address">{slot}</span>{part && <span className="box-slot__quantity">×{part.quantity}</span>}</div>
              {filled && <div className="box-slot__part">{part?.name || "暂无器件详情"}</div>}
            </td>;
          })}</tr>;
        })}</tbody>
      </table>
    </div>
  </>;
}

export function BoxesPage({ api = desktopApi }: { api?: BoxesApi }): JSX.Element {
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const dialogCloseRef = useRef<(() => Promise<boolean>) | null>(null);
  const [editing, setEditing] = useState<Box | null>(null);
  const [draft, setDraft] = useState<BoxDraft>(emptyDraft);
  const [error, setError] = useState("");
  const load = async () => {
    try {
      const [boxResult, partResult] = await Promise.all([api.listBoxes(), api.listParts ? api.listParts() : Promise.resolve([])]);
      setBoxes(boxResult); setParts(partResult.map(normalizePart));
      setSelectedId((current) => current ?? boxResult[0]?.id ?? null);
    } catch (cause) { setError(errorMessage(cause)); }
  };
  useEffect(() => { void load(); }, []);
  const selected = boxes.find((box) => box.id === selectedId) ?? null;
  const partBySlot = useMemo(() => new Map(parts.filter((part) => part.box_id === selected?.id && part.quantity > 0 && part.slot !== null).map((part) => [part.slot as string, part])), [parts, selected?.id]);
  const beginCreate = () => { setEditing(null); setDraft({ ...emptyDraft }); setError(""); setDialogOpen(true); };
  const openCreate = () => {
    if (dialogOpen) { const requestClose = dialogCloseRef.current; if (requestClose) void requestClose().then((closed) => { if (closed) beginCreate(); }); return; }
    beginCreate();
  };
  const openEdit = () => { if (!selected) return; setEditing(selected); setDraft({ name: selected.name, rows: selected.rows, cols: selected.cols }); setError(""); setDialogOpen(true); };
  const closeDialog = () => { setDialogOpen(false); setEditing(null); setDraft({ ...emptyDraft }); };
  async function saveBox() {
    setError("");
    if (draft.cols > 100) { setError("列数不能超过 100"); return; }
    try {
      const saved = editing
        ? (api.updateBox ? await api.updateBox(editing.id, draft) : await api.resizeBox(editing.id, draft.rows, draft.cols))
        : await api.createBox(draft);
      setBoxes((current) => editing ? current.map((box) => box.id === saved.id ? saved : box) : [...current, saved]);
      setSelectedId(saved.id); closeDialog();
    } catch (cause) { setError(errorMessage(cause)); }
  }
  async function removeSelected() {
    if (!selected || !api.deleteBox || !window.confirm(`删除收纳盒“${selected.name}”？`)) return;
    setError("");
    try { await api.deleteBox(selected.id); const next = boxes.filter((box) => box.id !== selected.id); setBoxes(next); setSelectedId(next[0]?.id ?? null); }
    catch (cause) { setError(errorMessage(cause)); }
  }
  const toolbarActions = useMemo(() => <button className="pn-button pn-button--primary" type="button" onClick={openCreate}>新增收纳盒</button>, [dialogOpen]);
  const inShell = usePageActions(toolbarActions);
  return <section className="inventory-page" aria-label="收纳盒">
    {!inShell && <div className="inventory-local-toolbar">{toolbarActions}</div>}
    {error && !dialogOpen && <p className="pn-inline-error" role="alert">{error}</p>}
    <div className="boxes-page">
      <aside className="boxes-list" aria-label="收纳盒列表">
        <h2 className="boxes-list__title">我的收纳盒 <span>{boxes.length}</span></h2>
        {boxes.length === 0 ? <p className="boxes-empty">暂无收纳盒</p> : boxes.map((box) =>
          <button key={box.id} className="boxes-list__item" type="button" aria-current={box.id === selectedId ? "true" : undefined} onClick={() => setSelectedId(box.id)}>
            <span title={box.name}>{box.name}</span><small>{box.rows}×{box.cols}</small>
          </button>)}
      </aside>
      <div className="box-workspace" aria-label={selected ? `${selected.name}槽位` : "槽位"}>
        {selected ? <>
          <div className="box-workspace__header">
            <div><h2 className="box-workspace__title">{selected.name}</h2><p className="box-workspace__size">{selected.rows} 行 × {selected.cols} 列 · 共 {selected.rows * selected.cols} 格</p></div>
            <div className="inventory-actions"><button className="pn-button pn-button--secondary" type="button" onClick={openEdit}>编辑</button>{api.deleteBox && <button className="pn-button pn-button--ghost" type="button" onClick={() => void removeSelected()}>删除</button>}</div>
          </div>
          <BoxMap box={selected} parts={partBySlot} />
        </> : <p className="boxes-empty">选择收纳盒</p>}
      </div>
    </div>
    <BoxDialog open={dialogOpen} editing={Boolean(editing)} dirty={Boolean(editing ? draft.name !== editing.name || draft.rows !== editing.rows || draft.cols !== editing.cols : draft.name !== "" || draft.rows !== 4 || draft.cols !== 4)} draft={draft} error={error} onChange={(field, value) => setDraft((current) => ({ ...current, [field]: value }))} onSave={() => void saveBox()} onRequestClose={closeDialog} onRequestCloseReady={(request) => { dialogCloseRef.current = request; }} />
  </section>;
}
