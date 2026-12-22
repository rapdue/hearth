// "git clone" from the sidebar: checks the address and prepares the folder. The clone itself runs
// visibly in a tab inside that (empty) folder, so password and SSH prompts work there.
const fs = require('fs');
const os = require('os');
const path = require('path');

// The address is typed into a shell, so only characters that no shell treats specially.
const URL_RE = /^(?:(?:https?|ssh|git):\/\/[A-Za-z0-9\[]|[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:)[A-Za-z0-9._~:/@%+=\[\]-]*$/;
const NAME_RE = /^(?!\.{1,2}$)[A-Za-z0-9._][A-Za-z0-9._-]*$/;

const sameRepo = (a, b) => {
  const n = u => String(u).trim().replace(/\/+$/, '').replace(/\.git$/i, '');
  return n(a) === n(b);
};

/**
 * Creates dest/name. Returns { cwd, cloned }: cloned when the folder already holds this repository.
 * origin(dir): the address of the folder's remote "origin", '' when it has none.
 */
async function prepareClone({ url = '', dest = '', name = '' }, origin) {
  if (!URL_RE.test(url)) throw new Error('Not a git address: ' + url);
  if (!NAME_RE.test(name)) throw new Error('Not a folder name: ' + name);
  const base = dest.replace(/^~(?=$|[\\/])/, os.homedir());
  if (!path.isAbsolute(base)) throw new Error('The target folder must be a full path: ' + dest);
  const cwd = path.join(path.resolve(base), name);
  fs.mkdirSync(cwd, { recursive: true });
  if (!fs.readdirSync(cwd).length) return { cwd, cloned: false };
  if (fs.existsSync(path.join(cwd, '.git')) && sameRepo(await origin(cwd), url)) return { cwd, cloned: true };
  throw new Error('The folder exists and is not empty: ' + cwd);
}

module.exports = { prepareClone, URL_RE, NAME_RE };
