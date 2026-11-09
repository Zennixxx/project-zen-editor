import type { ScreenProps } from '../../app/screen';
import { Workbench } from '../../shell/Workbench';

export function TitlebarScreen({ state }: ScreenProps) {
  return (
    <Workbench
      titlebar={{
        menuOpen: state === 'menu',
        commandCenter: state === 'cc-hover' ? 'hover' : state === 'cc-focus' ? 'focus' : undefined,
        windowHover: state === 'close-hover' ? 'close' : state === 'maximize-hover' ? 'maximize' : undefined,
      }}
    />
  );
}
