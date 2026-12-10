import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { handle, type Deps, type Name } from "./handlers.ts";
import { Declined, interview, type Llm, type Turn } from "./llm.ts";
import { CaseError, type Case } from "./case.ts";

const KEY = "sk-ant-test-KEY-12345";
const secret = randomBytes(32).toString("base64");
const suspect = (name: string, isKiller = false) => ({
  name, publicRole: "Guest", heightCm: 170, backstory: `SECRET-BACKSTORY-${name}`, alibi: `SECRET-ALIBI-${name}`, isKiller,
});
const theCase = (): Case => ({
  victim: { name: "Lord Ashworth", description: "The host" }, timeOfDeath: "9:30 pm", location: "Library", weapon: "Poker",
  causeOfDeath: "Blow", scene: "s", clues: "c", watson: "w", solution: "SECRET-SOLUTION",
  suspects: [suspect("Ada"), suspect("Ben", true), suspect("Cy")],
});

type Calls = { keys: string[]; replies: unknown[][]; asks: unknown[][] };
function fake(over: Partial<Llm> = {}): { deps: Deps; calls: Calls } {
  const calls: Calls = { keys: [], replies: [], asks: [] };
  const llm: Llm = {
    newCase: async () => theCase(),
    reply: async (...a) => (calls.replies.push(a), "Good evening, Mr. Holmes."),
    holmesAsks: async (...a) => (calls.asks.push(a), "Where were you at nine thirty?"),
    ...over,
  };
  return { deps: { makeLlm: (k) => (calls.keys.push(k), llm), secret: () => secret }, calls };
}

async function call(name: Name, body: unknown, deps: Deps, headers: Record<string, string> = { "x-anthropic-key": KEY }) {
  const res = await handle(name, new Request("http://x/api/" + name, { method: "POST", body: JSON.stringify(body), headers }), deps);
  return { status: res.status, body: (await res.json()) as any };
}
const start = async (deps: Deps, guesses = 3) =>
  (await call("new-case", { environment: "Manor", cast: 3, guesses }, deps)).body;

test("new-case builds a case, uses the visitor's key, and sends the page nothing secret", async () => {
  const { deps, calls } = fake();
  const r = await call("new-case", { environment: "Manor", cast: 3, guesses: 3 }, deps);
  assert.equal(r.status, 200);
  assert.deepEqual(calls.keys, [KEY]);
  const text = JSON.stringify(r.body);
  for (const leak of ["SECRET", "isKiller", "backstory", "alibi", "solution", KEY]) assert.ok(!text.includes(leak), leak);
  assert.equal(r.body.case.suspects.length, 3);
  assert.equal(r.body.guessesLeft, 3);
  assert.ok(typeof r.body.token === "string" && r.body.token.length > 50);
});

test("new-case needs a key and sane inputs", async () => {
  const { deps } = fake();
  assert.equal((await call("new-case", { environment: "Manor", cast: 3, guesses: 3 }, deps, {})).status, 401);
  for (const bad of [{ environment: "", cast: 3, guesses: 3 }, { environment: "M", cast: 2, guesses: 3 }, { environment: "M", cast: 9, guesses: 3 },
    { environment: "M", cast: 3, guesses: 0 }, { environment: "M", cast: "3", guesses: 3 }, { environment: "x".repeat(121), cast: 3, guesses: 3 }]) {
    assert.equal((await call("new-case", bad, deps)).status, 400, JSON.stringify(bad));
  }
});

test("only POST is allowed, and the body must be a JSON object", async () => {
  const { deps } = fake();
  assert.equal((await handle("ask", new Request("http://x/api/ask"), deps)).status, 405);
  assert.equal((await call("ask", [1], deps)).status, 400);
  const res = await handle("ask", new Request("http://x/api/ask", { method: "POST", body: "not json" }), deps);
  assert.equal(res.status, 400);
});

test("ask greets with empty history and answers a question with it", async () => {
  const { deps, calls } = fake();
  const { token } = await start(deps);
  let r = await call("ask", { token, suspectId: 2 }, deps);
  assert.equal(r.body.reply, "Good evening, Mr. Holmes.");
  assert.deepEqual(calls.replies[0].slice(1), [2, [], null]);
  const history: Turn[] = [{ from: "suspect", text: "Hello." }];
  r = await call("ask", { token, suspectId: 2, history, question: " Where were you? " }, deps);
  assert.equal(r.status, 200);
  assert.deepEqual(calls.replies[1].slice(1), [2, history, "Where were you?"]);
  assert.equal((await call("ask", { token, suspectId: 2, history }, deps)).status, 400);
});

test("ask and question refuse bad tokens, suspects, history and questions", async () => {
  const { deps } = fake();
  const { token } = await start(deps);
  assert.equal((await call("ask", { suspectId: 1 }, deps)).status, 400);
  assert.equal((await call("ask", { token: token.slice(0, -4) + "AAAA", suspectId: 1 }, deps)).status, 400);
  assert.equal((await call("ask", { token, suspectId: 4 }, deps)).status, 400);
  assert.equal((await call("ask", { token, suspectId: 1, question: "" }, deps)).status, 400);
  assert.equal((await call("ask", { token, suspectId: 1, question: "x".repeat(501), history: [] }, deps)).status, 400);
  assert.equal((await call("question", { token, suspectId: 1, history: [{ from: "robot", text: "hi" }] }, deps)).status, 400);
  assert.equal((await call("question", { token, suspectId: 1 }, deps, {})).status, 401);
});

test("question returns Holmes's question", async () => {
  const { deps, calls } = fake();
  const { token } = await start(deps);
  const r = await call("question", { token, suspectId: 3, history: [{ from: "suspect", text: "Hello." }] }, deps);
  assert.equal(r.body.question, "Where were you at nine thirty?");
  assert.equal(calls.asks.length, 1);
});

test("accuse needs no key, hands back a new token, and reveals only at the end", async () => {
  const { deps } = fake();
  let { token } = await start(deps, 2);
  let r = await call("accuse", { token, suspectId: 1 }, deps, {});
  assert.deepEqual([r.status, r.body.correct, r.body.guessesLeft, r.body.over, r.body.reveal], [200, false, 1, false, undefined]);
  token = r.body.token;
  assert.equal((await call("accuse", { token, suspectId: 1 }, deps, {})).status, 400);
  r = await call("accuse", { token, suspectId: 2 }, deps, {});
  assert.deepEqual([r.body.correct, r.body.over, r.body.reveal.name], [true, true, "Ben"]);
  assert.equal((await call("accuse", { token: r.body.token, suspectId: 3 }, deps, {})).body.error, "no guesses left");
});

// Tokens are stateless: resending an older token does give its guesses back. That only cheats yourself.
test("a spent token can't accuse again", async () => {
  const { deps } = fake();
  const { token } = await start(deps, 1);
  const spent = await call("accuse", { token, suspectId: 1 }, deps, {});
  assert.equal(spent.body.over, true);
  assert.equal((await call("accuse", { token: spent.body.token, suspectId: 3 }, deps, {})).status, 400);
});

test("Anthropic errors become clear statuses, and the key is never echoed or logged", async () => {
  const logged: string[] = [];
  const realError = console.error;
  console.error = (...a: unknown[]) => void logged.push(a.join(" "));
  try {
    const gen = (status: number, type: string) => Anthropic.APIError.generate(status, { error: { type, message: `m${status}` } }, `m${status}`, new Headers());
    for (const [err, status] of [[gen(401, "authentication_error"), 401], [gen(429, "rate_limit_error"), 429], [gen(400, "invalid_request_error"), 400],
      [gen(500, "api_error"), 502], [new Declined(), 422], [new CaseError("x"), 502], [new Error("boom"), 500]] as const) {
      const { deps } = fake({ newCase: async () => { throw err; } });
      const r = await call("new-case", { environment: "Manor", cast: 3, guesses: 3 }, deps);
      assert.equal(r.status, status, String(err));
      assert.ok(!JSON.stringify(r.body).includes(KEY));
    }
    assert.ok(logged.length > 0 && logged.every((l) => !l.includes(KEY)), logged.join("|"));
  } finally {
    console.error = realError;
  }
});

test("interview() starts and ends on the user, alternates roles, and merges the player's and Holmes's questions", () => {
  const greet = interview([], null);
  assert.equal(greet.length, 1);
  assert.equal(greet[0].role, "user");
  const m = interview([
    { from: "suspect", text: "Hello." }, { from: "you", text: "Where were you?" }, { from: "sherlock", text: "And who saw you?" },
    { from: "suspect", text: "The cook." },
  ], "Is that all?");
  assert.deepEqual(m.map((x) => x.role), ["user", "assistant", "user", "assistant", "user"]);
  assert.equal(m[2].content, "Where were you?\n\nAnd who saw you?");
  assert.equal(m.at(-1)!.content, "Is that all?");
});
