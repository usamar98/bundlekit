import { BookOpen, ListChecks, Megaphone, Monitor, NotebookPen, PanelsTopLeft, Send } from "lucide-react";
import type { AssetKind } from "@/lib/catalog";

export const assetIcons = {
  guide: BookOpen, workbook: NotebookPen, checklist: ListChecks, landing: PanelsTopLeft,
  email: Send, promotion: Megaphone, visual: Monitor, planner: NotebookPen, worksheets: ListChecks, listing: PanelsTopLeft,
} satisfies Record<AssetKind, typeof BookOpen>;
