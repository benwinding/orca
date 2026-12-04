import { afterEach, expect, test, vi } from 'vitest'
import { ensureHostAgentLaunchPreferences } from './host-agent-launch-preferences-resource'
import { replaceRuntimeEnvironmentRevisions } from '../rpc/environment-revisions/runtime-environment-revision'
import { readHostAgentLaunchDefaults } from './agent-launch-settings-transport'

vi.mock('@/store/slices/runtime-status/views/runtime-status-owner', () => ({
  readRuntimeStatuses: () => new Map()
}))
vi.mock('./agent-launch-settings-transport', () => ({
  readHostAgentLaunchDefaults: vi.fn(),
  subscribeHostAgentLaunchSettings: () => () => {}
}))

afterEach(() => {
  replaceRuntimeEnvironmentRevisions([])
  vi.resetAllMocks()
})

test('fresh launch reads cannot use cached or superseded answers, including after a failed refresh', async () => {
  const owner = { environmentId: 'host', pairingRevision: 1, runtimeId: 'runtime' }
  replaceRuntimeEnvironmentRevisions([{ id: 'host', createdAt: 1 }])
  const reply = (defaultTuiAgent: 'claude' | 'opencode2') => ({
    settings: { defaultTuiAgent, disabledTuiAgents: [] },
    structuredKnown: true
  })
  const read = vi.mocked(readHostAgentLaunchDefaults)
  read.mockResolvedValueOnce(reply('claude'))
  expect(await ensureHostAgentLaunchPreferences(owner)).toMatchObject({ defaultTuiAgent: 'claude' })

  const old = Promise.withResolvers<Awaited<ReturnType<typeof readHostAgentLaunchDefaults>>>()
  const latest = Promise.withResolvers<Awaited<ReturnType<typeof readHostAgentLaunchDefaults>>>()
  read.mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise)
  const first = ensureHostAgentLaunchPreferences(owner, undefined, { fresh: true })
  const second = ensureHostAgentLaunchPreferences(owner, undefined, { fresh: true })
  const settled: unknown[] = []
  void first.then((value) => settled.push(value))
  void second.then((value) => settled.push(value))

  old.resolve(reply('claude'))
  expect(await ensureHostAgentLaunchPreferences(owner)).toMatchObject({ defaultTuiAgent: 'claude' })
  expect(settled).toEqual([])

  latest.resolve(reply('opencode2'))
  expect(await first).toMatchObject({ defaultTuiAgent: 'opencode2' })
  expect(await second).toMatchObject({ defaultTuiAgent: 'opencode2' })

  read.mockRejectedValueOnce(new Error('host unavailable'))
  expect(await ensureHostAgentLaunchPreferences(owner, undefined, { fresh: true })).toBe(
    'inherited'
  )
  expect(await ensureHostAgentLaunchPreferences(owner)).toMatchObject({
    defaultTuiAgent: 'opencode2'
  })
})
