import { makeLlm } from "./llm.ts";
import type { Deps } from "./handlers.ts";

export const deps: Deps = {
  makeLlm,
  secret: () => {
    const s = process.env.CASE_SECRET;
    if (!s) throw new Error("CASE_SECRET is not set");
    return s;
  },
};
