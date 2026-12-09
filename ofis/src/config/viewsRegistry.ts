import type { ComponentType } from "react";
import type { ViewId, ViewProps } from "../api/types";
import { BriefView } from "../views/BriefView";
import { FleetView } from "../views/FleetView";
import { SettingsView } from "../views/SettingsView";
import { TaskView } from "../views/TaskView";
import { TodayView } from "../views/TodayView";

export interface ViewDefinition {
  id: ViewId;
  /** Sol menüdeki dizgi numarası. */
  index: string;
  label: string;
  component: ComponentType<ViewProps>;
}

/** Sol menüde görünen dört durak. Ayarlar menünün altında durur. */
export const VIEWS: ViewDefinition[] = [
  { id: "today", index: "01", label: "Bugün", component: TodayView },
  { id: "brief", index: "02", label: "Brief", component: BriefView },
  { id: "task", index: "03", label: "Görev", component: TaskView },
  { id: "fleet", index: "04", label: "Filo", component: FleetView },
];

const SETTINGS_VIEW: ViewDefinition = {
  id: "settings",
  index: "05",
  label: "Ayarlar",
  component: SettingsView,
};

export const viewById = (id: ViewId): ViewDefinition =>
  id === "settings" ? SETTINGS_VIEW : (VIEWS.find((v) => v.id === id) ?? VIEWS[0]);
