// Tiny local web server for the editor page.
//
// Browsers refuse to load JavaScript modules from a file on disk, so the page
// is served from this computer only (127.0.0.1). Nothing is reachable from the
// network, and only the page's own files (index.html, css/, js/, assets/) are served.

import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HOST = '127.0.0.1';
export const PORT = 4767;

const SERVED = new Set(['index.html', 'css', 'js', 'assets']);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

export function createServer(rootDir) {
  const root = path.resolve(rootDir);

  return http.createServer(async (req, res) => {
    const send = (status, body = '', type = 'text/plain; charset=utf-8') => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? '' : body);
    };

    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed');

    let pathname;
    try {
      pathname = decodeURIComponent(req.url.split('?')[0]);
    } catch {
      return send(400, 'Bad request');
    }
    if (pathname.includes('\0')) return send(400, 'Bad request');
    if (pathname === '/') pathname = '/index.html';

    const full = path.resolve(root, '.' + path.sep + pathname);
    const rel = path.relative(root, full);
    const inside = rel && !rel.startsWith('..') && !path.isAbsolute(rel);
    const type = TYPES[path.extname(full).toLowerCase()];
    if (!inside || !SERVED.has(rel.split(path.sep)[0]) || !type) return send(404, 'Not found');

    try {
      send(200, await readFile(full), type);
    } catch {
      send(404, 'Not found');
    }
  });
}

function openBrowser(url) {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const url = `http://${HOST}:${PORT}`;
  const open = process.argv.includes('--open');
  const server = createServer(path.dirname(fileURLToPath(import.meta.url)));
  server.on('error', (err) => {
    if (err.code !== 'EADDRINUSE') throw err;
    console.log(`The editor is already running at ${url}`);
    if (open) openBrowser(url);
  });
  server.listen(PORT, HOST, () => {
    console.log(`KeyTint is running at ${url}`);
    console.log('Keep this window open while you use it. Close it to stop.');
    if (open) openBrowser(url);
  });
}
