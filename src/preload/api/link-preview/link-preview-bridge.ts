import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'

export const linkPreviewApi = {
  get: (request) => ipcRenderer.invoke('linkPreview:get', request),
  onSessionChanged: (callback) => {
    const listener = (): void => callback()
    ipcRenderer.on('linkPreview:sessionChanged', listener)
    return () => ipcRenderer.removeListener('linkPreview:sessionChanged', listener)
  }
} satisfies PreloadApi['linkPreview']
