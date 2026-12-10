// The case and its rules. Pure functions: no network, no secrets, so the tests can pin them down.
import { z } from "zod";

export const CaseSchema = z.object({
  victim: z.object({ name: z.string(), description: z.string() }),
  timeOfDeath: z.string(),
  location: z.string(),
  weapon: z.string(),
  causeOfDeath: z.string(),
  scene: z.string(),
  clues: z.string(),
  watson: z.string(),
  solution: z.string(),
  suspects: z.array(
    z.object({
      name: z.string(),
      publicRole: z.string(),
      heightCm: z.number(),
      backstory: z.string(),
      alibi: z.string(),
      isKiller: z.boolean(),
    }),
  ),
});
export type Case = z.infer<typeof CaseSchema>;

/** What the browser keeps between turns, sealed. */
export type Sealed = { case: Case; guessesLeft: number; wrong: number[] };

export const LIMITS = { minCast: 3, maxCast: 8, maxGuesses: 5 };

/** Throws if the model's case can't be played; clamps heights so the lineup always fits. */
export function checkCase(c: Case, cast: number): Case {
  if (c.suspects.length !== cast) throw new CaseError(`wanted ${cast} suspects, got ${c.suspects.length}`);
  if (c.suspects.filter((s) => s.isKiller).length !== 1) throw new CaseError("need exactly one killer");
  if (new Set(c.suspects.map((s) => s.name.toLowerCase())).size !== cast) throw new CaseError("duplicate names");
  if (c.suspects.some((s) => /killer|murderer/i.test(s.publicRole))) throw new CaseError("a public role gives the killer away");
  return { ...c, suspects: c.suspects.map((s) => ({ ...s, heightCm: Math.min(195, Math.max(155, Math.round(s.heightCm))) })) };
}
export class CaseError extends Error {}

/** Suspects are numbered from 1 in the UI and in every request. */
export const suspectAt = (c: Case, id: number) => c.suspects[id - 1];
export const killerId = (c: Case) => c.suspects.findIndex((s) => s.isKiller) + 1;

/** Everything the page may see: no backstories, alibis, solution or killer flag. */
export function publicView(c: Case) {
  return {
    victim: c.victim,
    timeOfDeath: c.timeOfDeath,
    location: c.location,
    weapon: c.weapon,
    causeOfDeath: c.causeOfDeath,
    scene: c.scene,
    clues: c.clues,
    watson: c.watson,
    suspects: c.suspects.map((s, i) => ({ id: i + 1, name: s.name, publicRole: s.publicRole, heightCm: s.heightCm })),
  };
}

export type Verdict = { sealed: Sealed; correct: boolean; guessesLeft: number; over: boolean; reveal?: { id: number; name: string; solution: string } };

export function accuse(s: Sealed, id: number): Verdict {
  if (s.guessesLeft <= 0) throw new CaseError("no guesses left");
  if (!suspectAt(s.case, id)) throw new CaseError("no such suspect");
  if (s.wrong.includes(id)) throw new CaseError("already cleared");
  const correct = id === killerId(s.case);
  const guessesLeft = s.guessesLeft - 1;
  const over = correct || guessesLeft === 0;
  const k = killerId(s.case);
  return {
    sealed: { ...s, guessesLeft, wrong: correct ? s.wrong : [...s.wrong, id] },
    correct,
    guessesLeft,
    over,
    reveal: over ? { id: k, name: suspectAt(s.case, k).name, solution: s.case.solution } : undefined,
  };
}
