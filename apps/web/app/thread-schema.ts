import { z } from "zod";

export const info = z.object({
  id: z.string(),
  subject: z.string(),
  kind: z.string(),
  status: z.string(),
  updated: z.string(),
  author: z.string(),
  last: z.string(),
  sender: z.string(),
  sequence: z.number(),
  progress: z.string().nullable(),
  can_confirm: z.boolean().optional(),
});
