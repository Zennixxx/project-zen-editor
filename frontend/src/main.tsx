import { lazy, StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import 'dockview-react/dist/styles/dockview.css';
import './index.css';
import { popoutParams } from './services/window';
import { useThemeStyle } from './workbench/useThemeStyle';
import { useSettingsSync } from './store/settings';
import { followWorkspaceChanges, initWorkspace } from './store/workspace';
import { Workbench } from './workbench/Workbench';
import { PopoutWindow } from './workbench/PopoutWindow';

const MonacoSpike = lazy(() => import('./features/editor/MonacoSpike'));

function App() {
  useSettingsSync();
  useThemeStyle();
  useEffect(followWorkspaceChanges, []);
  if (new URLSearchParams(location.search).has('spike')) {
    return (
      <Suspense>
        <MonacoSpike />
      </Suspense>
    );
  }
  const popout = popoutParams();
  return popout ? <PopoutWindow {...popout} /> : <Workbench />;
}

const root = document.getElementById('root');
if (!root) throw new Error('missing #root element');
void initWorkspace()
  .catch((error: unknown) => console.error('load workspace', error))
  .then(() => {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
