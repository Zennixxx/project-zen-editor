import { Box, Braces, Hash, SquareFunction, Variable, Wrench, type LucideIcon } from 'lucide-react';
import { OUTLINE } from '../../mock/workspace';
import { Section, SideView } from '../../panels/Section';
import { editorView, sidebarView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { TreeRow } from '../../ui';

const KIND: Record<(typeof OUTLINE)[number]['kind'], { icon: LucideIcon; tone: string }> = {
  class: { icon: Box, tone: 'text-symbolIcon-classForeground' },
  method: { icon: SquareFunction, tone: 'text-symbolIcon-methodForeground' },
  function: { icon: SquareFunction, tone: 'text-symbolIcon-functionForeground' },
  property: { icon: Wrench, tone: 'text-symbolIcon-propertyForeground' },
  field: { icon: Variable, tone: 'text-symbolIcon-fieldForeground' },
  constant: { icon: Hash, tone: 'text-symbolIcon-constantForeground' },
};

function OutlineView() {
  return (
    <SideView>
      <div className="min-h-0 flex-1 overflow-auto">
        <Section title="Open Editors" collapsed />
        <Section title="orders-service" collapsed />
        <Section title="Outline" actions={<Braces size={13} />}>
          {OUTLINE.map((symbol) => {
            const { icon: Icon, tone } = KIND[symbol.kind];
            return (
              <TreeRow key={symbol.name} depth={symbol.depth} selected={symbol.active} inactive icon={<Icon size={14} className={`shrink-0 ${tone}`} />}>
                {symbol.name}
              </TreeRow>
            );
          })}
        </Section>
      </div>
    </SideView>
  );
}

export function OutlineScreen() {
  return <Workbench sidebar={sidebarView('Explorer', <OutlineView />)} focus="sidebar" editors={[[editorView('service.py', { indentGuides: 4, symbol: 'OrderService › process' })]]} />;
}
