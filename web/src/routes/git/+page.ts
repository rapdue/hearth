import { redirect } from '@sveltejs/kit';

// The git view lives in the console: /git?repo=… opens it there.
export const load = ({ url }) => {
	const repo = url.searchParams.get('repo') || url.searchParams.get('git') || '';
	redirect(307, '/' + (repo ? '?git=' + encodeURIComponent(repo) : ''));
};
