import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServer, HOST, PORT } from '../serve.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server;
let port;

before(async () => {
  server = createServer(root);
  await new Promise((resolve) => server.listen(0, HOST, resolve));
  port = server.address().port;
});

after(() => new Promise((resolve) => server.close(resolve)));

/** Raw request: unlike fetch, http.request does not normalize the path. */
function get(path, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: HOST, port, path, method }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('binds to this computer only', () => {
  assert.equal(HOST, '127.0.0.1');
  assert.equal(PORT, 4767);
});

test('serves the page at /', async () => {
  const res = await get('/');
  assert.equal(res.status, 200);
  assert.match(res.type, /^text\/html/);
  assert.match(res.body, /<title>/);
});

test('serves scripts and styles with the right type', async () => {
  const js = await get('/js/via.js');
  assert.equal(js.status, 200);
  assert.match(js.type, /^text\/javascript/);
  const css = await get('/css/style.css');
  assert.equal(css.status, 200);
  assert.match(css.type, /^text\/css/);
  const icon = await get('/assets/icon.svg');
  assert.equal(icon.status, 200);
  assert.equal(icon.type, 'image/svg+xml');
});

test('missing files are 404', async () => {
  assert.equal((await get('/js/nope.js')).status, 404);
});

test('files outside the page are not served', async () => {
  for (const path of [
    '/package.json',
    '/serve.mjs',
    '/js/../package.json',
    '/js/..%2fpackage.json',
    '/js/..%5c..%5cpackage.json',
    '/../../../Windows/win.ini',
    '/node_modules/node-hid/package.json',
    '/README.md',
    '/_headers',
  ]) {
    const res = await get(path);
    assert.equal(res.status, 404, `${path} must not be served`);
  }
});

test('malformed paths are rejected, not crashed on', async () => {
  assert.equal((await get('/%E0%A4%A')).status, 400);
});

test('only reading is allowed', async () => {
  assert.equal((await get('/', 'POST')).status, 405);
});
