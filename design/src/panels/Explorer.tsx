import { ChevronsDownUp, FilePlus, FolderPlus, FolderOpen, RefreshCw } from 'lucide-react';
import { fileIconUrl, folderIconUrl } from '../shell/icons/fileIcons';
import { FILE_TREE, PROJECT_NAME, type GitStatus, type TreeNode } from '../mock/files';
import { Button, EmptyState, InlineRenameInput, TreeRow } from '../ui';
import { SideView } from './Section';

export const GIT_COLOR: Record<GitStatus, string> = {
  M: 'text-gitDecoration-modifiedResourceForeground',
  A: 'text-gitDecoration-addedResourceForeground',
  U: 'text-gitDecoration-untrackedResourceForeground',
  D: 'text-gitDecoration-deletedResourceForeground',
  C: 'text-gitDecoration-conflictingResourceForeground',
};

function Row({ node, depth }: { node: TreeNode; depth: number }) {
  const isFolder = node.kind === 'folder';
  const color = node.ignored ? '' : node.git ? GIT_COLOR[node.git] : '';
  return (
    <>
      <TreeRow
        depth={depth}
        expanded={isFolder ? !!node.open : undefined}
        loading={node.loading}
        selected={node.selected}
        inactive={node.selected && !node.focused}
        dimmed={node.ignored}
        dragOver={node.dragOver}
        icon={<img src={isFolder ? folderIconUrl(node.name, !!node.open) : fileIconUrl(node.name)} alt="" className={`size-4 shrink-0 ${node.ignored ? 'opacity-50' : ''}`} />}
        className={color}
        trailing={node.git && <span className="text-[11px] font-medium">{node.git}</span>}
      >
        {node.renaming ? <InlineRenameInput defaultValue={node.name} className="w-full" /> : node.name}
      </TreeRow>
      {node.open && node.children?.map((child) => <Row key={child.name} node={child} depth={depth + 1} />)}
    </>
  );
}

export function ExplorerPanel({ tree = FILE_TREE, trailing }: { tree?: TreeNode[]; trailing?: React.ReactNode }) {
  return (
    <SideView
      title={PROJECT_NAME}
      actions={
        <>
          <FilePlus size={14} />
          <FolderPlus size={14} />
          <RefreshCw size={13} />
          <ChevronsDownUp size={14} />
        </>
      }
    >
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {tree.map((node) => (
          <Row key={node.name} node={node} depth={0} />
        ))}
        {trailing}
      </div>
    </SideView>
  );
}

export function NoFolderExplorer() {
  return (
    <SideView>
      <EmptyState
        icon={<FolderOpen size={28} />}
        title="No folder opened"
        description="Open a folder to browse files, or clone a repository."
        actions={<Button variant="primary">Open Folder</Button>}
      />
    </SideView>
  );
}
