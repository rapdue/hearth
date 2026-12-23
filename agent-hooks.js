// State of the AI CLIs through their hooks: working, waiting for the user, done.
// Switched on in the settings, Hearth adds hooks to the user configuration of the CLIs that offer
// them. Each hook runs a small script that sends the event to this server; outside a Hearth
// terminal (no HEARTH_TAB) it does nothing. A CLI without hooks, or one that reports nothing,
// keeps being judged by its terminal output.
const fs = require('fs');
const os = require('os');
const path = require('path');

// In every hook command: how Hearth finds its own entries again.
const MARK = 'hearth-hook';

// $1: CLI, $2: event. The CLI's event (JSON on stdin) is passed on as it is.
const SH = `#!/bin/sh
if [ -n "$HEARTH_TAB" ]; then
  curl -s -m 2 -X POST -H "x-hearth-token: $HEARTH_HOOK_TOKEN" --data-binary @- "$HEARTH_HOOK_URL?tab=$HEARTH_TAB&cli=$1&event=$2" >/dev/null 2>&1
fi
[ "$1" = agy ] && echo '{}'
exit 0
`;
const CMD = `@echo off
if defined HEARTH_TAB curl.exe -s -m 2 -X POST -H "x-hearth-token: %HEARTH_HOOK_TOKEN%" --data-binary @- "%HEARTH_HOOK_URL%?tab=%HEARTH_TAB%&cli=%1&event=%2" >nul 2>&1
if "%1"=="agy" echo {}
exit /b 0
`.replace(/\n/g, '\r\n');

/** The state an event stands for, or '' when it changes nothing. prev: the state before. */
function stateOf(event, body = {}, prev = '') {
  // Events of a subagent only matter for permission questions.
  const sub = !!body.agent_id;
  switch (event) {
    case 'SessionStart': return sub ? '' : 'idle';
    case 'UserPromptSubmit': case 'userPromptSubmitted': case 'PreInvocation': return sub ? '' : 'working';
    case 'PermissionRequest': return 'waiting';
    case 'Notification': case 'notification':
      return ['permission_prompt', 'elicitation_dialog'].includes(body.notification_type) ? 'waiting' : '';
    case 'PostToolUse': case 'postToolUse': return prev === 'waiting' ? 'working' : '';
    case 'Stop': case 'StopFailure': case 'agentStop': return sub ? '' : 'done';
    case 'Interrupt': return 'idle';
    case 'SessionEnd': case 'sessionEnd': return 'end';
    default: return '';
  }
}

/**
 * The conversation a restart of the tab should resume, as this event shows it: its id, '' when
 * there is nothing to resume yet, null when the event says nothing about it.
 */
function conversationOf(event, body = {}, cli = '') {
  // Claude Code and Codex: session_id; Copilot: sessionId; Antigravity: conversationId.
  const id = body.session_id || body.sessionId || body.conversationId;
  if (!cli || !id || body.agent_id || /^sessionend$/i.test(event)) return null;
  // Antigravity's subagents have conversations of their own.
  if (body.rootConversationId && body.rootConversationId !== id) return null;
  // A new or cleared conversation is not saved before its first prompt: resuming it would fail.
  if (event === 'SessionStart' && ['startup', 'clear', 'new'].includes(body.source)) return '';
  return String(id);
}

// ---- configuration of the CLIs ----

const dirs = (env, home) => ({
  claude: env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
  codex: env.CODEX_HOME || path.join(home, '.codex'),
  copilot: env.COPILOT_HOME || path.join(home, '.copilot'),
  agy: path.join(home, '.gemini'),
});

// Command lines for the script, per shell the CLI runs hooks in.
function commands(scriptDir, cli, event) {
  const sh = path.join(scriptDir, MARK + '.sh').replace(/\\/g, '/'), cmd = path.join(scriptDir, MARK + '.cmd');
  return {
    sh: `sh "${sh}" ${cli} ${event}`,
    cmd: `"${cmd}" ${cli} ${event}`,
    ps: `& "${cmd}" ${cli} ${event}`,
    // No shell at all (Claude Code's exec form).
    exec: platform => (platform === 'win32' ? { command: 'cmd.exe', args: ['/d', '/c', cmd, cli, event] } : { command: 'sh', args: [sh, cli, event] }),
  };
}

const isOurs = entry => JSON.stringify(entry).includes(MARK);

// Claude Code and Codex: {hooks: {Event: [{matcher?, hooks: [..]}]}}; other entries are kept.
function mergeEvents(config, events, on, handler) {
  const hooks = { ...config.hooks };
  for (const name of new Set([...Object.keys(hooks), ...events.map(e => e[0])])) {
    if (!Array.isArray(hooks[name])) { if (hooks[name] !== undefined) continue; hooks[name] = []; }
    hooks[name] = hooks[name].filter(g => !isOurs(g));
    const own = on && events.find(e => e[0] === name);
    if (own) hooks[name].push({ ...(own[1] ? { matcher: own[1] } : {}), hooks: [handler(name)] });
    if (!hooks[name].length) delete hooks[name];
  }
  const out = { ...config, hooks };
  if (!Object.keys(hooks).length) delete out.hooks;
  return out;
}

const NOTIFY = 'permission_prompt|elicitation_dialog';

const TARGETS = {
  claude: {
    file: d => path.join(d, 'settings.json'),
    apply: (config, on, { scriptDir, platform }) => mergeEvents(config,
      [['SessionStart'], ['UserPromptSubmit'], ['PermissionRequest'], ['Notification', NOTIFY], ['PostToolUse'], ['Stop'], ['StopFailure'], ['SessionEnd']],
      on, ev => ({ type: 'command', ...commands(scriptDir, 'claude', ev).exec(platform), timeout: 5 })),
  },
  // Codex runs new hooks only after they are trusted once (/hooks in Codex).
  codex: {
    file: d => path.join(d, 'hooks.json'),
    apply: (config, on, { scriptDir }) => mergeEvents(config,
      [['SessionStart'], ['UserPromptSubmit'], ['PermissionRequest'], ['PostToolUse'], ['Stop'], ['Interrupt'], ['SessionEnd']],
      on, ev => { const c = commands(scriptDir, 'codex', ev); return { type: 'command', command: c.sh, commandWindows: c.ps, timeout: 5 }; }),
  },
  // A file of its own.
  copilot: {
    file: d => path.join(d, 'hooks', 'hearth.json'),
    own: true,
    apply: (_config, on, { scriptDir }) => (on ? {
      version: 1,
      hooks: Object.fromEntries(['sessionStart', 'userPromptSubmitted', 'notification', 'postToolUse', 'agentStop', 'sessionEnd'].map(ev => {
        const event = ev === 'sessionStart' ? 'SessionStart' : ev;
        const c = commands(scriptDir, 'copilot', event);
        return [ev, [{ type: 'command', bash: c.sh, powershell: c.ps, timeoutSec: 5, ...(ev === 'notification' ? { matcher: NOTIFY } : {}) }]];
      })),
    } : null),
  },
  // Antigravity has no event for permission questions: working and done only.
  agy: {
    file: d => path.join(d, 'config', 'hooks.json'),
    apply: (config, on, { scriptDir, platform }) => {
      const out = { ...config };
      delete out.hearth;
      const h = ev => { const c = commands(scriptDir, 'agy', ev); return [{ type: 'command', command: platform === 'win32' ? c.cmd : c.sh, timeout: 5 }]; };
      if (on) out.hearth = { PreInvocation: h('PreInvocation'), Stop: h('Stop') };
      return out;
    },
  },
};

/**
 * What the settings ask for, or null when the user has not decided anything yet. agentHooks: '1'
 * always, '0' never; unset, agentHooksCli holds the answers per CLI ({claude: '1', codex: '0'}).
 * want: true/false for all CLIs, or per answered CLI. create: CLIs the user allowed by name.
 */
function wantedHooks({ agentHooks, agentHooksCli } = {}) {
  let answers = {};
  try { answers = JSON.parse(agentHooksCli) || {}; } catch {}
  const known = Object.entries(answers).filter(([cli]) => Object.hasOwn(TARGETS, cli));
  const create = known.filter(([, v]) => v === '1').map(([cli]) => cli);
  if (agentHooks === '1') return { want: true, create };
  if (agentHooks === '0') return { want: false, create: [] };
  return known.length ? { want: Object.fromEntries(known.map(([cli, v]) => [cli, v === '1'])), create } : null;
}

/**
 * Adds or removes the hooks. want: true/false for all CLIs, or {cli: true/false}, the other CLIs are
 * not touched. Only CLIs whose configuration folder exists are touched, or that are in `create` (the
 * CLI is about to start for the first time); a file that is not valid JSON is left alone. Returns
 * per CLI: 'on', 'off', 'absent' or an error text.
 */
function syncHooks(want, { scriptDir, create = [], env = process.env, home = os.homedir(), platform = process.platform } = {}) {
  const wants = cli => (typeof want === 'object' ? want[cli] : want);
  if (Object.keys(TARGETS).some(wants)) {
    fs.mkdirSync(scriptDir, { recursive: true });
    fs.writeFileSync(path.join(scriptDir, MARK + '.sh'), SH, { mode: 0o755 });
    fs.writeFileSync(path.join(scriptDir, MARK + '.cmd'), CMD);
  }
  const result = {};
  for (const [cli, dir] of Object.entries(dirs(env, home))) {
    const t = TARGETS[cli], file = t.file(dir), on = wants(cli);
    if (on === undefined) continue;
    try {
      if (!fs.existsSync(dir)) {
        if (!on || !create.includes(cli)) { result[cli] = 'absent'; continue; }
        fs.mkdirSync(dir, { recursive: true });
      }
      const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      const next = t.apply(text.trim() && !t.own ? JSON.parse(text) : {}, on, { scriptDir, platform });
      if (next === null || (!on && !text)) {
        if (text && next === null) fs.rmSync(file);
      } else {
        const out = JSON.stringify(next, null, 2) + '\n';
        if (!text || JSON.stringify(JSON.parse(text)) !== JSON.stringify(next)) {
          // The file as it was before Hearth first touched it.
          if (text && !t.own && !fs.existsSync(file + '.hearth-bak')) fs.writeFileSync(file + '.hearth-bak', text);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, out);
        }
      }
      result[cli] = on ? 'on' : 'off';
    } catch (e) { result[cli] = e.message; }
  }
  return result;
}

module.exports = { syncHooks, wantedHooks, stateOf, conversationOf, MARK };
