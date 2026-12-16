import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { extname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
createServer((request, response) => {
  const path = resolve(root, '.' + new URL(request.url, 'http://localhost').pathname.replace(/^\/$/, '/index.html'));
  if (!path.startsWith(root + '/') && !path.startsWith(root + '\\')) { response.writeHead(404).end(); return; }
  const stream = createReadStream(path);
  stream.on('open', () => {
    response.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream');
    stream.pipe(response);
  });
  stream.on('error', () => response.writeHead(404).end());
}).listen(8127, '127.0.0.1');
