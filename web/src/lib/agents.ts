// The AI coding CLIs Hearth knows: how each looks in the sidebar and how it is recognized in a
// terminal (its output, or the window title it sets).

export const ICONS = {
	claude: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/></svg>',
	agy: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2Z"/></svg>',
	copilot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="11" width="7" height="6" rx="2"/><rect x="14" y="11" width="7" height="6" rx="2"/><path d="M10 14h4"/></svg>',
	codex: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9L12 3z"/><path d="M12 8v8M8.5 10l7 4M15.5 10l-7 4"/></svg>',
	opencode: '<svg viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M5 4h14v16H5zM9 8v8h6V8z"/></svg>'
} as const;

export type AgentId = keyof typeof ICONS;

export type Agent = { short: string; full: string; color: string; icon: string; out: RegExp; title: RegExp };

export const AGENTS: Record<AgentId, Agent> = {
	claude: { short: 'Claude', full: 'Claude Code', color: '#d97757', icon: ICONS.claude, out: /Claude Code v\d|Claude (Pro|Max)|\x1b\]0;[^\x07\x1b]*Claude Code/i, title: /claude/i },
	agy: { short: 'agy', full: 'Antigravity (agy)', color: '#1a73e8', icon: ICONS.agy, out: /Antigravity|Gemini (Neon|Carbon|Helium|Hydrogen)|\bagy\s+v\d|\x1b\]0;[^\x07\x1b]*(antigravity|\bagy\b)/i, title: /antigravity|\bagy\b/i },
	copilot: { short: 'Copilot', full: 'GitHub Copilot CLI', color: '#6e40c9', icon: ICONS.copilot, out: /GitHub Copilot|copilot-cli|\bcopilot\s+v?\d|\x1b\]0;[^\x07\x1b]*copilot/i, title: /copilot/i },
	codex: { short: 'Codex', full: 'OpenAI Codex CLI', color: '#10a37f', icon: ICONS.codex, out: /OpenAI Codex|\bcodex\s+v?\d|\x1b\]0;[^\x07\x1b]*codex/i, title: /\bcodex\b/i },
	opencode: { short: 'OpenCode', full: 'OpenCode', color: '#db2777', icon: ICONS.opencode, out: /\bopencode\s+v?\d|\x1b\]0;[^\x07\x1b]*opencode/i, title: /opencode/i }
};

export const AGENT_IDS = Object.keys(AGENTS) as AgentId[];
/** CLIs that can report their state through hooks (see agent-hooks.js). */
export const HOOK_CLIS: readonly string[] = ['claude', 'agy', 'copilot', 'codex'];
/** claude last: its title pattern is the broadest. */
export const DETECT_ORDER: AgentId[] = ['agy', 'copilot', 'codex', 'opencode', 'claude'];
export const isAgent = (k: string | null | undefined): k is AgentId => !!k && Object.hasOwn(AGENTS, k);

export const SHELL_COLOR = '#888';
/** Colour of a kind of tab (an AI CLI, or "shell"). */
export const kindColor = (k: string) => (isAgent(k) ? AGENTS[k].color : SHELL_COLOR);

/** Detects an AI CLI in a chunk of terminal output. */
export const detectInOutput = (data: string) => DETECT_ORDER.find((k) => AGENTS[k].out.test(data)) || '';
/** Detects an AI CLI in a window title. */
export const detectInTitle = (title: string) => DETECT_ORDER.find((k) => AGENTS[k].title.test(title)) || '';
/** A shell prompt as window title: the AI CLI has ended. */
export const isShellTitle = (title: string) => /^(Windows PowerShell|pwsh(\.exe)?|cmd(\.exe)?|PS\s+[A-Z]:|PS\s+\/|-?(ba|z|fi)?sh$|[\w.-]+@[\w.-]+:)/i.test(title.trim());
/** First word of a typed command line, as AI CLI id when it is one. */
export const agentOfCommand = (line: string) => {
	const w = line.trim().split(/\s+/)[0]?.toLowerCase().replace(/\.(exe|cmd|ps1)$/, '');
	return isAgent(w) ? w : '';
};
