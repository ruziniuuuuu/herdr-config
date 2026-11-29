// "Code": a functional VS Code-style Herdr layout.
// Roles (props.role): bar, activity, sidebar, editor, panel, status, menu, quickopen.
import { View, div } from "gpui-kit";
import { props, nextCommand, checking } from "herdr";
import { Bar, MenuPopup, QuickOpen, openQuickOpen } from "./bar.js";
import { Activity, Sidebar } from "./sidebar.js";
import { EditorPane } from "./editor.js";
import { Panel, Status } from "./panel.js";
import { showView, toggleWrap, activeLocation, getOpenFor } from "./state.js";

const ROLES = {
  bar: Bar,
  activity: Activity,
  sidebar: Sidebar,
  explorer: Sidebar, // backwards compatibility if old layout references role "explorer"
  editor: EditorPane,
  panel: Panel,
  status: Status,
  menu: MenuPopup,
  quickopen: QuickOpen,
};

export default class Vsc extends View {
  init(p, cx) {
    const cfg = props() ?? p ?? {};
    this.roleName = cfg.role;
    const R = ROLES[this.roleName];
    this.role = R ? new R() : null;
    this.role?.init?.(p, cx);

    if (!checking() && (this.roleName === "editor" || this.roleName === "bar")) {
      cx.spawn(async (cx) => {
        for (;;) {
          const cmd = await nextCommand();
          if (this.roleName === "editor") {
            if (cmd === "save") this.role.saveActive(cx);
            else if (cmd === "toggle-wrap") { toggleWrap(); cx.notify(); }
            else if (cmd === "close-tab") {
              const loc = activeLocation();
              const active = getOpenFor(loc.key).active;
              if (active) this.role.closeDoc(loc.key, active, cx);
            }
          } else if (this.roleName === "bar") {
            if (cmd === "quickopen") openQuickOpen();
            else if (cmd.startsWith("view:")) showView(cmd.slice(5));
            else if (cmd.startsWith("view-")) showView(cmd.slice(5));
          }
          cx.notify();
        }
      });
    }
  }

  render(cx) {
    return this.role ? this.role.render(cx) : div();
  }
}
