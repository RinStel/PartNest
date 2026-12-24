import {
  desktopApi, errorMessage, type DesktopApi, type FieldMapping, type ImportedProject,
  type NormalizedBom, type Part, type ProjectSummary,
} from "../../app/tauri";
import { useCallback, useMemo, useRef, useState } from "react";
import { createAnalysisRows } from "./bomAnalysis";

export type { FieldName, FieldMapping, ImportPreview } from "../../app/contracts";

export type ProjectImportApi = Pick<DesktopApi, "inspectTabularBom" | "importProject" | "supplementProject" | "listParts">
  & Partial<Pick<DesktopApi, "previewInteractiveBom" | "listProjects" | "analyzeProject" | "renameProject" | "removeProject" | "openProjectWelding">>;

type LoadedAnalysis = {
  project: { id: string; name: string };
  path: string;
  bom: NormalizedBom;
  parts: Part[];
  confirmed: Record<string, string>;
};

type ImportRequest = {
  path: string;
  target: { kind: "new"; companionPath?: string } | { kind: "supplement"; projectId: string };
  mapping?: FieldMapping;
};

type ImportDraft = ImportRequest & {
  status: "loading" | "needsMapping" | "error";
  headers: string[];
  error?: string;
};

const supported = new Set([".html", ".csv", ".xls", ".xlsx"]);

export function useProjectImport({ api = desktopApi }: { api?: ProjectImportApi } = {}) {
  // Keep the displayed project independent of an unfinished import. Cancelling
  // a mapping dialog just discards its draft; no screen snapshot is needed.
  const [loaded, setLoaded] = useState<LoadedAnalysis | null>(null);
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const operation = useRef(0);

  const rows = useMemo(() => loaded ? createAnalysisRows(loaded.bom, loaded.parts, loaded.confirmed) : [], [loaded]);

  const runImport = useCallback(async (request: ImportRequest) => {
    const id = ++operation.current;
    const extension = request.path.slice(request.path.lastIndexOf(".")).toLowerCase();
    setLoading(false);
    setError("");
    setDraft({ ...request, status: "loading", headers: [] });
    try {
      if (!supported.has(extension)) throw new Error("不支持的 BOM 格式，请选择 HTML、CSV、XLS 或 XLSX 文件");
      // Only tabular imports can require a mapping dialog. Interactive files
      // (including companions) are parsed and validated by the commit command.
      if (extension !== ".html") {
        const result = await api.inspectTabularBom(request.path, request.mapping);
        if (id !== operation.current) return;
        if (result.kind === "NeedsMapping") {
          setDraft({ ...request, status: "needsMapping", headers: result.headers, mapping: result.suggestions });
          return;
        }
      }

      // Imports don't modify inventory. Read it once before committing, so a
      // failed inventory read cannot be mistaken for an import that was saved.
      const listed = await api.listParts();
      if (id !== operation.current) return;
      const { target, path, mapping } = request;
      const imported: ImportedProject = target.kind === "new"
        ? await api.importProject({
          source_path: path,
          ...(mapping ? { mapping } : {}),
          ...(target.companionPath ? { companion_path: target.companionPath } : {}),
        })
        : await api.supplementProject({
          project_id: target.projectId,
          source_path: path,
          ...(mapping ? { mapping } : {}),
        });
      if (id !== operation.current) return;
      setLoaded({
        project: { id: imported.project_id, name: imported.name },
        path,
        bom: imported.normalized,
        parts: listed,
        confirmed: {},
      });
      setDraft(null);
    } catch (cause) {
      if (id === operation.current) setDraft({ ...request, status: "error", headers: [], error: errorMessage(cause) });
    }
  }, [api]);

  const importFrom = useCallback((path: string, companionPath = "") =>
    runImport({ path, target: { kind: "new", companionPath } }), [runImport]);
  const supplementFrom = useCallback((projectId: string, path: string) =>
    runImport({ path, target: { kind: "supplement", projectId } }), [runImport]);

  const submitMapping = useCallback(async (next = draft?.mapping ?? {}) => {
    if (draft?.status === "needsMapping") await runImport({ path: draft.path, target: draft.target, mapping: next });
  }, [draft, runImport]);
  const setMapping = useCallback((mapping: FieldMapping) =>
    setDraft((current) => current?.status === "needsMapping" ? { ...current, mapping } : current), []);
  const cancelMapping = useCallback(() => {
    ++operation.current;
    setDraft(null);
  }, []);
  const retryImport = useCallback(() => {
    if (draft?.status === "error") return runImport({ path: draft.path, target: draft.target, mapping: draft.mapping });
  }, [draft, runImport]);

  /** Opening a stored snapshot does not require the original file. */
  const loadProject = useCallback(async (summary: ProjectSummary) => {
    if (!api.analyzeProject) return;
    const id = ++operation.current;
    setDraft(null);
    setLoading(true);
    setError("");
    try {
      const result = await api.analyzeProject(summary.id);
      if (result.kind !== "Ready") throw new Error("该项目的解析结果需要重新映射，请重新导入原始文件");
      const listed = await api.listParts();
      if (id !== operation.current) return;
      setLoaded({ project: { id: summary.id, name: summary.name }, path: "", bom: result.bom, parts: listed, confirmed: {} });
    } catch (cause) {
      if (id === operation.current) setError(errorMessage(cause));
    } finally {
      if (id === operation.current) setLoading(false);
    }
  }, [api]);

  const openWelding = useCallback(async (projectId: string): Promise<boolean> => {
    if (!api.openProjectWelding) return false;
    setError("");
    try {
      await api.openProjectWelding(projectId);
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    }
  }, [api]);

  const clearLoaded = useCallback(() => {
    ++operation.current;
    setLoaded(null);
    setDraft(null);
    setLoading(false);
    setError("");
  }, []);

  const confirmMatch = useCallback((componentKey: string, partId: string) => {
    // Only explicit decisions belong in this map; automatic matches stay
    // automatic and cannot be accidentally promoted to "confirmed".
    setLoaded((current) => current && { ...current, confirmed: { ...current.confirmed, [componentKey]: partId } });
  }, []);

  const status = draft?.status ?? (loading ? "loading" : error && !loaded ? "error" : loaded ? "ready" : "idle");
  return {
    status,
    error: draft?.error ?? error,
    path: draft?.path ?? loaded?.path ?? "",
    headers: draft?.headers ?? [],
    mapping: draft?.mapping ?? {},
    setMapping,
    bom: loaded?.bom ?? null,
    project: loaded?.project ?? null,
    rows,
    importFrom,
    supplementFrom,
    retryImport,
    loadProject,
    openWelding,
    clearLoaded,
    submitMapping,
    cancelMapping,
    confirmMatch,
  };
}
