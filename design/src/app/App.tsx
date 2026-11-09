import { DesignToolbar } from './DesignToolbar';
import { FakeWindow } from './FakeWindow';
import { Gallery } from './Gallery';
import { SCREENS } from './routes';
import { SettingsDrawer } from './SettingsDrawer';
import { useHashRoute } from './useHashRoute';
import { useThemeStyle } from './useTheme';

export function App() {
  useThemeStyle();
  const [screenId, stateId] = useHashRoute().split('/');
  const screen = SCREENS.find((s) => s.id === screenId);
  const Screen = screen?.component;
  const stateIds = Object.keys(screen?.states ?? {});
  const state = stateId && stateIds.includes(stateId) ? stateId : (stateIds[0] ?? '');

  return (
    <div className="flex h-full flex-col">
      {Screen && screen ? (
        <>
          <div className="text-descriptionForeground flex h-8 shrink-0 items-center gap-3 overflow-x-auto px-4 text-xs whitespace-nowrap">
            <a href="#/" className="text-textLink-foreground hover:text-textLink-activeForeground">
              ← Gallery
            </a>
            <span>{screen.title}</span>
            {stateIds.length > 0 && (
              <div className="flex items-center gap-1 pl-2">
                {stateIds.map((id) => (
                  <a
                    key={id}
                    href={`#/${screen.id}/${id}`}
                    aria-current={id === state ? 'true' : undefined}
                    className="hover:bg-list-hoverBackground aria-[current]:bg-inputOption-activeBackground aria-[current]:text-inputOption-activeForeground rounded-sm px-2 py-0.5"
                  >
                    {screen.states?.[id]}
                  </a>
                ))}
              </div>
            )}
          </div>
          <FakeWindow>
            <Screen key={`${screen.id}/${state}`} state={state} />
          </FakeWindow>
        </>
      ) : (
        <Gallery />
      )}
      <SettingsDrawer />
      <DesignToolbar />
    </div>
  );
}
