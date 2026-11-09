import type { DockviewTheme } from 'dockview-react';

/** Gap between islands in px. Mirrored by `--wb-gap` in workbench.css. */
export const ISLAND_GAP = 8;

export const ZEN_DOCKVIEW_THEME: DockviewTheme = {
  name: 'zen',
  className: 'zen-dv',
  colorScheme: 'dark',
  gap: ISLAND_GAP,
  dndOverlayMounting: 'absolute',
  dndPanelOverlay: 'group',
  dndTabIndicator: 'line',
};
