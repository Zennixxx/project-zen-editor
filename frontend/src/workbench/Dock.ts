import type { DockviewApi, DockviewGroupPanel, SerializedDockview } from 'dockview-react';
import { setContext } from '../commands/context';
import { clearLayout, loadLayout, saveLayout } from '../services/settings';
import { closePanel, detachFilePanel, FILE_PREFIX, filePanels, isEditorPanel, isFilePanel, openFile, showOrphanBackups, startEditors, type FileParams } from '../features/editor/editors';
import { baseName } from '../features/explorer/store';
import { detachedPanels, dockBack, openPopout } from '../services/window';
import { useLayout, type PanelPosition, type SidebarPosition } from '../store/layout';
import { useWorkspace } from '../store/workspace';
import { VIEWS, viewsInZone, type ViewDef, type Zone } from './views';

type ToolZone = Exclude<Zone, 'editor'>;

const GROUP_ID: Record<ToolZone, string> = { sidebar: 'zone-sidebar', panel: 'zone-panel', agent: 'zone-agent' };
const SIZE = { sidebar: 236, agent: 336, panelHeight: 210, panelWidth: 400, floatWidth: 480, floatHeight: 320 };
const SAVE_DELAY_MS = 300;

interface SavedLayout {
  dock: SerializedDockview;
  sidebarPosition: SidebarPosition;
  panelPosition: PanelPosition;
  /** Folder the file tabs belong to; another folder keeps the layout but not the tabs. */
  workspace?: string;
}

/** Everything the commands and chrome can do to the dockview layout. */
export class Dock {
  readonly api: DockviewApi;
  private saveTimer: number | undefined;
  private lastEditorGroup: DockviewGroupPanel | undefined;
  private zenHidden: DockviewGroupPanel[] = [];
  private restoring = false;
  private dragged: string | null = null;

  constructor(api: DockviewApi) {
    this.api = api;
  }

  async start(): Promise<void> {
    const restored = await startEditors();
    await this.restore();
    showOrphanBackups(restored);
    this.api.onDidActiveGroupChange((group) => {
      if (group && this.isEditorGroup(group)) this.lastEditorGroup = group;
    });
    this.api.onDidLayoutChange(() => {
      this.ensureEditorArea();
      this.sync();
      this.scheduleSave();
    });
    this.api.onDidActivePanelChange((event) => setContext('activeView', event.panel?.id));
    this.api.onWillDragPanel((event) => {
      this.dragged = event.panel.id;
    });
    document.addEventListener('dragend', (event) => this.detachIfDroppedOutside(event));
  }

  // Dropping a tab outside the window is how a view is dragged into its own window.
  private detachIfDroppedOutside(event: DragEvent): void {
    const id = this.dragged;
    this.dragged = null;
    if (!id || (event.screenX === 0 && event.screenY === 0)) return;
    const inside = event.screenX >= window.screenX && event.screenX <= window.screenX + window.outerWidth && event.screenY >= window.screenY && event.screenY <= window.screenY + window.outerHeight;
    if (!inside) void this.detach(id, { x: event.screenX, y: event.screenY });
  }

  private async restore(): Promise<void> {
    const detached = new Set(await detachedPanels());
    this.restoring = true;
    try {
      if (!this.applySaved(await loadLayout())) this.buildDefault(detached);
      for (const id of detached) this.api.getPanel(id)?.api.close();
    } finally {
      this.restoring = false;
    }
    this.ensureEditorArea();
    this.sync();
  }

  private applySaved(text: string): boolean {
    if (!text) return false;
    try {
      const saved = JSON.parse(text) as SavedLayout;
      this.api.fromJSON(saved.dock);
      const sameFolder = (saved.workspace ?? '') === useWorkspace.getState().folder;
      for (const panel of [...this.api.panels]) if (!VIEWS[panel.id] && !(sameFolder && isFilePanel(panel))) panel.api.close();
      useLayout.setState({ sidebarPosition: saved.sidebarPosition, panelPosition: saved.panelPosition });
      return true;
    } catch (error) {
      console.error('restore layout', error);
      return false;
    }
  }

  private buildDefault(detached: ReadonlySet<string>): void {
    this.api.clear();
    useLayout.setState({ sidebarPosition: 'left', panelPosition: 'bottom', activeSideView: 'explorer' });
    this.addView(VIEWS.welcome as ViewDef);
    const panelViews = viewsInZone('panel').filter((view) => !detached.has(view.id));
    const firstPanel = panelViews[0];
    if (firstPanel) {
      const group = this.ensureZone('panel');
      panelViews.forEach((view) => this.addView(view, group));
      this.api.getPanel(firstPanel.id)?.api.setActive();
    }
    if (!detached.has('explorer')) this.addView(VIEWS.explorer as ViewDef, this.ensureZone('sidebar'));
    if (!detached.has('agent')) this.addView(VIEWS.agent as ViewDef, this.ensureZone('agent'));
    this.applyZoneSizes();
    this.api.getPanel('welcome')?.api.setActive();
  }

  private applyZoneSizes(): void {
    const { panelPosition } = useLayout.getState();
    this.group('panel')?.api.setSize(panelPosition === 'bottom' ? { height: SIZE.panelHeight } : { width: SIZE.panelWidth });
    this.group('sidebar')?.api.setSize({ width: SIZE.sidebar });
    this.group('agent')?.api.setSize({ width: SIZE.agent });
  }

  private group(zone: ToolZone): DockviewGroupPanel | undefined {
    return this.api.groups.find((group) => group.id === GROUP_ID[zone]);
  }

  private isEditorGroup(group: DockviewGroupPanel): boolean {
    return group.panels.some((panel) => VIEWS[panel.id]?.zone === 'editor' || isEditorPanel(panel));
  }

  /** The group new editors open in: the last one used, while it still exists. */
  editorGroup(): DockviewGroupPanel | undefined {
    if (this.lastEditorGroup && this.api.groups.includes(this.lastEditorGroup) && this.isEditorGroup(this.lastEditorGroup)) return this.lastEditorGroup;
    const inGrid = this.api.groups.filter((group) => group.api.location.type === 'grid');
    return inGrid.find((group) => this.isEditorGroup(group)) ?? inGrid.find((group) => !group.id.startsWith('zone-'));
  }

  private ensureZone(zone: ToolZone): DockviewGroupPanel {
    const existing = this.group(zone);
    if (existing) return existing;
    const { sidebarPosition, panelPosition } = useLayout.getState();
    if (zone === 'panel') {
      const editor = this.editorGroup();
      const direction = panelPosition === 'bottom' ? 'below' : 'right';
      return this.api.addGroup(editor ? { id: GROUP_ID.panel, referenceGroup: editor, direction } : { id: GROUP_ID.panel, direction });
    }
    return this.api.addGroup({ id: GROUP_ID[zone], direction: zone === 'agent' ? 'right' : sidebarPosition });
  }

  private addView(view: ViewDef, group?: DockviewGroupPanel) {
    return this.api.addPanel({
      id: view.id,
      component: 'view',
      tabComponent: view.tab,
      title: view.title,
      params: { viewId: view.id },
      position: group ? { referenceGroup: group } : undefined,
    });
  }

  // Closing the last editor tab would otherwise collapse the editor area.
  private ensureEditorArea(): void {
    if (this.restoring || this.editorGroup()) return;
    const panelGroup = this.group('panel');
    this.api.addPanel({
      id: 'welcome',
      component: 'view',
      tabComponent: 'editor',
      title: 'Welcome',
      params: { viewId: 'welcome' },
      position: panelGroup ? { referenceGroup: panelGroup, direction: useLayout.getState().panelPosition === 'bottom' ? 'above' : 'left' } : undefined,
    });
  }

  private sync(): void {
    const visible = (zone: ToolZone) => this.group(zone)?.api.isVisible ?? false;
    const sideActive = this.group('sidebar')?.activePanel?.id ?? null;
    useLayout.setState({ sidebarOpen: visible('sidebar'), panelOpen: visible('panel'), agentOpen: visible('agent'), activeSideView: sideActive });
    setContext('sidebarVisible', visible('sidebar'));
    setContext('panelVisible', visible('panel'));
    setContext('agentVisible', visible('agent'));
  }

  private scheduleSave(): void {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.flushLayout(), SAVE_DELAY_MS);
  }

  /** Writes the layout now; open tabs are part of it. */
  async flushLayout(): Promise<void> {
    window.clearTimeout(this.saveTimer);
    // Zen mode hides groups temporarily; that must not end up in the saved layout.
    if (useLayout.getState().zen) return;
    const { sidebarPosition, panelPosition } = useLayout.getState();
    const saved: SavedLayout = { dock: this.api.toJSON(), sidebarPosition, panelPosition, workspace: useWorkspace.getState().folder };
    await saveLayout(JSON.stringify(saved)).catch((error: unknown) => console.error('save layout', error));
  }

  toggleZone(zone: ToolZone): void {
    const group = this.group(zone);
    if (group) {
      group.api.setVisible(!group.api.isVisible);
      if (group.api.isVisible) group.activePanel?.api.setActive();
    } else {
      void this.recreateZone(zone);
    }
    this.sync();
    this.scheduleSave();
  }

  private async recreateZone(zone: ToolZone): Promise<void> {
    const detached = new Set(await detachedPanels());
    const missing = viewsInZone(zone).filter((view) => !this.api.getPanel(view.id) && !detached.has(view.id));
    const views = zone === 'sidebar' ? missing.slice(0, 1) : missing;
    if (views.length === 0) return;
    const group = this.ensureZone(zone);
    views.forEach((view) => this.addView(view, group));
    this.applyZoneSizes();
    this.sync();
  }

  /** Shows a view, opening it in its home zone when it is not in the layout. */
  async reveal(id: string): Promise<void> {
    const view = VIEWS[id];
    if (!view) return;
    const existing = this.api.getPanel(id);
    if (existing) {
      if (!existing.group.api.isVisible) existing.group.api.setVisible(true);
      existing.api.setActive();
    } else if ((await detachedPanels()).includes(id)) {
      return;
    } else if (view.zone === 'editor') {
      this.addView(view, this.editorGroup());
    } else {
      this.addIntoZone(view, view.zone);
    }
    this.sync();
  }

  // The sidebar shows one activity at a time, so the design's single-tab header holds.
  private addIntoZone(view: ViewDef, zone: ToolZone): void {
    const group = this.ensureZone(zone);
    if (!group.api.isVisible) group.api.setVisible(true);
    if (zone === 'sidebar') {
      const replaced = group.panels.filter((panel) => VIEWS[panel.id]?.zone === 'sidebar');
      this.addView(view, group);
      replaced.forEach((panel) => panel.api.close());
    } else {
      this.addView(view, group);
    }
    this.applyZoneSizes();
  }

  /** Activity bar click: a second click on the active view hides the sidebar. */
  activate(id: string): void {
    const { activeSideView, sidebarOpen } = useLayout.getState();
    if (id === activeSideView && sidebarOpen) this.toggleZone('sidebar');
    else void this.reveal(id);
  }

  closeActive(): void {
    const panel = this.api.activePanel;
    if (panel) void closePanel(panel);
  }

  floatActive(): void {
    const panel = this.api.activePanel;
    if (panel) this.float(panel.id);
  }

  float(id: string): void {
    const panel = this.api.getPanel(id);
    if (panel) this.api.addFloatingGroup(panel, { width: SIZE.floatWidth, height: SIZE.floatHeight, position: { right: 48, bottom: 48 } });
  }

  detachActive(): void {
    const panel = this.api.activePanel;
    if (panel) void this.detach(panel.id);
  }

  async detach(id: string, at?: { x: number; y: number }): Promise<void> {
    const panel = this.api.getPanel(id);
    if (!panel) return;
    if (isFilePanel(panel)) {
      const { path } = panel.params as unknown as FileParams;
      if (await openPopout(`${FILE_PREFIX}${path}`, baseName(path), at)) {
        await detachFilePanel(panel);
      }
      return;
    }
    const view = VIEWS[id];
    if (!view?.detachable) return;
    if (await openPopout(id, view.title, at)) panel.api.close();
  }

  /** Takes a view or detached editor back from a popout that has closed. */
  redock(id: string): void {
    if (id.startsWith(FILE_PREFIX)) {
      void openFile(id.slice(FILE_PREFIX.length));
      return;
    }
    if (!this.api.getPanel(id)) void this.reveal(id);
  }

  setSidebarPosition(position: SidebarPosition): void {
    if (useLayout.getState().sidebarPosition === position) return;
    useLayout.setState({ sidebarPosition: position });
    this.relocate('sidebar');
    // The agent panel stays on the far right whatever else moves there.
    if (position === 'right') this.relocate('agent');
    this.applyZoneSizes();
    this.scheduleSave();
  }

  setPanelPosition(position: PanelPosition): void {
    if (useLayout.getState().panelPosition === position) return;
    useLayout.setState({ panelPosition: position });
    this.relocate('panel');
    this.applyZoneSizes();
    this.scheduleSave();
  }

  private relocate(zone: ToolZone): void {
    const group = this.group(zone);
    if (!group) return;
    const activeId = group.activePanel?.id;
    const visible = group.api.isVisible;
    const views = group.panels.flatMap((panel) => VIEWS[panel.id] ?? []);
    this.api.removeGroup(group);
    const next = this.ensureZone(zone);
    views.forEach((view) => this.addView(view, next));
    if (activeId) this.api.getPanel(activeId)?.api.setActive();
    if (!visible) next.api.setVisible(false);
  }

  setZen(zen: boolean): void {
    if (useLayout.getState().zen === zen) return;
    const editorGroups = this.api.groups.filter((group) => this.isEditorGroup(group));
    if (zen) {
      this.zenHidden = this.api.groups.filter((group) => group.api.location.type === 'grid' && !editorGroups.includes(group) && group.api.isVisible);
      this.zenHidden.forEach((group) => group.api.setVisible(false));
    } else {
      this.zenHidden.forEach((group) => group.api.setVisible(true));
      this.zenHidden = [];
    }
    editorGroups.forEach((group) => {
      group.header.hidden = zen;
    });
    useLayout.setState({ zen });
    setContext('zenMode', zen);
    if (!zen) this.sync();
  }

  async reset(): Promise<void> {
    const detached = await detachedPanels();
    await Promise.all(detached.map((panel) => dockBack(panel)));
    await clearLayout();
    this.setZen(false);
    const open = filePanels().map((panel) => panel.params as unknown as FileParams);
    this.restoring = true;
    try {
      this.buildDefault(new Set());
    } finally {
      this.restoring = false;
    }
    this.sync();
    for (const { path, preview } of open) void openFile(path, { preview });
  }
}
