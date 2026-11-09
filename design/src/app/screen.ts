import type { ComponentType } from 'react';

export interface ScreenProps {
  /** Id of the current state, the first key of `states` by default. */
  state: string;
}

export interface ScreenDef {
  id: string;
  title: string;
  group: string;
  component: ComponentType<ScreenProps>;
  /** State id → label. Reachable at `/#/<screen-id>/<state-id>`. */
  states?: Record<string, string>;
}
