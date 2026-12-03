import { describe, expect, it } from 'vitest'
import { WorkBuddyEncryptedCredentialError } from '../src/vendor/auth.ts'
import { runDoctor } from '../src/doctor.ts'
import { resolveOptions } from '../src/options.ts'

describe('runDoctor', () => {
  it('reports missing sign-in without printing a token', async () => {
    const lines = await runDoctor(resolveOptions({}), {
      createStore: () => ({
        resolve: async () => {
          throw new Error('no credential file found')
        },
      }),
    })
    const text = lines.join('\n')
    expect(text).toContain('auth=missing')
    expect(text).not.toMatch(/[A-Za-z0-9._-]{20,}/)
  })

  it('explains an encrypted sign-in and how to fix it', async () => {
    const lines = await runDoctor(resolveOptions({}), {
      createStore: () => ({
        resolve: async () => {
          throw new WorkBuddyEncryptedCredentialError(['C:/auth.json'])
        },
      }),
    })
    const text = lines.join('\n')
    expect(text).toContain('auth=encrypted')
    expect(text).toContain('desktop app')
    expect(text).toContain('WORKBUDDY_APP_EXECUTABLE')
    expect(text).not.toContain('$wbEncrypted')
  })
})
