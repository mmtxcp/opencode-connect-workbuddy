import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { defaultDesktopAuthDirs } from '../src/vendor/auth.ts'

describe('defaultDesktopAuthDirs', () => {
  it('probes ~/.workbuddy/auth before the legacy Windows directories', () => {
    const home = 'C:/Users/example'
    const dirs = defaultDesktopAuthDirs('win32', home, {
      LOCALAPPDATA: 'C:/Users/example/AppData/Local',
      APPDATA: 'C:/Users/example/AppData/Roaming',
    } as never)
    expect(dirs[0]).toBe(join(home, '.workbuddy', 'auth'))
    expect(dirs[1]).toBe(join('C:/Users/example/AppData/Local', 'CodeBuddyExtension', 'Data', 'Public', 'auth'))
    expect(dirs[2]).toBe(join('C:/Users/example/AppData/Roaming', 'CodeBuddyExtension', 'Data', 'Public', 'auth'))
  })

  it('probes ~/.workbuddy/auth first on macOS too', () => {
    const dirs = defaultDesktopAuthDirs('darwin', '/Users/example', {} as never)
    expect(dirs[0]).toBe('/Users/example/.workbuddy/auth')
  })
})
