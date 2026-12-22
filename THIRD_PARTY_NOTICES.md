# Third-Party Notices

## Direct source

`src/vendor/**` is derived from:

- Project: `dingminhua/dsh-connect-workbuddy`
- Source: https://github.com/dingminhua/dsh-connect-workbuddy
- License: MIT
- Copyright (c) 2026 LaoDing

Ported files:

```
at-rest.ts auth.ts body-report.ts busy.ts catalog.ts cn-gateway.ts
credential-owner.ts credit-timing.ts device-id.ts device-profile.ts
device-salt.ts device-token.ts dsml-recovery.ts host-environment.ts
host-peers.ts image-gen.ts loopback.ts native-fs.ts native-modality.ts
off-thinking.ts private-data.ts probe.ts promo.ts queue.ts shim.ts
temp-files.ts turing-sdk.ts turn-credit-capture.ts upstream.ts
video-gen.ts windows-acl.ts
```

Not ported: `adapter.ts`, `index.ts`, `web-status.ts`, `channel-continue.ts`, and `src/client/**` (DSH/pi-ai specific).

## Upstream projects referenced by the ported code

The upstream source files carry these attributions, which apply to the corresponding parts of `src/vendor/**`:

| Project | Source | License | Copyright |
| --- | --- | --- | --- |
| `dsh-workbuddy-connect` | https://github.com/corrinehu/dsh-workbuddy-connect | MIT | Copyright (c) 2026 Corrine Hu |
| `dsh-connect-trae` | https://github.com/dingminhua/dsh-connect-trae | MIT | Copyright (c) 2026 LaoDing |
| `workbuddy2api` (DSML parser) | https://github.com/hawklithm/workbuddy2api | MIT | Copyright (c) 2026 Mayer |
| `workbuddy2api` | https://github.com/Sliverkiss/workbuddy2api | MIT | Copyright belongs to its author; the upstream notice records no copyright line |

Where the code comes from:

- `auth.ts`, `shim.ts`, `upstream.ts`, `catalog.ts` and related connection modules: WorkBuddy credential discovery, wire protocol, loopback shim hardening and provider plumbing, following `corrinehu/dsh-workbuddy-connect`.
- `catalog.ts`: model-management split between the last refreshed catalog and user selection, following `dingminhua/dsh-connect-trae`.
- `dsml-recovery.ts`: TypeScript port of `src/codebuddy_proxy/dsml_parser.py` from `hawklithm/workbuddy2api` (tag scanner, ignored-region handling, parameter parser, streaming buffer).
- `upstream.ts`: WorkBuddy upstream wire behavior (`copilot.tencent.com`) referenced from `Sliverkiss/workbuddy2api`.

Changes made in this project: import paths and TypeScript build settings were adjusted to compile and run in OpenCode. `src/vendor/shim.ts` has one local extension: optional `port` and `token` fields on `WorkBuddyShimOptions`, which allow a fixed loopback endpoint for other agents; if the fixed port cannot be bound, the shim falls back to a random loopback port. `src/vendor/auth.ts` includes upstream issue #397: WorkBuddy 5.13+ stores its live auth file in `~/.workbuddy/auth`, probed before the legacy directories. `src/vendor/turn-credit-capture.ts` replaces its DSH `StreamChunk` type import with a local structural type (this port has no DSH dependency). The prebuilt `dist/index.js` bundles these files.

## MIT License

The following license text applies to all projects listed above. The copyright notices of each project are stated in the sections above.

```
MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
