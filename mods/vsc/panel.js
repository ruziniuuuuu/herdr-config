// Bottom Terminal Panel header (real Herdr tabs + split/new/maximize/close) and interactive Status Bar.
import { div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, agents, run, openOverlay } from "herdr";
import {
  C, ICON, PANE_ICON, activeSpace, isHidden, showView, getCursorInfo,
  getGitSummary, getWrap, toggleWrap, toggleIndentPref, tabDisplayName,
} from "./state.js";

export class Panel {
  init() {
    this.scroll = ScrollHandle.new();
    this.pressed = null;
  }

  render() {
    const sp = activeSpace();
    const tabs = sp?.tabs ?? [];
    const activeIdx = tabs.findIndex((t) => t.active);
    if (activeIdx >= 0 && activeIdx !== this.lastActiveIdx) {
      this.lastActiveIdx = activeIdx;
      this.scroll.scroll_to_item(activeIdx);
    }
    const allPanes = panes();
    const edHidden = isHidden("editor");
    const stop = (_e, cx) => cx.stop_propagation();

    const toolBtn = (id, content, onClick) =>
      div()
        .id(id)
        .size(24)
        .flex_none()
        .rounded(4)
        .flex()
        .items_center()
        .justify_center()
        .text_color(C.muted)
        .cursor_pointer()
        .hover((s) => s.bg("#ffffff1a").text_color(C.bright))
        .on_mouse_down("left", stop)
        .on_click(onClick)
        .child(content);

    const tabPill = (t, i) => {
      const lead = allPanes.find((p) => p.tab === t.id && p.program?.agent) ?? allPanes.find((p) => p.tab === t.id);
      const prog = lead?.program;
      const name = tabDisplayName(t, lead);
      const stColor = t.status === "blocked" ? C.red : t.status === "done" ? C.green : "#3794ff";

      return h_flex()
        .id(`ptab-${t.id}`)
        .h(24)
        .px(8)
        .gap(6)
        .flex_none()
        .rounded(4)
        .items_center()
        .text_size(12)
        .cursor_pointer()
        .bg(t.active ? "#37373d" : "#00000000")
        .text_color(t.active ? C.bright : C.muted)
        .hover((s) => s.bg(t.active ? "#37373d" : C.hover).text_color(C.bright))
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          this.pressed = i;
          if (e.click_count === 2) run("tab.rename", { id: t.id });
        })
        .on_mouse_up("left", () => {
          const from = this.pressed;
          this.pressed = null;
          if (from !== null && from !== i && tabs[from]) {
            run("tab.move", { id: tabs[from].id, index: i + 1 });
          } else {
            run("tab.select", { id: t.id });
          }
        })
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: t.id, space: sp?.id } } });
        })
        .when(Boolean(prog?.icon), (el) =>
          el.child(prog.tint ? svg(prog.icon).size(12).flex_none().text_color(t.active ? C.bright : C.muted) : image(prog.icon).size(12).flex_none()),
        )
        .child(div().max_w(150).truncate().child(t.zoomed ? `${name} [Z]` : name))
        .when(t.status === "working", (el) => el.child(svg(ICON("spinner")).size(11).flex_none().text_color("#3794ff").spin(900)))
        .when(t.status === "blocked" || t.status === "done", (el) => el.child(div().size(6).rounded(3).bg(stColor).flex_none()))
        .when(t.active && tabs.length > 1, (el) =>
          el.child(
            div()
              .id(`ptab-x-${t.id}`)
              .size(14)
              .rounded(3)
              .flex()
              .items_center()
              .justify_center()
              .text_color(C.dim)
              .hover((s) => s.bg("#ffffff22").text_color(C.bright))
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: t.id }); })
              .child("×"),
          ),
        );
    };

    return h_flex()
      .id("vsc-panel-head")
      .size_full()
      .bg(C.editor)
      .border_t(1)
      .border_color(C.borderStrong)
      .px(10)
      .gap(8)
      .items_center()
      .on_mouse_up("left", () => { this.pressed = null; })
      .child(
        div()
          .h_full()
          .flex()
          .items_center()
          .border_b(1)
          .border_color(C.blue)
          .px(4)
          .text_size(11)
          .font_weight(600)
          .text_color(C.bright)
          .flex_none()
          .child("TERMINAL"),
      )
      .child(div().w(1).h(14).bg(C.borderStrong).flex_none())
      .child(
        h_flex()
          .id("vsc-panel-tabs")
          .flex_1()
          .min_w(0)
          .h_full()
          .items_center()
          .gap(3)
          .overflow_x_scrollbar()
          .track_scroll(this.scroll)
          .children(tabs.map(tabPill)),
      )
      .child(
        h_flex()
          .gap(2)
          .flex_none()
          .items_center()
          .child(toolBtn("pnl-new-agent", svg(ICON("plus")).size(14), () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
          .child(toolBtn("pnl-split-r", svg(PANE_ICON("split-right")).size(14), () => run("pane.split", { direction: "right" })))
          .child(toolBtn("pnl-split-d", svg(PANE_ICON("split-down")).size(14), () => run("pane.split", { direction: "down" })))
          .child(toolBtn("pnl-max", div().text_size(13).child(edHidden ? "⌄" : "⌃"), () => run("layout.toggle", { id: "editor" })))
          .child(toolBtn("pnl-close", svg(PANE_ICON("close")).size(13), () => run("layout.hide", { id: "terminal-area" }))),
      );
  }
}

export class Status {
  render() {
    const sp = activeSpace();
    const list = agents();
    const working = list.filter((a) => a.status === "working").length;
    const blocked = list.filter((a) => a.status === "blocked");
    const done = list.filter((a) => a.status === "done").length;
    const git = getGitSummary();
    const cur = getCursorInfo();
    const branch = git?.branch || sp?.branch;
    const dirtyCount = git?.count ?? 0;

    const btn = (id, text, onClick, bg = "#00000000") =>
      div()
        .id(id)
        .h_full()
        .px(7)
        .flex()
        .items_center()
        .bg(bg)
        .text_color(C.bright)
        .cursor_pointer()
        .hover((s) => s.bg("#ffffff22"))
        .on_click(onClick)
        .child(text);

    return h_flex()
      .id("vsc-status")
      .size_full()
      .bg(sp ? C.blue : "#68217a")
      .items_center()
      .text_size(11.5)
      .text_color(C.bright)
      .child(
        div()
          .id("st-remote")
          .h_full()
          .px(10)
          .gap(5)
          .bg(C.remote)
          .flex()
          .items_center()
          .cursor_pointer()
          .hover((s) => s.bg("#1c9b70"))
          .on_click(() => openOverlay({ mod: "picker", kind: "dialog", width: 520 }))
          .child("><")
          .when(Boolean(sp?.machine), (el) => el.child(div().text_size(11).child(sp.machine))),
      )
      .when(Boolean(branch), (el) =>
        el.child(btn("st-branch", `⎇ ${branch}${dirtyCount > 0 ? "*" : ""}`, () => showView("git"))),
      )
      .when(Boolean(git?.isRepo), (el) =>
        el.child(btn("st-changes", `± ${dirtyCount}`, () => showView("git"))),
      )
      .child(
        btn(
          "st-agents",
          working > 0 ? `◉ ${working} working` : `○ ${list.length} agent${list.length === 1 ? "" : "s"}`,
          () => showView("agents"),
        ),
      )
      .when(blocked.length > 0, (el) =>
        el.child(
          btn(
            "st-blocked",
            `● ${blocked.length} needs you`,
            () => run("agent.focus", { terminal: blocked[0].address }),
            "#c72e0f",
          ),
        ),
      )
      .when(done > 0 && blocked.length === 0, (el) =>
        el.child(btn("st-done", `✓ ${done} done`, () => showView("agents"), "#1f7a3e")),
      )
      .child(div().flex_1())
      .when(Boolean(cur && cur.kind === "file"), (el) =>
        el
          .child(
            btn(
              "st-pos",
              cur.sel > 0 ? `Ln ${cur.line}, Col ${cur.col} (${cur.sel} selected)` : `Ln ${cur.line}, Col ${cur.col}`,
              () => {},
            ),
          )
          .child(
            btn(
              "st-indent",
              cur.hardTabs ? `Tab Size: ${cur.tabSize}` : `Spaces: ${cur.tabSize}`,
              () => toggleIndentPref(),
            ),
          )
          .child(btn("st-enc", "UTF-8", () => {}))
          .child(btn("st-eol", cur.eol ?? "LF", () => {}))
          .child(btn("st-lang", cur.lang ?? "Plain Text", () => {})),
      )
      .when(getWrap(), (el) => el.child(btn("st-wrap", "Wrap", () => toggleWrap())))
      .child(btn("st-herdr", "Herdr", () => run("app.palette")));
  }
}
