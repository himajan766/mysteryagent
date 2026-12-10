// The four endpoints as plain functions of (Request, deps), so the tests can run them with a fake model.
// The Netlify files in netlify/functions/ are one-line wrappers around handle().
import Anthropic from "@anthropic-ai/sdk";
import { accuse, CaseError, LIMITS, publicView, suspectAt, type Case, type Sealed } from "./case.ts";
import { Declined, type Llm, type Turn } from "./llm.ts";
import { open, seal } from "./seal.ts";

export type Deps = { makeLlm: (apiKey: string) => Llm; secret: () => string };
export type Name = "new-case" | "question" | "ask" | "accuse";

class Bad extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

type Body = Record<string, unknown>;

async function readBody(req: Request): Promise<Body> {
  const text = await req.text();
  if (text.length > 120_000) throw new Bad("Request too large.", 413);
  try {
    const b = JSON.parse(text);
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Body;
  } catch { /* falls through */ }
  throw new Bad("Send a JSON object.");
}

function apiKey(req: Request): string {
  const key = req.headers.get("x-anthropic-key")?.trim() ?? "";
  if (!key || key.length > 300) throw new Bad("Paste your Anthropic API key first.", 401);
  return key;
}

const int = (v: unknown, min: number, max: number, what: string): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new Bad(`${what} must be a whole number from ${min} to ${max}.`);
  return v;
};

function unseal(body: Body, secret: string): Sealed {
  if (typeof body.token !== "string" || !body.token) throw new Bad("Missing case token.");
  try {
    return open<Sealed>(body.token, secret);
  } catch {
    throw new Bad("That case token isn't valid. Start a new case.");
  }
}

function historyOf(body: Body): Turn[] {
  const h = body.history ?? [];
  if (!Array.isArray(h) || h.length > 60) throw new Bad("History is too long.");
  return h.map((t) => {
    if (!t || !["you", "sherlock", "suspect"].includes(t.from) || typeof t.text !== "string" || t.text.length > 1500) throw new Bad("Bad history entry.");
    return { from: t.from, text: t.text } as Turn;
  });
}

function suspectOf(c: Case, body: Body): number {
  const id = int(body.suspectId, 1, c.suspects.length, "suspectId");
  if (!suspectAt(c, id)) throw new Bad("No such suspect.");
  return id;
}

const routes: Record<Name, (body: Body, req: Request, deps: Deps) => Promise<unknown>> = {
  async "new-case"(body, req, deps) {
    const environment = typeof body.environment === "string" ? body.environment.trim() : "";
    if (!environment || environment.length > 120) throw new Bad("Describe the setting in a few words.");
    const cast = int(body.cast, LIMITS.minCast, LIMITS.maxCast, "Suspects");
    const guesses = int(body.guesses, 1, LIMITS.maxGuesses, "Guesses");
    const c = await deps.makeLlm(apiKey(req)).newCase(environment, cast);
    const sealed: Sealed = { case: c, guessesLeft: guesses, wrong: [] };
    return { token: seal(sealed, deps.secret()), guessesLeft: guesses, case: publicView(c) };
  },

  async question(body, req, deps) {
    const { case: c } = unseal(body, deps.secret());
    const question = await deps.makeLlm(apiKey(req)).holmesAsks(c, suspectOf(c, body), historyOf(body));
    return { question };
  },

  async ask(body, req, deps) {
    const { case: c } = unseal(body, deps.secret());
    const id = suspectOf(c, body);
    const history = historyOf(body);
    const q = body.question ?? null;
    if (q !== null && (typeof q !== "string" || !q.trim() || q.length > 500)) throw new Bad("Ask a question of up to 500 characters.");
    if (q === null && history.length) throw new Bad("The greeting comes first.");
    const reply = await deps.makeLlm(apiKey(req)).reply(c, id, history, q === null ? null : q.trim());
    return { reply };
  },

  // No model call here, so no API key needed.
  async accuse(body, _req, deps) {
    const sealed = unseal(body, deps.secret());
    try {
      const v = accuse(sealed, suspectOf(sealed.case, body));
      return { token: seal(v.sealed, deps.secret()), correct: v.correct, guessesLeft: v.guessesLeft, over: v.over, reveal: v.reveal };
    } catch (e) {
      if (e instanceof CaseError) throw new Bad(e.message);
      throw e;
    }
  },
};

/** Most specific first. Only a status or class name is logged, never the request, headers or key. */
function fail(name: Name, e: unknown): Response {
  if (e instanceof Bad) return json(e.status, { error: e.message });
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return json(401, { error: "Anthropic rejected that API key." });
  if (e instanceof Anthropic.RateLimitError) return json(429, { error: "Anthropic says slow down. Wait a moment and try again." });
  if (e instanceof Anthropic.BadRequestError) return json(400, { error: `Anthropic refused the request: ${e.message}` });
  if (e instanceof Declined) return json(422, { error: "The model declined that request. Try a different setting." });
  if (e instanceof CaseError) return json(502, { error: "The case didn't hold together. Try again." });
  if (e instanceof Anthropic.APIError) {
    console.error(`mystery-agent ${name}: Anthropic status ${e.status}`);
    return json(502, { error: "Anthropic had a problem. Try again." });
  }
  console.error(`mystery-agent ${name}: ${e instanceof Error ? e.constructor.name + " " + e.message : "unknown error"}`);
  return json(500, { error: "Something broke on the server." });
}

export async function handle(name: Name, req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "POST only." });
  try {
    return json(200, await routes[name](await readBody(req), req, deps));
  } catch (e) {
    return fail(name, e);
  }
}
