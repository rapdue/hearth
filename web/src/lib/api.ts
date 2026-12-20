// Client for the Hearth server's /api/<name> endpoints. GET for reads; POST (with the x-gv header
// the server requires against cross-site requests) for everything that changes something.

export class ApiError extends Error {}

type Params = Record<string, string | number | boolean | undefined | null>;

function query(params?: Params) {
	if (!params) return '';
	const q = new URLSearchParams();
	for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== false) q.set(k, v === true ? '1' : String(v));
	const s = q.toString();
	return s ? '?' + s : '';
}

async function parse<T>(r: Response): Promise<T> {
	let j: unknown;
	try {
		j = await r.json();
	} catch {
		throw new ApiError(`HTTP ${r.status}`);
	}
	if (j && typeof j === 'object' && 'error' in j && (j as { error: unknown }).error) throw new ApiError(String((j as { error: unknown }).error));
	if (!r.ok) throw new ApiError(`HTTP ${r.status}`);
	return j as T;
}

export async function get<T = unknown>(name: string, params?: Params): Promise<T> {
	return parse<T>(await fetch('/api/' + name + query(params)));
}

export async function post<T = unknown>(name: string, body: object = {}, opts: { keepalive?: boolean } = {}): Promise<T> {
	const r = await fetch('/api/' + name, {
		method: 'POST',
		keepalive: opts.keepalive,
		headers: { 'content-type': 'application/json', 'x-gv': '1' },
		body: JSON.stringify(body)
	});
	return parse<T>(r);
}
