import { GitBranch, TriangleAlert } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { SideView } from '../../panels/Section';
import { sidebarView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { Button, EmptyState } from '../../ui';

export function NoGit({ state }: ScreenProps) {
  const init = state === 'init';
  return (
    <Workbench
      activity="Source Control"
      status={{ branch: null, sync: null }}
      sidebar={sidebarView(
        'Source Control',
        <SideView>
          {init ? (
            <EmptyState
              icon={<GitBranch size={28} />}
              title="Not a Git repository"
              description="This folder is not tracked. Initialize a repository to start tracking changes."
              actions={<Button variant="primary">Initialize Repository</Button>}
            />
          ) : (
            <EmptyState
              icon={<TriangleAlert size={28} />}
              title="Git is not installed"
              description="git was not found on PATH. Install Git for Windows and restart the editor."
              actions={
                <>
                  <Button variant="primary">Download Git</Button>
                  <Button>Locate…</Button>
                </>
              }
            />
          )}
        </SideView>,
      )}
    />
  );
}
