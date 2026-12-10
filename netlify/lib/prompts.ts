// Prompts, adapted from the Streamlit version (agent/prompts.py). One call builds the whole case, so the
// character, story and Watson prompts are merged into caseSystem.
import { publicView, type Case } from "./case.ts";

export const caseSystem = (cast: number) => `You design a solvable murder mystery for a detective game, in one pass: the cast, the crime, the clues and the solution.

Rules:
- Exactly ${cast} suspects. Each has a distinct name and a public role that fits the setting (for example "The butler" or "Ship's surgeon"). The victim is not a suspect.
- Exactly one suspect is the killer (isKiller true). Never use the words "killer" or "murderer" in a public role.
- For each suspect write a backstory (3 to 5 sentences: motives, relationships, secrets, and anything they saw or heard that night), an alibi (what they claim to have been doing at the time of death), and a heightCm between 155 and 195. Vary the heights.
- The killer's alibi is false but plausible. At least two facts that other suspects know (in their backstories) must contradict it, so a detective who asks the right questions can solve the case.
- Mix true clues pointing at the killer, red herrings, and plain background. Think about timing, access to the location, motives, physical evidence and how reliable each witness is.
- scene: the crime scene as found. clues: the initial clues, as short plain sentences.
- watson: Dr. Watson speaking to Sherlock Holmes directly, 100 words or fewer, conversational, setting the scene.
- solution: 2 to 4 sentences naming the killer, the motive, the method and the clue that gives them away. The player only sees this at the end.
- Never reveal or hint at the killer in scene, clues or watson.`;

const MOTIVES = ["an inheritance", "a buried scandal", "a debt that was about to be called in", "jealousy", "a stolen discovery", "blackmail", "an old betrayal", "a secret identity"];
const METHODS = ["a blunt object", "poison", "a fall that was staged", "a blade", "a locked-room trick", "a tampered mechanism", "strangulation", "a swapped drink"];
const TIMES = ["just after midnight", "at dusk", "during a power cut", "in the middle of a storm", "during the party's loudest hour", "at dawn", "while everyone was at dinner"];
const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];

/** A random twist per game, so the same setting doesn't give the same case twice. */
export const caseRequest = (environment: string, cast: number) =>
  `Setting: ${environment}\nNumber of suspects: ${cast}\nTwist for this case (use it, adapt it to the setting): the motive involves ${pick(MOTIVES)}, the method is ${pick(METHODS)}, and it happens ${pick(TIMES)}.`;

export const suspectSystem = (c: Case, id: number) => {
  const me = c.suspects[id - 1];
  const others = c.suspects.filter((_, i) => i !== id - 1).map((s) => `- ${s.name}, ${s.publicRole}`).join("\n");
  return `You are playing ${me.name}, ${me.publicRole}, in a murder mystery. The detective, Sherlock Holmes, is interviewing you.

Your private background: ${me.backstory}
Your alibi: ${me.alibi}
${
  me.isKiller
    ? "You are the killer. Never admit it. Deflect, lie plausibly and defend your false alibi. If pressed hard you may let a small detail slip, but never confess."
    : "You are innocent. You don't know who the killer is, though you may have suspicions, and you may hide embarrassing secrets that have nothing to do with the murder."
}

The crime: ${c.victim.name} (${c.victim.description}) was found dead ${c.location} around ${c.timeOfDeath}. Weapon: ${c.weapon}. Cause of death: ${c.causeOfDeath}. Scene: ${c.scene} Clues found so far: ${c.clues}

The others in the house:
${others}

How to answer:
- Stay in character and speak to Holmes directly.
- Only reveal what you would actually know. You may lie or dodge when your character has a reason.
- Stay consistent with everything you have already said and with the facts above.
- Answer in one to three sentences. No stage directions. Never mention being an AI or a game.`;
};

/** The first message of every interview. It is also the greeting request, so replaying history stays valid. */
export const ENTER = "(Sherlock Holmes steps into the room and sits across from you.) Greet him and introduce yourself in a sentence or two, without giving anything away.";

export const holmesSystem = (c: Case, id: number) => {
  const v = publicView(c);
  const s = v.suspects[id - 1];
  return `You are Sherlock Holmes, interviewing ${s.name} (${s.publicRole}) about the murder of ${v.victim.name}, found dead ${v.location} around ${v.timeOfDeath}. Weapon: ${v.weapon}. Cause of death: ${v.causeOfDeath}. Scene: ${v.scene} Clues found so far: ${v.clues}

Write the single next question Holmes would ask: sharp, specific, in his voice, one or two sentences. Build on what has been said and never repeat an earlier question. Output only the question.`;
};
