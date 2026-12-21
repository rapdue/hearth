import type { ITheme } from '@xterm/xterm';

export const THEME_IDS = ['slate', 'matrix', 'obsidian', 'nord', 'tokyo', 'mocha'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export type ThemeDef = {
	id: ThemeId;
	name: string;
	swatches: [string, string, string];
	xterm: ITheme;
};

export const THEMES: Record<ThemeId, ThemeDef> = {
	slate: {
		id: 'slate',
		name: 'Slate',
		swatches: ['#1a1d21', '#1e2228', '#4493f8'],
		xterm: {
			background: '#1a1d21',
			foreground: '#e6edf3',
			cursor: '#e6edf3',
			cursorAccent: '#1a1d21',
			selectionBackground: 'rgba(68, 147, 248, 0.28)',
			black: '#22272e',
			red: '#f85149',
			green: '#3fb950',
			yellow: '#e3b341',
			blue: '#58a6ff',
			magenta: '#bc8cff',
			cyan: '#39c5cf',
			white: '#e6edf3',
			brightBlack: '#656d76',
			brightRed: '#ff7b72',
			brightGreen: '#56d364',
			brightYellow: '#f2cc60',
			brightBlue: '#79c0ff',
			brightMagenta: '#d2a8ff',
			brightCyan: '#56d4dd',
			brightWhite: '#f0f6fc'
		}
	},
	matrix: {
		id: 'matrix',
		name: 'Matrix',
		swatches: ['#040a06', '#0a170e', '#00ff66'],
		xterm: {
			background: '#040a06',
			foreground: '#b8ffd0',
			cursor: '#00ff66',
			cursorAccent: '#040a06',
			selectionBackground: 'rgba(0, 255, 102, 0.24)',
			black: '#07120b',
			red: '#ff4d6d',
			green: '#00e65c',
			yellow: '#d4ff00',
			blue: '#00d9a6',
			magenta: '#7dffb3',
			cyan: '#00ffaa',
			white: '#b8ffd0',
			brightBlack: '#2f6b43',
			brightRed: '#ff758f',
			brightGreen: '#33ff85',
			brightYellow: '#e6ff66',
			brightBlue: '#4dffcf',
			brightMagenta: '#a8ffd0',
			brightCyan: '#66ffcc',
			brightWhite: '#eafff1'
		}
	},
	obsidian: {
		id: 'obsidian',
		name: 'Obsidian',
		swatches: ['#0d0f13', '#161a22', '#f97316'],
		xterm: {
			background: '#0d0f13',
			foreground: '#e2e8f0',
			cursor: '#f97316',
			cursorAccent: '#0d0f13',
			selectionBackground: 'rgba(249, 115, 22, 0.25)',
			black: '#1e232e',
			red: '#f87171',
			green: '#34d399',
			yellow: '#fbbf24',
			blue: '#60a5fa',
			magenta: '#c084fc',
			cyan: '#38bdf8',
			white: '#e2e8f0',
			brightBlack: '#64748b',
			brightRed: '#fca5a5',
			brightGreen: '#6ee7b7',
			brightYellow: '#fde68a',
			brightBlue: '#93c5fd',
			brightMagenta: '#d8b4fe',
			brightCyan: '#7dd3fc',
			brightWhite: '#f8fafc'
		}
	},
	nord: {
		id: 'nord',
		name: 'Nord',
		swatches: ['#242933', '#2b313c', '#88c0d0'],
		xterm: {
			background: '#242933',
			foreground: '#e5e9f0',
			cursor: '#88c0d0',
			cursorAccent: '#242933',
			selectionBackground: 'rgba(136, 192, 208, 0.28)',
			black: '#3b4252',
			red: '#bf616a',
			green: '#a3be8c',
			yellow: '#ebcb8b',
			blue: '#81a1c1',
			magenta: '#b48ead',
			cyan: '#88c0d0',
			white: '#e5e9f0',
			brightBlack: '#4c566a',
			brightRed: '#d08770',
			brightGreen: '#b1cb9d',
			brightYellow: '#f0d8a8',
			brightBlue: '#8fbcbb',
			brightMagenta: '#c7a4bf',
			brightCyan: '#9ad3e2',
			brightWhite: '#eceff4'
		}
	},
	tokyo: {
		id: 'tokyo',
		name: 'Tokyo Night',
		swatches: ['#1a1b26', '#202231', '#7aa2f7'],
		xterm: {
			background: '#1a1b26',
			foreground: '#c0caf5',
			cursor: '#7aa2f7',
			cursorAccent: '#1a1b26',
			selectionBackground: 'rgba(122, 162, 247, 0.26)',
			black: '#15161e',
			red: '#f7768e',
			green: '#9ece6a',
			yellow: '#e0af68',
			blue: '#7aa2f7',
			magenta: '#bb9af7',
			cyan: '#7dcfff',
			white: '#a9b1d6',
			brightBlack: '#565f89',
			brightRed: '#ff899d',
			brightGreen: '#b9f27c',
			brightYellow: '#f0c674',
			brightBlue: '#8db0ff',
			brightMagenta: '#c0a3ff',
			brightCyan: '#99dcff',
			brightWhite: '#d5dcff'
		}
	},
	mocha: {
		id: 'mocha',
		name: 'Mocha',
		swatches: ['#1e1e2e', '#242437', '#cba6f7'],
		xterm: {
			background: '#1e1e2e',
			foreground: '#cdd6f4',
			cursor: '#cba6f7',
			cursorAccent: '#1e1e2e',
			selectionBackground: 'rgba(203, 166, 247, 0.26)',
			black: '#45475a',
			red: '#f38ba8',
			green: '#a6e3a1',
			yellow: '#f9e2af',
			blue: '#89b4fa',
			magenta: '#cba6f7',
			cyan: '#94e2d5',
			white: '#bac2de',
			brightBlack: '#6c7086',
			brightRed: '#f5a6bc',
			brightGreen: '#b8ebb4',
			brightYellow: '#fae9c5',
			brightBlue: '#a3c6fb',
			brightMagenta: '#d8bdfa',
			brightCyan: '#aae9df',
			brightWhite: '#eef1fc'
		}
	}
};

export function resolveTheme(id: string | null | undefined): ThemeId {
	return id && (THEME_IDS as readonly string[]).includes(id) ? (id as ThemeId) : 'slate';
}
