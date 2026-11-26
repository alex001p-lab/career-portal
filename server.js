/*
 * Local development server: serves the site and the chatbot API.
 *
 *   1. Copy .env.example to .env and add your GEMINI_API_KEY
 *   2. npm start
 *   3. Open http://localhost:3000
 *
 * Needs Node.js 18 or newer. No npm packages required.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;

/* Tiny .env loader (real environment variables take priority). */
try {
  fs.readFileSync(path.join(ROOT, '.env'), 'utf8').replace(/^﻿/, '').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  });
} catch (e) { /* no .env file: RAG still answers offline */ }

if (typeof fetch !== 'function') {
  console.error('Please upgrade to Node.js 18 or newer.');
  process.exit(1);
}

const { handleChat } = require('./server/chat-service');

const PORT = Number(process.env.PORT) || 3000;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.pdf': 'application/pdf', '.webp': 'image/webp', '.woff2': 'font/woff2'
};
/* Server code and config are never served to the browser. */
const PRIVATE = ['server', 'server.js', 'scripts', 'netlify', 'node_modules'];

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function handleApi(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method', message: 'Use POST.' });
  if (!(req.headers['content-type'] || '').includes('application/json')) {
    return sendJson(res, 415, { error: 'bad_request', message: 'Send JSON.' });
  }
  const chunks = [];
  let size = 0;
  req.on('data', (c) => {
    size += c.length;
    if (size <= 100000) chunks.push(c);
  });
  req.on('end', async () => {
    if (size > 100000) return sendJson(res, 413, { error: 'too_long', message: 'Request is too large.' });
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch (e) { return sendJson(res, 400, { error: 'bad_request', message: 'Invalid JSON.' }); }
    const result = await handleChat(body, process.env);
    sendJson(res, result.status, result.body);
  });
}

function serveFile(req, res, pathname) {
  const notFound = () => { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); };
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { return notFound(); }
  let file = path.join(ROOT, path.normalize('/' + rel));
  if (rel.endsWith('/')) file = path.join(file, 'index.html');

  const parts = path.relative(ROOT, file).split(path.sep);
  const isPrivate = parts.some((p) => p.startsWith('.')) || PRIVATE.includes(parts[0].toLowerCase());
  const type = MIME[path.extname(file).toLowerCase()];
  if (parts[0] === '..' || isPrivate) return notFound();

  fs.stat(file, (err, stat) => {
    if (!err && stat.isDirectory()) {
      res.writeHead(301, { Location: pathname + '/' });
      return res.end();
    }
    if (err || !type) return notFound();
    res.writeHead(200, { 'Content-Type': type });
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

http.createServer((req, res) => {
  const pathname = req.url.split('?')[0];
  if (pathname === '/api/chat') return handleApi(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveFile(req, res, pathname);
}).listen(PORT, '127.0.0.1', () => {
  console.log('Career Guidance Portal running at http://localhost:' + PORT);
  console.log(process.env.GEMINI_API_KEY
    ? 'Gemini API key loaded.'
    : 'No GEMINI_API_KEY found: chatbot will answer from site data only.');
});
