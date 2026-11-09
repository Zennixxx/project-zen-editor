import { SCREENS } from './routes';

export function Gallery() {
  const groups = Map.groupBy(SCREENS, (screen) => screen.group);

  return (
    <div className="mx-auto h-full max-w-3xl overflow-auto px-6 py-10">
      <h1 className="text-foreground text-xl font-semibold">zen-editor design</h1>
      <p className="text-descriptionForeground mt-1">
        Static mockups of every screen. Press <kbd className="bg-badge-background text-badge-foreground rounded px-1">Ctrl+`</kbd> to toggle the design
        toolbar.
      </p>

      {[...groups].map(([group, screens]) => (
        <section key={group} className="mt-8">
          <h2 className="text-descriptionForeground mb-2 text-xs font-medium tracking-wide uppercase">{group}</h2>
          <div className="grid grid-cols-2 gap-3">
            {screens.map((screen) => (
              <a
                key={screen.id}
                href={`#/${screen.id}`}
                className="border-editorWidget-border bg-sideBar-background hover:bg-list-hoverBackground text-foreground rounded-md border px-4 py-3"
              >
                {screen.title}
                <span className="text-descriptionForeground block text-xs">#{screen.id}</span>
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
