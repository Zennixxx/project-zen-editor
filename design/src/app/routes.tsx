import { ThemePlayground } from '../screens/d0/ThemePlayground';
import { TokenSwatches } from '../screens/d0/TokenSwatches';
import { DockSpike, WorkbenchScreen } from '../screens/d1/Workbench';
import { ComponentSheet } from '../screens/d2/ComponentSheet';
import { STAGE1 } from '../screens/stage1';
import { STAGE2 } from '../screens/stage2';
import { STAGE3 } from '../screens/stage3';
import { STAGE4 } from '../screens/stage4';
import { STAGE5 } from '../screens/stage5';
import { STAGE6 } from '../screens/stage6';
import { STAGE7 } from '../screens/stage7';
import { STAGE8 } from '../screens/stage8';
import type { ScreenDef } from './screen';

const D1 = 'D1 — Workbench';
const D2 = 'D2 — Design system';
const D0 = 'D0 — Foundation';

export const SCREENS: ScreenDef[] = [
  ...STAGE1,
  ...STAGE2,
  ...STAGE3,
  ...STAGE4,
  ...STAGE5,
  ...STAGE6,
  ...STAGE7,
  ...STAGE8,
  { id: 'workbench', title: 'Workbench — editing', group: D1, component: WorkbenchScreen },
  { id: 'dock-spike', title: 'Dockview spike (floating group)', group: D1, component: DockSpike },
  { id: 'components', title: 'Component sheet', group: D2, component: ComponentSheet },
  { id: 'theme-playground', title: 'Theme playground', group: D0, component: ThemePlayground },
  { id: 'token-swatches', title: 'Token swatches', group: D0, component: TokenSwatches },
];
