'use strict';

// The door between Claude Code and Teddy's hands (see hands.js). Claude Code knocks here when he wants to look at your
// screen or set an alarm, and when something needs your yes.
//
// Only programs on this computer can reach the door, and it only opens for the key. Every chat gets a new one.
// The messages follow MCP, the usual way to give Claude Code extra tools: https://modelcontextprotocol.io

const http = require('node:http');
const { randomUUID } = require('node:crypto');

// use(tool, input, signal) does the work and gives back what Claude gets to see. signal: tells that nobody waits for it anymore.
async function openBridge(tools, use) {
  const key = randomUUID();

  async function answer({ method, params }, signal) {
    if (method === 'initialize') return { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'teddy', version: '1' } };
    if (method === 'tools/list') return { tools };
    if (method === 'ping') return {};
    if (method !== 'tools/call') return null;
    try {
      const seen = await use(params.name, params.arguments ?? {}, signal);
      return { content: typeof seen === 'string' ? [{ type: 'text', text: seen }] : seen };
    } catch (error) {
      return { content: [{ type: 'text', text: error.message }], isError: true };
    }
  }

  const server = http.createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${key}`) return response.writeHead(401).end();
    if (request.method !== 'POST') return response.writeHead(405).end();
    const gone = new AbortController();
    response.on('close', () => gone.abort());
    try {
      let body = '';
      for await (const part of request.setEncoding('utf8')) body += part;
      const message = JSON.parse(body);
      if (message.id === undefined) return response.writeHead(202).end();      // news that needs no answer
      const result = await answer(message, gone.signal);
      const reply = result ? { result } : { error: { code: -32601, message: 'Teddy doesn\'t know that one.' } };
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, ...reply }));
    } catch {
      if (!response.headersSent) response.writeHead(400).end();
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));

  return {
    key,
    // ${TEDDY_KEY} is filled in by Claude Code itself, so the key is never on its command line, which other programs could read.
    config: JSON.stringify({ mcpServers: { teddy: { type: 'http', url: `http://127.0.0.1:${server.address().port}/`,
      headers: { Authorization: 'Bearer ${TEDDY_KEY}' } } } }),
    close: () => { server.close(); server.closeAllConnections(); },
  };
}

module.exports = { openBridge };
