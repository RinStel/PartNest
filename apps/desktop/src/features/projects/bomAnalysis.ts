import type { MatchResult } from "@partnest/domain";
import type { NormalizedBom, Part } from "../../app/contracts";
import { matchingInventory, matchGroup } from "../../app/bomMatching";

export type BomAnalysisRow = {
  componentKey: string;
  name: string;
  value: string;
  package: string;
  required: number;
  stock: number;
  shortage: number;
  match: MatchResult;
  status: "exact" | "candidate" | "none";
  confirmed: boolean;
  partId?: string;
  boxSlot?: string;
  candidateIds?: string[];
};

export function createAnalysisRows(bom: NormalizedBom, parts: Part[], confirmed: Record<string, string> = {}): BomAnalysisRow[] {
  const inventory = matchingInventory(parts);
  const byId = new Map(parts.map((part) => [part.id, part]));
  const remaining = new Map(parts.map((part) => [part.id, part.quantity]));
  return bom.groups.map((group) => {
    const key = group.component_key;
    const selected = confirmed[key];
    const match = selected && byId.has(selected)
      ? { kind: "exact-mpn" as const, partId: selected }
      : matchGroup(group, inventory);
    const partId = match.kind === "exact-lcsc" || match.kind === "exact-mpn" ? match.partId : undefined;
    const part = partId ? byId.get(partId) : undefined;
    const required = Math.max(Number(group.quantity) || 0, 0);
    // Allocate in the stored BOM order. Two groups that refer to one physical
    // part must share its stock; unresolved candidates reserve nothing.
    const stock = partId ? remaining.get(partId) ?? 0 : 0;
    if (partId) remaining.set(partId, Math.max(stock - required, 0));
    return {
      componentKey: key, name: group.name, value: group.value, package: group.package,
      required, stock, shortage: Math.max(required - stock, 0), match,
      status: match.kind === "candidate" ? "candidate" : match.kind === "none" ? "none" : "exact",
      confirmed: Boolean(selected && partId === selected),
      partId, boxSlot: part?.slot ?? undefined, candidateIds: match.kind === "candidate" ? match.partIds : undefined,
    };
  });
}
