export const CLOSE_GRACE_MS = 140;
type Flag =
  | "triggerHovered"
  | "panelHovered"
  | "triggerFocused"
  | "panelFocused";

function empty() {
  return {
    triggerHovered: false,
    panelHovered: false,
    triggerFocused: false,
    panelFocused: false,
  };
}

// Key by trigger, not URL. Two anchors for one destination have separate focus.
export class SidebarState<Key> {
  private flags = empty();
  private timeout?: ReturnType<typeof setTimeout>;
  private enabled = false;
  private suppressedFocusKey: Key | undefined;
  private active: Key | undefined;

  constructor(private readonly display: (key?: Key) => void) {}

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) {
      this.suppressedFocusKey = undefined;
      this.hardClose();
    }
  }

  update(key: Key, flag: Flag, on: boolean) {
    if (!this.enabled) return;
    if (flag === "triggerFocused" && key === this.suppressedFocusKey) {
      if (!on) this.suppressedFocusKey = undefined;
      return;
    }
    if (this.active !== key) {
      if (!on || flag === "panelFocused" || flag === "panelHovered") return;
      this.flags = empty();
      this.active = key;
      this.display(key);
    }
    clearTimeout(this.timeout);
    this.flags[flag] = on;
    if (!Object.values(this.flags).some(Boolean)) {
      this.timeout = setTimeout(() => this.hardClose(), CLOSE_GRACE_MS);
    }
  }

  dismiss() {
    if (this.active === undefined) return;
    const key = this.active;
    const restore = this.flags.panelFocused;
    if (restore || this.flags.triggerFocused) this.suppressedFocusKey = key;
    this.hardClose();
    return restore ? key : undefined;
  }

  private hardClose() {
    clearTimeout(this.timeout);
    this.active = undefined;
    this.flags = empty();
    this.display();
  }
}
