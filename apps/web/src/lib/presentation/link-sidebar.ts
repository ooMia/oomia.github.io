import type { compileSidebar, SummaryNode } from "../content/link-sidebar";

import { SidebarState } from "./sidebar-state";

declare const __LINK_SIDEBAR__: ReturnType<typeof compileSidebar>;

function render(node: SummaryNode): string | HTMLElement {
  if (typeof node === "string") return node;
  const element = document.createElement(node.tag);
  if (node.href) element.setAttribute("href", node.href);
  element.append(...node.children.map(render));
  return element;
}

function createPanel(
  entry: (typeof __LINK_SIDEBAR__)[number],
  dismiss: () => void
) {
  const panel = document.createElement("aside");
  panel.popover = "manual";
  panel.className = "link-sidebar";
  panel.setAttribute("aria-label", "생성된 요약");
  panel.lang = "ko";
  const header = document.createElement("header");
  const date = document.createElement("time");
  date.dateTime = entry.generatedAt;
  date.textContent = entry.generatedAt.slice(0, 10);
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "요약 닫기");
  close.textContent = "×";
  close.onclick = dismiss;
  header.append("생성된 요약", date, close);
  const title = document.createElement("h2");
  title.textContent = entry.title;
  const body = document.createElement("div");
  body.tabIndex = 0;
  body.append(...entry.content.map(render));
  const source = document.createElement("a");
  source.href = entry.url;
  source.textContent =
    (entry.siteName ?? new URL(entry.url).hostname) + " · 원문 보기 ↗";
  panel.append(header, title, source, body);
  return panel;
}

function distanceTo(element: HTMLElement, { clientX, clientY }: PointerEvent) {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return Math.hypot(
    Math.max(left - clientX, 0, clientX - right),
    Math.max(top - clientY, 0, clientY - bottom)
  );
}

export function installSidebar() {
  const media = matchMedia(
    "(min-width: 1024px) and (hover: hover) and (pointer: fine)"
  );
  if (!("showPopover" in HTMLElement.prototype)) return;
  const entries = new Map(__LINK_SIDEBAR__.map((entry) => [entry.url, entry]));
  let panel: HTMLElement | undefined;
  let listeners: AbortController | undefined;
  function dismiss() {
    state.dismiss()?.focus({ preventScroll: true });
  }
  const state = new SidebarState<HTMLAnchorElement>((trigger) => {
    panel?.remove();
    panel = undefined;
    if (!trigger) return;
    const entry = entries.get(trigger.href);
    if (!entry) return;
    panel = createPanel(entry, dismiss);
    panel.onpointerenter = () => state.update(trigger, "panelHovered", true);
    panel.onpointerleave = () => state.update(trigger, "panelHovered", false);
    panel.addEventListener("focusin", () =>
      state.update(trigger, "panelFocused", true)
    );
    panel.addEventListener("focusout", () =>
      state.update(trigger, "panelFocused", false)
    );
    // Adjacent DOM order gives Tab access without trapping focus. The manual
    // popover puts the panel above overflow containers without a backdrop.
    trigger.after(panel);
    panel.showPopover();
  });
  function sync() {
    listeners?.abort();
    state.setEnabled(media.matches);
    if (!media.matches) return;
    listeners = new AbortController();
    const { signal } = listeners;
    // The panel stays at the right edge, far from most inline links. A fixed
    // delay cannot cover that distance, so progress toward it keeps it open.
    let distance = Infinity;
    document.addEventListener(
      "pointermove",
      (event) => {
        if (!panel) return;
        const next = distanceTo(panel, event);
        if (next < distance) state.approach();
        distance = next;
      },
      { signal }
    );
    for (const link of document.querySelectorAll<HTMLAnchorElement>(
      ".article-body a[href]"
    )) {
      if (!entries.has(link.href)) continue;
      link.addEventListener(
        "pointerenter",
        (event) => {
          if (event.pointerType !== "touch")
            state.update(link, "triggerHovered", true);
        },
        { signal }
      );
      link.addEventListener(
        "pointerleave",
        () => state.update(link, "triggerHovered", false),
        { signal }
      );
      link.addEventListener(
        "focus",
        () => state.update(link, "triggerFocused", true),
        { signal }
      );
      link.addEventListener(
        "blur",
        () => state.update(link, "triggerFocused", false),
        { signal }
      );
    }
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") dismiss();
      },
      { signal }
    );
  }
  media.addEventListener("change", sync);
  sync();
}
