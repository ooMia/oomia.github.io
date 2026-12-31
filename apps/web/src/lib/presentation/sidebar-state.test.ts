import { afterEach, expect, test, vi } from "vite-plus/test";

import { SidebarState } from "./sidebar-state";

function setup() {
  vi.useFakeTimers();
  let current: string | undefined;
  const state = new SidebarState<string>((key) => {
    current = key;
  });
  state.setEnabled(true);
  return { state, visible: () => current };
}
afterEach(() => {
  vi.useRealTimers();
});
test("pointer can cross to the panel during the 140 ms grace period", () => {
  const { state, visible } = setup();
  state.update("a", "triggerHovered", true);
  state.update("a", "triggerHovered", false);
  vi.advanceTimersByTime(139);
  expect(visible()).toBe("a");
  state.update("a", "panelHovered", true);
  vi.advanceTimersByTime(200);
  expect(visible()).toBe("a");
  state.update("a", "panelHovered", false);
  vi.advanceTimersByTime(140);
  expect(visible()).toBeUndefined();
});
test("focus persists across hover exit and Escape suppresses restored focus until blur", () => {
  const { state, visible } = setup();
  state.update("a", "triggerFocused", true);
  state.update("a", "triggerHovered", false);
  vi.advanceTimersByTime(200);
  expect(visible()).toBe("a");
  state.update("a", "triggerFocused", false);
  state.update("a", "panelFocused", true);
  vi.advanceTimersByTime(200);
  expect(state.dismiss()).toBe("a");
  state.update("a", "triggerFocused", true);
  expect(visible()).toBeUndefined();
  state.update("a", "triggerFocused", false);
  state.update("a", "triggerFocused", true);
  expect(visible()).toBe("a");
});
test("switch ignores a stale panel and timer, shrink closes immediately and disables mobile", () => {
  const { state, visible } = setup();
  state.update("a", "triggerHovered", true);
  state.update("a", "triggerHovered", false);
  state.update("b", "triggerFocused", true);
  state.update("a", "panelHovered", true);
  vi.advanceTimersByTime(500);
  expect(visible()).toBe("b");
  state.setEnabled(false);
  state.update("b", "triggerHovered", true);
  state.update("b", "triggerFocused", true);
  expect(visible()).toBeUndefined();
});
test("moving toward the panel keeps it open beyond the grace period", () => {
  const { state, visible } = setup();
  state.update("a", "triggerHovered", true);
  state.update("a", "triggerHovered", false);
  for (let step = 0; step < 10; step++) {
    vi.advanceTimersByTime(100);
    state.approach();
  }
  expect(visible()).toBe("a");
  vi.advanceTimersByTime(140);
  expect(visible()).toBeUndefined();
  state.approach();
  expect(visible()).toBeUndefined();
});
test("a link crossed on the way to the panel opens only when the pointer stops there", () => {
  const { state, visible } = setup();
  state.update("a", "triggerHovered", true);
  state.update("a", "triggerHovered", false);
  state.approach();
  state.update("b", "triggerHovered", true);
  state.approach();
  expect(visible()).toBe("a");
  state.update("b", "triggerHovered", false);
  state.update("a", "panelHovered", true);
  vi.advanceTimersByTime(500);
  expect(visible()).toBe("a");
  state.update("a", "panelHovered", false);
  state.approach();
  state.update("b", "triggerHovered", true);
  vi.advanceTimersByTime(140);
  expect(visible()).toBe("b");
  state.update("b", "triggerHovered", false);
  vi.advanceTimersByTime(140);
  expect(visible()).toBeUndefined();
});
