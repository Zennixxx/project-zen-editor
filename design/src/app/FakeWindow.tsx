import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useDesign, WINDOW_PRESETS } from './store';

interface Props {
  children: ReactNode;
}

/** Renders a screen in a window of fixed pixel size, scaled down to fit the browser when larger. */
export function FakeWindow({ children }: Props) {
  const preset = useDesign((s) => s.windowPreset);
  const outerRef = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState({ w: 0, h: 0 });
  const size = WINDOW_PRESETS[preset].size;

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const measure = () => setAvail({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (!size) {
    return <div className="bg-editor-background min-h-0 flex-1 overflow-hidden">{children}</div>;
  }

  const scale = avail.w ? Math.min(1, avail.w / size.w, avail.h / size.h) : 1;

  return (
    <div ref={outerRef} className="flex min-h-0 flex-1 items-start justify-center overflow-hidden p-4">
      <div style={{ width: size.w * scale, height: size.h * scale }} className="shrink-0">
        <div
          data-fake-window
          className="bg-editor-background border-editorWidget-border overflow-hidden rounded-lg border"
          style={{
            width: size.w,
            height: size.h,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            boxShadow: 'var(--zen-shadow-float)',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
