import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { seal, open } from "./seal.ts";
import { accuse, checkCase, publicView, CaseError, type Case } from "./case.ts";

const secret = randomBytes(32).toString("base64");
const suspect = (name: string, isKiller = false, heightCm = 170) => ({
  name, publicRole: "Guest", heightCm, backstory: `SECRET-BACKSTORY-${name}`, alibi: `SECRET-ALIBI-${name}`, isKiller,
});
const sample = (): Case => ({
  victim: { name: "Lord Ashworth", description: "The host" },
  timeOfDeath: "9:30 pm", location: "Library", weapon: "Poker", causeOfDeath: "Blow", scene: "s", clues: "c",
  watson: "w", solution: "SECRET-SOLUTION",
  suspects: [suspect("Ada"), suspect("Ben", true), suspect("Cy")],
});

test("seal then open returns the same payload", () => {
  const payload = { case: sample(), guessesLeft: 3, wrong: [] };
  assert.deepEqual(open(seal(payload, secret), secret), payload);
});

test("the token does not contain the killer in the clear", () => {
  const token = seal({ case: sample(), guessesLeft: 3, wrong: [] }, secret);
  const asText = Buffer.from(token, "base64url").toString("latin1");
  assert.ok(!asText.includes("isKiller") && !asText.includes("SECRET"));
});

test("a changed token, a wrong key and junk are all refused", () => {
  const token = seal({ a: 1 }, secret);
  const raw = Buffer.from(token, "base64url");
  raw[raw.length - 1] ^= 1;
  assert.throws(() => open(raw.toString("base64url"), secret), /bad token/);
  assert.throws(() => open(token, randomBytes(32).toString("base64")), /bad token/);
  assert.throws(() => open("nonsense", secret), /bad token/);
});

test("a secret that is not 32 bytes is refused", () => {
  assert.throws(() => seal({}, "short"), /32 bytes/);
});

test("publicView leaks no backstory, alibi, solution or killer flag", () => {
  const json = JSON.stringify(publicView(sample()));
  for (const leak of ["SECRET", "isKiller", "backstory", "alibi", "solution"]) assert.ok(!json.includes(leak), leak);
  assert.deepEqual(publicView(sample()).suspects.map((s) => s.id), [1, 2, 3]);
});

test("checkCase wants the right count, one killer, unique names, an honest public role", () => {
  assert.throws(() => checkCase(sample(), 4), CaseError);
  const two = sample(); two.suspects[0].isKiller = true;
  assert.throws(() => checkCase(two, 3), /exactly one killer/);
  const none = sample(); none.suspects[1].isKiller = false;
  assert.throws(() => checkCase(none, 3), /exactly one killer/);
  const dup = sample(); dup.suspects[2].name = "ada";
  assert.throws(() => checkCase(dup, 3), /duplicate/);
  const tell = sample(); tell.suspects[1].publicRole = "The killer";
  assert.throws(() => checkCase(tell, 3), /gives the killer away/);
  assert.doesNotThrow(() => checkCase(sample(), 3));
});

test("checkCase clamps heights to the lineup's range", () => {
  const c = sample(); c.suspects[0].heightCm = 120; c.suspects[2].heightCm = 230.4;
  assert.deepEqual(checkCase(c, 3).suspects.map((s) => s.heightCm), [155, 170, 195]);
});

test("a wrong accusation costs a guess and reveals nothing until the last one", () => {
  let v = accuse({ case: sample(), guessesLeft: 3, wrong: [] }, 1);
  assert.deepEqual([v.correct, v.guessesLeft, v.over, v.reveal], [false, 2, false, undefined]);
  v = accuse(v.sealed, 3);
  assert.deepEqual([v.correct, v.guessesLeft, v.over], [false, 1, false]);
  assert.equal(v.reveal, undefined);
  assert.deepEqual(v.sealed.wrong, [1, 3]);
});

test("the right accusation ends the game and reveals the killer and the solution", () => {
  const v = accuse({ case: sample(), guessesLeft: 3, wrong: [] }, 2);
  assert.deepEqual([v.correct, v.over, v.guessesLeft], [true, true, 2]);
  assert.deepEqual(v.reveal, { id: 2, name: "Ben", solution: "SECRET-SOLUTION" });
});

test("running out of guesses reveals the killer too", () => {
  const v = accuse({ case: sample(), guessesLeft: 1, wrong: [] }, 1);
  assert.deepEqual([v.correct, v.over, v.reveal?.name], [false, true, "Ben"]);
});

test("accusing twice, after the end, or someone who isn't there is refused", () => {
  const first = accuse({ case: sample(), guessesLeft: 3, wrong: [] }, 1);
  assert.throws(() => accuse(first.sealed, 1), /already cleared/);
  assert.throws(() => accuse({ case: sample(), guessesLeft: 0, wrong: [] }, 1), /no guesses left/);
  assert.throws(() => accuse({ case: sample(), guessesLeft: 3, wrong: [] }, 9), /no such suspect/);
});
