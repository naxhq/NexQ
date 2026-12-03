import i18n from "../../i18n";
import { computeGeometry, type PanelMeta, type Rect } from "./layoutGeometry";
import { dockReducer } from "./layoutReducer";
import { dropLabel, targetPanel, type DropTargetLike } from "./dropLabel";
import type { DockState, Layout, PanelId } from "./layoutTree";

const rectOf = (g: ReturnType<typeof computeGeometry>, p: PanelId): Rect | null => g.panels[p]?.rect ?? null;

/**
 * What the drop will look like in THIS window. A small window cannot always put panels side by side, so
 * "Right of Transcript" may be drawn below it, or as tabs: the words describe what will be seen, taken
 * from the geometry the layout will have after the drop (the same code that draws it).
 */
export function visibleDropLabel(
  layout: Layout,
  to: DropTargetLike | null,
  panel: PanelId,
  title: (id: PanelId) => string,
  size: { w: number; h: number },
  metas: Record<PanelId, PanelMeta>,
): string {
  if (!to) return i18n.t("overlay:dock.drop.noChange");
  const base = dropLabel(layout, to, panel, title);
  const state: DockState = { layout, custom: [], customSeq: 0 };
  const next = dockReducer(state, { type: "dock", panel, target: to.target, zone: to.zone });
  if (next === state) return i18n.t("overlay:dock.drop.noChange");
  const g = computeGeometry(next.layout, size, metas);
  const mine = g.panels[panel];
  if (!mine) return base;
  const inner = g.inner;
  const r = mine.rect;

  if (to.target.kind === "edge") {
    const stacked = g.stacks.find((s) => s.id === mine.stackId);
    if (stacked?.virtual) return i18n.t("overlay:dock.drop.tabWithOthers");
    const full = r.w >= inner.w - 2;
    const edge = full ? (r.y <= inner.y + 1 ? "top" : "bottom") : r.x <= inner.x + 1 ? "left" : "right";
    return edge === to.zone ? base : i18n.t("overlay:dock.drop.stackedHere", { label: i18n.t(`overlay:dock.drop.edge.${edge}`) });
  }

  if (to.zone === "center") return base;
  const A = targetPanel(layout, to, panel);
  const other = A ? g.panels[A] : null;
  const a = A ? rectOf(g, A) : null;
  if (!A || !other || !a) return base;
  const name = title(A);
  if (other.stackId === mine.stackId) return i18n.t("overlay:dock.drop.tabInSmall", { name });
  const seen =
    r.x + r.w <= a.x + 1 ? "left" : r.x >= a.x + a.w - 1 ? "right" : r.y + r.h <= a.y + 1 ? "top" : r.y >= a.y + a.h - 1 ? "bottom" : null;
  if (!seen) return base;
  if (seen === to.zone) return base;
  return i18n.t("overlay:dock.drop.stackedHere", { label: i18n.t(`overlay:dock.drop.side.${seen}`, { name }) });
}
