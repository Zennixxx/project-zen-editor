import { registerCommand, type Command } from '../../commands/registry';
import { useLayout } from '../../store/layout';
import { closeFolder, pickAndOpenFolder, useWorkspace } from '../../store/workspace';
import { getDock } from '../../workbench/dockInstance';
import { startCreate } from '../explorer/actions';
import { useSearch } from '../search/store';
import { activeCodeEditor, runEditorAction, useActiveEditor } from './activeEditor';
import { save, saveAll } from './documents';
import { closeAllEditors, splitActive } from './editors';

const editorAction = (id: string, title: string): Command => ({ id, category: 'Editor', title, when: 'editorTextFocus', run: () => runEditorAction(id) });

const COMMANDS: Command[] = [
  { id: 'workbench.quickOpen', category: 'File', title: 'Go to File…', run: () => useLayout.setState((s) => ({ quickOpenOpen: !s.quickOpenOpen })) },
  { id: 'file.openFolder', category: 'File', title: 'Open Folder…', run: pickAndOpenFolder },
  { id: 'file.closeFolder', category: 'File', title: 'Close Folder', run: closeFolder },
  {
    id: 'file.newFile',
    category: 'File',
    title: 'New File',
    run: async () => {
      if (!useWorkspace.getState().folder) return;
      await getDock()?.reveal('explorer');
      startCreate(false);
    },
  },
  {
    id: 'file.save',
    category: 'File',
    title: 'Save',
    run: () => {
      const { path } = useActiveEditor.getState();
      return path ? save(path) : undefined;
    },
  },
  { id: 'file.saveAll', category: 'File', title: 'Save All', run: saveAll },
  { id: 'editor.split', category: 'View', title: 'Split Editor Right', run: splitActive },
  { id: 'editor.closeAll', category: 'View', title: 'Close All Editors', run: closeAllEditors },
  {
    id: 'search.replace',
    category: 'Search',
    title: 'Replace in Files',
    run: async () => {
      useSearch.setState({ showReplace: true });
      await getDock()?.reveal('search');
    },
  },
  editorAction('editor.action.addCommentLine', 'Add Line Comment'),
  editorAction('editor.action.removeCommentLine', 'Remove Line Comment'),
  editorAction('editor.action.formatSelection', 'Format Selection'),
  editorAction('editor.foldAll', 'Fold All'),
  editorAction('editor.unfoldAll', 'Unfold All'),
  { id: 'editor.gotoLine', category: 'Editor', title: 'Go to Line/Column…', run: () => (activeCodeEditor() ? runEditorAction('editor.action.gotoLine') : undefined) },
];

export function registerEditorCommands(): () => void {
  const disposers = COMMANDS.map(registerCommand);
  return () => disposers.forEach((dispose) => dispose());
}
