import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { requiredString } from '../rpc-param-primitives'

export const LinkPreviewGetParams = lazyZodSchema(() =>
  z.object({
    url: requiredString('Missing url'),
    browserProfileId: z.string().min(1).nullable().optional(),
    anonymous: z.boolean().optional()
  })
)
