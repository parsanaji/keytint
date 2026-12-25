// Copies the files the web page needs into dist/, ready to upload.
// There is nothing to compile: the browser runs the source as it is.

import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

await rm(at('dist'), { recursive: true, force: true });
await mkdir(at('dist'));
for (const item of ['index.html', 'css', 'js', 'assets', '_headers']) {
  await cp(at(item), at(`dist/${item}`), { recursive: true });
}
console.log('dist/ is ready');
