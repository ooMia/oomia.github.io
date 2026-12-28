import { useTheme } from "fumadocs-ui/provider/base";
import { useEffect } from "react";

/** The existing provider owns html.light / html.dark. The report only mirrors it. */
export function AnnualReportBridge() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const frame = document.querySelector<HTMLIFrameElement>(
      "iframe[data-annual-report]"
    );
    if (!frame) return;

    // A sandbox without allow-same-origin has an opaque origin. Only send the
    // colour preference to this specific WindowProxy; never send site state.
    let pending = 0;
    function syncTheme() {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        const theme = document.documentElement.classList.contains("dark")
          ? "dark"
          : "light";
        frame?.contentWindow?.postMessage({ type: "oomia:theme", theme }, "*");
      });
    }
    function receiveHeight({ source, origin, data }: MessageEvent<unknown>) {
      if (
        origin !== "null" ||
        !source ||
        source !== frame?.contentWindow ||
        !data ||
        typeof data !== "object" ||
        Object.keys(data).length !== 2 ||
        !("type" in data) ||
        data.type !== "oomia:height" ||
        !("height" in data) ||
        typeof data.height !== "number" ||
        !Number.isFinite(data.height)
      )
        return;
      const height = String(
        Math.min(8192, Math.max(320, Math.ceil(data.height)))
      );
      if (frame.height !== height) frame.height = height;
    }

    window.addEventListener("message", receiveHeight);
    frame.addEventListener("load", syncTheme);
    syncTheme();
    return () => {
      cancelAnimationFrame(pending);
      frame.removeEventListener("load", syncTheme);
      window.removeEventListener("message", receiveHeight);
    };
  }, [resolvedTheme]);

  return null;
}
