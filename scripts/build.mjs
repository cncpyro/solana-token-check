import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { contentPolicy, loadAssets } from './assets.mjs';

const root = new URL('../', import.meta.url);
const modules = ['identity.mjs', 'coingecko.mjs', 'solana.mjs', 'api.mjs', 'worker.mjs'];
const files = await Promise.all(modules.map(name => readFile(new URL('src/' + name, root), 'utf8')));
const assets = await loadAssets();
const toBundle = source => source.replace(/^\uFEFF/, '').replace(/^import [^\n]*\n/gm, '').replace(/^export /gm, '');
const entry = files.map(toBundle).join('\n') + '\n' +
  'export default createWorker(' + JSON.stringify(assets) + ',' + JSON.stringify(contentPolicy) + ');\n';

const directory = new URL('dist/server/', root);
await mkdir(directory, { recursive: true });
const output = new URL('index.js', directory);
await writeFile(output, entry);
try {
  const manifest = JSON.parse(await readFile(new URL('.openai/hosting.json', root), 'utf8'));
  if (!manifest.project_id || manifest.static) throw Error('Expected a valid Sites Worker manifest.');
  const manifestDirectory = new URL('dist/.openai/', root);
  await mkdir(manifestDirectory, { recursive: true });
  await writeFile(new URL('hosting.json', manifestDirectory), JSON.stringify(manifest, null, 2) + '\n');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const { default: worker } = await import(output);
const page = await worker.fetch(new Request('https://build.local/'));
const module = await worker.fetch(new Request('https://build.local/shared/solana.mjs'));
const invalid = await worker.fetch(new Request('https://build.local/api/check'));
if (!page.ok || !(await page.text()).includes('Check the token') ||
    !module.ok || !(await module.text()).includes('getMultipleAccounts') || invalid.status !== 400) {
  throw Error('The built Worker did not serve the page, browser verifier and API guard.');
}
console.log('Verified dist/server/index.js');

