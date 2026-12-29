import { PopoverMenu } from './PopoverMenu'
import { ResourcesPanel } from './ResourcesPanel'
export function ResourcesMenu({ onFind }: { onFind: (resourceId: string) => void }) {
  return (
    <PopoverMenu label="Resources">
      <ResourcesPanel onFind={onFind} />
    </PopoverMenu>
  )
}
