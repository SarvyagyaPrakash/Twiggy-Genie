import { z } from "zod";

export const createTokenSchema = z.object({
  label: z.string().trim().min(1, "Label is required.").max(100),
});
