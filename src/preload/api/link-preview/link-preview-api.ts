import type { LinkPreviewRequest, LinkPreviewResult } from '../../../shared/browser/link-preview'
import type { LinkPreviewSessionChange } from '../../../shared/browser/link-preview-cookie-scope'

export type LinkPreviewApi = {
  get: (request: LinkPreviewRequest) => Promise<LinkPreviewResult>
  onSessionChanged: (callback: (change: LinkPreviewSessionChange) => void) => () => void
}
