// Sync: read the list of files in output/app/ on the repo's main branch,
// download only the ones whose git fingerprint (sha) changed, drop the
// ones that are gone. Read-only: nothing is ever written to the repo.

import { db } from './db.js';

const DIR = 'output/app';
const BRANCH = 'main';

function api(path, { token, apiBase }) {
  const base = (apiBase || 'https://api.github.com').replace(/\/$/, '');
  return fetch(base + path, {
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  }).then(async (res) => {
    if (res.ok) return res.json();
    const err = new Error(
      res.status === 401 ? 'The token was not accepted.'
        : res.status === 404 ? 'Repository not found, or the token cannot read it.'
          : res.status === 403 ? 'GitHub refused (rate limit or token permissions).'
            : `GitHub error ${res.status}.`);
    err.status = res.status;
    throw err;
  });
}

function decode(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// cfg: {repo, token, apiBase}. onProgress(done, total). Returns {changed, removed}.
export async function sync(cfg, onProgress = () => {}) {
  const list = await api(`/repos/${cfg.repo}/contents/${DIR}?ref=${BRANCH}`, cfg);
  const remote = list.filter((e) => e.type === 'file');
  const local = new Map((await db.all('files')).map((f) => [f.name, f.sha]));
  const todo = remote.filter((e) => local.get(e.name) !== e.sha);
  let n = 0;
  onProgress(0, todo.length);
  for (const e of todo) {
    const blob = await api(`/repos/${cfg.repo}/git/blobs/${e.sha}`, cfg);
    await db.put('files', { name: e.name, sha: e.sha, text: decode(blob.content) });
    onProgress(++n, todo.length);
  }
  const names = new Set(remote.map((e) => e.name));
  const gone = [...local.keys()].filter((k) => !names.has(k));
  for (const k of gone) await db.del('files', k);
  return { changed: todo.map((e) => e.name), removed: gone };
}

// The extra folders beside the books: "strongs" (12 MB, only once its crystal has been switched on) and "af".
// Downloads what changed, kept in the "extra" store as "af/08-ruth.json". first = names to fetch before the others.
export async function syncExtra(cfg, folder, first = [], each = () => {}) {
  const list = (await api(`/repos/${cfg.repo}/contents/${DIR}/${folder}?ref=${BRANCH}`, cfg)).filter((e) => e.type === 'file');
  const rank = (e) => (first.includes(e.name) ? 0 : 1);
  list.sort((a, b) => rank(a) - rank(b));
  let changed = 0;
  for (const e of list) {
    const name = `${folder}/${e.name}`;
    if ((await db.get('extra', name))?.sha !== e.sha) {
      const blob = await api(`/repos/${cfg.repo}/git/blobs/${e.sha}`, cfg);
      await db.put('extra', { name, sha: e.sha, text: decode(blob.content) });
      changed++;
    }
    await each(e.name);
  }
  return changed;
}
