import { QUICK_OPEN } from '../../mock/workspace';
import { fileIconUrl } from '../../shell/icons/fileIcons';
import { Match, QuickPick } from '../../shell/QuickPick';
import { Workbench } from '../../shell/Workbench';

export function QuickOpen() {
  return (
    <Workbench
      overlay={
        <QuickPick
          value="srv"
          placeholder="Search files by name"
          items={QUICK_OPEN.map((file, i) => ({
            group: i === 0 ? 'Recently opened' : i === 2 ? 'File results' : undefined,
            icon: <img src={fileIconUrl(file.name)} alt="" className="size-4 shrink-0" />,
            label: <Match text={file.name} query={file.query} />,
            description: file.dir,
          }))}
        />
      }
    />
  );
}
