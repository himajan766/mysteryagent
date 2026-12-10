import type { Config } from "@netlify/functions";
import { handle } from "../lib/handlers.ts";
import { deps } from "../lib/deps.ts";

export default (req: Request) => handle("question", req, deps);

export const config: Config = { path: "/api/question", method: "POST" };
