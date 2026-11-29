// Shared palette, metadata, workspace location, and state helpers for the Code layout.
import { spaces, panes, focused, shared, setShared, layout, run, exec, window } from "herdr";

export const C = {
  bar: "#323233",
  barInactive: "#2b2b2b",
  activity: "#333333",
  side: "#252526",
  sideHead: "#252526",
  editor: "#1e1e1e",
  tabs: "#252526",
  tabOff: "#2d2d2d",
  tabBorder: "#1e1e1e",
  line: "#2b2b2b",
  borderStrong: "#414141",
  hover: "#2a2d2e",
  select: "#37373d",
  selectFocus: "#04395e",
  inputBg: "#3c3c3c",
  inputBorder: "#3c3c3c",
  text: "#cccccc",
  dim: "#858585",
  muted: "#9d9d9d",
  bright: "#ffffff",
  blue: "#007acc",
  blueHover: "#1f8ad2",
  accent: "#0e639c",
  accentHover: "#1177bb",
  remote: "#16825d",
  red: "#f14c4c",
  orange: "#cc6633",
  yellow: "#e2c08d",
  green: "#73c991",
  cyan: "#4ec9b0",
  badgeBg: "#4d4d4d",
};

export const SYNTAX = {
  keyword: "#569cd6",
  string: "#ce9178",
  "string.escape": "#d7ba7d",
  comment: "#6a9955",
  function: "#dcdcaa",
  type: "#4ec9b0",
  number: "#b5cea8",
  boolean: "#569cd6",
  constant: "#4fc1ff",
  variable: "#9cdcfe",
  operator: "#d4d4d4",
  punctuation: "#d4d4d4",
  heading: "#569cd6",
  strong: "#569cd6",
  emphasis: "#d4d4d4",
  code: "#ce9178",
  quote: "#6a9955",
  list: "#6796e6",
  link: "#4ec9b0",
};

export const ICON = (n) => `mods/workspace-chrome/${n}.svg`;
export const PANE_ICON = (n) => `mods/pane/${n}.svg`;

export const EXT_META = {
  ts: { icon: "TS", color: "#3178c6", lang: "js", label: "TypeScript" },
  tsx: { icon: "TX", color: "#3178c6", lang: "js", label: "TypeScript JSX" },
  mts: { icon: "TS", color: "#3178c6", lang: "js", label: "TypeScript" },
  cts: { icon: "TS", color: "#3178c6", lang: "js", label: "TypeScript" },
  js: { icon: "JS", color: "#cbcb41", lang: "js", label: "JavaScript" },
  jsx: { icon: "JX", color: "#61dafb", lang: "js", label: "JavaScript JSX" },
  mjs: { icon: "JS", color: "#cbcb41", lang: "js", label: "JavaScript" },
  cjs: { icon: "JS", color: "#cbcb41", lang: "js", label: "JavaScript" },
  py: { icon: "PY", color: "#519aba", lang: "python", label: "Python" },
  rs: { icon: "RS", color: "#dea584", lang: "rust", label: "Rust" },
  go: { icon: "GO", color: "#519aba", lang: "go", label: "Go" },
  json: { icon: "{}", color: "#cbcb41", lang: "json", label: "JSON" },
  jsonc: { icon: "{}", color: "#cbcb41", lang: "json", label: "JSONC" },
  md: { icon: "M↓", color: "#519aba", lang: "markdown", label: "Markdown" },
  mdx: { icon: "M↓", color: "#519aba", lang: "markdown", label: "MDX" },
  css: { icon: "#", color: "#56b6c2", lang: "css", label: "CSS" },
  scss: { icon: "#", color: "#c678dd", lang: "css", label: "SCSS" },
  html: { icon: "<>", color: "#e44d26", lang: "html", label: "HTML" },
  htm: { icon: "<>", color: "#e44d26", lang: "html", label: "HTML" },
  astro: { icon: "A", color: "#ff7e33", lang: "html", label: "Astro" },
  svelte: { icon: "S", color: "#ff3e00", lang: "html", label: "Svelte" },
  vue: { icon: "V", color: "#41b883", lang: "html", label: "Vue" },
  yaml: { icon: "Y", color: "#a074c4", lang: "yaml", label: "YAML" },
  yml: { icon: "Y", color: "#a074c4", lang: "yaml", label: "YAML" },
  toml: { icon: "T", color: "#9c4221", lang: "yaml", label: "TOML" },
  sh: { icon: "$", color: "#89d185", lang: "bash", label: "Shell" },
  bash: { icon: "$", color: "#89d185", lang: "bash", label: "Bash" },
  zsh: { icon: "$", color: "#89d185", lang: "bash", label: "Zsh" },
  c: { icon: "C", color: "#519aba", lang: "c", label: "C" },
  h: { icon: "H", color: "#a074c4", lang: "c", label: "C Header" },
  cpp: { icon: "C+", color: "#519aba", lang: "cpp", label: "C++" },
  hpp: { icon: "H+", color: "#a074c4", lang: "cpp", label: "C++ Header" },
  sql: { icon: "SQ", color: "#e38c00", lang: "sql", label: "SQL" },
  xml: { icon: "<>", color: "#e37933", lang: "xml", label: "XML" },
  svg: { icon: "◇", color: "#ffb13b", lang: "xml", label: "SVG" },
  png: { icon: "▣", color: "#a074c4", lang: "image", label: "PNG Image" },
  jpg: { icon: "▣", color: "#a074c4", lang: "image", label: "JPEG Image" },
  jpeg: { icon: "▣", color: "#a074c4", lang: "image", label: "JPEG Image" },
  webp: { icon: "▣", color: "#a074c4", lang: "image", label: "WebP Image" },
  gif: { icon: "▣", color: "#a074c4", lang: "image", label: "GIF Image" },
  lock: { icon: "⌘", color: "#858585", lang: "txt", label: "Lockfile" },
  txt: { icon: "≡", color: "#9d9d9d", lang: "txt", label: "Plain Text" },
};

export const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif"]);

export function fileMeta(path) {
  const name = (path ?? "").split("/").pop() ?? "";
  const lower = name.toLowerCase();
  if (lower === "dockerfile") return { icon: "D", color: "#384d54", lang: "bash", label: "Dockerfile" };
  if (lower === "makefile") return { icon: "M", color: "#6d8086", lang: "bash", label: "Makefile" };
  const ext = lower.includes(".") ? lower.split(".").pop() : "";
  return EXT_META[ext] ?? { icon: "◆", color: C.dim, lang: ext || "txt", label: ext ? ext.toUpperCase() : "Plain Text" };
}

export function activeSpace() {
  return spaces().find((s) => s.active) ?? spaces()[0] ?? null;
}

export function activeLocation() {
  const sp = activeSpace();
  const f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const graph = pane?.mod === "git-graph" ? shared("vsc.graphLocation") : null;
  const graphCwd = graph && graph.space === sp?.id ? graph.folder : null;
  const on = graphCwd
    ? graph.on
    : f?.pane === null
      ? (f?.terminal?.includes("/") ? f.terminal.split("/")[0] : null)
      : (sp?.machine ?? null);
  const cwd = graphCwd || pane?.cwd || f?.cwd || sp?.folder || "";
  return {
    space: sp,
    spaceId: sp?.id ?? "default",
    cwd: cwd.replace(/\/+$/, "") || cwd,
    on,
    key: `${on ?? "local"}::${cwd}`,
  };
}

export function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

export function isHidden(id) {
  return Boolean(findNode(layout(), id)?.hidden);
}

// --- Shared state across vsc roles ---

export function getView() {
  return shared("vsc.view") || "explorer";
}

export function selectView(view) {
  const cur = getView();
  const hidden = isHidden("sidebar");
  if (cur === view && !hidden) {
    run("layout.hide", { id: "sidebar" });
  } else {
    setShared("vsc.view", view);
    if (hidden) run("layout.show", { id: "sidebar" });
  }
}

export function showView(view) {
  setShared("vsc.view", view);
  if (isHidden("sidebar")) run("layout.show", { id: "sidebar" });
}

export function tabKey(tab) {
  return `${tab.kind}:${tab.path}`;
}

export function getOpenFor(locKey) {
  const all = shared("vsc.open") ?? {};
  const entry = all[locKey];
  if (!entry || !Array.isArray(entry.tabs)) return { tabs: [], active: null };
  return entry;
}

function saveOpenFor(locKey, next) {
  const all = { ...(shared("vsc.open") ?? {}) };
  all[locKey] = next;
  // Cap persisted spaces to 24 most recent keys
  const keys = Object.keys(all);
  if (keys.length > 24) {
    for (const k of keys.slice(0, keys.length - 24)) delete all[k];
  }
  setShared("vsc.open", all);
}

export function openTab(locKey, tab) {
  const cur = getOpenFor(locKey);
  const k = tabKey(tab);
  const exists = cur.tabs.some((t) => tabKey(t) === k);
  const tabs = exists ? cur.tabs : [...cur.tabs, tab];
  saveOpenFor(locKey, { tabs, active: k });
  if (isHidden("editor")) run("layout.show", { id: "editor" });
}

export function activateTab(locKey, key) {
  const cur = getOpenFor(locKey);
  saveOpenFor(locKey, { tabs: cur.tabs, active: key });
}

export function closeTab(locKey, key) {
  const cur = getOpenFor(locKey);
  const idx = cur.tabs.findIndex((t) => tabKey(t) === key);
  if (idx < 0) return;
  const tabs = cur.tabs.filter((t) => tabKey(t) !== key);
  let active = cur.active;
  if (active === key) {
    const next = tabs[Math.min(idx, tabs.length - 1)];
    active = next ? tabKey(next) : null;
  }
  saveOpenFor(locKey, { tabs, active });
}

export function closeAllTabs(locKey) {
  saveOpenFor(locKey, { tabs: [], active: null });
}

export function openFileAt(locKey, path, line = 1, col = 1) {
  openTab(locKey, { kind: "file", path });
  setShared("vsc.jump", { locKey, path, line, col, seq: Date.now() + Math.random() });
}

export function getWrap() {
  return Boolean(shared("vsc.wrap"));
}

export function toggleWrap() {
  setShared("vsc.wrap", !getWrap());
}

export function getIndentPref() {
  const p = shared("vsc.indent");
  return p && typeof p.tabSize === "number" ? p : { tabSize: 2, hardTabs: false };
}

export function toggleIndentPref() {
  const cur = getIndentPref();
  const next = cur.tabSize === 2 ? { tabSize: 4, hardTabs: false } : { tabSize: 2, hardTabs: false };
  setShared("vsc.indent", next);
}

export function getDirtyMap() {
  return shared("vsc.dirty") ?? {};
}

export function setDirtyFlag(fullKey, dirty) {
  const cur = { ...(shared("vsc.dirty") ?? {}) };
  if (dirty) cur[fullKey] = true;
  else delete cur[fullKey];
  setShared("vsc.dirty", cur);
}

export function setCursorInfo(info) {
  setShared("vsc.cursor", info);
}

export function getCursorInfo() {
  return shared("vsc.cursor") ?? null;
}

export function setGitSummary(summary) {
  const prev = shared("vsc.git");
  if (
    prev &&
    prev.locKey === summary.locKey &&
    prev.branch === summary.branch &&
    prev.count === summary.count &&
    prev.staged === summary.staged &&
    prev.isRepo === summary.isRepo
  ) {
    return;
  }
  setShared("vsc.git", summary);
}

export function getGitSummary() {
  return shared("vsc.git") ?? null;
}

// Shared git status scan cache (same pattern as builtin files/changes mods)
const GIT_SCANS = globalThis[Symbol.for("vsc.gitScans.v1")] ??= new Map();
export const GIT_READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];

export async function scanGitStatus(cwd, on, force = false) {
  if (!cwd) return { isRepo: false, root: null, branch: null, files: [], marks: {} };
  const k = `${on ?? "local"}::${cwd}`;
  const cached = GIT_SCANS.get(k);
  if (!force && cached && Date.now() - cached.at < 2500) return cached.data;

  const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
  if (!top || top.code !== 0) {
    const data = { isRepo: false, root: null, branch: null, files: [], marks: {} };
    GIT_SCANS.set(k, { at: Date.now(), data });
    return data;
  }
  const root = top.stdout.trim();
  const [brRes, stRes] = await Promise.all([
    exec("git", [...GIT_READ, "rev-parse", "--abbrev-ref", "HEAD"], { cwd: root, on }).catch(() => null),
    exec("git", [...GIT_READ, "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd: root, on }).catch(() => null),
  ]);
  const branch = brRes?.code === 0 ? brRes.stdout.trim() : null;
  const files = [];
  const marks = {};
  if (stRes?.code === 0) {
    for (const entry of stRes.stdout.split("\0").filter(Boolean).slice(0, 1000)) {
      const x = entry[0], y = entry[1], path = entry.slice(3);
      const untracked = x === "?" && y === "?";
      const staged = !untracked && x !== " ";
      const unstaged = untracked || y !== " ";
      const conflict = x === "U" || y === "U" || (x === "A" && y === "A") || (x === "D" && y === "D");
      const status = conflict ? "U" : (x === "D" || y === "D") ? "D" : (untracked || x === "A") ? "A" : "M";
      files.push({ path, x, y, status, staged, unstaged, untracked, conflict });
      marks[`${root}/${path}`] = status;
      // Propagate folder marks upwards
      let dir = path;
      while (dir.includes("/")) {
        dir = dir.slice(0, dir.lastIndexOf("/"));
        const dk = `${root}/${dir}`;
        if (!marks[dk] || marks[dk] === "A") marks[dk] = status;
      }
    }
  }
  const data = { isRepo: true, root, branch, files, marks };
  GIT_SCANS.set(k, { at: Date.now(), data });
  return data;
}

export async function listDir(absPath, on) {
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; [ "$name" = .DS_Store ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 400 ] && break; done; test -d "$1"';
  const r = await exec("sh", ["-c", script, "vsc-ls", absPath], { on });
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list directory");
  const fields = r.stdout.split("\0");
  const out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  }
  out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  return out;
}

export function cleanTitle(s) {
  return (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
}

export function tabDisplayName(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : (prog ?? `Terminal ${tab.index}`);
  if (!lead?.program?.agent) return base;
  const live = cleanTitle(lead.title);
  const isPath = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !isPath && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

export function mac() {
  return window()?.platform === "macos";
}

export function modKeyLabel() {
  return mac() ? "⌘" : "Ctrl+";
}
