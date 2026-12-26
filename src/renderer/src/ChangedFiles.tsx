// How the files a conversation changed are named and counted, the same in the card under the
// message box (StatusRow.tsx) and on the page that shows their lines (ChangesPage.tsx).

import { nameIn } from '../../shared/changed-lines.ts'
import type { Changes, FileChange } from '../../shared/changed-lines.ts'
import { formatCount } from '../../shared/stats.ts'
import { Shown } from './Shown.tsx'

/** How many lines came, or went: in green and in red, and quiet where there are none. The sign is a minus and no hyphen, as wide as the plus. */
export const Added = ({ lines }: { lines: number }) => <span className={lines > 0 ? 'lines-added' : undefined}>+{formatCount(lines)}</span>
export const Removed = ({ lines }: { lines: number }) => <span className={lines > 0 ? 'lines-removed' : undefined}>−{formatCount(lines)}</span>

/** The files by their names in the workspace, in the order of those, numbers in their own. */
export function inOrder(changes: Changes, workspace: string): { name: string; change: FileChange }[] {
  return changes.files.map((change) => ({ name: nameIn(workspace, change.file), change })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

/** The name of a file, with the folder it is in behind it. It can be one the model gave: what would not show in it is marked (Shown.tsx). */
export function FileName({ name }: { name: string }) {
  const cut = name.replace(/\\/g, '/').lastIndexOf('/') + 1
  return (
    <span className="lines-name" data-tip={name}>
      <Shown text={name.slice(cut)} />
      {cut > 0 && (
        <span className="lines-folder">
          <Shown text={name.slice(0, cut - 1)} />
        </span>
      )}
    </span>
  )
}
