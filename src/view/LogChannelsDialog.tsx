import { useApp } from './AppProvider'
import { CatalogDialog } from './CatalogDialog'
import { useStore } from './useStore'
export function LogChannelsDialog({ onClose }: { onClose: () => void }) {
  const { workspace } = useApp()
  useStore(workspace)
  return (
    <CatalogDialog
      title="Log channels"
      noun="log channel"
      entries={workspace.logChannels}
      usage={(id) => workspace.logChannelUsage(id)}
      onAdd={() => workspace.addLogChannel('')}
      onRename={(id, name) => workspace.renameLogChannel(id, name)}
      onRemove={(id) => workspace.removeLogChannel(id)}
      onClose={onClose}
    />
  )
}
