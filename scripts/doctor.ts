import { runDoctor } from '../src/doctor.ts'
import { resolveOptions } from '../src/options.ts'

const options = resolveOptions({})
const lines = await runDoctor(options)
for (const line of lines) console.log(line)
