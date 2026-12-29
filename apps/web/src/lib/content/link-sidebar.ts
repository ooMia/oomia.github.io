import { externalHttpUrl } from "@workspace/md/runtime";
import { fromMarkdown } from "mdast-util-from-markdown";

import { isRecord, type LinkCardProps } from "./link-card";

export type LinkSidebarEntry = Pick<
  LinkCardProps,
  "url" | "title" | "siteName" | "presentation"
> & {
  summary: string;
  generatedAt: string;
};

function line(value: unknown): value is string {
  return typeof value === "string" && /^\S(?:[^\r\n]*\S)?$/.test(value);
}

function project(record: unknown): LinkSidebarEntry | undefined {
  if (!isRecord(record)) return;
  const {
    url: raw,
    title,
    summary,
    generatedAt,
    preview,
    presentation,
    extraction,
  } = record;
  if (isRecord(extraction) && extraction["extractor"] === "url-policy") return;
  const url = typeof raw === "string" && externalHttpUrl(raw);
  if (
    !url ||
    typeof title !== "string" ||
    !title.trim() ||
    typeof summary !== "string" ||
    !summary.trim() ||
    Array.from(summary.trim()).length > 4000 ||
    typeof generatedAt !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(generatedAt) ||
    !Number.isFinite(Date.parse(generatedAt))
  )
    return;
  const site =
    isRecord(preview) && preview["state"] === "available"
      ? preview["siteName"]
      : undefined;
  if (site !== undefined && !line(site)) return;
  const entry = {
    url,
    title: title.trim().replace(/\s+/g, " "),
    summary: summary.trim(),
    generatedAt,
    ...(site ? { siteName: site } : {}),
  };
  if (
    presentation === undefined ||
    (isRecord(presentation) && presentation["state"] === "unavailable")
  )
    return entry;
  if (!isRecord(presentation)) return;
  const { locale, summaryLines } = presentation;
  if (
    typeof locale !== "string" ||
    !locale ||
    !Array.isArray(summaryLines) ||
    summaryLines.length !== 3 ||
    !summaryLines.every(line)
  )
    return;
  return {
    ...entry,
    presentation: {
      locale,
      summaryLines: [summaryLines[0]!, summaryLines[1]!, summaryLines[2]!],
    },
  };
}

export function projectSidebar(records: unknown): LinkSidebarEntry[] {
  return Array.isArray(records)
    ? records.flatMap((record) => project(record) ?? [])
    : [];
}

// Only these nodes cross the build/browser boundary. Neither HTML nor images
// (including Markdown image destinations) are forwarded to the browser.
type Node = ReturnType<typeof fromMarkdown>["children"][number];
export type SummaryNode =
  | string
  | {
      tag:
        | "details"
        | "summary"
        | "p"
        | "strong"
        | "em"
        | "h3"
        | "ol"
        | "ul"
        | "li"
        | "blockquote"
        | "pre"
        | "code"
        | "br"
        | "hr"
        | "a";
      children: SummaryNode[];
      href?: string;
    };

function compile(node: Node): SummaryNode[] {
  const children: SummaryNode[] =
    "children" in node ? node.children.flatMap(compile) : [];
  switch (node.type) {
    case "text":
      return [node.value];
    case "code": {
      const code: SummaryNode = { tag: "pre", children: [node.value] };
      return node.lang === "mermaid"
        ? [
            {
              tag: "details",
              children: [
                { tag: "summary", children: ["다이어그램 코드"] },
                code,
              ],
            },
          ]
        : [code];
    }
    case "inlineCode":
      return [{ tag: "code", children: [node.value] }];
    case "paragraph":
      return [{ tag: "p", children }];
    case "heading":
      return [{ tag: "h3", children }];
    case "emphasis":
      return [{ tag: "em", children }];
    case "strong":
    case "blockquote":
      return [{ tag: node.type, children }];
    case "list":
      return [{ tag: node.ordered ? "ol" : "ul", children }];
    case "listItem":
      return [{ tag: "li", children }];
    case "break":
      return [{ tag: "br", children }];
    case "thematicBreak":
      return [{ tag: "hr", children }];
    case "link": {
      const href = /^https?:\/\//i.test(node.url) && externalHttpUrl(node.url);
      return href ? [{ tag: "a", href, children }] : children;
    }
    default:
      return children;
  }
}

export function compileSidebar(records: unknown) {
  return projectSidebar(records).map(
    ({ url, title, siteName, generatedAt, summary }) => ({
      url,
      title,
      siteName,
      generatedAt,
      content: fromMarkdown(summary).children.flatMap(compile),
    })
  );
}
