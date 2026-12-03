import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { rolldown } from 'rolldown';

const output = resolve(process.argv[2]);
await mkdir(output, { recursive: true });
const bundle = await rolldown({ input: resolve('android/planner-runtime.js') });
try {
  await bundle.write({ file: resolve(output, 'planner-runtime.js'), format: 'iife', name: 'nativePlanner', minify: true });
} finally {
  await bundle.close();
}
