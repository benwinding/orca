import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'
import type { LinkPreviewSessionChange } from '../../../shared/browser/link-preview-cookie-scope'

export const linkPreviewApi = {
  get: (request) => ipcRenderer.invoke('linkPreview:get', request),
  onSessionChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, change: LinkPreviewSessionChange): void =>
      callback(change)
    ipcRenderer.on('linkPreview:sessionChanged', listener)
    return () => ipcRenderer.removeListener('linkPreview:sessionChanged', listener)
  }
} satisfies PreloadApi['linkPreview']
