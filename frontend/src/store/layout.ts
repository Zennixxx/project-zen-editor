import { create } from 'zustand';

export type SidebarPosition = 'left' | 'right';
export type PanelPosition = 'bottom' | 'right';

export interface LayoutState {
  sidebarOpen: boolean;
  panelOpen: boolean;
  agentOpen: boolean;
  zen: boolean;
  sidebarPosition: SidebarPosition;
  panelPosition: PanelPosition;
  /** View shown by the activity bar's highlight. */
  activeSideView: string | null;
  paletteOpen: boolean;
  quickOpenOpen: boolean;
}

export const useLayout = create<LayoutState>(() => ({
  sidebarOpen: true,
  panelOpen: true,
  agentOpen: true,
  zen: false,
  sidebarPosition: 'left',
  panelPosition: 'bottom',
  activeSideView: 'explorer',
  paletteOpen: false,
  quickOpenOpen: false,
}));
