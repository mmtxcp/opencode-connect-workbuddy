import { build } from 'esbuild'

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  sourcemap: false,
  logLevel: 'info',
  external: ['@opencode/plugin', '@opencode/plugin/*'],
  banner: {
    js: [
      '/*! opencode-workbuddy',
      ' * Portions derived from dingminhua/dsh-connect-workbuddy (MIT, Copyright (c) 2026 LaoDing),',
      ' * corrinehu/dsh-workbuddy-connect (MIT, Copyright (c) 2026 Corrine Hu),',
      ' * dingminhua/dsh-connect-trae (MIT, Copyright (c) 2026 LaoDing),',
      ' * hawklithm/workbuddy2api (MIT, Copyright (c) 2026 Mayer),',
      ' * Sliverkiss/workbuddy2api (MIT).',
      ' * Full notices: THIRD_PARTY_NOTICES.md',
      ' */',
    ].join('\n'),
  },
})
