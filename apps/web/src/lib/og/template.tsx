import type { Season } from "../presentation/season";

export interface ShareImageInput {
  readonly title: string;
  readonly eyebrow: string;
  readonly footer: string;
  readonly season: Season;
}

/** The light season tokens of global.css; Satori cannot read oklch(). */
const palette: Record<
  Season,
  Record<"paper" | "ink" | "line" | "focus", string>
> = {
  spring: {
    paper: "#f2f7f3",
    ink: "#19251b",
    line: "#bfcbc1",
    focus: "#006b2d",
  },
  summer: {
    paper: "#f1f7fa",
    ink: "#15242b",
    line: "#bbcad2",
    focus: "#00579a",
  },
  autumn: {
    paper: "#faf5f0",
    ink: "#2b1f15",
    line: "#d2c5bb",
    focus: "#8d3c18",
  },
  winter: {
    paper: "#f3f6fb",
    ink: "#1b222e",
    line: "#c0c8d5",
    focus: "#404d89",
  },
};

const titleSize = (title: string) => {
  const { length } = Array.from(title);
  return length > 44 ? 58 : length > 22 ? 70 : 88;
};

export function shareImage({
  title,
  eyebrow,
  footer,
  season,
}: ShareImageInput) {
  const { paper, ink, line, focus } = palette[season];
  const mark = (fill: string) => (
    <div
      style={{
        width: 20,
        height: 36,
        border: `5px solid ${ink}`,
        borderRadius: 11,
        background: fill,
      }}
    />
  );
  return (
    <div
      style={{
        boxSizing: "border-box",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 76px 56px",
        background: paper,
        color: ink,
      }}
    >
      <div style={{ display: "flex", fontSize: 28, color: focus }}>
        {eyebrow}
      </div>
      <div
        style={{
          display: "block",
          fontSize: titleSize(title),
          fontWeight: 700,
          lineHeight: 1.3,
          letterSpacing: "-0.035em",
          wordBreak: "keep-all",
          lineClamp: 4,
        }}
      >
        {title}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: 32,
          borderTop: `2px solid ${line}`,
          fontSize: 28,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ display: "flex", gap: 5, transform: "rotate(-15deg)" }}>
            {mark(paper)}
            {mark(focus)}
          </div>
          <span style={{ fontSize: 38, fontWeight: 700 }}>ooMia</span>
        </div>
        <span>{footer}</span>
      </div>
    </div>
  );
}
