import satori from "satori";
import sharp from "sharp";

import { fontsFor, supportedText } from "./fonts";
import { shareImage, type ShareImageInput } from "./template";

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;

const rendered = new Map<string, Promise<Uint8Array>>();

/** The same input always gives the same bytes; routes share one rendering. */
export function renderShareImage(input: ShareImageInput) {
  const key = JSON.stringify(input);
  let image = rendered.get(key);
  if (!image) {
    image = draw({
      ...input,
      title: supportedText(input.title),
      eyebrow: supportedText(input.eyebrow),
      footer: supportedText(input.footer),
    });
    rendered.set(key, image);
  }
  return image;
}

async function draw(input: ShareImageInput) {
  const element = shareImage(input);
  const fonts = fontsFor(`ooMia…${input.title}${input.eyebrow}${input.footer}`);
  const svg = await satori(
    // One family per subset: Satori then looks for each glyph in the next one.
    {
      ...element,
      props: {
        ...element.props,
        style: {
          ...element.props.style,
          fontFamily: [...new Set(fonts.map(({ name }) => name))].join(", "),
        },
      },
    },
    { ...SHARE_IMAGE_SIZE, fonts }
  );
  return new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
}
