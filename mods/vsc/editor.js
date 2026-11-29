// Multi-tab Code Editor with editing & save, Markdown preview, Image preview, and Git Diff viewer.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView, ScrollHandle, Scrollbar, v_virtual_list } from "gpui-base";
import { readTextFile, writeTextFile, exec, run, settings, shared, notify, checking } from "herdr";
import {
  C, SYNTAX, ICON, IMAGE_EXTS, fileMeta, activeLocation, isHidden, getOpenFor, openTab,
  activateTab, closeTab, tabKey, getWrap, toggleWrap, getIndentPref, setDirtyFlag,
  setCursorInfo, GIT_READ, modKeyLabel,
} from "./state.js";
import { openQuickOpen } from "./bar.js";

function offsetToLineCol(text, offset) {
  const safe = Math.max(0, Math.min(offset ?? 0, text.length));
  let line = 1, lastNl = -1;
  for (let i = 0; i < safe; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lastNl = i;
    }
  }
  return { line, col: safe - lastNl };
}

function lineColToOffset(text, targetLine, targetCol = 1) {
  if (targetLine <= 1) return Math.max(0, targetCol - 1);
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      if (line === targetLine) {
        return Math.min(text.length, i + Math.max(1, targetCol));
      }
    }
  }
  return text.length;
}

function detectIndent(text) {
  const lines = text.split("\n").slice(0, 120);
  let tabs = 0, s2 = 0, s4 = 0;
  for (const l of lines) {
    if (l.startsWith("\t")) tabs++;
    else if (/^ {4}\S/.test(l)) s4++;
    else if (/^ {2}\S/.test(l)) s2++;
  }
  if (tabs > s2 + s4 && tabs >= 3) return { tabSize: 4, hardTabs: true };
  if (s4 > s2 && s4 >= 3) return { tabSize: 4, hardTabs: false };
  return { tabSize: 2, hardTabs: false };
}

const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - ((s.length - 1) % 4) + 4));

function parseDiffRows(lines) {
  let old = 0, next = 0;
  return lines.map((line) => {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (m) { old = +m[1]; next = +m[2]; return { kind: "@", text: line }; }
    const kind = line[0];
    if (kind === "-") return { kind, num: old++, text: untab(line.slice(1)) || " " };
    if (kind === "+") return { kind, num: next++, text: untab(line.slice(1)) || " " };
    if (kind === " ") { old++; return { kind, num: next++, text: untab(line.slice(1)) || " " }; }
    return { kind: "", text: line };
  });
}

export class EditorPane {
  init(_p, cx) {
    this.docs = new Map(); // `${locKey}::${tabKey}` -> doc object
    this.tabScroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.mdPreview = new Set();
    this.lastJumpSeq = 0;
    this.lastWrap = getWrap();
    this.lastIndent = JSON.stringify(getIndentPref());
    this.welcomeFiles = [];
    this.welcomeLoc = null;
    this.saving = false;
    this.statusMsg = null;

    if (!checking()) {
      this.loadWelcomeSuggestions(cx);
      cx.timer.every(350, (cx) => this.pollCursor(cx));
    }
  }

  docId(locKey, tKey) {
    return `${locKey}::${tKey}`;
  }

  activeDoc() {
    const loc = activeLocation();
    const open = getOpenFor(loc.key);
    if (!open.active) return null;
    return this.docs.get(this.docId(loc.key, open.active)) ?? null;
  }

  pollCursor(cx) {
    const doc = this.activeDoc();
    if (!doc || doc.kind !== "file" || !doc.state) return;
    try {
      const sel = doc.state.selected_range();
      const val = doc.state.value();
      const pos = offsetToLineCol(val, sel.end);
      const selLen = Math.abs((sel.end ?? 0) - (sel.start ?? 0));
      if (pos.line !== doc.line || pos.col !== doc.col || selLen !== doc.selLen) {
        doc.line = pos.line;
        doc.col = pos.col;
        doc.selLen = selLen;
        this.publishCursor(doc);
        cx.notify();
      }
    } catch {}
  }

  publishCursor(doc) {
    if (!doc) {
      setCursorInfo(null);
      return;
    }
    const meta = fileMeta(doc.path);
    setCursorInfo({
      path: doc.path,
      kind: doc.kind,
      line: doc.line ?? 1,
      col: doc.col ?? 1,
      sel: doc.selLen ?? 0,
      lang: meta.label,
      eol: doc.eol ?? "LF",
      tabSize: doc.tabSize ?? 2,
      hardTabs: Boolean(doc.hardTabs),
      dirty: Boolean(doc.dirty),
      readonly: Boolean(doc.readonly),
    });
  }

  loadWelcomeSuggestions(cx) {
    const loc = activeLocation();
    if (!loc.cwd || this.welcomeLoc === loc.key) return;
    this.welcomeLoc = loc.key;
    this.welcomeFiles = [];
    cx.spawn(async (cx) => {
      const candidates = ["README.md", "package.json", "Cargo.toml", "pyproject.toml", "AGENTS.md", "Makefile"];
      const found = [];
      for (const name of candidates) {
        const t = await readTextFile(`${loc.cwd}/${name}`, { on: loc.on }).catch(() => null);
        if (t !== null) found.push(name);
        if (found.length >= 4) break;
      }
      if (this.welcomeLoc === loc.key) {
        this.welcomeFiles = found;
        cx.notify();
      }
    });
  }

  ensureLoaded(loc, tab, cx) {
    const k = tabKey(tab);
    const id = this.docId(loc.key, k);
    let doc = this.docs.get(id);
    if (doc) return doc;

    doc = {
      id,
      locKey: loc.key,
      cwd: loc.cwd,
      on: loc.on,
      kind: tab.kind,
      path: tab.path,
      staged: Boolean(tab.staged),
      loading: true,
      error: null,
      state: null,
      savedText: null,
      dirty: false,
      readonly: Boolean(loc.on),
      isImage: false,
      absPath: loc.cwd ? `${loc.cwd}/${tab.path}` : tab.path,
      eol: "LF",
      tabSize: 2,
      hardTabs: false,
      line: 1,
      col: 1,
      selLen: 0,
      diffRows: [],
      diffLongest: 0,
    };
    this.docs.set(id, doc);

    if (checking()) {
      doc.loading = false;
      return doc;
    }

    if (tab.kind === "diff") {
      this.loadDiff(doc, cx);
    } else {
      this.loadFile(doc, cx);
    }
    return doc;
  }

  loadFile(doc, cx) {
    const ext = doc.path.includes(".") ? doc.path.split(".").pop().toLowerCase() : "";
    if (!doc.on && IMAGE_EXTS.has(ext)) {
      doc.isImage = true;
      doc.loading = false;
      doc.readonly = true;
      this.publishCursor(doc);
      return;
    }
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(doc.absPath, { on: doc.on });
        if (this.docs.get(doc.id) !== doc) return;
        if (text === null) {
          doc.error = `File not found: ${doc.path}`;
          return;
        }
        if (text.includes("\0")) {
          doc.error = "Binary file cannot be displayed in the text editor.";
          return;
        }
        const truncated = text.length > 400000;
        const display = truncated ? text.slice(0, 400000) + "\n… (file truncated, read-only)" : text;
        doc.savedText = text;
        doc.readonly = Boolean(doc.on) || truncated;
        doc.eol = text.includes("\r\n") ? "CRLF" : "LF";
        const indent = detectIndent(text);
        doc.tabSize = indent.tabSize;
        doc.hardTabs = indent.hardTabs;
        const meta = fileMeta(doc.path);
        const s = settings();
        doc.state?.release();
        doc.state = EditorState.new({
          language: meta.lang,
          value: display,
          readonly: doc.readonly,
          soft_wrap: getWrap(),
          line_numbers: true,
          folding: true,
          tab_size: doc.tabSize,
          hard_tabs: doc.hardTabs,
          font_family: s.font_family ?? "JetBrains Mono",
          font_size: s.font_size ?? 13,
          syntax: SYNTAX,
        });
        doc.state.on("change", (_e, cx) => {
          if (doc.readonly) return;
          const nowDirty = doc.state.value() !== doc.savedText;
          if (nowDirty !== doc.dirty) {
            doc.dirty = nowDirty;
            setDirtyFlag(`${doc.locKey}::${doc.path}`, nowDirty);
            this.publishCursor(doc);
            cx.notify();
          }
        });
        this.applyPendingJump(doc);
        this.publishCursor(doc);
      } catch (e) {
        if (this.docs.get(doc.id) === doc) doc.error = `Cannot open file: ${e}`;
      } finally {
        doc.loading = false;
        cx.notify();
      }
    });
  }

  loadDiff(doc, cx) {
    cx.spawn(async (cx) => {
      try {
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: doc.cwd, on: doc.on });
        if (top.code !== 0) {
          doc.error = "Not inside a Git repository.";
          return;
        }
        const root = top.stdout.trim();
        const args = doc.staged
          ? [...GIT_READ, "diff", "--cached", "--no-ext-diff", "--no-textconv", "--no-color", "--", doc.path]
          : [...GIT_READ, "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--", doc.path];
        const r = await exec("git", args, { cwd: root, on: doc.on });
        let lines = [];
        if (r.code === 0 && r.stdout.trim()) {
          const all = r.stdout.replace(/\n$/, "").split("\n");
          const first = all.findIndex((l) => l.startsWith("@@"));
          lines = first >= 0 ? all.slice(first) : all;
        } else {
          // Possibly an untracked file — show whole file as additions
          const text = await readTextFile(`${root}/${doc.path}`, { on: doc.on }).catch(() => null);
          if (text === null) lines = ["No diff available (file may be deleted or binary)."];
          else if (text.includes("\0")) lines = ["Binary file changed."];
          else {
            const raw = text.slice(0, 300000).replace(/\n$/, "").split("\n").slice(0, 1500);
            lines = [`@@ -0,0 +1,${raw.length} @@ (untracked file)`, ...raw.map((l) => `+${l}`)];
          }
        }
        if (this.docs.get(doc.id) !== doc) return;
        doc.diffRows = parseDiffRows(lines.slice(0, 2000));
        doc.diffLongest = Math.max(40, ...doc.diffRows.map((x) => x.text.length));
        this.publishCursor(doc);
      } catch (e) {
        if (this.docs.get(doc.id) === doc) doc.error = `Cannot load diff: ${e}`;
      } finally {
        doc.loading = false;
        cx.notify();
      }
    });
  }

  applyPendingJump(doc) {
    const j = shared("vsc.jump");
    if (!j || j.seq === this.lastJumpSeq) return;
    if (j.locKey !== doc.locKey || j.path !== doc.path || !doc.state) return;
    this.lastJumpSeq = j.seq;
    const val = doc.state.value();
    const off = lineColToOffset(val, j.line ?? 1, j.col ?? 1);
    doc.state.set_selected_range({ start: off, end: off });
    doc.state.focus();
    doc.line = j.line ?? 1;
    doc.col = j.col ?? 1;
    this.publishCursor(doc);
  }

  saveActive(cx) {
    const doc = this.activeDoc();
    if (!doc || doc.kind !== "file" || !doc.state || doc.readonly || this.saving) return;
    const nextText = doc.state.value();
    if (nextText === doc.savedText) {
      this.statusMsg = "Already saved";
      cx.notify();
      return;
    }
    this.saving = true;
    this.statusMsg = "Saving…";
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await writeTextFile(doc.absPath, nextText, doc.savedText);
        doc.savedText = nextText;
        doc.dirty = false;
        setDirtyFlag(`${doc.locKey}::${doc.path}`, false);
        this.statusMsg = `Saved ${doc.path.split("/").pop()}`;
        this.publishCursor(doc);
      } catch (e) {
        // If stale snapshot, inform user cleanly via toast
        this.statusMsg = `Save failed: ${e}`;
        notify({ title: "Could not save file", body: String(e), level: "error", timeout: 4000 });
      } finally {
        this.saving = false;
        cx.notify();
      }
    });
  }

  closeDoc(locKey, k, cx) {
    const id = this.docId(locKey, k);
    const doc = this.docs.get(id);
    if (doc) {
      doc.state?.release();
      if (doc.dirty) setDirtyFlag(`${locKey}::${doc.path}`, false);
      this.docs.delete(id);
    }
    closeTab(locKey, k);
    const open = getOpenFor(locKey);
    if (!open.active) setCursorInfo(null);
    cx.notify();
  }

  syncPrefs() {
    const wrap = getWrap();
    if (wrap !== this.lastWrap) {
      this.lastWrap = wrap;
      for (const doc of this.docs.values()) doc.state?.set_soft_wrap(wrap);
    }
    const indStr = JSON.stringify(getIndentPref());
    if (indStr !== this.lastIndent) {
      this.lastIndent = indStr;
      const ind = getIndentPref();
      const doc = this.activeDoc();
      if (doc?.state) {
        doc.tabSize = ind.tabSize;
        doc.hardTabs = ind.hardTabs;
        doc.state.set_tab_size(ind.tabSize, ind.hardTabs);
        this.publishCursor(doc);
      }
    }
  }

  renderWelcome(loc) {
    const M = modKeyLabel();
    const shortcutRow = (label, key) =>
      h_flex()
        .gap(12)
        .items_center()
        .child(div().w(165).text_right().truncate().text_size(12).text_color(C.dim).child(label))
        .child(div().px(6).py(1).rounded(4).bg("#2a2a2a").border_1().border_color("#3c3c3c").text_size(11).text_color(C.text).child(key));

    return v_flex()
      .id("vsc-welcome")
      .size_full()
      .min_h(0)
      .overflow_y_scrollbar()
      .items_center()
      .justify_center()
      .py(12)
      .gap(10)
      .bg(C.editor)
      .text_size(12)
      .child(
        v_flex()
          .items_center()
          .gap(2)
          .child(div().text_size(17).font_weight(600).text_color("#555555").child("Herdr Code"))
          .child(div().text_size(11.5).text_color(C.dim).child(loc.space ? `Workspace: ${loc.space.name}` : "Select a file from Explorer to open it")),
      )
      .child(
        v_flex()
          .gap(5)
          .child(shortcutRow("Quick Open", `${M}P`))
          .child(shortcutRow("Command Palette", `${M}⇧P`))
          .child(shortcutRow("Toggle Sidebar", `${M}B`))
          .child(shortcutRow("Toggle Terminal", `${M}J`))
          .child(shortcutRow("New Terminal Tab", `${M}T`)),
      )
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .children(
            this.welcomeFiles.map((f) =>
              div()
                .id(`wel-${f}`)
                .px(9)
                .py(3)
                .rounded(4)
                .bg("#252526")
                .border_1()
                .border_color("#3c3c3c")
                .text_size(11.5)
                .text_color(C.blue)
                .cursor_pointer()
                .hover((s) => s.bg(C.hover).text_color(C.bright))
                .on_click(() => openTab(loc.key, { kind: "file", path: f }))
                .child(f),
            ),
          )
          .child(
            div()
              .id("wel-qo")
              .px(10)
              .py(3)
              .rounded(4)
              .bg(C.accent)
              .text_size(11.5)
              .text_color(C.bright)
              .cursor_pointer()
              .hover((s) => s.bg(C.accentHover))
              .on_click(() => openQuickOpen())
              .child("Open File…"),
          ),
      );
  }

  renderDiff(doc) {
    const s = settings();
    const size = s.font_size ?? 13;
    const rowH = Math.ceil(size * 1.65);
    const charW = size * 0.64;

    const drawRow = (row) => {
      if (row.kind === "@") {
        return div().w_full().h(rowH).flex_none().px(12).truncate().bg("#263547").text_color("#7cb7ff").child(row.text);
      }
      const bg = row.kind === "+" ? "#2ea04328" : row.kind === "-" ? "#f8514928" : "#00000000";
      const prefix = row.kind === "+" ? "+" : row.kind === "-" ? "−" : " ";
      const prefixCol = row.kind === "+" ? C.green : row.kind === "-" ? C.red : C.dim;
      return h_flex()
        .w_full()
        .h(rowH)
        .flex_none()
        .bg(bg)
        .gap(8)
        .px(8)
        .child(div().w(40).flex_none().text_right().text_color(C.dim).child(row.num === undefined ? "" : String(row.num)))
        .child(div().w(12).flex_none().text_color(prefixCol).child(prefix))
        .child(div().flex_1().min_w(0).truncate().text_color(C.text).child(row.text));
    };

    return div()
      .flex_1()
      .min_h(0)
      .relative()
      .font_family(s.font_family ?? "JetBrains Mono")
      .text_size(size)
      .child(
        div()
          .id("vsc-diff-x")
          .size_full()
          .overflow_x_scrollbar()
          .child(
            div()
              .w_full()
              .min_w(Math.max(400, doc.diffLongest * charW + 80))
              .h_full()
              .child(
                v_virtual_list(
                  "vsc-diff-list",
                  doc.diffRows.length,
                  rowH,
                  (i) => String(i),
                  (range) => doc.diffRows.slice(range.start, range.end).map(drawRow),
                ).size_full(),
              ),
          ),
      )
      .child(Scrollbar.vertical("vsc-diff-list").viewport_from_layout().absolute().inset_0());
  }

  render(cx) {
    const loc = activeLocation();
    if (!checking() && this.welcomeLoc !== loc.key) this.loadWelcomeSuggestions(cx);
    this.syncPrefs();

    const open = getOpenFor(loc.key);
    const activeTabObj = open.tabs.find((t) => tabKey(t) === open.active) ?? null;
    const doc = activeTabObj ? this.ensureLoaded(loc, activeTabObj, cx) : null;

    if (doc) this.applyPendingJump(doc);
    else if (shared("vsc.cursor") !== null) setCursorInfo(null);

    const isMd = doc?.kind === "file" && /\.(md|mdx)$/i.test(doc.path);
    const mdPreviewOn = doc && this.mdPreview.has(doc.id);
    const termHidden = isHidden("terminal-area");

    const tabItem = (t) => {
      const k = tabKey(t);
      const on = open.active === k;
      const name = t.path.split("/").pop();
      const meta = fileMeta(t.path);
      const d = this.docs.get(this.docId(loc.key, k));
      const dirty = Boolean(d?.dirty);
      return h_flex()
        .id(`edtab-${k}`)
        .h_full()
        .px(10)
        .gap(6)
        .flex_none()
        .items_center()
        .text_size(12.5)
        .cursor_pointer()
        .bg(on ? C.editor : C.tabOff)
        .text_color(on ? C.bright : C.muted)
        .border_r(1)
        .border_color(C.tabBorder)
        .when(on, (el) => el.border_t(2).border_color(C.blue))
        .hover((s) => s.bg(on ? C.editor : "#323233"))
        .on_click(() => {
          activateTab(loc.key, k);
          if (d) this.publishCursor(d);
        })
        .on_mouse_down("middle", (_e, cx) => { cx.stop_propagation(); this.closeDoc(loc.key, k, cx); })
        .child(div().text_size(10).font_weight(700).text_color(t.kind === "diff" ? C.yellow : meta.color).child(t.kind === "diff" ? "±" : meta.icon))
        .child(div().child(t.kind === "diff" ? `${name} (${t.staged ? "Staged" : "Diff"})` : name))
        .child(
          div()
            .id(`edtab-x-${k}`)
            .ml(4)
            .size(16)
            .rounded(3)
            .flex()
            .items_center()
            .justify_center()
            .text_size(12)
            .text_color(dirty ? C.bright : on ? C.muted : "#00000000")
            .hover((s) => s.bg("#ffffff1f").text_color(C.bright))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); this.closeDoc(loc.key, k, cx); })
            .child(dirty ? "●" : "×"),
        );
    };

    const actionBtn = (id, label, active, onClick) =>
      div()
        .id(id)
        .px(7)
        .h(22)
        .rounded(3)
        .flex()
        .items_center()
        .text_size(11)
        .cursor_pointer()
        .bg(active ? C.selectFocus : "#00000000")
        .text_color(active ? C.bright : C.muted)
        .hover((s) => s.bg("#ffffff1a").text_color(C.bright))
        .on_click(onClick)
        .child(label);

    return v_flex()
      .id("vsc-editor")
      .size_full()
      .min_h(0)
      .bg(C.editor)
      .text_color(C.text)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if ((e.modifiers.platform || e.modifiers.control) && e.key.toLowerCase() === "s") {
          cx.stop_propagation();
          this.saveActive(cx);
        }
      })
      .when(open.tabs.length > 0, (el) =>
        el
          .child(
            h_flex()
              .h(35)
              .flex_none()
              .bg(C.tabs)
              .border_b(1)
              .border_color(C.line)
              .items_center()
              .child(
                h_flex()
                  .id("ed-tab-scroll")
                  .flex_1()
                  .min_w(0)
                  .h_full()
                  .overflow_x_scrollbar()
                  .track_scroll(this.tabScroll)
                  .children(open.tabs.map(tabItem)),
              )
              .child(
                h_flex()
                  .px(6)
                  .gap(3)
                  .flex_none()
                  .items_center()
                  .when(Boolean(doc?.dirty && !doc?.readonly), (b) =>
                    b.child(actionBtn("ed-save", this.saving ? "Saving…" : "Save", true, (_e, cx) => this.saveActive(cx))),
                  )
                  .when(Boolean(doc?.kind === "diff"), (b) =>
                    b.child(actionBtn("ed-open-src", "Open File", false, () => openTab(loc.key, { kind: "file", path: doc.path }))),
                  )
                  .when(Boolean(isMd && doc?.state), (b) =>
                    b.child(
                      actionBtn("ed-md-prev", mdPreviewOn ? "Code" : "Preview", mdPreviewOn, (_e, cx) => {
                        if (this.mdPreview.has(doc.id)) this.mdPreview.delete(doc.id);
                        else this.mdPreview.add(doc.id);
                        cx.notify();
                      }),
                    ),
                  )
                  .when(Boolean(doc?.kind === "file" && doc?.state), (b) =>
                    b.child(actionBtn("ed-wrap", "Wrap", getWrap(), () => toggleWrap())),
                  )
                  .child(
                    actionBtn("ed-max", termHidden ? "Restore" : "Max", termHidden, () => run("layout.toggle", { id: "terminal-area" })),
                  ),
              ),
          )
          .child(
            h_flex()
              .h(22)
              .flex_none()
              .px(12)
              .gap(8)
              .items_center()
              .bg(C.editor)
              .border_b(1)
              .border_color("#252526")
              .text_size(11.5)
              .text_color(C.dim)
              .child(div().flex_1().min_w(0).truncate().child(doc ? doc.path.split("/").join("  ›  ") : ""))
              .when(Boolean(doc?.readonly && doc?.kind === "file"), (r) => r.child(div().text_size(10.5).text_color(C.yellow).child("Read-only")))
              .when(Boolean(this.statusMsg), (m) => m.child(div().text_size(10.5).text_color(C.green).child(this.statusMsg))),
          ),
      )
      .when(!doc, (el) => el.child(this.renderWelcome(loc)))
      .when(Boolean(doc?.loading), (el) => el.child(div().flex_1().p(16).text_size(12.5).text_color(C.dim).child(`Loading ${doc.path}…`)))
      .when(Boolean(doc && !doc.loading && doc.error), (el) => el.child(div().flex_1().p(16).text_size(12.5).text_color(C.red).child(doc.error)))
      .when(Boolean(doc && !doc.loading && !doc.error && doc.kind === "diff"), (el) => el.child(this.renderDiff(doc)))
      .when(Boolean(doc && !doc.loading && !doc.error && doc.isImage), (el) =>
        el.child(
          v_flex()
            .flex_1()
            .min_h(0)
            .items_center()
            .justify_center()
            .p(20)
            .child(image(doc.absPath).max_w(720).max_h(480)),
        ),
      )
      .when(Boolean(doc && !doc.loading && !doc.error && doc.state && mdPreviewOn), (el) =>
        el.child(
          div()
            .id(`md-prev-${doc.id}`)
            .flex_1()
            .min_h(0)
            .overflow_y_scrollbar()
            .px(24)
            .py(16)
            .child(TextView.markdown(`md-tv-${doc.id}`, doc.state.value()).selectable(true).scrollable(false).text_size(14)),
        ),
      )
      .when(Boolean(doc && !doc.loading && !doc.error && doc.state && !mdPreviewOn), (el) =>
        el.child(Editor.new(doc.state).flex_1().min_h(0)),
      );
  }
}
