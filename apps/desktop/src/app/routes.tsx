export type RouteId = "inventory" | "boxes" | "projects" | "welding" | "movements" | "settings";

import type { IconName } from "../components/ui/Icon";

export interface PrimaryRoute {
  id: RouteId;
  group: "物料" | "装配" | "应用";
  label: string;
  path: string;
  title: string;
  icon: IconName;
}

export const primaryRoutes: PrimaryRoute[] = [
  { id: "inventory", group: "物料", label: "库存", title: "库存管理", path: "/inventory", icon: "inventory" },
  { id: "boxes", group: "物料", label: "收纳盒", title: "收纳盒", path: "/boxes", icon: "boxes" },
  { id: "projects", group: "装配", label: "项目", title: "项目", path: "/projects", icon: "bom" },
  { id: "welding", group: "装配", label: "焊接工作台", title: "焊接工作台", path: "/welding", icon: "welding" },
  { id: "movements", group: "物料", label: "库存流水", title: "库存流水", path: "/movements", icon: "movements" },
  { id: "settings", group: "应用", label: "设置", title: "设置", path: "/settings", icon: "settings" },
];

export function RoutePlaceholder() { return <section aria-label="页面内容" />; }
