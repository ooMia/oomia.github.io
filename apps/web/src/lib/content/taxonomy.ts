import { z } from "astro/zod";

import { CATEGORIES, normalizeTag, TAGS } from "./taxonomy-values";

export const categorySchema = z.enum(CATEGORIES);

export const tagsSchema = z
  .array(z.string().transform(normalizeTag).pipe(z.enum(TAGS)))
  .min(1)
  .max(3)
  .refine((tags) => new Set(tags).size === tags.length, {
    message: "Tags must be unique",
  });
