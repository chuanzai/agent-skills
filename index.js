/**
 * agent-skills host half: exposes the AGENTS.md / skills management API on
 * the host web server so the Web UI can browse and edit instruction files
 * and skills across the global and project skill roots.
 *
 * Security model (mirrors the dshmarket routes):
 *  - every route is wrapped with the host connection gate when the host
 *    exposes one, so untrusted origins are refused before reaching us;
 *  - POST routes additionally require the request Origin to match the
 *    request Host (absent Origin = non-browser client, allowed);
 *  - every skill path is resolved with realpath and must land inside one of
 *    the managed skill roots; writable roots exclude the bundled (DSH
 *    install) root and writes are limited to .md/.txt files;
 *  - instruction files are only writable through the exact known candidates
 *    (global AGENTS.md, project AGENTS.md, CLAUDE.md, *.local.md).
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_SKILL_FILES = 200;
const MAX_WORKSPACES = 10;
const WRITE_EXTENSIONS = new Set(['.md', '.txt']);
const SKILL_NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* ---------------------------------- roots --------------------------------- */

/** Home roots, honoring the documented DSH_HOME / DSH_AGENTS_HOME overrides. */
function userRoots() {
  const home = homedir();
  const dshHome = process.env.DSH_HOME?.trim()
    ? resolve(process.env.DSH_HOME)
    : join(home, '.dsh');
  const agentsHome = process.env.DSH_AGENTS_HOME?.trim()
    ? resolve(process.env.DSH_AGENTS_HOME)
    : join(home, '.agents');
  return { home, dshHome, agentsHome };
}

/** Display a path under home as ~/... like the harness does. */
function displayPath(home, p) {
  const rel = relative(home, p);
  if (rel.startsWith('..') || isAbsolute(rel)) return p;
  return '~/' + rel;
}

/** realpath a directory when it exists, so guards compare like-for-like. */
function stabilize(p) {
  try { return existsSync(p) ? realpathSync(p) : p; } catch { return p; }
}

/** The bundled preset skill directory, resolved from the running dsh install. */
function bundledSkillRoot() {
  const bases = [];
  if (process.argv[1]) {
    try { bases.push(realpathSync(process.argv[1])); } catch { /* keep going */ }
  }
  for (const base of bases) {
    try {
      const req = createRequire(base.endsWith('.js') ? base : join(base, 'index.js'));
      const pkg = req.resolve('@deepseek-ai/dsh-agent-preset/package.json');
      const dir = join(dirname(pkg), 'skills');
      if (existsSync(dir)) {
        const home = userRoots().home;
        return {
          path: stabilize(dir),
          scope: 'bundled',
          label: displayPath(home, dir),
          writable: false,
        };
      }
    } catch { /* try the next base */ }
  }
  return null;
}

/**
 * Nearest ancestor (up to the filesystem root) containing a .git entry;
 * when none exists, the original start path itself — the same contract as
 * dsh-skill-filesystem's findProjectRoot.
 */
function findProjectRoot(start) {
  const original = resolve(start);
  let cur = original;
  for (;;) {
    try {
      if (existsSync(join(cur, '.git'))) return cur;
    } catch { /* unreadable: keep walking */ }
    const parent = dirname(cur);
    if (parent === cur) return original;
    cur = parent;
  }
}

/** Workspace directories (registry + default working directory). */
function workspacePaths(ctx) {
  const out = [];
  const seen = new Set();
  const push = (raw, title) => {
    try {
      const p = resolve(raw);
      if (seen.has(p)) return;
      seen.add(p);
      out.push([p, title || basename(p)]);
    } catch { /* skip */ }
  };
  const wd = ctx.get('workingDirectory');
  if (wd && typeof wd.defaultDirectory === 'string' && wd.defaultDirectory) {
    push(wd.defaultDirectory);
  }
  const registry = ctx.get('workspaceRegistry');
  if (registry && typeof registry.list === 'function') {
    let list = [];
    try { list = registry.list() ?? []; } catch { list = []; }
    // DSH 0.4 moved a workspace's directory off the Workspace record into its
    // default environment: resolve via environments.mainDirectory(id), falling
    // back to a legacy ws.path when an older registry still carries one.
    const environments = registry.environments;
    const dirOf = (ws) => {
      if (typeof ws.path === 'string' && ws.path) return ws.path;
      if (typeof ws.defaultEnvironmentId === 'string' && environments && typeof environments.mainDirectory === 'function') {
        try {
          const dir = environments.mainDirectory(ws.defaultEnvironmentId);
          if (typeof dir === 'string' && dir) return dir;
        } catch { /* environment missing: skip */ }
      }
      return null;
    };
    const stamp = (ws) => {
      const t = Date.parse(ws.updatedAt ?? '');
      return Number.isFinite(t) ? t : 0;
    };
    const ordered = [...list].sort((a, b) => stamp(b) - stamp(a));
    for (const ws of ordered) {
      if (out.length >= MAX_WORKSPACES) break;
      if (!ws) continue;
      const dir = dirOf(ws);
      if (dir) push(dir, ws.title);
    }
  }
  return out.slice(0, MAX_WORKSPACES);
}

/** Project skill roots: <projectRoot>/{.agents,.dsh}/skills when they exist. */
function projectSkillRoots(ctx) {
  const out = [];
  for (const [path, title] of workspacePaths(ctx)) {
    const root = findProjectRoot(path);
    for (const sub of ['.agents/skills', '.dsh/skills']) {
      const p = join(root, sub);
      let st = null;
      try { st = statSync(p); } catch { st = null; }
      if (st && st.isDirectory()) {
        out.push({
          path: stabilize(p),
          scope: 'project',
          label: `${basename(root)}/${sub}`,
          writable: true,
          projectTitle: title,
        });
      }
    }
  }
  return out;
}

/** Every managed skill root, de-duplicated by realpath. */
function rootList(ctx) {
  const { home, dshHome, agentsHome } = userRoots();
  const candidates = [
    { path: join(agentsHome, 'skills'), scope: 'user', label: displayPath(home, join(agentsHome, 'skills')), writable: true },
    { path: join(dshHome, 'skills'), scope: 'user', label: displayPath(home, join(dshHome, 'skills')), writable: true },
    ...projectSkillRoots(ctx),
  ];
  const bundled = bundledSkillRoot();
  if (bundled) candidates.push(bundled);
  const seen = new Set();
  const out = [];
  for (const r of candidates) {
    const path = r.writable === false ? r.path : stabilize(r.path);
    if (seen.has(path)) continue;
    seen.add(path);
    out.push({ ...r, path });
  }
  return out;
}

/* ------------------------------ instruction files ------------------------- */

const INSTRUCTION_FILES = ['AGENTS.md', 'CLAUDE.md', 'AGENTS.local.md', 'CLAUDE.local.md'];

/**
 * The instruction-file candidates the harness loads for this host. Global
 * AGENTS.md candidates and one ghost <project>/AGENTS.md per workspace are
 * always listed (so the UI can create missing ones); the rest are listed
 * only when present.
 */
function agentMdCandidates(ctx) {
  const { home, dshHome, agentsHome } = userRoots();
  const out = [];
  const seen = new Set();
  const push = (path, scope, rootLabel, force) => {
    const p = resolve(path);
    if (seen.has(p)) return;
    let st = null;
    try { st = statSync(p); } catch { st = null; }
    const isFile = !!st && st.isFile();
    if (!isFile && !force) return;
    seen.add(p);
    out.push({
      path: p,
      scope,
      rootLabel,
      display: displayPath(home, p),
      exists: isFile,
      size: isFile ? st.size : 0,
      mtimeMs: isFile ? st.mtimeMs : null,
    });
  };
  push(join(dshHome, 'AGENTS.md'), 'global', '~/.dsh/AGENTS.md', true);
  push(join(agentsHome, 'AGENTS.md'), 'global', '~/.agents/AGENTS.md', true);
  for (const [path] of workspacePaths(ctx)) {
    const root = findProjectRoot(path);
    for (const base of new Set([root, path])) {
      for (const file of INSTRUCTION_FILES) {
        push(join(base, file), 'project', `${basename(base)}/${file}`, file === 'AGENTS.md');
      }
    }
  }
  return out;
}

/* --------------------------------- scanning -------------------------------- */

function parseSkillDescription(skillMdPath) {
  try {
    const text = readFileSync(skillMdPath, 'utf8').slice(0, 8192);
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (m) {
      const desc = m[1].match(/^description:\s*(.+?)\s*$/m);
      if (desc) return desc[1].replace(/^["']|["']$/g, '').slice(0, 300);
      const line = text.slice(m[0].length).split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
      return line ? line.slice(0, 300) : '';
    }
    const line = text.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
    return line ? line.slice(0, 300) : '';
  } catch {
    return '';
  }
}

function listSkillFiles(skillDir) {
  const files = [];
  const walk = (dir, prefix, depth) => {
    if (depth > 3 || files.length >= MAX_SKILL_FILES) return;
    let entries = [];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const full = join(dir, e.name);
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) walk(full, rel, depth + 1);
      else if (e.isFile()) {
        let st = null;
        try { st = statSync(full); } catch { continue; }
        files.push({ rel, size: st.size, mtimeMs: st.mtimeMs });
      }
    }
  };
  walk(skillDir, '', 0);
  return files;
}

function scanSkillRoot(root) {
  let entries = [];
  try { entries = readdirSync(root.path, { withFileTypes: true }); } catch { return { ...root, skills: [] }; }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const skills = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const skillMd = join(root.path, e.name, 'SKILL.md');
    if (!existsSync(skillMd)) continue;
    skills.push({ name: e.name, description: parseSkillDescription(skillMd), files: listSkillFiles(join(root.path, e.name)) });
  }
  return { ...root, skills };
}

/* -------------------------------- path guards ------------------------------ */

function normalizeRawPath(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 4096) {
    throw new ApiError(400, 'bad-path', 'path must be a non-empty string of 4096 chars or less');
  }
  if (raw.includes('\0')) throw new ApiError(400, 'bad-path', 'invalid path');
  const p = resolve(raw.replace(/^~(?=[/\\])/, `${homedir()}/`));
  if (!isAbsolute(p)) throw new ApiError(400, 'bad-path', 'path must be absolute');
  if (p.split(/[\\/]/).includes('..')) throw new ApiError(400, 'bad-path', 'path traversal refused');
  return p;
}

/**
 * Resolve a raw path and require it to sit inside one of the managed skill
 * roots. Missing leaf components are re-appended onto the deepest existing
 * ancestor so creating a new file can be guarded too.
 */
function guardSkillPath(ctx, raw, { forWrite = false } = {}) {
  const p = normalizeRawPath(raw);
  const roots = rootList(ctx).filter((r) => !forWrite || r.writable);
  let base = p;
  let rest = '';
  for (;;) {
    try {
      const real = realpathSync(base);
      const root = roots.find((r) => real === r.path || real.startsWith(r.path + sep));
      if (root) return { real: rest ? join(real, rest) : real, root };
      throw new ApiError(403, 'outside-roots', 'path is outside the managed skill roots');
    } catch (err) {
      if (err instanceof ApiError) throw err;
      const parent = dirname(base);
      if (parent === base) throw new ApiError(404, 'not-found', 'path does not exist');
      rest = join(basename(base), rest);
      base = parent;
    }
  }
}

/** Resolve a raw path and require it to be a known instruction-file candidate. */
function guardAgentMdPath(ctx, raw) {
  const p = normalizeRawPath(raw);
  const candidate = agentMdCandidates(ctx).find((c) => c.path === p);
  if (candidate) return candidate;
  throw new ApiError(403, 'not-agent-md', 'only listed instruction files are editable');
}

/* --------------------------------- http bits ------------------------------- */

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, limit = MAX_FILE_BYTES + 4096) {
  return new Promise((resolvePromise, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new ApiError(413, 'too-large', 'request body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolvePromise(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new ApiError(400, 'invalid-json', 'request body must be JSON'));
      }
    });
    req.on('error', reject);
  });
}

/** Origin (when present) must equal the request Host; absent = non-browser. */
function sameOriginOrAbsent(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  let parsed;
  try { parsed = new URL(origin); } catch { return false; }
  const host = String(req.headers.host ?? '');
  return !!host && parsed.host === host;
}

/** Wrap a handler with the host connection gate, when the host exposes one. */
function withGate(handler, ctx) {
  return (req, res) => {
    const connection = ctx.get('connection');
    if (connection && typeof connection.requestRejection === 'function') {
      let status;
      try { status = connection.requestRejection(req); } catch { status = 403; }
      if (status !== undefined) {
        sendJson(res, status, { ok: false, code: 'refused', message: 'untrusted request refused by host gate' });
        return;
      }
    }
    return handler(req, res);
  };
}

/* --------------------------------- handlers -------------------------------- */

async function handleOverview(ctx, req, res) {
  const skillRoots = rootList(ctx).map(scanSkillRoot);
  sendJson(res, 200, { ok: true, agentsMd: agentMdCandidates(ctx), skillRoots });
}

async function handleFileGet(ctx, req, res) {
  const url = new URL(req.url, 'http://local');
  const raw = url.searchParams.get('path');
  if (!raw) throw new ApiError(400, 'bad-path', 'missing path');
  let candidate = null;
  try { candidate = guardAgentMdPath(ctx, raw); } catch (err) {
    if (!(err instanceof ApiError)) throw err;
  }
  if (candidate) {
    let st = null;
    try { st = statSync(candidate.path); } catch { st = null; }
    if (st && st.isFile()) {
      if (st.size > MAX_FILE_BYTES) throw new ApiError(413, 'too-large', 'file exceeds 1 MiB');
      sendJson(res, 200, { ok: true, path: candidate.path, content: readFileSync(candidate.path, 'utf8'), size: st.size, mtimeMs: st.mtimeMs, exists: true });
      return;
    }
    sendJson(res, 200, { ok: true, path: candidate.path, content: '', size: 0, mtimeMs: null, exists: false });
    return;
  }
  const g = guardSkillPath(ctx, raw, { forWrite: false });
  let st = null;
  try { st = statSync(g.real); } catch { throw new ApiError(404, 'not-found', 'file not found'); }
  if (!st.isFile()) throw new ApiError(400, 'not-file', 'target is not a regular file');
  if (st.size > MAX_FILE_BYTES) throw new ApiError(413, 'too-large', 'file exceeds 1 MiB');
  sendJson(res, 200, { ok: true, path: g.real, content: readFileSync(g.real, 'utf8'), size: st.size, mtimeMs: st.mtimeMs, exists: true });
}

async function handleFileWrite(ctx, req, res) {
  const body = await readJsonBody(req);
  const raw = typeof body.path === 'string' ? body.path : null;
  const content = typeof body.content === 'string' ? body.content : null;
  if (!raw) throw new ApiError(400, 'bad-path', 'missing path');
  if (content === null || content.length > MAX_FILE_BYTES) {
    throw new ApiError(400, 'bad-content', 'content must be a string of 1 MiB or less');
  }
  let real;
  try {
    const candidate = guardAgentMdPath(ctx, raw);
    real = candidate.path;
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    const g = guardSkillPath(ctx, raw, { forWrite: true });
    real = g.real;
    if (!WRITE_EXTENSIONS.has(extname(real).toLowerCase())) {
      throw new ApiError(400, 'bad-extension', 'only .md/.txt files can be written');
    }
  }
  let st = null;
  try { st = statSync(real); } catch { st = null; }
  if (st && !st.isFile()) throw new ApiError(400, 'not-file', 'target is not a file');
  if (st && typeof body.baseMtimeMs === 'number' && Math.abs(st.mtimeMs - body.baseMtimeMs) > 1500) {
    throw new ApiError(409, 'conflict', 'file changed on disk; reload and retry');
  }
  mkdirSync(dirname(real), { recursive: true });
  writeFileSync(real, content, 'utf8');
  const after = statSync(real);
  sendJson(res, 200, { ok: true, path: real, mtimeMs: after.mtimeMs, size: after.size });
}

function writableRootFor(ctx, rootRaw) {
  if (typeof rootRaw !== 'string' || !rootRaw) throw new ApiError(400, 'bad-root', 'missing root');
  let p;
  try { p = normalizeRawPath(rootRaw); } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, 'bad-root', 'invalid root');
  }
  let real = null;
  try { real = realpathSync(p); } catch { throw new ApiError(404, 'no-root', 'root directory missing'); }
  const hit = rootList(ctx).find((r) => r.writable && r.path === real);
  if (!hit) throw new ApiError(403, 'outside-roots', 'root is not a managed writable skill root');
  return hit;
}

async function handleSkillCreate(ctx, req, res) {
  const body = await readJsonBody(req);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const content = typeof body.content === 'string' ? body.content : '';
  const root = writableRootFor(ctx, typeof body.root === 'string' ? body.root : '');
  if (!SKILL_NAME_RE.test(name)) throw new ApiError(400, 'bad-name', 'invalid skill name');
  if (!content.trim()) throw new ApiError(400, 'bad-content', 'SKILL.md content is required');
  const target = join(root.path, name);
  if (existsSync(target)) throw new ApiError(409, 'exists', 'skill already exists');
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, 'SKILL.md'), content, 'utf8');
  sendJson(res, 200, { ok: true, name, root: root.path, path: join(target, 'SKILL.md') });
}

async function handleSkillDelete(ctx, req, res) {
  const body = await readJsonBody(req, 4096);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const root = writableRootFor(ctx, typeof body.root === 'string' ? body.root : '');
  if (!SKILL_NAME_RE.test(name)) throw new ApiError(400, 'bad-name', 'invalid skill name');
  const target = join(root.path, name);
  let st = null;
  try { st = statSync(target); } catch { throw new ApiError(404, 'not-found', 'skill not found'); }
  if (!st.isDirectory()) throw new ApiError(400, 'not-dir', 'target is not a skill directory');
  if (!existsSync(join(target, 'SKILL.md'))) throw new ApiError(400, 'no-skill-md', 'not a skill (SKILL.md missing)');
  rmSync(target, { recursive: true, force: true });
  sendJson(res, 200, { ok: true, name });
}

/**
 * Move a skill directory from one managed writable root to another
 * (e.g. 系统 workspace -> 股票 workspace). Both endpoints are resolved
 * against the managed roots; the bundled root is read-only, so it can be
 * neither source nor target. A same-named skill at the destination is
 * refused unless the caller explicitly passes overwrite: true.
 */
async function handleSkillMove(ctx, req, res) {
  const body = await readJsonBody(req, 4096);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!SKILL_NAME_RE.test(name)) throw new ApiError(400, 'bad-name', 'invalid skill name');
  const from = writableRootFor(ctx, typeof body.root === 'string' ? body.root : '');
  const to = writableRootFor(ctx, typeof body.targetRoot === 'string' ? body.targetRoot : '');
  if (from.path === to.path) throw new ApiError(400, 'same-root', 'source and target root are the same');
  const src = join(from.path, name);
  const dst = join(to.path, name);
  let st = null;
  try { st = statSync(src); } catch { throw new ApiError(404, 'not-found', 'skill not found'); }
  if (!st.isDirectory()) throw new ApiError(400, 'not-dir', 'source is not a skill directory');
  if (!existsSync(join(src, 'SKILL.md'))) throw new ApiError(400, 'no-skill-md', 'not a skill (SKILL.md missing)');
  let dstSt = null;
  try { dstSt = statSync(dst); } catch { /* absent */ }
  if (dstSt) {
    const dstIsSkill = dstSt.isDirectory() && existsSync(join(dst, 'SKILL.md'));
    if (body.overwrite !== true) throw new ApiError(409, 'exists', 'skill already exists in the target root');
    if (!dstIsSkill) throw new ApiError(409, 'exists', 'target path is not a skill directory');
    rmSync(dst, { recursive: true, force: true });
  }
  try {
    renameSync(src, dst);
  } catch (err) {
    // Cross-device move: fall back to copy + delete.
    if (err && err.code === 'EXDEV') {
      cpSync(src, dst, { recursive: true });
      rmSync(src, { recursive: true, force: true });
    } else {
      throw err;
    }
  }
  sendJson(res, 200, { ok: true, name, from: from.path, to: to.path });
}

async function handleFileDelete(ctx, req, res) {
  const body = await readJsonBody(req, 4096);
  const g = guardSkillPath(ctx, typeof body.path === 'string' ? body.path : '', { forWrite: true });
  let st = null;
  try { st = statSync(g.real); } catch { throw new ApiError(404, 'not-found', 'file not found'); }
  if (!st.isFile()) throw new ApiError(400, 'not-file', 'target is not a file');
  if (basename(g.real) === 'SKILL.md') throw new ApiError(400, 'skill-md', 'delete the whole skill instead');
  unlinkSync(g.real);
  sendJson(res, 200, { ok: true });
}

/* ---------------------------------- mount ---------------------------------- */

/**
 * One registration per path: the web server's exact-route table is keyed by
 * path alone (register() throws on a duplicate path), so methods sharing a
 * path dispatch inside one handler.
 */
const ROUTES = [
  {
    path: '/agent-skills/api/overview',
    methods: new Set(['GET']),
    run: (ctx, req, res) => handleOverview(ctx, req, res),
  },
  {
    path: '/agent-skills/api/file',
    methods: new Set(['GET', 'POST']),
    run: (ctx, req, res) => (req.method === 'GET' ? handleFileGet(ctx, req, res) : handleFileWrite(ctx, req, res)),
  },
  {
    path: '/agent-skills/api/skill-create',
    methods: new Set(['POST']),
    run: (ctx, req, res) => handleSkillCreate(ctx, req, res),
  },
  {
    path: '/agent-skills/api/skill-delete',
    methods: new Set(['POST']),
    run: (ctx, req, res) => handleSkillDelete(ctx, req, res),
  },
  {
    path: '/agent-skills/api/skill-move',
    methods: new Set(['POST']),
    run: (ctx, req, res) => handleSkillMove(ctx, req, res),
  },
  {
    path: '/agent-skills/api/file-delete',
    methods: new Set(['POST']),
    run: (ctx, req, res) => handleFileDelete(ctx, req, res),
  },
];

export const name = '@local/agent-skills';

/**
 * @param ctx - Host context.
 * @param _config - Profile override (none defined).
 */
export function apply(ctx, _config) {
  ctx.inject(['webServer'], (hostCtx) => {
    const webServer = hostCtx.webServer;
    hostCtx.effect(() => {
      const disposers = ROUTES.map(({ path, methods, run }) =>
        webServer.register({
          kind: 'exact',
          path,
          handler: withGate(async (req, res) => {
            try {
              if (!methods.has(req.method)) {
                sendJson(res, 405, { ok: false, code: 'method', message: `expects ${[...methods].join(' or ')}` });
                return;
              }
              if (req.method === 'POST' && !sameOriginOrAbsent(req)) {
                sendJson(res, 403, { ok: false, code: 'origin', message: 'origin check failed' });
                return;
              }
              await run(ctx, req, res);
            } catch (err) {
              if (err instanceof ApiError) {
                sendJson(res, err.status, { ok: false, code: err.code, message: err.message });
              } else {
                console.error('[agent-skills] route failed', err);
                sendJson(res, 500, { ok: false, code: 'internal', message: String(err?.message ?? err) });
              }
            }
          }, ctx),
        }),
      );
      return () => {
        for (const d of disposers) {
          try { d(); } catch { /* already disposed */ }
        }
      };
    }, 'agent-skills: http routes');
  });
}