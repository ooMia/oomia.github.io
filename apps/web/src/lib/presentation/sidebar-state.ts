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
  private approaching = false;
  private waiting: Key | undefined;

  constructor(private readonly display: (key?: Key) => void) {}

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) {
      this.suppressedFocusKey = undefined;
      this.hardClose();
    }
  }

  /** The pointer left the trigger and just moved closer to the panel. */
  approach() {
    if (this.active === undefined || Object.values(this.flags).some(Boolean))
      return;
    this.approaching = true;
    this.scheduleClose();
  }

  update(key: Key, flag: Flag, on: boolean) {
    if (!this.enabled) return;
    if (flag === "triggerHovered" && this.active !== key) {
      // A link on the way to the panel opens only if the pointer stops on it.
      if (on && this.approaching) {
        this.waiting = key;
        return;
      }
      if (!on && this.waiting === key) this.waiting = undefined;
    }
    if (flag === "triggerFocused" && key === this.suppressedFocusKey) {
      if (!on) this.suppressedFocusKey = undefined;
      return;
    }
    if (this.active !== key) {
      if (!on || flag === "panelFocused" || flag === "panelHovered") return;
      this.flags = empty();
      this.waiting = undefined;
      this.active = key;
      this.display(key);
    }
    clearTimeout(this.timeout);
    this.approaching = false;
    this.flags[flag] = on;
    if (!Object.values(this.flags).some(Boolean)) this.scheduleClose();
  }

  dismiss() {
    if (this.active === undefined) return;
    const key = this.active;
    const restore = this.flags.panelFocused;
    if (restore || this.flags.triggerFocused) this.suppressedFocusKey = key;
    this.hardClose();
    return restore ? key : undefined;
  }

  private scheduleClose() {
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => {
      const next = this.waiting;
      this.hardClose();
      if (next !== undefined) this.update(next, "triggerHovered", true);
    }, CLOSE_GRACE_MS);
  }

  private hardClose() {
    clearTimeout(this.timeout);
    this.approaching = false;
    this.waiting = undefined;
    this.active = undefined;
    this.flags = empty();
    this.display();
  }
}
