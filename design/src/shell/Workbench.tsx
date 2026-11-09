import { DockviewReact, type DockviewApi, type IDockviewPanelProps } from 'dockview-react';
import type { ReactNode } from 'react';
import { useDesign, type LayoutOptions } from '../app/store';
import { DEFAULT_EDITORS, DEFAULT_PANEL, agentView, explorerView } from '../panels/views';
import { EditorTab, HeaderActions, PanelTab, TerminalTab } from '../panels/tabs';
import { Kbd } from '../ui';
import { ActivityBar } from './ActivityBar';
import { ZEN_DOCKVIEW_THEME } from './dockviewTheme';
import { StatusBar, type StatusProps } from './StatusBar';
import { Titlebar, type TitlebarProps } from './Titlebar';

export type HeaderActionKind = 'editor' | 'terminal' | 'chat';

/** One dockview panel: static content plus how its tab looks. */
export interface ViewSpec {
  id: string;
  title: string;
  node: ReactNode;
  tab?: 'editor' | 'panel' | 'terminal';
  preview?: boolean;
  dirty?: boolean;
  pinned?: boolean;
  /** Visible tab of its group. */
  active?: boolean;
  actions?: HeaderActionKind | ReactNode;
  hideHeader?: boolean;
}

export interface FloatingSpec {
  view: ViewSpec;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface Props {
  activity?: string;
  activityBadges?: Record<string, number>;
  /** `null` hides the part; `undefined` uses the default content. */
  sidebar?: ViewSpec | null;
  /** One array per editor group, left to right. */
  editors?: ViewSpec[][];
  panel?: ViewSpec[] | null;
  /** A second panel group to the right of the first one. */
  panelSplit?: ViewSpec[];
  panelHeight?: number;
  sidebarWidth?: number;
  agent?: ViewSpec | null;
  floating?: FloatingSpec;
  /** Id of the view whose group has focus; the first editor group by default. */
  focus?: string;
  /** Forces layout options; the rest come from the design toolbar. */
  layout?: Partial<LayoutOptions>;
  titlebar?: TitlebarProps;
  status?: StatusProps;
  /** Rendered above the workbench: palettes, dialogs, menus. */
  overlay?: ReactNode;
  onReady?: (api: DockviewApi) => void;
}

const SIDEBAR_WIDTH = 236;
const AGENT_WIDTH = 336;
const PANEL_HEIGHT = 210;
const PANEL_RIGHT_WIDTH = 400;

const COMPONENTS = { view: ({ params }: IDockviewPanelProps<ViewSpec>) => <>{params.node}</> };
const TAB_COMPONENTS = { editor: EditorTab, panel: PanelTab, terminal: TerminalTab };

function activateVisible(api: DockviewApi, views: ViewSpec[]): void {
  const view = views.find((v) => v.active) ?? views[0];
  if (view) api.getPanel(view.id)?.api.setActive();
}

export function Workbench(props: Props) {
  const toolbarLayout = useDesign((s) => s.layout);
  const layout = { ...toolbarLayout, ...props.layout };
  const { zen } = layout;

  const sidebar = zen || !layout.sidebarOpen || props.sidebar === null ? null : (props.sidebar ?? explorerView());
  const panel = zen || !layout.panelOpen || props.panel === null ? null : (props.panel ?? DEFAULT_PANEL);
  const agent = zen || !layout.agent || props.agent === null ? null : (props.agent ?? agentView());
  const editors = (props.editors ?? DEFAULT_EDITORS).map((group) =>
    zen ? group.map((view) => ({ ...view, hideHeader: true, node: <div className="mx-auto h-full max-w-[880px]">{view.node}</div> })) : group,
  );

  const build = (api: DockviewApi) => {
    const add = (view: ViewSpec, fallback: NonNullable<ViewSpec['tab']>, position?: Parameters<DockviewApi['addPanel']>[0]['position']) => {
      const added = api.addPanel({ id: view.id, component: 'view', tabComponent: view.tab ?? fallback, title: view.title, params: view, position });
      if (view.hideHeader) added.group.header.hidden = true;
      return added;
    };

    editors.forEach((group, i) => {
      group.forEach((view, j) => {
        const anchor = group[0]?.id ?? '';
        const previous = editors[i - 1]?.[0]?.id ?? '';
        add(view, 'editor', j > 0 ? { referencePanel: anchor } : i > 0 ? { referencePanel: previous, direction: 'right' } : undefined);
      });
      activateVisible(api, group);
    });

    if (panel?.[0]) {
      const first = add(panel[0], 'panel', { direction: layout.panel === 'bottom' ? 'below' : 'right' });
      panel.slice(1).forEach((view) => add(view, 'panel', { referencePanel: first.id }));
      activateVisible(api, panel);
      props.panelSplit?.forEach((view, i) => add(view, 'panel', i === 0 ? { referencePanel: first.id, direction: 'right' } : { referencePanel: props.panelSplit?.[0]?.id ?? '' }));
      first.api.setSize(layout.panel === 'bottom' ? { height: props.panelHeight ?? PANEL_HEIGHT } : { width: PANEL_RIGHT_WIDTH });
    }

    const side = sidebar && add(sidebar, 'panel', { direction: layout.sidebar });
    const chat = agent && add(agent, 'panel', { direction: 'right' });
    side?.api.setSize({ width: props.sidebarWidth ?? SIDEBAR_WIDTH });
    chat?.api.setSize({ width: AGENT_WIDTH });

    if (props.floating) {
      const { view, right, bottom, width, height } = props.floating;
      api.addFloatingGroup(add(view, 'panel'), { position: { right, bottom }, width, height });
    }

    const focusId = props.focus ?? (editors[0]?.find((v) => v.active) ?? editors[0]?.[0])?.id;
    if (focusId) api.getPanel(focusId)?.api.setActive();
    props.onReady?.(api);
  };

  return (
    <div className={`wb relative flex h-full flex-col ${zen ? 'wb-zen' : ''}`}>
      {!zen && <Titlebar layout={layout} {...props.titlebar} />}
      <div className="flex min-h-0 flex-1">
        {!zen && <ActivityBar active={props.activity ?? 'Explorer'} badges={props.activityBadges} />}
        <div className="min-w-0 flex-1">
          <DockviewReact
            key={JSON.stringify(layout)}
            theme={ZEN_DOCKVIEW_THEME}
            components={COMPONENTS}
            tabComponents={TAB_COMPONENTS}
            rightHeaderActionsComponent={HeaderActions}
            onReady={(event) => build(event.api)}
          />
        </div>
      </div>
      {!zen && <StatusBar layout={layout} {...props.status} />}
      {zen && (
        <div className="text-descriptionForeground pointer-events-none absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 text-xs">
          Zen Mode · <Kbd>Esc Esc</Kbd> to exit
        </div>
      )}
      {props.overlay && <div className="pointer-events-none absolute inset-0 z-40 *:pointer-events-auto">{props.overlay}</div>}
    </div>
  );
}
