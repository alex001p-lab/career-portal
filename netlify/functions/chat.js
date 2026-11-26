/* Netlify serverless function: POST /api/chat */
'use strict';

const { handleChat } = require('../../server/chat-service');

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body)
});

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'method', message: 'Use POST.' });

  const type = event.headers['content-type'] || '';
  if (!type.includes('application/json')) return reply(415, { error: 'bad_request', message: 'Send JSON.' });

  let body;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body;
    body = JSON.parse(raw || '');
  } catch (e) {
    return reply(400, { error: 'bad_request', message: 'Invalid JSON.' });
  }

  const result = await handleChat(body, process.env);
  return reply(result.status, result.body);
};
