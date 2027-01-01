import { useFileDialog } from '@vueuse/core'
import type { Studio } from './useStudio'

const DEFAULT_ACCEPT = 'image/gif,image/png,image/jpeg,image/webp,video/*'

export function useFileImport(
  { capabilities, loadFile }: Studio,
  importFrames: (files: File[]) => void,
) {
  const { open, onChange } = useFileDialog({
    accept: DEFAULT_ACCEPT,
    multiple: false,
    reset: true,
  })

  function importFiles(files?: FileList | null) {
    if (!files?.length) {
      return
    }

    if (capabilities.value.canEdit) {
      importFrames(Array.from(files))
    } else {
      loadFile(files[0])
    }
  }

  function chooseFiles() {
    if (capabilities.value.isVideo) {
      open({ accept: 'video/*' })

      return
    }

    const accept =
      capabilities.value.editor === 'gif'
        ? 'image/gif'
        : capabilities.value.canEdit
          ? 'image/*'
          : DEFAULT_ACCEPT

    open({ accept, multiple: capabilities.value.editor === 'sequence' })
  }

  onChange(importFiles)

  return {
    chooseFiles,
    importFiles,
  }
}
