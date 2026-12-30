window.__ModuleLoader__.load({
  id: '@local/agent-skills',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    // The shell seeds @deepseek-ai/dsh-client-ui-primitives into the browser
    // module table, so its MarkdownText renderer is available to plugins.
    // Fall back to raw text rendering when it is ever missing.
    let MarkdownText = null;
    try { MarkdownText = require('@deepseek-ai/dsh-client-ui-primitives').MarkdownText; }
    catch (err) { console.warn('[agent-skills] MarkdownText unavailable, falling back to raw text', err); }

    const NS = 'agent-skills';
    const API = '/agent-skills/api';
    const SKILL_NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

    /* ------------------------------ dictionaries ------------------------------ */

    const zh = {
      nav: 'Skills 配置',
      title: 'Skills 配置',
      tabAgents: 'AGENTS.md',
      tabSkills: '技能',
      refresh: '刷新',
      loading: '加载中…',
      loadError: '加载失败：{msg}',
      groupGlobal: '全局',
      groupProject: '项目 {name}',
      groupBundled: '内置（只读）',
      pickFile: '在左侧选择文件进行编辑。',
      pickSkill: '在左侧选择技能进行查看或编辑。',
      noSkills: '没有找到技能。',
      save: '保存',
      saved: '已保存',
      saving: '保存中…',
      conflict: '文件在磁盘上已被修改，请重新加载后再保存。',
      reload: '重新加载',
      newFileHint: '文件尚不存在，保存即创建。',
      missing: '尚未创建',
      createNew: '新建 AGENTS.md',
      search: '搜索技能…',
      collapseAll: '全部折叠',
      expandAll: '全部展开',
      newSkill: '新建技能',
      newFile: '新建文件',
      skillName: '技能名称（小写字母、数字、连字符）',
      skillRoot: '所在目录',
      skillContent: 'SKILL.md 内容（frontmatter 需包含 name 与 description）',
      create: '创建',
      created: '已创建',
      cancel: '取消',
      deleteFile: '删除文件',
      deleteSkill: '删除技能',
      confirmDelete: '确认删除？',
      fileDeleted: '文件已删除。',
      skillDeleted: '技能已删除。',
      moveSkill: '移动技能',
      move: '移动',
      moveTo: '移动到目录',
      moveExisting: '目标目录已有同名技能，勾选后覆盖',
      moved: '技能已移动。',
      readOnly: '只读',
      readOnlyHint: '内置技能位于 DSH 安装目录，只读展示，升级时会被覆盖。',
      edit: '编辑',
      backToView: '返回查看',
      mdCodeCopy: '复制',
      mdCodeCopied: '已复制',
      mdCodeTitle: '代码',
      mdCodeWrap: '自动换行',
      mdCodeUnwrap: '取消换行',
      mdFootnotes: '脚注',
      emptyHint: '文件为空 — 点「编辑」开始写入。',
      fullscreen: '全屏',
      exitFullscreen: '退出全屏',
    };
    const en = {
      nav: 'Skills Config',
      title: 'Skills Config',
      tabAgents: 'AGENTS.md',
      tabSkills: 'Skills',
      refresh: 'Refresh',
      loading: 'Loading…',
      loadError: 'Load failed: {msg}',
      groupGlobal: 'Global',
      groupProject: 'Project {name}',
      groupBundled: 'Bundled (read-only)',
      pickFile: 'Pick a file on the left to edit it.',
      pickSkill: 'Pick a skill on the left to view or edit it.',
      noSkills: 'No skills found.',
      save: 'Save',
      saved: 'Saved',
      saving: 'Saving…',
      conflict: 'The file changed on disk since you loaded it. Reload before saving.',
      reload: 'Reload',
      newFileHint: 'The file does not exist yet — saving will create it.',
      missing: 'not created yet',
      createNew: 'New AGENTS.md',
      search: 'Search skills…',
      collapseAll: 'Collapse all',
      expandAll: 'Expand all',
      newSkill: 'New skill',
      newFile: 'New file',
      skillName: 'Skill name (lowercase letters, digits, hyphens)',
      skillRoot: 'Skill directory',
      skillContent: 'SKILL.md content (frontmatter needs name and description)',
      create: 'Create',
      created: 'Created',
      cancel: 'Cancel',
      deleteFile: 'Delete file',
      deleteSkill: 'Delete skill',
      confirmDelete: 'Really delete?',
      fileDeleted: 'File deleted.',
      skillDeleted: 'Skill deleted.',
      moveSkill: 'Move skill',
      move: 'Move',
      moveTo: 'Move to directory',
      moveExisting: 'A skill with the same name exists in the target directory — tick to overwrite',
      moved: 'Skill moved.',
      readOnly: 'read-only',
      readOnlyHint: 'Bundled skills live in the DSH installation and are read-only; upgrades overwrite them.',
      edit: 'Edit',
      backToView: 'Back to preview',
      mdCodeCopy: 'Copy',
      mdCodeCopied: 'Copied',
      mdCodeTitle: 'Code',
      mdCodeWrap: 'Wrap',
      mdCodeUnwrap: 'Unwrap',
      mdFootnotes: 'Footnotes',
      emptyHint: 'The file is empty — click Edit to start writing.',
      fullscreen: 'Fullscreen',
      exitFullscreen: 'Exit fullscreen',
    };

    /* -------------------------------- api helpers ------------------------------ */

    async function apiGet(path) {
      const res = await fetch(API + path, { cache: 'no-store' });
      let body = {};
      try { body = await res.json(); } catch { /* non-json */ }
      if (!res.ok || body.ok === false) {
        const err = new Error(body.message || 'HTTP ' + res.status);
        err.status = res.status;
        err.code = body.code || ('http-' + res.status);
        throw err;
      }
      return body;
    }

    async function apiPost(path, payload) {
      const res = await fetch(API + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      let body = {};
      try { body = await res.json(); } catch { /* non-json */ }
      if (!res.ok || body.ok === false) {
        const err = new Error(body.message || 'HTTP ' + res.status);
        err.status = res.status;
        err.code = body.code || ('http-' + res.status);
        throw err;
      }
      return body;
    }

    function baseName(p) {
      return String(p).replace(/\\/g, '/').split('/').pop() || String(p);
    }

    function fmtSize(n) {
      if (typeof n !== 'number' || !Number.isFinite(n)) return '';
      if (n < 1024) return n + ' B';
      if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
      return (n / 1048576).toFixed(1) + ' MB';
    }

    /* --------------------------------- styling --------------------------------- */

    const CSS = `
.agsk-page{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;overflow:hidden}
.agsk-header{display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.agsk-title{font-size:14px;font-weight:600}
.agsk-spacer{flex:1}
.agsk-btn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:6px;padding:4px 10px;font-size:12px;cursor:pointer;line-height:1.4}
.agsk-btn:hover{border-color:var(--dsw-alias-brand-primary)}
.agsk-btn:disabled{opacity:.5;cursor:default}
/* Brand fill is the *inverted* page background per theme (near-black in
         light, near-white in dark), so the page background is the on-brand
         label: white-on-near-black in light, near-black-on-near-white in dark. */
.agsk-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.agsk-btn-danger{color:var(--dsw-alias-state-error-primary)}
.agsk-btn-confirm{background:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary);color:#fff}
.agsk-tabs{display:flex;gap:4px;padding:8px 16px 0;flex:none}
.agsk-tab{padding:6px 12px;border-radius:6px 6px 0 0;cursor:pointer;color:var(--dsw-alias-label-secondary);border:1px solid transparent;border-bottom:none;background:transparent;font-size:13px}
.agsk-tab.active{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l1)}
.agsk-body{flex:1;display:flex;min-height:0}
.agsk-list{width:280px;flex:none;display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--dsw-alias-border-l1)}
.agsk-list-narrow{width:260px}
.agsk-list-tools{display:flex;align-items:center;gap:6px;margin:10px 12px 6px;flex:none}
.agsk-search{width:auto;flex:1;min-width:0}
.agsk-tools-btn{flex:none;padding:4px 8px;font-size:11px;white-space:nowrap}
.agsk-list-scroll{flex:1;overflow-y:auto;min-height:0;padding-bottom:8px}
.agsk-section-title{padding:10px 12px 4px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.agsk-section-toggle{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:6px;cursor:pointer;user-select:none;background:var(--dsw-alias-bg-base)}
.agsk-section-toggle:hover{color:var(--dsw-alias-label-primary)}
.agsk-caret{flex:none;transition:transform .12s ease}
.agsk-section-toggle.collapsed .agsk-caret{transform:rotate(-90deg)}
.agsk-section-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agsk-srow{display:flex;align-items:center;gap:8px;padding:5px 12px;cursor:pointer;border-left:2px solid transparent;min-width:0}
.agsk-srow:hover{background:var(--dsw-alias-bg-layer-1)}
.agsk-srow.active{background:var(--dsw-alias-bg-layer-1);border-left-color:var(--dsw-alias-brand-primary)}
.agsk-srow .agsk-row-name{max-width:55%;flex:none}
.agsk-srow-desc{flex:1;min-width:0;color:var(--dsw-alias-label-secondary);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agsk-srow-count{flex:none;color:var(--dsw-alias-label-secondary);font-size:11px}
.agsk-row{padding:7px 12px;cursor:pointer;border-left:2px solid transparent;display:flex;flex-direction:column;gap:2px}
.agsk-row:hover{background:var(--dsw-alias-bg-layer-1)}
.agsk-row.active{background:var(--dsw-alias-bg-layer-1);border-left-color:var(--dsw-alias-brand-primary)}
.agsk-row-title{display:flex;align-items:center;gap:6px;font-size:13px;min-width:0}
.agsk-row-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agsk-count{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11px;flex:none}
.agsk-row-sub{color:var(--dsw-alias-label-secondary);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agsk-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary);flex:none}
.agsk-dot-missing{background:var(--dsw-alias-state-idle-primary)}
.agsk-add{margin:8px 12px;flex:none}
.agsk-detail{flex:1;display:flex;flex-direction:column;min-width:0;min-height:0}
.agsk-empty{padding:24px 16px;color:var(--dsw-alias-label-secondary)}
.agsk-detail-head{padding:12px 16px 0;display:flex;flex-direction:column;gap:3px;flex:none}
.agsk-detail-title{display:flex;align-items:center;gap:8px}
.agsk-badge{font-size:10px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:1px 6px;color:var(--dsw-alias-label-secondary)}
.agsk-detail-toolbar{display:flex;align-items:center;gap:6px;padding:10px 16px;flex-wrap:wrap;flex:none}
.agsk-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.agsk-chip{display:inline-flex;align-items:center;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:2px 9px;font-size:11px;cursor:pointer;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
.agsk-chip.active{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.agsk-newfile{display:flex;gap:6px;padding:0 16px 8px;flex:none}
.agsk-newfile .agsk-input{flex:1}
.agsk-editor-wrap{flex:1;display:flex;flex-direction:column;min-height:0;padding:4px 16px 12px;gap:8px}
.agsk-editor-head{display:flex;align-items:center;gap:8px;flex:none}
.agsk-editor{flex:1;resize:none;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:10px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.55;white-space:pre;overflow:auto;min-height:0}
.agsk-editor:disabled{opacity:.7;cursor:default}
.agsk-md-view{flex:1;overflow:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;min-height:0;font-size:13px;line-height:1.65;color:var(--dsw-alias-label-primary)}
.agsk-raw{flex:1;margin:0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);padding:10px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.55;white-space:pre-wrap;word-break:break-word;overflow:auto;min-height:0;color:var(--dsw-alias-label-primary)}
.agsk-fm{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));padding:8px 12px;margin:0 0 12px;font-size:12px}
.agsk-fm-row{display:flex;gap:10px;padding:2px 0}
.agsk-fm-k{flex:none;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--dsw-alias-label-secondary);max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agsk-fm-v{min-width:0;color:var(--dsw-alias-label-primary);word-break:break-word}
.agsk-fm-raw{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;white-space:pre-wrap;color:var(--dsw-alias-label-secondary)}
.agsk-status{font-size:12px;color:var(--dsw-alias-label-secondary);min-height:16px;flex:none;display:flex;align-items:center;gap:4px}
.agsk-status.error{color:var(--dsw-alias-state-error-primary)}
.agsk-status.ok{color:var(--dsw-alias-state-success-primary)}
.agsk-input{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);padding:5px 8px;font-size:12px;outline:none;font-family:inherit}
.agsk-input:focus{border-color:var(--dsw-alias-brand-primary)}
.agsk-dialog-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:1000}
.agsk-dialog{background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:16px;width:560px;max-width:92vw;display:flex;flex-direction:column;gap:10px;max-height:90vh;overflow-y:auto}
.agsk-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.agsk-label{font-size:12px;color:var(--dsw-alias-label-secondary)}
.agsk-field .agsk-input{width:100%}
.agsk-textarea{min-height:170px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;resize:vertical;line-height:1.5}
.agsk-dialog-actions{display:flex;align-items:center;gap:8px;flex:none}
/* Full-browser reading view: a fixed overlay that covers the whole viewport,
   so a skill's SKILL.md can be read without the sidebar and list crowding it. */
.agsk-fs{position:fixed;inset:0;z-index:1200;background:var(--dsw-alias-bg-base);display:flex;flex-direction:column;min-height:0;color:var(--dsw-alias-label-primary);animation:agsk-fs-in .16s ease-out}
@keyframes agsk-fs-in{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}
/* Same chrome button the right-sidebar panel uses for its fullscreen toggle. */
.agsk-icon-btn{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;padding:6px;color:var(--dsw-alias-label-secondary);line-height:1;background:transparent;border:none;border-radius:var(--dsw-radius-sm);cursor:pointer}
.agsk-icon-btn svg{width:15px;height:15px}
.agsk-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.agsk-fs-head{display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.agsk-fs-body{flex:1;display:flex;flex-direction:column;min-height:0;padding:16px 24px 24px}
.agsk-fs-center{flex:1;display:flex;flex-direction:column;min-height:0;width:100%;max-width:920px;margin:0 auto}
.agsk-fs-center .agsk-md-view{border:none;background:transparent;padding:0;font-size:14px;line-height:1.7}
.agsk-fs-center .agsk-raw{border:none;background:transparent;padding:0}
.agsk-fs-center .agsk-editor{border:none;background:var(--dsw-alias-bg-layer-1);font-size:13px}
`;

    /* ---------------------------------- icons ---------------------------------- */

    function NavIcon({ size = 16, active = false }) {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: size,
        height: size,
        'aria-hidden': true,
        style: { display: 'block' },
      },
        h('path', {
          d: 'M4 1.5h5.5L12 4v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2.5a1 1 0 0 1 1-1z',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 1.6 : 1.3,
        }),
        h('path', { d: 'M9 1.5V4h3', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M5 7.5h5M5 10h3', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
      );
    }

    /* ------------------------------ frontmatter ------------------------------- */

    const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/u;

    /** Split a leading YAML frontmatter block from Markdown text without parsing its YAML. */
    function splitFrontmatter(text) {
      const m = FRONTMATTER.exec(text);
      if (!m) return null;
      return { source: m[1] ?? '', body: text.slice(m[0].length) };
    }

    function FrontmatterBox({ source }) {
      const rows = [];
      for (const line of source.split(/\r?\n/)) {
        if (!line || /^\s/.test(line) || line.startsWith('#')) continue;
        const idx = line.indexOf(':');
        if (idx <= 0) continue;
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
        if (k) rows.push([k, v]);
      }
      if (!rows.length) {
        return h('div', { className: 'agsk-fm' }, h('pre', { className: 'agsk-fm-raw' }, source));
      }
      return h('div', { className: 'agsk-fm' },
        rows.map(([k, v]) => h('div', { key: k, className: 'agsk-fm-row' },
          h('span', { className: 'agsk-fm-k' }, k),
          h('span', { className: 'agsk-fm-v' }, v || '—'),
        )),
      );
    }

    /* The right-sidebar panel's own fullscreen glyphs, so the toggle reads as
       the same affordance the user already knows from the sidebar chrome. */
    function FsGlyph() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M2.33203 10.4054V13.1681C2.33229 13.444 2.55605 13.6681 2.83203 13.6681H5.49512V14.6681H2.83203C2.00376 14.6681 1.33229 13.9963 1.33203 13.1681V10.4054H2.33203ZM14.6689 13.1681C14.6687 13.996 13.9968 14.6676 13.1689 14.6681H10.4951V13.6681H13.1689C13.4445 13.6676 13.6687 13.4437 13.6689 13.1681V10.4054H14.6689V13.1681ZM13.1689 1.33118C13.9969 1.33163 14.6688 2.00315 14.6689 2.83118V5.4054H13.6689V2.83118C13.6688 2.55544 13.4446 2.33162 13.1689 2.33118H10.4951V1.33118H13.1689ZM5.49512 2.33118H2.83203C2.55598 2.33118 2.33218 2.55516 2.33203 2.83118V5.4054H1.33203V2.83118C1.33218 2.00288 2.00369 1.33118 2.83203 1.33118H5.49512V2.33118Z', fill: 'currentColor' }),
      );
    }

    function ExitFsGlyph() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M9 2.5V6C9 6.26522 9.10536 6.51957 9.29289 6.70711C9.48043 6.89464 9.73478 7 10 7H13.5', stroke: 'currentColor' }),
        h('path', { d: 'M7 13.5V10C7 9.73478 6.89464 9.48043 6.70711 9.29289C6.51957 9.10536 6.26522 9 6 9H2.5', stroke: 'currentColor' }),
      );
    }

    /* --------------------------- full-window panel view --------------------------- */

    /**
     * Same effect as the right sidebar's fullscreen panel: it covers the whole
     * app window in place (the browser keeps its own chrome). The editor's own
     * toolbar travels with the panel, so editing and saving stay reachable in
     * the fullscreen state; Esc or the exit glyph closes it.
     */
    function FullscreenViewer({ title, head, body, footer, onClose }) {
      React.useEffect(() => {
        const onKey = (e) => {
          if (e.key === 'Escape' && !e.repeat) { e.preventDefault(); onClose(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [onClose]);
      return h('div', { className: 'agsk-fs', role: 'dialog', 'aria-modal': true, 'aria-label': title },
        h('div', { className: 'agsk-fs-head' }, head),
        h('div', { className: 'agsk-fs-body' },
          h('div', { className: 'agsk-fs-center' }, body),
          footer,
        ),
      );
    }

    /* -------------------------------- file editor ------------------------------- */

    function FileEditor({ t, path, label, readOnly }) {
      const isMd = /\.md$/i.test(path);
      const [content, setContent] = React.useState('');
      const [mtimeMs, setMtimeMs] = React.useState(null);
      const [exists, setExists] = React.useState(false);
      const [loading, setLoading] = React.useState(true);
      const [error, setError] = React.useState('');
      const [saving, setSaving] = React.useState(false);
      const [status, setStatus] = React.useState(null);
      const [mode, setMode] = React.useState('view');
      const [fs, setFs] = React.useState(false);

      const load = () => {
        let live = true;
        setLoading(true);
        setError('');
        apiGet('/file?path=' + encodeURIComponent(path))
          .then((d) => {
            if (!live) return;
            setContent(d.content || '');
            setMtimeMs(d.mtimeMs);
            setExists(d.exists !== false);
            // Existing .md files open in the rendered Markdown view; missing
            // files (created on save) and non-Markdown files open as raw text.
            setMode(isMd && d.exists !== false ? 'view' : 'edit');
            setLoading(false);
          })
          .catch((e) => {
            if (!live) return;
            setError(e.message);
            setLoading(false);
          });
        return () => { live = false; };
      };

      React.useEffect(load, [path]);

      const save = async () => {
        if (readOnly || saving || mode !== 'edit') return;
        setSaving(true);
        setStatus(null);
        try {
          const d = await apiPost('/file', { path, content, baseMtimeMs: mtimeMs });
          setMtimeMs(d.mtimeMs);
          setExists(true);
          setStatus({ kind: 'ok', msg: t('saved') });
          if (isMd) setMode('view');
        } catch (e) {
          const conflict = e.code === 'conflict';
          setStatus({ kind: conflict ? 'conflict' : 'error', msg: conflict ? t('conflict') : e.message });
        } finally {
          setSaving(false);
        }
      };

      const showView = mode === 'view';
      const mdLabels = React.useMemo(() => ({
        code: {
          copyLabel: t('mdCodeCopy'),
          copiedLabel: t('mdCodeCopied'),
          toolbarLabels: {
            codeLabel: t('mdCodeTitle'),
            wrapLabel: t('mdCodeWrap'),
            unwrapLabel: t('mdCodeUnwrap'),
          },
        },
        footnotes: t('mdFootnotes'),
      }), [t]);

      const mdView = (text) => {
        const split = splitFrontmatter(text);
        return h('div', { className: 'agsk-md-view' },
          split ? h(FrontmatterBox, { source: split.source }) : null,
          MarkdownText
            ? h(MarkdownText, { text: split ? split.body : text, streaming: false, labels: mdLabels })
            : h('pre', { className: 'agsk-raw' }, text),
        );
      };

      // Same effect as the right sidebar's fullscreen toggle: the panel
      // covers the whole app window in-place; the browser keeps its own chrome.
      const openFs = () => setFs(true);
      const closeFs = () => setFs(false);

      // One toolbar for both states — only the fullscreen glyph flips, exactly
      // like the sidebar chrome button. The toolbar travels with the panel, so
      // edit / back-to-preview / save all stay reachable while fullscreen.
      const headNode = (inFs) => h(React.Fragment, null,
        h('span', { className: 'agsk-row-name', style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, label),
        h('div', { className: 'agsk-spacer' }),
        !loading && !error && content
          ? h('button', {
            type: 'button',
            className: 'agsk-icon-btn',
            onClick: inFs ? closeFs : openFs,
            'aria-label': inFs ? t('exitFullscreen') : t('fullscreen'),
            title: inFs ? t('exitFullscreen') : t('fullscreen'),
          }, inFs ? h(ExitFsGlyph, null) : h(FsGlyph, null))
          : null,
        !readOnly && (showView
          ? h('button', { type: 'button', className: 'agsk-btn', onClick: () => setMode('edit') }, t('edit'))
          : h('button', { type: 'button', className: 'agsk-btn', disabled: saving, onClick: () => setMode('view') }, t('backToView'))),
        !readOnly && !showView && h('button', { type: 'button', className: 'agsk-btn agsk-btn-primary', disabled: saving, onClick: save }, saving ? t('saving') : t('save')),
      );

      // The content tree is shared between the docked and fullscreen states:
      // exactly one instance renders at a time, and its mode (preview vs
      // editable textarea) follows the same `mode` state as the docked panel.
      const bodyNode = loading
        ? h('div', { className: 'agsk-empty' }, t('loading'))
        : error
          ? h('div', { className: 'agsk-empty' }, h('span', { className: 'agsk-status error' }, error))
          : (showView
            ? ((isMd && content)
              ? mdView(content)
              : (content
                ? h('pre', { className: 'agsk-raw' }, content)
                : h('div', { className: 'agsk-empty' }, t('emptyHint'))))
            : h('textarea', {
              className: 'agsk-editor',
              value: content,
              disabled: readOnly,
              spellCheck: false,
              onChange: (e) => setContent(e.target.value),
            }));

      const statusNode = h('div', { className: 'agsk-status' + (status ? (status.kind === 'ok' ? ' ok' : ' error') : '') },
        status ? h('span', null, status.msg) : (!exists && !readOnly ? t('newFileHint') : null),
        status && status.kind === 'conflict'
          ? h('button', { type: 'button', className: 'agsk-btn', onClick: load }, t('reload'))
          : null,
      );

      return h('div', { className: 'agsk-editor-wrap' },
        h('div', { className: 'agsk-editor-head' }, headNode(false)),
        fs ? null : bodyNode,
        statusNode,
        fs
          ? h(FullscreenViewer, { title: label, head: headNode(true), body: bodyNode, footer: statusNode, onClose: closeFs })
          : null,
      );
    }

    /* ------------------------------ AGENTS.md tab ------------------------------ */

    function AgentsTab({ t, rev }) {
      const [overview, setOverview] = React.useState(null);
      const [error, setError] = React.useState(null);
      const [sel, setSel] = React.useState(null);
      const [showCreate, setShowCreate] = React.useState(false);

      React.useEffect(() => {
        let live = true;
        apiGet('/overview')
          .then((d) => { if (live) { setOverview(d); setError(null); } })
          .catch((e) => { if (live) setError(e.message); });
        return () => { live = false; };
      }, [rev]);

      React.useEffect(() => {
        if (!overview) return;
        if (sel && overview.agentsMd.some((a) => a.path === sel)) return;
        const first = overview.agentsMd.find((a) => a.exists) || overview.agentsMd[0];
        setSel(first ? first.path : null);
      }, [overview, sel]);

      if (error) return h('div', { className: 'agsk-empty' }, h('span', { className: 'agsk-status error' }, t('loadError', { msg: error })));
      if (!overview) return h('div', { className: 'agsk-empty' }, t('loading'));

      // Only files that actually exist are listed; missing locations (which the
      // harness would also load once created) sit behind an explicit "new"
      // toggle so the list never reads as a wall of identical phantom rows.
      const existing = overview.agentsMd.filter((a) => a.exists);
      const creatable = overview.agentsMd.filter((a) => !a.exists);

      const groups = new Map();
      for (const a of existing) {
        const key = a.scope === 'global' ? '__global__' : a.rootLabel;
        if (!groups.has(key)) {
          groups.set(key, { key, label: a.scope === 'global' ? t('groupGlobal') : a.rootLabel, items: [] });
        }
        groups.get(key).items.push(a);
      }

      const selected = overview.agentsMd.find((a) => a.path === sel) || null;

      const row = (a) => h('div', {
        key: a.path,
        className: 'agsk-row' + (sel === a.path ? ' active' : ''),
        onClick: () => setSel(a.path),
      },
        h('div', { className: 'agsk-row-title' },
          h('span', { className: 'agsk-dot' + (a.exists ? '' : ' agsk-dot-missing') }),
          h('span', { className: 'agsk-row-name' }, a.display || a.path)),
        h('div', { className: 'agsk-row-sub' }, a.exists ? fmtSize(a.size) : t('missing')),
      );

      return h('div', { className: 'agsk-body' },
        h('div', { className: 'agsk-list agsk-list-narrow' },
          h('div', { className: 'agsk-list-scroll' },
            [...groups.values()].map((g) => h('div', { key: g.key },
              h('div', { className: 'agsk-section-title' }, g.label),
              g.items.map(row),
            )),
            creatable.length > 0 && h('div', { key: '__create__' },
              h('div', { className: 'agsk-add' },
                h('button', {
                  type: 'button',
                  className: 'agsk-btn',
                  style: { width: '100%' },
                  onClick: () => setShowCreate((v) => !v),
                }, (showCreate ? '− ' : '+ ') + t('createNew')),
              ),
              showCreate ? creatable.map(row) : null,
            ),
          ),
        ),
        h('div', { className: 'agsk-detail' },
          selected
            ? h(FileEditor, { t, path: selected.path, label: selected.rootLabel, readOnly: false, key: selected.path })
            : h('div', { className: 'agsk-empty' }, t('pickFile')),
        ),
      );
    }

    /* ------------------------------- create dialog ------------------------------ */

    function CreateSkillDialog({ t, roots, onClose, onCreated }) {
      const [name, setName] = React.useState('');
      const [root, setRoot] = React.useState(roots[0] ? roots[0].path : '');
      const [content, setContent] = React.useState('---\nname: \ndescription: \n---\n\n');
      const [error, setError] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const nameOk = SKILL_NAME_RE.test(name);

      const submit = async () => {
        if (busy || !nameOk || !root) return;
        setBusy(true);
        setError('');
        try {
          const d = await apiPost('/skill-create', { name, root, content });
          onCreated(d.name, d.root);
        } catch (e) {
          setError(e.message);
          setBusy(false);
        }
      };

      return h('div', {
        className: 'agsk-dialog-backdrop',
        onMouseDown: (e) => { if (e.target === e.currentTarget) onClose(); },
      },
        h('div', { className: 'agsk-dialog' },
          h('div', { className: 'agsk-title' }, t('newSkill')),
          h('div', { className: 'agsk-field' },
            h('label', { className: 'agsk-label' }, t('skillName')),
            h('input', { className: 'agsk-input', value: name, placeholder: 'my-skill', onChange: (e) => setName(e.target.value.trim()) }),
            name && !nameOk ? h('div', { className: 'agsk-status error', style: { minHeight: 0 } }, t('skillName')) : null,
          ),
          h('div', { className: 'agsk-field' },
            h('label', { className: 'agsk-label' }, t('skillRoot')),
            h('select', { className: 'agsk-input', value: root, onChange: (e) => setRoot(e.target.value) },
              roots.map((r) => h('option', { key: r.path, value: r.path }, r.label))),
          ),
          h('div', { className: 'agsk-field' },
            h('label', { className: 'agsk-label' }, t('skillContent')),
            h('textarea', { className: 'agsk-input agsk-textarea', value: content, spellCheck: false, onChange: (e) => setContent(e.target.value) }),
          ),
          error ? h('div', { className: 'agsk-status error', style: { minHeight: 0 } }, error) : null,
          h('div', { className: 'agsk-dialog-actions' },
            h('div', { className: 'agsk-spacer' }),
            h('button', { type: 'button', className: 'agsk-btn', onClick: onClose, disabled: busy }, t('cancel')),
            h('button', { type: 'button', className: 'agsk-btn agsk-btn-primary', onClick: submit, disabled: busy || !nameOk || !root }, busy ? t('saving') : t('create')),
          ),
        ),
      );
    }

    /* ------------------------------- move dialog ------------------------------- */

    function MoveSkillDialog({ t, roots, source, skillName, onClose, onMoved }) {
      // roots: all writable roots (scanned, so each carries its skills list);
      // source: the root object the skill currently lives in. The source is
      // excluded from the choices — a same-root move is rejected server-side.
      const others = roots.filter((r) => r.path !== source.path);
      const [target, setTarget] = React.useState(others[0] ? others[0].path : '');
      const [overwrite, setOverwrite] = React.useState(false);
      const [error, setError] = React.useState('');
      const [busy, setBusy] = React.useState(false);

      const targetRoot = others.find((r) => r.path === target) || null;
      const collision = !!(targetRoot && targetRoot.skills && targetRoot.skills.some((s) => s.name === skillName));

      const submit = async () => {
        if (busy || !target || (collision && !overwrite)) return;
        setBusy(true);
        setError('');
        try {
          await apiPost('/skill-move', { name: skillName, root: source.path, targetRoot: target, overwrite: collision && overwrite });
          onMoved(skillName, target);
        } catch (e) {
          setError(e.message);
          setBusy(false);
        }
      };

      return h('div', {
        className: 'agsk-dialog-backdrop',
        onMouseDown: (e) => { if (e.target === e.currentTarget) onClose(); },
      },
        h('div', { className: 'agsk-dialog' },
          h('div', { className: 'agsk-title' }, t('moveSkill')),
          h('div', { className: 'agsk-field' },
            h('label', { className: 'agsk-label' }, t('skillName')),
            h('div', { className: 'agsk-row-sub' }, skillName + '  ·  ' + source.label)),
          h('div', { className: 'agsk-field' },
            h('label', { className: 'agsk-label' }, t('moveTo')),
            h('select', { className: 'agsk-input', value: target, onChange: (e) => setTarget(e.target.value) },
              others.map((r) => h('option', { key: r.path, value: r.path }, r.label))),
          ),
          collision ? h('div', { className: 'agsk-field' },
            h('label', { className: 'agsk-label' },
              h('input', { type: 'checkbox', checked: overwrite, onChange: (e) => setOverwrite(e.target.checked), style: { marginRight: 6 } }),
              t('moveExisting')),
          ) : null,
          error ? h('div', { className: 'agsk-status error', style: { minHeight: 0 } }, error) : null,
          h('div', { className: 'agsk-dialog-actions' },
            h('div', { className: 'agsk-spacer' }),
            h('button', { type: 'button', className: 'agsk-btn', onClick: onClose, disabled: busy }, t('cancel')),
            h('button', { type: 'button', className: 'agsk-btn agsk-btn-primary', onClick: submit, disabled: busy || !target || (collision && !overwrite) }, busy ? t('saving') : t('move')),
          ),
        ),
      );
    }

    /* ------------------------------- skill detail ------------------------------- */

    function SkillDetail({ t, root, skill, bump, onSkillDeleted, writableRoots, onSkillMoved }) {
      const skillDir = root.path + '/' + skill.name;
      const files = skill.files || [];
      const [selFile, setSelFile] = React.useState('SKILL.md');
      const [confirming, setConfirming] = React.useState(false);
      const [newFileOpen, setNewFileOpen] = React.useState(false);
      const [newFile, setNewFile] = React.useState('');
      const [moving, setMoving] = React.useState(false);
      const [status, setStatus] = React.useState(null);
      const readOnly = !root.writable;
      const rel = files.some((f) => f.rel === selFile) ? selFile : (files[0] ? files[0].rel : null);
      const filePath = rel ? skillDir + '/' + rel : null;

      React.useEffect(() => {
        setSelFile('SKILL.md');
        setConfirming(false);
        setNewFileOpen(false);
        setNewFile('');
        setMoving(false);
        setStatus(null);
      }, [skill.name, root.path]);

      const deleteFile = async () => {
        const next = files.find((f) => f.rel !== rel) ? files.find((f) => f.rel !== rel).rel : 'SKILL.md';
        try {
          await apiPost('/file-delete', { path: filePath });
          setSelFile(next);
          setStatus({ kind: 'ok', msg: t('fileDeleted') });
          bump();
        } catch (e) {
          setStatus({ kind: 'error', msg: e.message });
        }
      };

      const createFile = async () => {
        const n = newFile.trim();
        if (!n) return;
        try {
          await apiPost('/file', { path: skillDir + '/' + n, content: '' });
          setNewFile('');
          setNewFileOpen(false);
          setSelFile(n);
          setStatus({ kind: 'ok', msg: t('created') });
          bump();
        } catch (e) {
          setStatus({ kind: 'error', msg: e.message });
        }
      };

      const deleteSkill = async () => {
        try {
          await apiPost('/skill-delete', { name: skill.name, root: root.path });
          setStatus({ kind: 'ok', msg: t('skillDeleted') });
          onSkillDeleted();
        } catch (e) {
          setConfirming(false);
          setStatus({ kind: 'error', msg: e.message });
        }
      };

      return h('div', { className: 'agsk-detail' },
        h('div', { className: 'agsk-detail-head' },
          h('div', { className: 'agsk-detail-title' },
            h('span', { className: 'agsk-title' }, skill.name),
            readOnly ? h('span', { className: 'agsk-badge' }, t('readOnly')) : null,
          ),
          skill.description ? h('div', { className: 'agsk-row-sub', style: { whiteSpace: 'normal' } }, skill.description) : null,
          h('div', { className: 'agsk-row-sub' }, root.label),
        ),
        h('div', { className: 'agsk-detail-toolbar' },
          h('div', { className: 'agsk-chips' },
            files.map((f) => h('span', {
              key: f.rel,
              className: 'agsk-chip' + (f.rel === rel ? ' active' : ''),
              onClick: () => setSelFile(f.rel),
            }, f.rel)),
          ),
          h('div', { className: 'agsk-spacer' }),
          !readOnly && h('button', { type: 'button', className: 'agsk-btn', onClick: () => setNewFileOpen((v) => !v) }, t('newFile')),
          !readOnly && writableRoots && writableRoots.length > 1 && h('button', { type: 'button', className: 'agsk-btn', onClick: () => setMoving(true) }, t('moveSkill')),
          !readOnly && h('button', {
            type: 'button',
            className: 'agsk-btn agsk-btn-danger' + (confirming ? ' agsk-btn-confirm' : ''),
            onClick: confirming ? deleteSkill : () => setConfirming(true),
          }, confirming ? t('confirmDelete') : t('deleteSkill')),
        ),
        !readOnly && newFileOpen
          ? h('div', { className: 'agsk-newfile' },
            h('input', { className: 'agsk-input', value: newFile, placeholder: 'notes.md', onChange: (e) => setNewFile(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') createFile(); } }),
            h('button', { type: 'button', className: 'agsk-btn', onClick: createFile }, t('create')),
          )
          : null,
        moving
          ? h(MoveSkillDialog, {
            t,
            roots: writableRoots,
            source: root,
            skillName: skill.name,
            onClose: () => setMoving(false),
            onMoved: (name, targetPath) => { setMoving(false); onSkillMoved(name, targetPath); },
          })
          : null,
        filePath
          ? h(FileEditor, { t, path: filePath, label: skill.name + '/' + rel, readOnly, key: filePath })
          : null,
        h('div', { className: 'agsk-status' + (status ? (status.kind === 'ok' ? ' ok' : ' error') : '') },
          status ? status.msg : (readOnly ? t('readOnlyHint') : null),
        ),
      );
    }

    /* -------------------------------- skills tab -------------------------------- */

    /** Derive $HOME from the user-scope roots (their labels are "~/-prefixed"). */
    function deriveHome(overview) {
      const roots = (overview && overview.skillRoots) || [];
      for (const r of roots) {
        if (r.scope !== 'user' || typeof r.path !== 'string' || typeof r.label !== 'string') continue;
        if (!r.label.startsWith('~/')) continue;
        const suffix = r.label.slice(2);
        if (r.path.endsWith('/' + suffix)) return r.path.slice(0, -suffix.length - 1);
      }
      return null;
    }

    function groupLabel(t, root, home) {
      if (root.scope === 'bundled') return t('groupBundled');
      if (root.scope === 'user') return root.label;
      if (home && typeof root.path === 'string' && root.path.startsWith(home + '/')) {
        return '~/' + root.path.slice(home.length + 1);
      }
      return root.label;
    }

    const COLLAPSE_KEY = 'agent-skills:collapsedRoots';

    /* Collapsed sections persist across reloads; with no saved choice the
       read-only bundled group starts collapsed so the rows you actually edit
       stay near the top. */
    function loadCollapsed() {
      try {
        const raw = JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '');
        if (Array.isArray(raw)) return new Set(raw);
      } catch { /* no or corrupt choice */ }
      return null;
    }

    function saveCollapsed(set) {
      try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...set])); } catch { /* storage unavailable */ }
    }

    function SkillsTab({ t, rev }) {
      const [overview, setOverview] = React.useState(null);
      const [error, setError] = React.useState(null);
      const [query, setQuery] = React.useState('');
      const [sel, setSel] = React.useState(null);
      const [creating, setCreating] = React.useState(false);
      const [collapsed, setCollapsed] = React.useState(loadCollapsed);
      const searchRef = React.useRef(null);

      const bump = () => {
        let live = true;
        apiGet('/overview')
          .then((d) => { if (live) setOverview(d); })
          .catch(() => { /* keep previous data */ });
        return () => { live = false; };
      };

      React.useEffect(() => {
        let live = true;
        apiGet('/overview')
          .then((d) => { if (live) { setOverview(d); setError(null); } })
          .catch((e) => { if (live) setError(e.message); });
        return () => { live = false; };
      }, [rev]);

      // "/" focuses the search box while this tab is open; typing stays
      // literal whenever the caret is already in a field.
      React.useEffect(() => {
        const onKey = (e) => {
          if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
          const el = e.target;
          const tag = el && el.tagName ? el.tagName.toLowerCase() : '';
          if (tag === 'input' || tag === 'textarea' || tag === 'select' || (el && el.isContentEditable)) return;
          e.preventDefault();
          if (searchRef.current) searchRef.current.focus();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, []);

      if (error) return h('div', { className: 'agsk-empty' }, h('span', { className: 'agsk-status error' }, t('loadError', { msg: error })));
      if (!overview) return h('div', { className: 'agsk-empty' }, t('loading'));

      const q = query.trim().toLowerCase();
      const home = deriveHome(overview);
      const rank = { project: 0, user: 1, bundled: 2 };
      const groups = overview.skillRoots
        .map((root) => ({
          root,
          skills: root.skills.filter((s) =>
            !q || s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q)),
        }))
        .filter((g) => g.skills.length > 0)
        .sort((a, b) => (rank[a.root.scope] ?? 9) - (rank[b.root.scope] ?? 9));

      const selectedRoot = sel ? groups.find((g) => g.root.path === sel.rootPath) : null;
      const selectedSkill = selectedRoot ? selectedRoot.skills.find((s) => s.name === sel.name) : null;
      const writableRoots = overview.skillRoots.filter((r) => r.writable);

      // Section open state: the saved collapse wins; only a search query
      // force-opens groups, so collapsed rows never hide search hits. An
      // explicit collapse — one header or "collapse all" — is always honored,
      // even over a selected skill; its details stay open in the right pane.
      const collapsedSet = collapsed === null
        ? new Set(overview.skillRoots.filter((r) => r.scope === 'bundled').map((r) => r.path))
        : collapsed;
      const isOpen = (g) => !collapsedSet.has(g.root.path)
        || (q !== '' && g.skills.length > 0);
      const allCollapsed = groups.length > 1 && groups.every((g) => collapsedSet.has(g.root.path));
      const flipGroup = (path) => {
        const next = new Set(collapsedSet);
        if (next.has(path)) next.delete(path); else next.add(path);
        saveCollapsed(next);
        setCollapsed(next);
      };
      const setAll = (yes) => {
        const next = new Set(yes ? groups.map((g) => g.root.path) : []);
        saveCollapsed(next);
        setCollapsed(next);
      };
      // Selecting a row (or a freshly created skill) marks its group
      // explicitly open, so clearing a search query afterwards keeps the
      // chosen skill in sight instead of snapping back to the saved collapse.
      const selectSkill = (rootPath, name) => {
        setSel({ rootPath, name });
        if (collapsedSet.has(rootPath)) {
          const next = new Set(collapsedSet);
          next.delete(rootPath);
          saveCollapsed(next);
          setCollapsed(next);
        }
      };

      return h('div', { className: 'agsk-body' },
        h('div', { className: 'agsk-list' },
          h('div', { className: 'agsk-list-tools' },
            h('input', {
              ref: searchRef,
              className: 'agsk-input agsk-search',
              placeholder: t('search'),
              value: query,
              onChange: (e) => setQuery(e.target.value),
            }),
            // The collapse toggle is meaningless mid-search (every hit is
            // force-opened), so it steps aside while the query box has text.
            q === '' && groups.length > 1 ? h('button', {
              type: 'button',
              className: 'agsk-btn agsk-tools-btn',
              onClick: () => setAll(!allCollapsed),
            }, allCollapsed ? t('expandAll') : t('collapseAll')) : null,
          ),
          h('div', { className: 'agsk-list-scroll' },
            groups.map((g) => {
              const open = isOpen(g);
              return h('div', { key: g.root.path },
                h('div', {
                  className: 'agsk-section-title agsk-section-toggle' + (open ? '' : ' collapsed'),
                  onClick: () => flipGroup(g.root.path),
                },
                  h('svg', {
                    className: 'agsk-caret', width: 10, height: 10, viewBox: '0 0 10 10', 'aria-hidden': true,
                  }, h('path', {
                    d: 'M2.5 3.5L5 6.5L7.5 3.5', fill: 'none', stroke: 'currentColor',
                    strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round',
                  })),
                  h('span', { className: 'agsk-section-label' }, groupLabel(t, g.root, home)),
                  h('span', { className: 'agsk-count' },
                    q ? g.skills.length + '/' + g.root.skills.length : String(g.root.skills.length)),
                ),
                open ? g.skills.map((s) => {
                  const active = sel && sel.rootPath === g.root.path && sel.name === s.name;
                  return h('div', {
                    key: s.name,
                    className: 'agsk-srow' + (active ? ' active' : ''),
                    title: s.description || s.name,
                    onClick: () => selectSkill(g.root.path, s.name),
                  },
                    h('span', { className: 'agsk-row-name' }, s.name),
                    h('span', { className: 'agsk-srow-desc' }, s.description || ''),
                    (s.files && s.files.length) ? h('span', { className: 'agsk-srow-count' }, String(s.files.length)) : null,
                  );
                }) : null,
              );
            }),
            groups.length === 0 ? h('div', { className: 'agsk-empty' }, t('noSkills')) : null,
          ),
          h('button', { type: 'button', className: 'agsk-btn agsk-add', onClick: () => setCreating(true) }, t('newSkill')),
        ),
        h('div', { className: 'agsk-detail' },
          selectedRoot && selectedSkill
            ? h(SkillDetail, {
              t, root: selectedRoot.root, skill: selectedSkill, bump,
              onSkillDeleted: () => { setSel(null); bump(); },
              writableRoots,
              onSkillMoved: (name, targetPath) => { selectSkill(targetPath, name); setQuery(''); bump(); },
            })
            : h('div', { className: 'agsk-empty' }, t('pickSkill')),
        ),
        creating
          ? h(CreateSkillDialog, {
            t,
            roots: writableRoots,
            onClose: () => setCreating(false),
            onCreated: (name, rootPath) => {
              setCreating(false);
              selectSkill(rootPath, name);
              setQuery('');
              bump();
            },
          })
          : null,
      );
    }

    /* ---------------------------------- page ----------------------------------- */

    function Page({ t }) {
      const [tab, setTab] = React.useState('agents');
      const [rev, setRev] = React.useState(0);
      const reload = React.useCallback(() => setRev((r) => r + 1), []);
      return h('div', { className: 'agsk-page' },
        h('style', null, CSS),
        h('div', { className: 'agsk-header' },
          h('span', { className: 'agsk-title' }, t('title')),
          h('div', { className: 'agsk-spacer' }),
          h('button', { type: 'button', className: 'agsk-btn', onClick: reload }, t('refresh')),
        ),
        h('div', { className: 'agsk-tabs' },
          h('button', { type: 'button', className: 'agsk-tab' + (tab === 'agents' ? ' active' : ''), onClick: () => setTab('agents') }, t('tabAgents')),
          h('button', { type: 'button', className: 'agsk-tab' + (tab === 'skills' ? ' active' : ''), onClick: () => setTab('skills') }, t('tabSkills')),
        ),
        tab === 'agents'
          ? h(AgentsTab, { t, rev })
          : h(SkillsTab, { t, rev }),
      );
    }

    /* ---------------------------------- module --------------------------------- */

    return {
      name: '@local/agent-skills',
      inject: ['slots', 'locale'],
      apply(ctx) {
        try {
          ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'agent-skills: dictionaries');
          const t = ctx.locale.bind(NS);
          // slots.inject waits for the slot declaration to commit (the base
          // UI entries declare sidebar.panellist / main at their own mount),
          // then registers — mirroring dsh-client-ui-schedule's pattern.
          const offRow = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: 'agent-skills',
            order: 20,
            label: () => t('nav'),
            locale: NS,
          }, (owner = {}) => h(NavIcon, { size: owner.size ?? 16, active: !!owner.active })));
          const offPanel = ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: 'agent-skills',
            locale: NS,
            inject: () => ({ t }),
          }, () => h(Page, { t })));
          return () => {
            if (typeof offRow === 'function') offRow();
            if (typeof offPanel === 'function') offPanel();
          };
        } catch (err) {
          console.error('[agent-skills] mounting failed', err);
        }
      },
    };
  },
});