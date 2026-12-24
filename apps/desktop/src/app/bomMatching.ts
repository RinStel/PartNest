import { matchBomGroup, type InventoryPart } from "@partnest/domain";
import type { BomGroup, Part } from "./contracts";

/** A single IPC-to-matcher adaptation for both project analysis and welding. */
export function matchingInventory(parts: Part[]): InventoryPart[] {
  return parts.map((part) => ({
    id: part.id,
    name: part.name,
    package: part.package ?? "",
    mpn: part.mpn ?? "",
    lcscCode: part.lcsc_code ?? "",
  }));
}

export function matchGroup(group: BomGroup, inventory: InventoryPart[]) {
  return matchBomGroup({
    name: group.name ?? "",
    value: group.value ?? "",
    package: group.package ?? "",
    mpn: group.mpn ?? "",
    lcscCode: group.lcsc_code ?? "",
  }, inventory);
}
