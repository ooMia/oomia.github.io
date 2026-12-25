/** Inline Markdown to readable text for feeds and search. */
export function plainText(markdown: string) {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[\^[^\]]+\]:?/g, "")
    .replace(/(`+)(.+?)\1/g, "$2")
    .replace(/(\*\*|~~|==)(.+?)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
}

/** Description as a feed summary, cut at a word boundary only when overlong. */
export function plainSummary(markdown: string, limit = 200) {
  const text = plainText(markdown);
  const characters = Array.from(text);
  if (characters.length <= limit) return text;
  const cut = characters.slice(0, limit - 1).join("");
  return `${cut.replace(/\s+\S*$/, "")}…`;
}

/** Searchable prose of a Markdown/MDX body: no code blocks, tags or markers. */
export function plainBody(markdown: string) {
  return plainText(
    markdown
      .replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\2[ \t]*$/gm, "")
      .replace(/<\/?[A-Za-z][^>\n]*>/g, " ")
      .replace(/^[ \t]*(?:#{1,6}|>|[-*+]|\d+\.)[ \t]+/gm, "")
      .replace(/^[ \t]*\|?[ \t:|-]+\|?[ \t]*$/gm, "")
  );
}
