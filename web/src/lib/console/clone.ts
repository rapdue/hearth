// What the clone field accepts: a git address, also as a pasted "git clone <address> [folder]".
// The server checks the address again (clone.js).

const URL_RE = /^(?:(?:https?|ssh|git):\/\/[A-Za-z0-9[]|[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:)[A-Za-z0-9._~:/@%+=[\]-]*$/;

export function parseClone(input: string): { url: string; name: string } | null {
	const words = input.trim().replace(/^git\s+clone\s+/, '').split(/\s+/).map((w) => w.replace(/^(["'])(.*)\1$/, '$2'));
	const [url, folder] = words;
	if (words.length > 2 || !URL_RE.test(url)) return null;
	const name = folder || url.replace(/\/+$/, '').replace(/\.git$/i, '').split(/[/:]/).pop() || '';
	return { url, name };
}
