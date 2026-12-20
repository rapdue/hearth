// Syntax highlighting of single diff lines (highlight.js, common languages plus PowerShell).
import hljs from 'highlight.js/lib/common';
import powershell from 'highlight.js/lib/languages/powershell';
import 'highlight.js/styles/vs2015.css';

hljs.registerLanguage('powershell', powershell);

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** HTML of one line of code: highlighted when the language is known, else escaped text. */
export function hl(s: string, lang: string) {
	if (!lang || !s.trim()) return esc(s);
	try {
		return hljs.highlight(s, { language: lang, ignoreIllegals: true }).value;
	} catch {
		return esc(s);
	}
}
