import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import type { LinkPreviewResult } from '../../shared/browser/link-preview'
import { getElectronLinkPreview } from '../link-preview/electron-link-preview'
import { LinkPreviewGetParams } from '../../shared/rpc-contract/link-preview/link-preview-params'

export function registerLinkPreviewHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  if (ipc === ipcMain) {
    ipcMain.removeHandler('linkPreview:get')
  }
  ipc.handle('linkPreview:get', async (_event, rawArgs?: unknown): Promise<LinkPreviewResult> => {
    const parsed = LinkPreviewGetParams.safeParse(rawArgs)
    return parsed.success ? getElectronLinkPreview(parsed.data) : { kind: 'unavailable' }
  })
}
