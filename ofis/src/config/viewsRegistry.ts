import type { ComponentType } from "react";
import type { ViewId, ViewProps } from "../api/types";
import { OfficeView } from "../views/OfficeView";
import { InterviewView } from "../views/InterviewView";
import { BoardDiffView } from "../views/BoardDiffView";
import { FleetQuotaView } from "../views/FleetQuotaView";
import { SkillsEvolutionView } from "../views/SkillsEvolutionView";

export interface ViewDefinition {
  id: ViewId;
  label: string;
  hint: string;
  component: ComponentType<ViewProps>;
}

export const VIEWS: ViewDefinition[] = [
  { id: "office", label: "Ofis Katı", hint: "Şu an ne oluyor", component: OfficeView },
  { id: "interview", label: "Mülakat ve Teslim", hint: "Yeni proje / devral", component: InterviewView },
  { id: "board", label: "Görev ve Diff", hint: "Akış ve inceleme", component: BoardDiffView },
  { id: "fleet", label: "Kota ve Filo", hint: "Bütçe ve politika", component: FleetQuotaView },
  { id: "skills", label: "Yetenekler ve Evrim", hint: "Katalog ve laboratuvar", component: SkillsEvolutionView }
];

export const viewById = (id: ViewId): ViewDefinition => VIEWS.find((v) => v.id === id) ?? VIEWS[0];
