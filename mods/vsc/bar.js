// Title bar, interactive dropdown menus, and Quick Open dialog for the Code layout.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { spaces, agents, run, openOverlay, closeOverlay, props, window, layout, settings, exec, pickFolder, checking } from "herdr";
import {
  C, ICON, fileMeta, activeLocation, isHidden, getOpenFor, openFileAt, closeTab, closeAllTabs,
  getWrap, toggleWrap, showView, modKeyLabel, mac,
} from "./state.js";

const MENUS = {
  File: () => {
    const loc = activeLocation();
    const open = getOpenFor(loc.key);
    const M = modKeyLabel();
    return [
      { id: "open-folder", label: "Open Folder as Space…", hint: "", action: () => {
        pickFolder({ prompt: "Open Folder" }).then((folder) => {
          if (folder) run("space.new", { folder });
        }).catch(() => {});
      } },
      { id: "new-space", label: "New Space", hint: `${M}N`, action: () => run("space.new") },
      { sep: true },
      { id: "save", label: "Save File", hint: `${M}S`, disabled: !open.active?.startsWith("file:"), action: () => run("vsc.save") },
      { id: "close-ed", label: "Close Active Editor", hint: "", disabled: !open.active, action: () => { if (open.active) closeTab(loc.key, open.active); } },
      { id: "close-all", label: "Close All Editors", hint: "", disabled: !open.tabs.length, action: () => closeAllTabs(loc.key) },
      { sep: true },
      { id: "settings", label: "Settings…", hint: `${M},`, action: () => run("app.settings") },
      { id: "switch-layout", label: "Switch Layout", hint: `${M}⇧L`, action: () => run("layout.switch") },
    ];
  },
  View: () => {
    const M = modKeyLabel();
    return [
      { id: "palette", label: "Command Palette…", hint: `${M}⇧P`, action: () => run("app.palette") },
      { id: "quickopen", label: "Quick Open…", hint: `${M}P`, action: () => openQuickOpen() },
      { sep: true },
      { id: "v-explorer", label: "Explorer", hint: `${M}⇧E`, action: () => showView("explorer") },
      { id: "v-search", label: "Search", hint: `${M}⇧F`, action: () => showView("search") },
      { id: "v-git", label: "Source Control", hint: `${M}⇧G`, action: () => showView("git") },
      { id: "v-agents", label: "Spaces & Agents", hint: `${M}⇧A`, action: () => showView("agents") },
      { sep: true },
      { id: "t-side", label: isHidden("sidebar") ? "Show Primary Sidebar" : "Hide Primary Sidebar", hint: `${M}B`, action: () => run("layout.toggle", { id: "sidebar" }) },
      { id: "t-term", label: isHidden("terminal-area") ? "Show Terminal Panel" : "Hide Terminal Panel", hint: `${M}J`, action: () => run("layout.toggle", { id: "terminal-area" }) },
      { id: "t-ed", label: isHidden("editor") ? "Show Editor Area" : "Maximize Terminal (Hide Editor)", hint: "", action: () => run("layout.toggle", { id: "editor" }) },
      { id: "t-wrap", label: getWrap() ? "✓ Word Wrap" : "Word Wrap", hint: "", action: () => toggleWrap() },
      { sep: true },
      { id: "z-in", label: "Zoom In", hint: `${M}+`, action: () => run("app.zoom_in") },
      { id: "z-out", label: "Zoom Out", hint: `${M}-`, action: () => run("app.zoom_out") },
      { id: "z-reset", label: "Reset Zoom", hint: `${M}0`, action: () => run("app.zoom_reset") },
    ];
  },
  Go: () => {
    const M = modKeyLabel();
    return [
      { id: "go-file", label: "Go to File / Space…", hint: `${M}P`, action: () => openQuickOpen() },
      { id: "go-picker", label: "Switch Space / Tab / Agent…", hint: "", action: () => openOverlay({ mod: "picker", kind: "dialog", width: 520 }) },
      { sep: true },
      { id: "next-tab", label: "Next Terminal Tab", hint: `${M}⇧]`, action: () => run("tab.next") },
      { id: "prev-tab", label: "Previous Terminal Tab", hint: `${M}⇧[`, action: () => run("tab.prev") },
      { id: "next-space", label: "Next Space", hint: `${M}⌥]`, action: () => run("space.next") },
      { id: "prev-space", label: "Previous Space", hint: `${M}⌥[`, action: () => run("space.prev") },
      { id: "next-agent", label: "Next Agent", hint: `${M}]`, action: () => run("agent.next") },
      { id: "prev-agent", label: "Previous Agent", hint: `${M}[`, action: () => run("agent.prev") },
    ];
  },
  Terminal: () => {
    const M = modKeyLabel();
    return [
      { id: "new-term", label: "New Terminal Tab", hint: `${M}T`, action: () => run("tab.new") },
      { id: "new-agent", label: "Start Agent / New…", hint: "", action: () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }) },
      { sep: true },
      { id: "split-r", label: "Split Terminal Right", hint: `${M}D`, action: () => run("pane.split", { direction: "right" }) },
      { id: "split-d", label: "Split Terminal Down", hint: `${M}⇧D`, action: () => run("pane.split", { direction: "down" }) },
      { id: "zoom-p", label: "Toggle Pane Zoom", hint: `${M}⇧↵`, action: () => run("pane.zoom") },
      { id: "close-p", label: "Close Active Pane", hint: `${M}⇧W`, action: () => run("pane.close") },
      { sep: true },
      { id: "toggle-p", label: isHidden("terminal-area") ? "Show Terminal Panel" : "Hide Terminal Panel", hint: `${M}J`, action: () => run("layout.toggle", { id: "terminal-area" }) },
    ];
  },
  Help: () => {
    const M = modKeyLabel();
    return [
      { id: "keys", label: "Keyboard Shortcuts", hint: `${M}/`, action: () => run("app.help") },
      { id: "palette", label: "Show All Commands", hint: `${M}⇧P`, action: () => run("app.palette") },
      { id: "settings", label: "Herdr Settings", hint: `${M},`, action: () => run("app.settings") },
      { id: "whatsnew", label: "What's New", hint: "", action: () => run("app.whats_new") },
    ];
  },
};

export function openQuickOpen() {
  openOverlay({ mod: "vsc", kind: "dialog", width: 580, height: 420, props: { role: "quickopen" } });
}

export class Bar {
  render() {
    const w = window();
    const loc = activeLocation();
    const sp = loc.space;
    const stop = (_e, cx) => cx.stop_propagation();
    const root = layout();
    const lightsPad = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(76, (root.traffic_lights[0] + 68) / (settings().zoom || 1))
      : 10;

    const menuBtn = (name, idx) =>
      div()
        .id(`bar-menu-${name}`)
        .px(7)
        .h(22)
        .rounded(4)
        .flex()
        .items_center()
        .text_size(12)
        .text_color(C.text)
        .cursor_pointer()
        .hover((s) => s.bg("#ffffff1a").text_color(C.bright))
        .on_mouse_down("left", stop)
        .on_click(() => {
          const z = settings().zoom || 1;
          openOverlay({
            mod: "vsc",
            kind: "popup",
            width: 240,
            at: { x: Math.round((lightsPad + idx * 52) * z), y: Math.round(34 * z) },
            props: { role: "menu", menu: name },
          });
        })
        .child(name);

    const iconToggle = (id, iconName, active, onClick) =>
      div()
        .id(id)
        .size(24)
        .rounded(4)
        .flex()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .bg(active ? "#ffffff16" : "#00000000")
        .text_color(active ? C.bright : C.dim)
        .hover((s) => s.bg("#ffffff20").text_color(C.bright))
        .on_mouse_down("left", stop)
        .on_click(onClick)
        .child(svg(ICON(iconName)).size(14));

    const sideOn = !isHidden("sidebar");
    const termOn = !isHidden("terminal-area");
    const edOn = !isHidden("editor");
    const titleLabel = sp ? `${sp.name}${sp.branch ? `  [${sp.branch}]` : ""}` : "Herdr Code";

    return h_flex()
      .id("vsc-bar")
      .size_full()
      .bg(w?.active === false ? C.barInactive : C.bar)
      .border_b(1)
      .border_color(C.line)
      .items_center()
      .pl(lightsPad)
      .pr(8)
      .gap(4)
      .text_size(12)
      .text_color(C.text)
      .child(h_flex().gap(1).items_center().children(Object.keys(MENUS).map((m, i) => menuBtn(m, i))))
      .child(div().flex_1())
      .child(
        h_flex()
          .id("bar-search")
          .w(340)
          .h(22)
          .px(10)
          .gap(6)
          .rounded(5)
          .bg("#242424")
          .border_1()
          .border_color("#474747")
          .items_center()
          .justify_center()
          .cursor_pointer()
          .text_color(C.muted)
          .hover((s) => s.bg("#2b2b2b").border_color("#5c5c5c").text_color(C.bright))
          .on_mouse_down("left", stop)
          .on_click(() => openQuickOpen())
          .child(svg(ICON("search")).size(12).flex_none())
          .child(div().truncate().child(titleLabel))
          .child(div().text_size(10.5).text_color(C.dim).flex_none().child(`${modKeyLabel()}P`)),
      )
      .child(div().flex_1())
      .child(
        h_flex()
          .gap(3)
          .items_center()
          .child(iconToggle("bar-toggle-side", "panel-left", sideOn, () => run("layout.toggle", { id: "sidebar" })))
          .child(iconToggle("bar-toggle-ed", "file-text", edOn, () => run("layout.toggle", { id: "editor" })))
          .child(iconToggle("bar-toggle-term", "panel-bottom", termOn, () => run("layout.toggle", { id: "terminal-area" })))
          .child(
            div()
              .id("bar-layout-switch")
              .ml(4)
              .px(7)
              .h(22)
              .rounded(4)
              .flex()
              .items_center()
              .gap(5)
              .text_size(11)
              .text_color(C.muted)
              .cursor_pointer()
              .hover((s) => s.bg("#ffffff1a").text_color(C.bright))
              .on_mouse_down("left", stop)
              .on_click(() => run("layout.switch"))
              .child(svg(ICON("layers")).size(12))
              .child("Code"),
          )
          .when(Boolean(w?.buttons), (el) =>
            el
              .child(iconToggle("win-min", "minus", false, () => run("window.minimize")))
              .child(iconToggle("win-max", "square", false, () => run("window.maximize")))
              .child(iconToggle("win-close", "x", false, () => run("window.close"))),
          ),
      );
  }
}

export class MenuPopup {
  init(_p, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
  }
  render() {
    const p = props() ?? {};
    const items = MENUS[p.menu]?.() ?? [];
    return v_flex()
      .id("vsc-menu-popup")
      .w_full()
      .bg(C.side)
      .border_1()
      .border_color("#454545")
      .rounded(6)
      .p(4)
      .text_size(12)
      .track_focus(this.handle)
      .on_key_down((e) => {
        if (e.key === "escape") closeOverlay(p.overlay);
      })
      .children(
        items.map((item, i) => {
          if (item.sep) return div().h(1).my(4).mx(6).bg("#454545");
          return h_flex()
            .id(`mp-${p.menu}-${item.id ?? i}`)
            .h(26)
            .px(10)
            .rounded(4)
            .items_center()
            .gap(12)
            .text_color(item.disabled ? C.dim : C.text)
            .when(!item.disabled, (el) =>
              el
                .cursor_pointer()
                .hover((s) => s.bg(C.selectFocus).text_color(C.bright))
                .on_click(() => {
                  closeOverlay(p.overlay);
                  item.action?.();
                }),
            )
            .child(div().flex_1().truncate().child(item.label))
            .when(Boolean(item.hint), (el) => el.child(div().text_size(11).text_color(C.dim).child(item.hint)));
        }),
      );
  }
}

export class QuickOpen {
  init(_p, cx) {
    this.query = "";
    this.at = 0;
    this.files = [];
    this.loading = true;
    this.loc = activeLocation();
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Search files in workspace, or switch spaces & agents… (type > for Commands)" });
    this.input.on("change", (_e, cx) => {
      this.query = this.input.value();
      this.at = 0;
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.activate(this.items()[this.at], cx));
    this.input.focus();
    cx.timer.after(150, () => this.input.focus());

    if (checking() || !this.loc.cwd) {
      this.loading = false;
      return;
    }
    const { cwd, on } = this.loc;
    cx.spawn(async (cx) => {
      try {
        // Fast file listing: prefer git ls-files, fallback to rg --files, fallback to find
        let list = [];
        const git = await exec("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd, on }).catch(() => null);
        if (git?.code === 0 && git.stdout.trim()) {
          list = git.stdout.trim().split("\n").filter(Boolean).slice(0, 3000);
        } else {
          const rg = await exec("rg", ["--files", "--hidden", "--glob", "!.git"], { cwd, on }).catch(() => null);
          if (rg?.code === 0) {
            list = rg.stdout.trim().split("\n").filter(Boolean).slice(0, 3000);
          } else {
            const fd = await exec("sh", ["-c", 'find . -maxdepth 5 -not -path "*/.git*" -not -path "*/node_modules*" -type f | sed "s|^\\./||" | head -n 1500'], { cwd, on }).catch(() => null);
            if (fd?.code === 0) list = fd.stdout.trim().split("\n").filter(Boolean);
          }
        }
        this.files = list;
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  close() {
    closeOverlay(props().overlay);
  }

  items() {
    const raw = this.query.trim();
    if (raw.startsWith(">")) {
      return [{ kind: "palette", title: "Open Herdr Command Palette…", sub: "Run any Herdr or Code command" }];
    }
    const q = raw.toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const match = (str) => {
      if (!tokens.length) return true;
      const low = str.toLowerCase();
      return tokens.every((t) => low.includes(t));
    };

    const out = [];
    // Open editors first when query is empty
    const open = getOpenFor(this.loc.key).tabs.filter((t) => t.kind === "file");
    for (const t of open) {
      if (match(t.path)) out.push({ kind: "file", path: t.path, recent: true });
    }
    const openSet = new Set(open.map((t) => t.path));

    // Workspace files
    let fileCount = 0;
    for (const f of this.files) {
      if (openSet.has(f)) continue;
      if (!match(f)) continue;
      out.push({ kind: "file", path: f });
      if (++fileCount >= 60) break;
    }

    // Spaces
    for (const sp of spaces()) {
      const text = `${sp.name} ${sp.branch ?? ""} ${sp.machine ?? "local"}`;
      if (match(text)) out.push({ kind: "space", space: sp });
    }

    // Agents
    for (const a of agents()) {
      const text = `${a.title} ${a.space_name} ${a.program?.name ?? ""} ${a.status}`;
      if (match(text)) out.push({ kind: "agent", agent: a });
    }

    if (!out.length) {
      out.push({ kind: "palette", title: "Open Command Palette…", sub: "No files matched — open Herdr commands" });
    }
    return out.slice(0, 80);
  }

  activate(item) {
    if (!item) return;
    this.close();
    if (item.kind === "file") {
      openFileAt(this.loc.key, item.path, 1, 1);
    } else if (item.kind === "space") {
      run("space.select", { id: item.space.id });
    } else if (item.kind === "agent") {
      run("agent.focus", { terminal: item.agent.address });
    } else if (item.kind === "palette") {
      run("app.palette");
    }
  }

  render() {
    const list = this.items();
    if (this.at >= list.length) this.at = Math.max(0, list.length - 1);

    return v_flex()
      .id("vsc-quickopen")
      .size_full()
      .bg(C.side)
      .border_1()
      .border_color("#454545")
      .rounded(8)
      .p(10)
      .gap(8)
      .text_size(12.5)
      .text_color(C.text)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape") { this.close(); return; }
        if (e.key === "down") { this.at = (this.at + 1) % Math.max(1, list.length); cx.stop_propagation(); cx.notify(); }
        else if (e.key === "up") { this.at = (this.at - 1 + Math.max(1, list.length)) % Math.max(1, list.length); cx.stop_propagation(); cx.notify(); }
      })
      .child(
        h_flex()
          .h(32)
          .px(10)
          .gap(8)
          .rounded(4)
          .bg(C.inputBg)
          .border_1()
          .border_color(C.blue)
          .items_center()
          .child(svg(ICON("search")).size(14).text_color(C.muted))
          .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(C.bright))
          .child(
            div()
              .id("qo-palette")
              .px(6)
              .py(2)
              .rounded(4)
              .text_size(11)
              .text_color(C.muted)
              .cursor_pointer()
              .hover((s) => s.bg("#ffffff1a").text_color(C.bright))
              .on_click(() => { this.close(); run("app.palette"); })
              .child("Commands"),
          ),
      )
      .child(
        v_flex()
          .id("qo-list")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .children(
            list.map((item, i) => {
              const sel = i === this.at;
              if (item.kind === "file") {
                const parts = item.path.split("/");
                const name = parts.pop();
                const dir = parts.join("/");
                const meta = fileMeta(item.path);
                return h_flex()
                  .id(`qo-f-${i}`)
                  .h(28)
                  .flex_none()
                  .px(8)
                  .gap(8)
                  .rounded(4)
                  .items_center()
                  .cursor_pointer()
                  .bg(sel ? C.selectFocus : "#00000000")
                  .hover((s) => s.bg(sel ? C.selectFocus : C.hover))
                  .on_click(() => this.activate(item))
                  .child(div().w(18).text_size(10).font_weight(700).text_color(meta.color).child(meta.icon))
                  .child(div().text_color(sel ? C.bright : C.text).child(name))
                  .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(C.dim).child(dir))
                  .when(Boolean(item.recent), (el) => el.child(div().text_size(10.5).text_color(C.dim).child("open")));
              }
              if (item.kind === "space") {
                return h_flex()
                  .id(`qo-s-${item.space.id}`)
                  .h(28)
                  .flex_none()
                  .px(8)
                  .gap(8)
                  .rounded(4)
                  .items_center()
                  .cursor_pointer()
                  .bg(sel ? C.selectFocus : "#00000000")
                  .hover((s) => s.bg(sel ? C.selectFocus : C.hover))
                  .on_click(() => this.activate(item))
                  .child(svg(ICON(item.space.machine ? "server" : "folder")).size(14).text_color(C.cyan))
                  .child(div().text_color(sel ? C.bright : C.text).child(item.space.name))
                  .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(C.dim).child(item.space.branch ?? item.space.folder))
                  .child(div().text_size(10.5).text_color(C.dim).child("Space"));
              }
              if (item.kind === "agent") {
                const stColor = item.agent.status === "blocked" ? C.red : item.agent.status === "working" ? "#3794ff" : item.agent.status === "done" ? C.green : C.dim;
                return h_flex()
                  .id(`qo-a-${item.agent.address}`)
                  .h(28)
                  .flex_none()
                  .px(8)
                  .gap(8)
                  .rounded(4)
                  .items_center()
                  .cursor_pointer()
                  .bg(sel ? C.selectFocus : "#00000000")
                  .hover((s) => s.bg(sel ? C.selectFocus : C.hover))
                  .on_click(() => this.activate(item))
                  .child(div().size(8).rounded(4).bg(stColor))
                  .child(div().text_color(sel ? C.bright : C.text).child(item.agent.title || item.agent.program?.name || "Agent"))
                  .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(C.dim).child(`${item.agent.space_name} · ${item.agent.status}`))
                  .child(div().text_size(10.5).text_color(C.dim).child("Agent"));
              }
              return h_flex()
                .id(`qo-p-${i}`)
                .h(28)
                .flex_none()
                .px(8)
                .gap(8)
                .rounded(4)
                .items_center()
                .cursor_pointer()
                .bg(sel ? C.selectFocus : "#00000000")
                .hover((s) => s.bg(sel ? C.selectFocus : C.hover))
                .on_click(() => this.activate(item))
                .child(div().text_color(C.bright).child(item.title))
                .child(div().flex_1().truncate().text_size(11.5).text_color(C.dim).child(item.sub));
            }),
          )
          .when(this.loading, (el) => el.child(div().p(8).text_size(11.5).text_color(C.dim).child("Indexing workspace files…"))),
      );
  }
}
