// Hearth's MCP server for the AI CLIs, over HTTP. One tool, ask_user: the questions show on a page
// of the tab that asked, and the call returns once the user has answered them there.
const MAX_QUESTIONS = 20;
const KEEPALIVE = 25000; // a call without progress is given up after a few minutes

const TOOL = {
  name: 'ask_user',
  description: 'Ask the user questions on a page in Hearth instead of in the terminal. Use it when the user asks for questions "in Hearth" (e.g. "ask me in Hearth", "mach das in Hearth"). '
    + 'Send all questions of a round in one call, each with your recommended answer. The call returns when the user has submitted the answers, which can take long: wait for it, do not ask again in the terminal.',
  inputSchema: {
    type: 'object',
    properties: {
      questions: {
        type: 'array', minItems: 1, maxItems: MAX_QUESTIONS,
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'The question, one line' },
            body: { type: 'string', description: 'Context and choices' },
            recommendation: { type: 'string', description: 'The answer you recommend' },
          },
          required: ['title'],
        },
      },
    },
    required: ['questions'],
  },
};

const text = v => (typeof v === 'string' ? v.trim().slice(0, 20000) : '');

/** The questions of a call as they are shown, or null when there is nothing to ask. */
function cleanQuestions(list) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_QUESTIONS) return null;
  const out = list.map(q => ({ title: text(q?.title), body: text(q?.body), recommendation: text(q?.recommendation) }));
  return out.every(q => q.title) ? out : null;
}

/** What the agent reads. result: {answers} or {status: 'dismissed' | 'replaced' | 'closed'}. */
function resultText(questions, result) {
  if (result.status === 'dismissed') return 'The user dismissed the questions without answering. Ask what they want instead.';
  if (result.status) return 'The questions were not answered: ' + (result.status === 'replaced' ? 'newer questions replaced them.' : 'the session was closed.');
  return 'The user answered in Hearth:\n\n' + questions.map((q, i) => `${i + 1}. ${q.title}\nAnswer: ${text(result.answers[i]) || '(left open)'}`).join('\n\n');
}

/** ask(tab, questions): {done: Promise<result>, cancel()}, or null when the tab does not exist. */
function createMcp({ ask, version = '' }) {
  const running = new Map(); // tab + request id -> cancel

  return async function mcp(req, res) {
    const reply = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(body ? JSON.stringify(body) : ''); };
    // No stream of its own for messages of the server: there are none.
    if (req.method !== 'POST') return reply(405);
    let body = '';
    req.setEncoding('utf8');
    for await (const ch of req) if (body.length < 1e6) body += ch;
    let msg;
    try { msg = JSON.parse(body); } catch { return reply(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    const tab = String(req.headers['x-hearth-tab'] || '');
    const { id, method, params = {} } = msg || {};
    if (id === undefined) {
      if (method === 'notifications/cancelled') running.get(tab + ' ' + params.requestId)?.();
      return reply(202);
    }
    const result = r => reply(200, { jsonrpc: '2.0', id, result: r });
    const error = (code, message) => reply(200, { jsonrpc: '2.0', id, error: { code, message } });

    if (method === 'initialize') return result({ protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'hearth', version } });
    if (method === 'ping') return result({});
    if (method === 'tools/list') return result({ tools: [TOOL] });
    if (method !== 'tools/call') return error(-32601, 'Method not found');
    if (params.name !== TOOL.name) return error(-32602, 'Unknown tool');

    const questions = cleanQuestions(params.arguments?.questions);
    const fail = message => result({ content: [{ type: 'text', text: message }], isError: true });
    if (!questions) return fail(`questions: 1 to ${MAX_QUESTIONS} entries, each with a title.`);
    const call = ask(tab, questions);
    if (!call) return fail('This session has no Hearth tab: ask in the terminal.');

    // The answer can take hours: a stream that starts at once and reports progress meanwhile.
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.flushHeaders();
    const event = m => res.write(`event: message\ndata: ${JSON.stringify(m)}\n\n`);
    const progressToken = params._meta?.progressToken;
    let n = 0;
    const timer = setInterval(() => {
      if (progressToken === undefined) res.write(': waiting\n\n');
      else event({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken, progress: ++n, message: 'Waiting for the user' } });
    }, KEEPALIVE);
    const key = tab + ' ' + id;
    let cancelled = false;
    const cancel = () => { cancelled = true; call.cancel(); };
    running.set(key, cancel);
    res.on('close', () => { if (!res.writableEnded) cancel(); });
    const answer = await call.done;
    clearInterval(timer);
    running.delete(key);
    // A cancelled call gets no response.
    if (!cancelled) event({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: resultText(questions, answer) }] } });
    res.end();
  };
}

/** The --mcp-config file of the CLI: address, token and tab come from the terminal's environment. */
const mcpConfig = () => ({
  mcpServers: {
    hearth: {
      type: 'http',
      url: '${HEARTH_MCP_URL}',
      headers: { 'x-hearth-token': '${HEARTH_HOOK_TOKEN}', 'x-hearth-tab': '${HEARTH_TAB}' },
      timeout: 86400000,
    },
  },
});

module.exports = { createMcp, mcpConfig, cleanQuestions, resultText };
