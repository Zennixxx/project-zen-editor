import { FileWarning, TriangleAlert } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { editorView } from '../../panels/views';
import { StatusItem } from '../../shell/StatusBar';
import { Workbench, type ViewSpec } from '../../shell/Workbench';
import { Button, EmptyState } from '../../ui';

function LargeFileBanner() {
  return (
    <div className="bg-editorWidget-background border-editorWidget-border flex h-8 shrink-0 items-center gap-2 border-y px-3 text-xs">
      <TriangleAlert size={14} className="text-editorWarning-foreground" />
      <span className="flex-1">This file is 124 MB. Highlighting, minimap, folding and language features are turned off.</span>
      <Button variant="ghost" className="h-6">
        Enable anyway
      </Button>
    </div>
  );
}

function BinaryPage() {
  return (
    <div className="bg-editor-background flex h-full items-center justify-center">
      <EmptyState
        icon={<FileWarning size={32} />}
        title="Binary file"
        description="This file is not displayed in the text editor because it is binary or uses an unsupported encoding."
        actions={<Button>Open Anyway</Button>}
      />
    </div>
  );
}

function ImagePage() {
  return (
    <div className="wb-checker flex h-full items-center justify-center">
      <svg viewBox="0 0 320 200" width={420} className="rounded-sm" role="img" aria-label="Architecture diagram">
        <rect width="320" height="200" fill="var(--zen-sideBar-background)" />
        <rect x="24" y="72" width="80" height="56" rx="6" fill="var(--zen-button-background)" />
        <rect x="216" y="28" width="80" height="56" rx="6" fill="var(--zen-gitDecoration-addedResourceForeground)" />
        <rect x="216" y="116" width="80" height="56" rx="6" fill="var(--zen-gitDecoration-modifiedResourceForeground)" />
        <path d="M104 100 H160 V56 H216 M160 100 V144 H216" fill="none" stroke="var(--zen-descriptionForeground)" strokeWidth="2" />
      </svg>
    </div>
  );
}

function view(state: string): ViewSpec {
  if (state === 'binary') return { id: 'Orders.Core.dll', title: 'Orders.Core.dll', node: <BinaryPage /> };
  if (state === 'image') return { id: 'architecture.png', title: 'architecture.png', node: <ImagePage /> };
  return editorView('dump.log', { banner: <LargeFileBanner /> });
}

export function SpecialEditors({ state }: ScreenProps) {
  return (
    <Workbench
      editors={[[view(state)]]}
      status={
        state === 'image'
          ? { position: null, indent: null, encoding: null, eol: null, language: null, right: <StatusItem>1280 × 800 · 84 KB · 33%</StatusItem> }
          : state === 'binary'
            ? { position: null, indent: null, encoding: null, eol: null, language: null, right: <StatusItem>2.4 MB</StatusItem> }
            : { language: 'Plain Text', indent: null, right: <StatusItem>Large file mode</StatusItem> }
      }
    />
  );
}
