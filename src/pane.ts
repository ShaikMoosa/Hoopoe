import { createContext, useContext } from "react";
import { useApp } from "./store";
import type { Tab } from "./backend/types";

/** Which split-view pane a screen is drawn in. Outside split view everything
 *  is in the main pane. */
export const PaneContext = createContext<"main" | "split">("main");

/** Opens a tab in the pane this screen is in: the right pane changes its own
 *  tab, not the active one on the left. */
export function usePaneOpenTab(): (tab: Tab) => void {
  const split = useContext(PaneContext) === "split";
  const openTab = useApp((s) => s.openTab);
  const openInSplit = useApp((s) => s.openInSplit);
  return split ? openInSplit : openTab;
}
