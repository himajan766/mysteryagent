// Every call to Claude. The visitor's own API key builds the client for one request and is never stored or logged.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { CaseSchema, checkCase, CaseError, type Case } from "./case.ts";
import { caseRequest, caseSystem, ENTER, holmesSystem, suspectSystem } from "./prompts.ts";

export const MODEL = "claude-haiku-5-5";

export type Turn = { from: "you" | "sherlock" | "suspect"; text: string };
export type Llm = {
  newCase(environment: string, cast: number): Promise<Case>;
  /** question null = the suspect's greeting (history must be empty). */
  reply(c: Case, id: number, history: Turn[], question: string | null): Promise<string>;
  holmesAsks(c: Case, id: number, history: Turn[]): Promise<string>;
};

/** The model declined (stop_reason "refusal"). Haiku 5.5 has no server-side fallback. */
export class Declined extends Error {}

type Msg = { role: "user" | "assistant"; content: string };

/** ENTER, then the history as alternating turns (the player's and Holmes's questions are both "user"), then the new question. */
export function interview(history: Turn[], question: string | null): Msg[] {
  const out: Msg[] = [{ role: "user", content: ENTER }];
  const push = (role: Msg["role"], content: string) => {
    const last = out[out.length - 1];
    if (last.role === role) last.content += "\n\n" + content;
    else out.push({ role, content });
  };
  for (const t of history) push(t.from === "suspect" ? "assistant" : "user", t.text);
  if (question !== null) push("user", question);
  return out;
}

function textOf(res: Anthropic.Message): string {
  if (res.stop_reason === "refusal") throw new Declined();
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
  if (!text) throw new Error(`empty reply (stop_reason ${res.stop_reason})`);
  return text;
}

export function makeLlm(apiKey: string): Llm {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 50_000 });
  // max_tokens leaves room for adaptive thinking, which counts against it.
  const say = (system: string, messages: Msg[]) =>
    client.messages.create({ model: MODEL, max_tokens: 2000, system, messages, output_config: { effort: "low" } }).then(textOf);

  return {
    async newCase(environment, cast) {
      const res = await client.messages.parse({
        model: MODEL,
        max_tokens: 8000,
        system: caseSystem(cast),
        messages: [{ role: "user", content: caseRequest(environment, cast) }],
        output_config: { effort: "medium", format: zodOutputFormat(CaseSchema) },
      });
      if (res.stop_reason === "refusal") throw new Declined();
      if (!res.parsed_output) throw new CaseError("the model did not return a case");
      return checkCase(res.parsed_output, cast);
    },
    reply: (c, id, history, question) => say(suspectSystem(c, id), interview(history, question)),
    holmesAsks(c, id, history) {
      const name = c.suspects[id - 1].name;
      const transcript = history.map((t) => `${t.from === "suspect" ? name : "Holmes"}: ${t.text}`).join("\n");
      return say(holmesSystem(c, id), [{ role: "user", content: `Interview so far:\n${transcript}\n\nAsk your next question.` }]);
    },
  };
}
