// Activity Bar + 4 interactive Sidebar views: Explorer, Search, Source Control, and Spaces & Agents.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { spaces, agents, terminals, run, exec, openOverlay, watchFolder, setAgentOrder, setShared, pickFolder, checking, window } from "herdr";
import {
  C, ICON, fileMeta, activeLocation, isHidden, getView, selectView, getOpenFor, openTab, openFileAt,
  activateTab, closeTab, tabKey, getDirtyMap, getGitSummary, setGitSummary, scanGitStatus, listDir, cleanTitle,
} from "./state.js";

export class Activity {
  render() {
    const view = getView();
    const hidden = isHidden("sidebar");
    const gitCount = getGitSummary()?.count ?? 0;
    const allAgents = agents();
    const blocked = allAgents.filter((a) => a.status === "blocked").length;
    const done = allAgents.filter((a) => a.status === "done").length;
    const working = allAgents.filter((a) => a.status === "working").length;
    const agentBadge = blocked || done || (working > 0 ? working : 0);
    const agentBadgeBg = blocked ? C.red : done ? C.green : C.blue;

    const item = (id, icon, targetView, badge, badgeBg = C.blue) => {
      const on = !hidden && view === targetView;
      return div()
        .id(`act-${id}`)
        .relative()
        .w_full()
        .h(48)
        .flex()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .hover((s) => s.text_color(C.bright))
        .on_click(() => selectView(targetView))
        .when(on, (el) => el.child(div().absolute().left(0).top(0).w(2).h_full().bg(C.bright)))
        .child(svg(ICON(icon)).size(22).text_color(on ? C.bright : "#858585"))
        .when(Boolean(badge), (el) =>
          el.child(
            div()
              .absolute()
              .right(7)
              .bottom(7)
              .min_w(16)
              .h(16)
              .px(4)
              .rounded(8)
              .bg(badgeBg)
              .text_size(10)
              .font_weight(600)
              .text_color(badgeBg === C.green ? "#111111" : C.bright)
              .flex()
              .items_center()
              .justify_center()
              .child(String(badge > 99 ? "99+" : badge)),
          ),
        );
    };

    return v_flex()
      .id("vsc-activity")
      .size_full()
      .bg(C.activity)
      .border_r(1)
      .border_color(C.line)
      .items_center()
      .child(item("explorer", "files", "explorer", 0))
      .child(item("search", "search", "search", 0))
      .child(item("git", "git-branch", "git", gitCount, C.blue))
      .child(item("agents", "layers", "agents", agentBadge, agentBadgeBg))
      .child(div().flex_1())
      .child(
        div()
          .id("act-settings")
          .w_full()
          .h(48)
          .flex()
          .items_center()
          .justify_center()
          .cursor_pointer()
          .text_color("#858585")
          .hover((s) => s.text_color(C.bright))
          .on_click(() => run("app.settings"))
          .child(svg(ICON("settings")).size(21)),
      );
  }
}

export class Sidebar {
  init(_p, cx) {
    this.locKey = null;
    this.cwd = null;
    this.on = null;
    this.tree = new Map();
    this.expanded = new Set();
    this.pendingDirs = new Set();
    this.savedExpanded = new Map();
    this.treeError = null;
    this.treeLoading = false;
    this.openEditorsCollapsed = false;
    this.filesCollapsed = false;
    this.spacesCollapsed = false;

    // Git state
    this.git = { isRepo: false, root: null, branch: null, files: [], marks: {} };
    this.gitBusy = false;
    this.gitNote = null;
    this.commitMsg = "";
    this.commitInput = InputState.new({ placeholder: "Message (Enter to commit)" });
    this.commitInput.on("change", (_e, cx) => {
      this.commitMsg = this.commitInput.value();
      cx.notify();
    });
    this.commitInput.on("submit", (_e, cx) => this.commit(cx));

    // Search state
    this.searchQuery = "";
    this.searchCase = false;
    this.searchRegex = false;
    this.searchResults = [];
    this.searchTotal = 0;
    this.searchRunning = false;
    this.searchError = null;
    this.searchSeq = 0;
    this.searchInput = InputState.new({ placeholder: "Search in files (Enter)" });
    this.searchInput.on("change", (_e, cx) => {
      this.searchQuery = this.searchInput.value();
      cx.notify();
    });
    this.searchInput.on("submit", (_e, cx) => this.runSearch(cx));

    this.watch = null;
    this.dirtyAt = 0;

    if (!checking()) {
      this.syncLocation(cx, true);
      cx.timer.every(3500, (cx) => this.poll(cx));
    }
  }

  poll(cx) {
    if (window()?.visible === false) return;
    const loc = activeLocation();
    if (loc.key !== this.locKey) {
      this.syncLocation(cx, true);
      return;
    }
    if (this.dirtyAt > 0 || getView() === "git") {
      this.dirtyAt = 0;
      this.refreshAll(cx, true);
    }
  }

  startWatch(cwd, on, locKey, cx) {
    this.watch?.cancel();
    this.watch = null;
    if (!cwd || on) return;
    const w = { cancelled: false, pending: null, cancel() { this.cancelled = true; this.pending?.cancel(); } };
    this.watch = w;
    cx.spawn(async (cx) => {
      try {
        while (!w.cancelled && this.locKey === locKey) {
          w.pending = watchFolder(cwd);
          const changed = await w.pending;
          if (w.cancelled || this.locKey !== locKey) break;
          if (changed.length) {
            this.dirtyAt = Date.now();
            this.refreshAll(cx, true);
          }
        }
      } catch {
        // Watch failed (too many dirs etc.); timer poll still works
      }
    });
  }

  syncLocation(cx, force = false) {
    const loc = activeLocation();
    if (!force && loc.key === this.locKey) return;
    if (this.locKey) this.savedExpanded.set(this.locKey, new Set(this.expanded));
    this.locKey = loc.key;
    this.cwd = loc.cwd;
    this.on = loc.on;
    this.expanded = new Set(this.savedExpanded.get(loc.key) ?? []);
    this.tree = new Map();
    this.pendingDirs = new Set();
    this.treeError = null;
    this.gitNote = null;
    this.searchResults = [];
    this.searchTotal = 0;
    this.searchError = null;
    this.startWatch(loc.cwd, loc.on, loc.key, cx);
    this.refreshAll(cx, true);
  }

  refreshAll(cx, forceGit = false) {
    const locKey = this.locKey, cwd = this.cwd, on = this.on;
    if (!cwd) {
      this.tree = new Map();
      this.git = { isRepo: false, root: null, branch: null, files: [], marks: {} };
      setGitSummary({ locKey, branch: null, count: 0, staged: 0, isRepo: false });
      cx.notify();
      return;
    }
    this.treeLoading = true;
    cx.spawn(async (cx) => {
      try {
        const dirsToLoad = ["", ...this.expanded];
        for (const dir of dirsToLoad) {
          if (this.locKey !== locKey) return;
          const abs = dir ? `${cwd}/${dir}` : cwd;
          try {
            const entries = await listDir(abs, on);
            if (this.locKey !== locKey) return;
            this.tree.set(dir, entries);
          } catch (e) {
            if (dir === "") this.treeError = String(e);
            else { this.expanded.delete(dir); this.tree.delete(dir); }
          }
        }
        const g = await scanGitStatus(cwd, on, forceGit);
        if (this.locKey !== locKey) return;
        this.git = g;
        setGitSummary({
          locKey,
          branch: g.branch,
          count: g.files.length,
          staged: g.files.filter((f) => f.staged).length,
          isRepo: g.isRepo,
        });
        this.treeError = null;
      } finally {
        if (this.locKey === locKey) this.treeLoading = false;
        cx.notify();
      }
    });
  }

  toggleDir(path, cx) {
    if (this.expanded.has(path)) {
      for (const p of [...this.expanded]) {
        if (p === path || p.startsWith(path + "/")) {
          this.expanded.delete(p);
          this.tree.delete(p);
        }
      }
      cx.notify();
      return;
    }
    this.expanded.add(path);
    if (!this.tree.has(path) && !this.pendingDirs.has(path)) {
      const locKey = this.locKey, cwd = this.cwd, on = this.on;
      this.pendingDirs.add(path);
      cx.spawn(async (cx) => {
        try {
          const entries = await listDir(`${cwd}/${path}`, on);
          if (this.locKey === locKey && this.expanded.has(path)) {
            this.tree.set(path, entries);
          }
        } catch {}
        finally {
          this.pendingDirs.delete(path);
          cx.notify();
        }
      });
    }
    cx.notify();
  }

  collapseAll(cx) {
    this.expanded.clear();
    const root = this.tree.get("");
    this.tree.clear();
    if (root) this.tree.set("", root);
    cx.notify();
  }

  runSearch(cx) {
    const q = this.searchQuery.trim();
    const locKey = this.locKey, cwd = this.cwd, on = this.on;
    this.searchSeq++;
    const seq = this.searchSeq;
    if (!q || !cwd) {
      this.searchResults = [];
      this.searchTotal = 0;
      this.searchError = null;
      this.searchRunning = false;
      cx.notify();
      return;
    }
    this.searchRunning = true;
    this.searchError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const args = ["-n", "--column", "--no-heading", "--color=never", "--max-count=30", "--max-filesize=1M"];
        if (!this.searchCase) args.push("-i");
        if (!this.searchRegex) args.push("-F");
        args.push("--", q, ".");
        let r = await exec("rg", args, { cwd, on }).catch(() => null);
        if (!r || (r.code > 1 && r.stderr.includes("not found"))) {
          const gargs = ["-rnI", "--exclude-dir=.git", "--exclude-dir=node_modules"];
          if (!this.searchCase) gargs.push("-i");
          if (!this.searchRegex) gargs.push("-F");
          gargs.push("--", q, ".");
          r = await exec("grep", gargs, { cwd, on }).catch(() => null);
        }
        if (this.searchSeq !== seq || this.locKey !== locKey) return;
        const grouped = new Map();
        let total = 0;
        if (r && (r.code === 0 || r.stdout)) {
          for (const line of r.stdout.split("\n")) {
            if (!line) continue;
            // path:line:col:text  or  path:line:text
            const m = /^(?:\.\/)?([^:]+):(\d+):(?:(\d+):)?(.*)$/.exec(line);
            if (!m) continue;
            const path = m[1], lnum = Number(m[2]), col = m[3] ? Number(m[3]) : 1, text = m[4].trim();
            if (!grouped.has(path)) grouped.set(path, []);
            grouped.get(path).push({ line: lnum, col, text: text.slice(0, 140) });
            total++;
            if (total >= 300) break;
          }
        }
        this.searchResults = [...grouped.entries()].map(([path, matches]) => ({ path, matches }));
        this.searchTotal = total;
      } catch (e) {
        if (this.searchSeq === seq) this.searchError = String(e);
      } finally {
        if (this.searchSeq === seq) this.searchRunning = false;
        cx.notify();
      }
    });
  }

  gitStage(path, unstage, cx) {
    if (!this.git.root || this.gitBusy) return;
    const root = this.git.root, on = this.on;
    this.gitBusy = true;
    this.gitNote = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const args = unstage ? ["reset", "HEAD", "--", path] : ["add", "--", path];
        const r = await exec("git", args, { cwd: root, on });
        if (r.code !== 0) this.gitNote = (r.stderr || r.stdout).trim();
      } catch (e) {
        this.gitNote = String(e);
      } finally {
        this.gitBusy = false;
        this.refreshAll(cx, true);
      }
    });
  }

  commit(cx) {
    const msg = this.commitMsg.trim();
    if (!msg || !this.git.root || this.gitBusy) return;
    const root = this.git.root, on = this.on;
    const hasStaged = this.git.files.some((f) => f.staged);
    this.gitBusy = true;
    this.gitNote = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (!hasStaged) {
          const addRes = await exec("git", ["add", "-A"], { cwd: root, on });
          if (addRes.code !== 0) throw new Error((addRes.stderr || addRes.stdout).trim());
        }
        const r = await exec("git", ["commit", "-m", msg], { cwd: root, on });
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        this.commitMsg = "";
        this.commitInput.set_value("");
        this.gitNote = "Committed successfully";
      } catch (e) {
        this.gitNote = String(e);
      } finally {
        this.gitBusy = false;
        this.refreshAll(cx, true);
      }
    });
  }

  sectionHead(id, title, collapsed, onToggle, actions = []) {
    return h_flex()
      .id(id)
      .h(22)
      .flex_none()
      .px(6)
      .gap(4)
      .items_center()
      .bg("#252526")
      .border_t(1)
      .border_color(C.line)
      .cursor_pointer()
      .hover((s) => s.bg(C.hover))
      .on_click(onToggle)
      .child(svg(ICON(collapsed ? "chevron-right" : "chevron-down")).size(13).text_color(C.text))
      .child(div().flex_1().truncate().text_size(11).font_weight(700).text_color(C.text).child(title))
      .children(actions);
  }

  tinyBtn(id, iconPath, onClick) {
    const src = iconPath.includes("/") ? iconPath : ICON(iconPath);
    return div()
      .id(id)
      .size(20)
      .rounded(4)
      .flex()
      .items_center()
      .justify_center()
      .cursor_pointer()
      .text_color(C.muted)
      .hover((s) => s.bg("#ffffff1a").text_color(C.bright))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((e, cx) => { cx.stop_propagation(); onClick(e, cx); })
      .child(svg(src).size(13));
  }

  treeRows(dir, depth, out, activePath, dirtyMap) {
    if (out.length > 800 || depth > 24) return out;
    const entries = this.tree.get(dir) ?? [];
    for (const e of entries) {
      if (out.length > 800) break;
      const path = dir ? `${dir}/${e.name}` : e.name;
      const open = this.expanded.has(path);
      const isSelected = !e.dir && activePath === path;
      const absPath = this.cwd ? `${this.cwd}/${path}` : path;
      const mark = this.git.marks[absPath];
      const markColor = mark === "A" ? C.green : mark === "D" || mark === "U" ? C.red : mark === "M" ? C.yellow : null;
      const meta = e.dir ? null : fileMeta(path);
      const isDirty = Boolean(dirtyMap[`${this.locKey}::${path}`]);

      out.push(
        h_flex()
          .id(`exp-${path}`)
          .h(22)
          .flex_none()
          .pl(8 + depth * 12)
          .pr(8)
          .gap(5)
          .items_center()
          .text_size(12.5)
          .cursor_pointer()
          .bg(isSelected ? C.select : "#00000000")
          .text_color(isSelected ? C.bright : (markColor ?? C.text))
          .hover((s) => s.bg(isSelected ? C.select : C.hover))
          .drag_paths([absPath], { on: this.on })
          .on_click((_ev, cx) => {
            if (e.dir) this.toggleDir(path, cx);
            else openTab(this.locKey, { kind: "file", path });
          })
          .child(
            e.dir
              ? svg(ICON(open ? "chevron-down" : "chevron-right")).size(13).flex_none().text_color(C.muted)
              : div().w(13).flex_none(),
          )
          .when(e.dir, (el) => el.child(svg(ICON("folder")).size(13).flex_none().text_color(open ? "#dcb67a" : "#c09553")))
          .when(!e.dir, (el) => el.child(div().w(16).flex_none().text_size(9.5).font_weight(700).text_color(meta.color).child(meta.icon)))
          .child(div().flex_1().min_w(0).truncate().child(e.name))
          .when(isDirty, (el) => el.child(div().size(6).rounded(3).bg(C.bright).flex_none()))
          .when(Boolean(mark) && !e.dir, (el) => el.child(div().text_size(10.5).font_weight(600).text_color(markColor).child(mark))),
      );
      if (e.dir && open) this.treeRows(path, depth + 1, out, activePath, dirtyMap);
    }
    return out;
  }

  renderExplorer(cx) {
    const loc = activeLocation();
    const open = getOpenFor(loc.key);
    const activePath = open.active?.startsWith("file:") ? open.active.slice(5) : null;
    const dirtyMap = getDirtyMap();
    const allSpaces = spaces();

    return v_flex()
      .size_full()
      .min_h(0)
      .child(
        h_flex()
          .h(34)
          .flex_none()
          .px(14)
          .items_center()
          .child(div().flex_1().text_size(11).font_weight(600).text_color(C.muted).child("EXPLORER"))
          .child(this.tinyBtn("exp-refresh", "mods/vsc/refresh.svg", (_e, cx) => this.refreshAll(cx, true)))
          .child(this.tinyBtn("exp-collapse", "minus", (_e, cx) => this.collapseAll(cx)))
          .child(
            this.tinyBtn("exp-open-dir", "folder-plus", () => {
              pickFolder({ prompt: "Open Folder" }).then((folder) => {
                if (folder) run("space.new", { folder });
              }).catch(() => {});
            }),
          ),
      )
      .when(open.tabs.length > 0, (el) =>
        el
          .child(
            this.sectionHead("sec-open", `OPEN EDITORS (${open.tabs.length})`, this.openEditorsCollapsed, (_e, cx) => {
              this.openEditorsCollapsed = !this.openEditorsCollapsed;
              cx.notify();
            }),
          )
          .when(!this.openEditorsCollapsed, (el2) =>
            el2.child(
              v_flex()
                .max_h(132)
                .id("open-editors-list")
                .overflow_y_scrollbar()
                .children(
                  open.tabs.map((t) => {
                    const k = tabKey(t);
                    const on = open.active === k;
                    const name = t.path.split("/").pop();
                    const meta = fileMeta(t.path);
                    const dirty = t.kind === "file" && Boolean(dirtyMap[`${loc.key}::${t.path}`]);
                    return h_flex()
                      .id(`oe-${k}`)
                      .h(22)
                      .flex_none()
                      .px(12)
                      .gap(6)
                      .items_center()
                      .text_size(12)
                      .cursor_pointer()
                      .bg(on ? C.select : "#00000000")
                      .text_color(on ? C.bright : C.text)
                      .hover((s) => s.bg(on ? C.select : C.hover))
                      .on_click(() => activateTab(loc.key, k))
                      .child(
                        div()
                          .id(`oe-x-${k}`)
                          .w(14)
                          .text_size(12)
                          .text_color(C.dim)
                          .hover((s) => s.text_color(C.bright))
                          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                          .on_click((_e, cx) => { cx.stop_propagation(); closeTab(loc.key, k); })
                          .child(dirty ? "●" : "×"),
                      )
                      .child(div().w(16).text_size(9.5).font_weight(700).text_color(meta.color).child(t.kind === "diff" ? "±" : meta.icon))
                      .child(div().flex_1().min_w(0).truncate().child(t.kind === "diff" ? `${name} (Diff)` : name));
                  }),
                ),
            ),
          ),
      )
      .child(
        this.sectionHead(
          "sec-files",
          (loc.space?.name ?? "WORKSPACE").toUpperCase() + (loc.on ? `  [${loc.on}]` : ""),
          this.filesCollapsed,
          (_e, cx) => { this.filesCollapsed = !this.filesCollapsed; cx.notify(); },
        ),
      )
      .when(!this.filesCollapsed, (el) =>
        el.child(
          v_flex()
            .id("vsc-file-tree")
            .flex_1()
            .min_h(0)
            .overflow_y_scrollbar()
            .py(2)
            .children(this.treeRows("", 0, [], activePath, dirtyMap))
            .when(Boolean(this.treeError) || !this.tree.get("")?.length, (el2) =>
              el2.child(
                div()
                  .p(12)
                  .text_size(12)
                  .text_color(C.dim)
                  .child(this.treeError || (this.treeLoading ? "Loading workspace…" : loc.cwd ? "Empty folder" : "No active folder")),
              ),
            ),
        ),
      )
      .child(
        this.sectionHead(
          "sec-spaces-mini",
          `SPACES (${allSpaces.length})`,
          this.spacesCollapsed,
          (_e, cx) => { this.spacesCollapsed = !this.spacesCollapsed; cx.notify(); },
          [this.tinyBtn("exp-new-space", "plus", () => run("space.new"))],
        ),
      )
      .when(!this.spacesCollapsed, (el) =>
        el.child(
          v_flex()
            .id("vsc-spaces-mini")
            .max_h(140)
            .overflow_y_scrollbar()
            .py(2)
            .children(
              allSpaces.map((sp) => {
                const stColor = sp.status === "blocked" ? C.red : sp.status === "done" ? C.green : sp.status === "working" ? "#3794ff" : null;
                return h_flex()
                  .id(`msp-${sp.id}`)
                  .h(22)
                  .flex_none()
                  .px(12)
                  .gap(6)
                  .items_center()
                  .text_size(12)
                  .cursor_pointer()
                  .bg(sp.active ? C.select : "#00000000")
                  .text_color(sp.active ? C.bright : C.text)
                  .hover((s) => s.bg(sp.active ? C.select : C.hover))
                  .on_click(() => run("space.select", { id: sp.id }))
                  .on_mouse_down("right", (_e, cx) => {
                    cx.stop_propagation();
                    openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "space", target: { id: sp.id } } });
                  })
                  .child(svg(ICON(sp.machine ? "server" : "folder")).size(12).flex_none().text_color(sp.active ? C.blue : C.dim))
                  .child(div().flex_1().min_w(0).truncate().child(sp.name))
                  .when(Boolean(sp.branch), (el2) => el2.child(div().max_w(70).truncate().text_size(10.5).text_color(C.dim).child(sp.branch)))
                  .when(sp.status === "working", (el2) => el2.child(svg(ICON("spinner")).size(11).text_color("#3794ff").spin(900)))
                  .when(sp.status === "blocked" || sp.status === "done", (el2) => el2.child(div().size(6).rounded(3).bg(stColor)));
              }),
            ),
        ),
      );
  }

  renderSearch(cx) {
    const loc = activeLocation();
    const togglePill = (id, label, on, fn) =>
      div()
        .id(id)
        .px(5)
        .h(20)
        .rounded(3)
        .flex()
        .items_center()
        .text_size(11)
        .font_weight(600)
        .cursor_pointer()
        .bg(on ? C.selectFocus : "#00000000")
        .border_1()
        .border_color(on ? C.blue : "#00000000")
        .text_color(on ? C.bright : C.muted)
        .hover((s) => s.bg(on ? C.selectFocus : C.hover))
        .on_click(fn)
        .child(label);

    return v_flex()
      .size_full()
      .min_h(0)
      .child(
        h_flex()
          .h(34)
          .flex_none()
          .px(14)
          .items_center()
          .child(div().flex_1().text_size(11).font_weight(600).text_color(C.muted).child("SEARCH")),
      )
      .child(
        v_flex()
          .px(10)
          .pb(8)
          .gap(6)
          .child(
            h_flex()
              .h(28)
              .px(8)
              .gap(4)
              .rounded(3)
              .bg(C.inputBg)
              .border_1()
              .border_color("#4b4b4b")
              .items_center()
              .child(Input.new(this.searchInput).flex_1().h_full().text_size(12.5).text_color(C.bright))
              .child(togglePill("sr-case", "Aa", this.searchCase, (_e, cx) => { this.searchCase = !this.searchCase; this.runSearch(cx); }))
              .child(togglePill("sr-re", ".*", this.searchRegex, (_e, cx) => { this.searchRegex = !this.searchRegex; this.runSearch(cx); })),
          )
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .child(
                div()
                  .id("sr-go")
                  .px(10)
                  .h(22)
                  .rounded(3)
                  .bg(C.accent)
                  .text_size(11.5)
                  .text_color(C.bright)
                  .flex()
                  .items_center()
                  .cursor_pointer()
                  .hover((s) => s.bg(C.accentHover))
                  .on_click((_e, cx) => this.runSearch(cx))
                  .child(this.searchRunning ? "Searching…" : "Search"),
              )
              .child(
                div()
                  .text_size(11)
                  .text_color(C.dim)
                  .child(
                    this.searchError
                      ? this.searchError
                      : this.searchResults.length
                        ? `${this.searchTotal} results in ${this.searchResults.length} files`
                        : this.searchQuery.trim() && !this.searchRunning
                          ? "No results"
                          : "Press Enter to search",
                  ),
              ),
          ),
      )
      .child(
        v_flex()
          .id("vsc-search-results")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .border_t(1)
          .border_color(C.line)
          .children(
            this.searchResults.flatMap((group) => {
              const name = group.path.split("/").pop();
              const dir = group.path.includes("/") ? group.path.slice(0, group.path.lastIndexOf("/")) : "";
              const meta = fileMeta(group.path);
              return [
                h_flex()
                  .id(`srg-${group.path}`)
                  .h(22)
                  .flex_none()
                  .px(10)
                  .gap(5)
                  .items_center()
                  .text_size(12)
                  .cursor_pointer()
                  .hover((s) => s.bg(C.hover))
                  .on_click(() => openFileAt(loc.key, group.path, group.matches[0]?.line ?? 1, 1))
                  .child(div().w(15).text_size(9.5).font_weight(700).text_color(meta.color).child(meta.icon))
                  .child(div().font_weight(600).text_color(C.bright).child(name))
                  .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(C.dim).child(dir))
                  .child(div().px(5).rounded(8).bg(C.badgeBg).text_size(10).text_color(C.bright).child(String(group.matches.length))),
                ...group.matches.map((m, idx) =>
                  h_flex()
                    .id(`srm-${group.path}-${m.line}-${idx}`)
                    .h(20)
                    .flex_none()
                    .pl(28)
                    .pr(10)
                    .gap(6)
                    .items_center()
                    .text_size(11.5)
                    .cursor_pointer()
                    .text_color(C.muted)
                    .hover((s) => s.bg(C.hover).text_color(C.bright))
                    .on_click(() => openFileAt(loc.key, group.path, m.line, m.col))
                    .child(div().w(28).flex_none().text_right().text_size(10.5).text_color(C.dim).child(String(m.line)))
                    .child(div().flex_1().min_w(0).truncate().child(m.text)),
                ),
              ];
            }),
          ),
      );
  }

  renderGit(cx) {
    const loc = activeLocation();
    const staged = this.git.files.filter((f) => f.staged);
    const unstaged = this.git.files.filter((f) => f.unstaged);
    const canCommit = Boolean(this.commitMsg.trim() && this.git.isRepo && this.git.files.length && !this.gitBusy);

    const fileRow = (f, isStaged) => {
      const parts = f.path.split("/");
      const name = parts.pop();
      const dir = parts.join("/");
      const color = f.status === "A" ? C.green : f.status === "D" || f.status === "U" ? C.red : C.yellow;
      return h_flex()
        .id(`git-${isStaged ? "s" : "u"}-${f.path}`)
        .h(24)
        .flex_none()
        .px(10)
        .gap(6)
        .items_center()
        .text_size(12)
        .cursor_pointer()
        .hover((s) => s.bg(C.hover))
        .on_click(() => openTab(loc.key, { kind: "diff", path: f.path, staged: isStaged }))
        .child(div().w(12).flex_none().text_size(11).font_weight(700).text_color(color).child(f.status))
        .child(div().text_color(C.text).truncate().child(name))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(C.dim).child(dir))
        .child(
          div()
            .id(`git-open-${isStaged ? "s" : "u"}-${f.path}`)
            .px(4)
            .rounded(3)
            .text_size(10.5)
            .text_color(C.dim)
            .hover((s) => s.bg("#ffffff1a").text_color(C.bright))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); openTab(loc.key, { kind: "file", path: f.path }); })
            .child("↗"),
        )
        .child(
          div()
            .id(`git-act-${isStaged ? "s" : "u"}-${f.path}`)
            .px(5)
            .rounded(3)
            .text_size(12)
            .font_weight(700)
            .text_color(C.muted)
            .hover((s) => s.bg("#ffffff1a").text_color(C.bright))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); this.gitStage(f.path, isStaged, cx); })
            .child(isStaged ? "−" : "+"),
        );
    };

    return v_flex()
      .size_full()
      .min_h(0)
      .child(
        h_flex()
          .h(34)
          .flex_none()
          .px(14)
          .items_center()
          .gap(6)
          .child(div().flex_1().text_size(11).font_weight(600).text_color(C.muted).child("SOURCE CONTROL"))
          .when(Boolean(this.git.branch), (el) => el.child(div().text_size(11).text_color(C.dim).child(this.git.branch)))
          .child(this.tinyBtn("git-graph", "mods/git-graph/icons/graph.svg", () => {
            const folder = this.git.root ?? loc.cwd;
            setShared("vsc.graphLocation", { space: loc.spaceId, folder, on: loc.on });
            run("tab.new", { name: "Git Graph", space: loc.spaceId, mod: "git-graph", props: { folder, on: loc.on } });
          }))
          .child(this.tinyBtn("git-refresh", "mods/vsc/refresh.svg", (_e, cx) => this.refreshAll(cx, true))),
      )
      .when(this.git.isRepo, (el) =>
        el
          .child(
            v_flex()
              .px(10)
              .pb(8)
              .gap(6)
              .child(
                div()
                  .id("git-msg-box")
                  .h(28)
                  .px(8)
                  .rounded(3)
                  .bg(C.inputBg)
                  .border_1()
                  .border_color("#4b4b4b")
                  .flex()
                  .items_center()
                  .child(Input.new(this.commitInput).w_full().h_full().text_size(12).text_color(C.bright)),
              )
              .child(
                div()
                  .id("git-commit-btn")
                  .h(26)
                  .rounded(3)
                  .flex()
                  .items_center()
                  .justify_center()
                  .text_size(12)
                  .font_weight(600)
                  .bg(canCommit ? C.accent : "#3a3d41")
                  .text_color(canCommit ? C.bright : C.dim)
                  .when(canCommit, (b) => b.cursor_pointer().hover((s) => s.bg(C.accentHover)).on_click((_e, cx) => this.commit(cx)))
                  .child(this.gitBusy ? "Working…" : staged.length ? `Commit Staged (${staged.length})` : `Commit All (${this.git.files.length})`),
              )
              .when(Boolean(this.gitNote), (n) => n.child(div().text_size(11).text_color(this.gitNote.includes("success") ? C.green : C.red).child(this.gitNote))),
          )
          .child(
            v_flex()
              .id("vsc-git-list")
              .flex_1()
              .min_h(0)
              .overflow_y_scrollbar()
              .border_t(1)
              .border_color(C.line)
              .when(staged.length > 0, (s) =>
                s
                  .child(div().px(10).py(5).text_size(10.5).font_weight(700).text_color(C.muted).child(`STAGED CHANGES (${staged.length})`))
                  .children(staged.map((f) => fileRow(f, true))),
              )
              .when(unstaged.length > 0, (u) =>
                u
                  .child(div().px(10).py(5).text_size(10.5).font_weight(700).text_color(C.muted).child(`CHANGES (${unstaged.length})`))
                  .children(unstaged.map((f) => fileRow(f, false))),
              )
              .when(this.git.files.length === 0, (e) =>
                e.child(div().p(12).text_size(12).text_color(C.dim).child("Working tree clean")),
              ),
          ),
      )
      .when(!this.git.isRepo, (el) =>
        el.child(div().p(14).text_size(12).text_color(C.dim).child(loc.cwd ? "Current folder is not a Git repository." : "No workspace folder open.")),
      );
  }

  renderAgents() {
    const allSpaces = spaces();
    const allAgents = agents();
    const live = terminals().filter((t) => t.state === "live");
    const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
    const sorted = [...allAgents].sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || ((RANK[b.status] ?? 0) - (RANK[a.status] ?? 0)) || (b.seq - a.seq));
    setAgentOrder(sorted.map((a) => a.address));

    const kidsOf = (addr) => live.filter((t) => t.parent === addr);

    return v_flex()
      .size_full()
      .min_h(0)
      .child(
        h_flex()
          .h(34)
          .flex_none()
          .px(14)
          .items_center()
          .gap(4)
          .child(div().flex_1().text_size(11).font_weight(600).text_color(C.muted).child("SPACES & AGENTS"))
          .child(this.tinyBtn("ag-new-agent", "plus", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))),
      )
      .child(
        v_flex()
          .id("vsc-agents-scroll")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .child(
            h_flex()
              .h(24)
              .px(10)
              .items_center()
              .border_t(1)
              .border_color(C.line)
              .child(div().flex_1().text_size(10.5).font_weight(700).text_color(C.muted).child(`AGENTS (${sorted.length})`))
              .child(this.tinyBtn("ag-add", "terminal", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))),
          )
          .when(sorted.length === 0, (el) =>
            el.child(div().px(12).py(8).text_size(12).text_color(C.dim).child("No active agents. Click + to start one.")),
          )
          .children(
            sorted.flatMap((a) => {
              const title = cleanTitle(a.pane_name || a.title) || a.program?.name || a.tab_name;
              const stColor = a.status === "blocked" ? C.red : a.status === "done" ? C.green : a.status === "working" ? "#3794ff" : C.dim;
              const kids = kidsOf(a.address);
              const pic = a.program?.icon
                ? (a.program.tint ? svg(a.program.icon).size(14).flex_none().text_color(C.muted) : image(a.program.icon).size(14).flex_none())
                : svg(ICON("terminal")).size(14).flex_none().text_color(C.muted);
              return [
                h_flex()
                  .id(`ag-row-${a.address}`)
                  .px(10)
                  .py(6)
                  .gap(8)
                  .items_center()
                  .cursor_pointer()
                  .bg(a.focused ? C.select : "#00000000")
                  .hover((s) => s.bg(a.focused ? C.select : C.hover))
                  .on_click(() => run("agent.focus", { terminal: a.address }))
                  .on_mouse_down("right", (_e, cx) => {
                    cx.stop_propagation();
                    openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "pane", target: { pane: a.pane, terminal: a.address } } });
                  })
                  .child(pic)
                  .child(
                    v_flex()
                      .flex_1()
                      .min_w(0)
                      .child(
                        h_flex()
                          .gap(5)
                          .items_center()
                          .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(a.focused ? C.bright : C.text).child(title))
                          .when(a.pinned, (el) => el.child(svg(ICON("pin")).size(10).text_color(C.dim))),
                      )
                      .child(
                        h_flex()
                          .gap(6)
                          .items_center()
                          .text_size(10.5)
                          .text_color(C.dim)
                          .child(div().truncate().child(`${a.space_name} · ${a.tab_name}`)),
                      ),
                  )
                  .when(a.status === "working", (el) => el.child(svg(ICON("spinner")).size(12).text_color("#3794ff").spin(900)))
                  .when(a.status === "blocked", (el) => el.child(div().px(5).py(1).rounded(3).bg("#f14c4c33").text_size(10).font_weight(600).text_color(C.red).child("Needs")))
                  .when(a.status === "done", (el) => el.child(div().size(7).rounded(4).bg(C.green)))
                  .when(a.status === "idle", (el) => el.child(div().size(6).rounded(3).bg("#555555"))),
                ...kids.map((k) =>
                  h_flex()
                    .id(`ag-kid-${k.address}`)
                    .h(22)
                    .pl(28)
                    .pr(10)
                    .gap(6)
                    .items_center()
                    .text_size(11.5)
                    .text_color(C.muted)
                    .cursor_pointer()
                    .hover((s) => s.bg(C.hover).text_color(C.bright))
                    .on_click(() => run("terminal.peek", { terminal: k.address }))
                    .child(div().text_color(C.dim).child("└"))
                    .child(div().flex_1().min_w(0).truncate().child(k.name || k.program?.name || k.address))
                    .child(div().text_size(10).text_color(k.status === "working" ? "#3794ff" : C.dim).child(k.status ?? "")),
                ),
              ];
            }),
          )
          .child(
            h_flex()
              .mt(6)
              .h(24)
              .px(10)
              .items_center()
              .border_t(1)
              .border_color(C.line)
              .child(div().flex_1().text_size(10.5).font_weight(700).text_color(C.muted).child(`SPACES (${allSpaces.length})`))
              .child(this.tinyBtn("sp-add", "plus", () => run("space.new"))),
          )
          .children(
            allSpaces.map((sp) =>
              h_flex()
                .id(`sp-row-${sp.id}`)
                .px(10)
                .py(5)
                .gap(8)
                .items_center()
                .cursor_pointer()
                .bg(sp.active ? C.select : "#00000000")
                .hover((s) => s.bg(sp.active ? C.select : C.hover))
                .on_click(() => run("space.select", { id: sp.id }))
                .on_mouse_down("right", (_e, cx) => {
                  cx.stop_propagation();
                  openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "space", target: { id: sp.id } } });
                })
                .child(svg(ICON(sp.machine ? "server" : "folder")).size(14).flex_none().text_color(sp.active ? C.blue : C.muted))
                .child(
                  v_flex()
                    .flex_1()
                    .min_w(0)
                    .child(div().truncate().text_size(12.5).text_color(sp.active ? C.bright : C.text).child(sp.name))
                    .child(div().truncate().text_size(10.5).text_color(C.dim).child([sp.machine, sp.branch, `${sp.tabs.length} tab${sp.tabs.length === 1 ? "" : "s"}`].filter(Boolean).join(" · "))),
                ),
            ),
          ),
      );
  }

  render(cx) {
    if (!checking()) {
      const loc = activeLocation();
      if (loc.key !== this.locKey) this.syncLocation(cx, true);
    }
    const view = getView();
    return v_flex()
      .id("vsc-sidebar")
      .size_full()
      .min_h(0)
      .bg(C.side)
      .text_color(C.text)
      .overflow_hidden()
      .child(
        view === "search"
          ? this.renderSearch(cx)
          : view === "git"
            ? this.renderGit(cx)
            : view === "agents"
              ? this.renderAgents()
              : this.renderExplorer(cx),
      );
  }
}
