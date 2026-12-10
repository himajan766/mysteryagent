// The demo: one ready-made case with scripted answers, so visitors can see how a game plays without a key.
// It answers the same calls as the real /api/* functions, entirely in the browser. Nothing here is secret.
export const DEMO = {
  setup: { environment: 'A Victorian country manor', cast: 4, guesses: 2, questions: 10 },
  case: {
    victim: { name: 'Sir Ambrose Vane', description: 'Owner of Wrexley Hall and its famous orchid collection.' },
    timeOfDeath: '11:30 PM',
    location: 'The orchid house',
    watson:
      "Holmes, it's Sir Ambrose Vane. Crane found him on the orchid house floor at twenty to midnight, an empty teacup beside him. " +
      'His lips are blue and his hands went numb before the end. That is poison, and I would say a plant poison. ' +
      'Four people were awake in the house tonight. One of them is lying to us.',
    clues:
      'A chamomile nightcap left at the orchid house door at 11. Monkshood dug up in the walled garden, which is kept locked. ' +
      'Damp soil trodden across the orchid house tiles.',
    suspects: [
      { id: 1, name: 'Lady Cordelia Vane', publicRole: 'His wife', heightCm: 168 },
      { id: 2, name: 'Silas Crane', publicRole: 'The butler', heightCm: 184 },
      { id: 3, name: 'Ada Finch', publicRole: 'Keeper of the orchids', heightCm: 162 },
      { id: 4, name: 'Rev. Hugh Mallory', publicRole: 'The vicar', heightCm: 177 },
    ],
  },
  killer: 3,
  solution:
    'Ada Finch did it. Sir Ambrose meant to sell the orchids and let her go. She dug monkshood from the walled garden, ' +
    'the one place only her key opens, and at a quarter past eleven tipped it into the tea Crane had left at the door. ' +
    'Crane and the vicar both saw her lantern on the way back.',
  lines: {
    1: {
      hello: "You'll forgive me if I don't weep in front of strangers. Ask what you must.",
      qa: [
        ['Where were you at eleven?', "In the drawing room, losing at whist to the vicar. He'll tell you. He cheats, but he'll tell you."],
        ['How was your marriage?', "Cold. Ambrose loved his orchids more than anyone in this house. That isn't a motive, Inspector. It's a Tuesday."],
        ['Who can get into the walled garden?', 'Nobody but Miss Finch. Ambrose gave her the only key. He trusted her with everything poisonous.'],
      ],
    },
    2: {
      hello: 'Silas Crane, sir. Thirty years in service to this house. I will help however I am able.',
      qa: [
        ['Did you bring Sir Ambrose his tea?', 'At eleven, as always. Chamomile with honey. I left the tray at the orchid house door. He disliked being disturbed among his plants.'],
        ['Did you see anyone near the tray?', 'Only a lantern, sir, at about a quarter past. It came from the walled garden towards the glasshouse. Miss Finch keeps late hours with her seedlings.'],
        ['What did you find at twenty to twelve?', 'The cup empty and Sir Ambrose on the floor. I rang for the house at once.'],
      ],
    },
    3: {
      hello: "I'm the one who keeps his orchids alive. Kept. I don't know what use I'll be to you.",
      qa: [
        ['Where were you tonight?', "In my rooms over the stables, potting seedlings, then asleep. I didn't hear a thing."],
        ['Who has the key to the walled garden?', 'I do. It hangs on my belt and never leaves me. Nobody gets in there without my knowing.'],
        ['Why is there fresh soil on your boots?', "I'm a gardener, Inspector. There's soil on everything I own. I repotted a dozen cattleyas this evening."],
      ],
    },
    4: {
      hello: 'A terrible night. Terrible. Ask me anything you like.',
      qa: [
        ['Where were you at eleven?', "At cards with Lady Vane until nearly midnight. We heard Crane's bell together."],
        ['Did you owe Sir Ambrose money?', '...Three hundred pounds, for the church roof. He was generous, and impatient. But a debt is no reason to kill a man.'],
        ['Did you see anyone outside?', 'From the drawing room window, yes. A lantern crossing the lawn a little after eleven, a small figure. I took it for the gardener girl.'],
      ],
    },
  },
};

/** The prepared questions this suspect hasn't been asked yet. */
export const unasked = (id, history = []) => DEMO.lines[id].qa.map(([q]) => q).filter((q) => !history.some((m) => m.text === q));

const pause = () => new Promise((r) => setTimeout(r, 450 + Math.random() * 500));

/** Stands in for api(): same request bodies in, same response shapes out. */
export async function demoApi(name, body, state) {
  await pause();
  const id = body.suspectId;
  if (name === 'question') return { question: unasked(id, body.history)[0] };
  if (name === 'ask') {
    const line = DEMO.lines[id];
    return { reply: body.question == null ? line.hello : line.qa.find(([q]) => q === body.question)?.[1] ?? 'I have nothing more to say.' };
  }
  if (name === 'accuse') {
    const correct = id === DEMO.killer, guessesLeft = correct ? state.guessesLeft : state.guessesLeft - 1, over = correct || guessesLeft === 0;
    const k = DEMO.case.suspects[DEMO.killer - 1];
    return { token: 'demo', correct, guessesLeft, over, reveal: over ? { id: k.id, name: k.name, solution: DEMO.solution } : undefined };
  }
  throw new Error('The demo has no ' + name + '.');
}
