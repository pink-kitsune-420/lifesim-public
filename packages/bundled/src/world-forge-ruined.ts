// World Forge, for ideas about life after the end: one walled street with people in it, and a ruined town outside.
type Raw = Record<string, unknown>;

const FANTASY = /fantasy|medieval|magic|tavern|guild|kingdom|wizard|castle|dragon/;
const FUTURE = /cyber|neon|space|orbital|station|sci-?fi|mars|synth/;

/** The dead walk in it, whatever else it is. */
export const soundsInfected = (idea: string): boolean => /zombie|undead|walking dead|outbreak|infected/i.test(idea);
/** It is a modern world that came to an end. An outbreak in a castle or on a space station stays one of those. */
export const soundsRuined = (idea: string): boolean => {
  const low = idea.toLowerCase();
  if (FANTASY.test(low)) return false;
  return /apocalyp|wasteland|after the end|fallout|collapse of/.test(low) || (soundsInfected(low) && !FUTURE.test(low));
};

const SAFE = 'safe-house';

/** Turn a plain modern draft into a ruined one. The order of districts and places stays, since the AI names them by it. */
export function ruin(pack: Raw, world: { id: string; name: string }): void {
  const id = (s: string) => `${world.id}.${s}`;
  const [inside, outside] = [`${world.id}-core`, `${world.id}-heights`];
  pack.worldKit = 'ruined';
  pack.outbreak = true;
  pack.requires = {
    'core-life': '^0.3.0',
    social: '^0.2.0',
    work: '^0.1.0',
    infection: '^0.1.0',
    scavenging: '^0.1.0',
    crafting: '^0.1.0',
    factions: '^0.1.0',
    governments: '^0.1.0',
  };
  pack.conflicts = ['phone', 'internet', 'bank', 'transport'];
  pack.currencies = [
    { id: id('chits'), name: 'Chits', code: 'CHT', symbol: 'chits', position: 'suffix', decimals: 0, space: true, exchangeScale: 1 },
  ];
  delete pack.securities;
  delete pack.websites;
  pack.districts = [
    {
      id: inside,
      name: 'The Fold',
      x: 0,
      y: 0,
      layout: 'holdfast',
      description: 'One street behind a wall of cars and corrugated iron. Beans grow in old bathtubs and somebody is always on the gate.',
    },
    {
      id: outside,
      name: 'Old Town',
      x: 2,
      y: 1,
      layout: 'ruined-town',
      description: 'Shops with their fronts stove in, weeds through the tarmac, and people who aren’t people any more.',
    },
  ];
  const kept = { district: inside, public: true };
  const left = { district: outside, public: true };
  pack.places = [
    {
      id: id('home'),
      name: 'Your room',
      district: inside,
      kind: 'home',
      public: false,
      tags: ['home', 'bed', 'kitchen', 'shower', SAFE],
      description: 'Two rooms with boards on the lower windows and a lock that works. It was somebody else’s.',
    },
    {
      ...kept,
      id: id('hub'),
      name: 'The Long Table',
      kind: 'cafe',
      tags: ['cafe', 'food', 'social', 'work', SAFE],
      hours: { open: '07:00', close: '21:00' },
      description: 'Everyone who can walk eats here. The soup is mostly beans.',
    },
    {
      ...kept,
      id: id('market'),
      name: 'The swap shop',
      kind: 'shop',
      tags: ['shop', 'shop:groceries', 'shop:workshop', 'work', SAFE],
      hours: { open: '08:00', close: '18:00' },
      description: 'Rope, nails, mended coats, and a bench at the back for mending more.',
    },
    {
      ...kept,
      id: id('surgery'),
      name: 'The sickroom',
      kind: 'clinic',
      tags: ['clinic', 'lab', SAFE],
      description: 'Four camp beds, a locked cupboard, and a microscope from the school.',
    },
    {
      ...left,
      id: id('park'),
      name: 'The old gardens',
      kind: 'park',
      tags: ['park', 'outdoors'],
      description: 'Roses gone wild over the benches. Something moves behind the bandstand.',
    },
    {
      ...left,
      id: id('supermarket'),
      name: 'Dalby’s supermarket',
      kind: 'shop',
      tags: ['derelict', 'indoors', 'scavenge:food'],
      description: 'Trolleys in a heap across the doors. The tins that rolled under the shelves are still there.',
    },
    {
      ...left,
      id: id('pharmacy'),
      name: 'The corner pharmacy',
      kind: 'clinic',
      tags: ['derelict', 'indoors', 'scavenge:medicine', 'cure-notes'],
      description: 'Glass underfoot, and a dispensary door that somebody barricaded from the inside.',
    },
    {
      ...left,
      id: id('garage'),
      name: 'Pike’s garage',
      kind: 'workshop',
      tags: ['derelict', 'indoors', 'scavenge:parts', 'scavenge:tools'],
      description: 'A car still up on the ramp. Whoever was working on it left in a hurry.',
    },
  ];
  const at = (place: string, from: string, to: string, doing: string) => ({ days: 'daily', from, to, at: id(place), doing });
  const turned = (key: string, name: string, pronouns: string, age: number, place: string, days: number, bio: string) => ({
    id: id(key),
    name,
    descriptor: 'one of the lost',
    pronouns,
    age,
    home: id(place),
    bio,
    lost: days,
  });
  pack.people = [
    {
      id: id('host'),
      name: 'Dunya Marsh',
      descriptor: 'woman with a ladle and a list',
      pronouns: 'she',
      age: 47,
      traits: ['friendly', 'ambitious'],
      home: id('hub'),
      bio: 'Feeds everyone in the Fold and knows to the spoon what is left.',
      facts: ['Ran a school kitchen before.', 'Counts the tins every night.'],
      secrets: ['The stores are lower than she has told anybody.'],
      routine: [at('hub', '06:30', '18:00', 'making soup go further'), at('market', '18:00', '19:30', 'going over the stores')],
    },
    {
      id: id('merchant'),
      name: 'Col Haverley',
      descriptor: 'man with a tool belt',
      pronouns: 'he',
      age: 39,
      traits: ['creative', 'outgoing'],
      home: id('market'),
      bio: 'Built most of the wall and mends the rest of it.',
      facts: ['Can make a door out of three other doors.'],
      secrets: ['Still leaves a light in the window for his brother.'],
      routine: [at('market', '08:00', '18:00', 'mending things'), at('hub', '18:00', '21:00', 'eating with the others')],
    },
    {
      id: id('scholar'),
      name: 'Ines Okoro',
      descriptor: 'someone with ink on their sleeves',
      pronouns: 'they',
      age: 33,
      traits: ['bookish', 'creative'],
      home: id('surgery'),
      bio: 'Was a lab technician. Is now the nearest thing to a doctor.',
      facts: ['Keeps notes on everyone who has been bitten.'],
      secrets: ['Thinks it can be cured, and is afraid to say so.'],
      routine: [at('surgery', '08:00', '18:00', 'writing up notes'), at('hub', '18:00', '20:00', 'eating with a book open')],
    },
    turned('lost-1', 'Martin Dalby', 'he', 58, 'supermarket', 40, 'He had the supermarket. He is still in it.'),
    turned('lost-2', 'Yewande Cole', 'she', 36, 'pharmacy', 9, 'She shut the dispensary door behind her to keep the others safe.'),
    turned('lost-3', 'Kit Haverley', 'he', 34, 'park', 12, 'Col’s brother. He was on his way home.'),
    turned('lost-4', 'Noor Fielding', 'they', 29, 'garage', 25, 'They were nearly done with the car.'),
  ];
  pack.jobs = [
    {
      id: id('counter-job'),
      title: 'Kitchen hand',
      place: id('hub'),
      wage: 3,
      shifts: [{ days: 'weekdays', from: '09:00', to: '15:00' }],
      skill: 'skill.service',
      description: 'Peeling, stirring and washing up. You eat first.',
    },
  ];
  pack.worldRules = {
    id: id('rules'),
    worldName: world.name,
    era: 'post-apocalyptic',
    tone: 'a few months after an outbreak; quiet, wary, kind to each other because nobody else is left',
    domainSuffix: '.local',
    loreSummary: `${world.name} is one walled street and the ruined town around it.`,
    allowedTopics: [
      'food',
      'the stores',
      'the wall',
      'the lost',
      'scavenging',
      'medicine',
      'the cure',
      'weather',
      'who they were before',
      'mending',
      'gardens',
    ],
    forbiddenConcepts: ['magic', 'dragon', 'wizard', 'spaceship', 'laser', 'alien', 'internet', 'smartphone', 'police'],
    maxAutoSites: 0,
  };
  pack.lore = [
    {
      id: id('lore-origin'),
      title: 'How it began',
      category: 'History',
      body: 'A fever in the spring. By midsummer the phones had stopped, and by autumn there was a wall across both ends of the street.',
    },
    {
      id: id('lore-economy'),
      title: 'Rules of the Fold',
      category: 'Economy',
      body: 'Be in by dark. Be quiet outside. Share what you find. If you are bitten, say so.',
    },
  ];
  pack.scenarios = [
    {
      id: id('start'),
      label: `New Arrival in ${world.name}`,
      description: 'A room behind the wall, three people who will learn your name, and a ruined town to search.',
      tags: ['post-apocalyptic', 'custom'],
      startPlace: id('home'),
      homePlace: id('home'),
      startingMoney: 20,
      intro: 'They let you in last night and gave you a room. It is morning, and nobody has told you to leave.',
    },
  ];
  pack.factions = [
    {
      id: id('fold'),
      name: 'The Fold',
      called: 'the Fold',
      kind: 'council',
      about: 'Everyone behind the wall. They talk things over at supper.',
      colors: { main: '#c78a3b', trim: '#3b2e22' },
      seat: id('hub'),
      members: { [id('host')]: 'chair', [id('merchant')]: 'councillor', [id('scholar')]: 'member' },
      purse: 20,
      joins: 'open',
      tasks: [
        { id: 'pot', label: 'Peel, stir and wash up', minutes: 60, standing: 4, says: 'Everyone is fed. Nobody asks what was in it.' },
        {
          id: 'tins',
          label: 'Bring something for the pot',
          minutes: 15,
          needs: { tag: 'ration', label: 'food that keeps' },
          standing: 7,
          says: 'Dunya writes it down, looks at the page, and underlines it.',
        },
      ],
    },
  ];
  const districts = pack.districts as { id: string }[];
  pack.areas = [
    {
      id: id('wall'),
      name: 'Inside the wall',
      level: 'street',
      about: 'One street, a gate, and whatever everyone agreed at supper.',
      within: id('outside'),
      districts: [districts[0]!.id],
      government: id('fold'),
      chosen: 'vote',
      votes: 18,
      laws: { tax: 'none', works: 'none', relief: 'bread' },
    },
    {
      id: id('outside'),
      name: 'Outside',
      level: 'nobody’s',
      districts: districts.slice(1).map((d) => d.id),
      silent: 'Nobody has answered since the second week.',
    },
  ];
  // One thing everyone here learns to make, to show how a pack adds its own.
  pack.crafting = [
    {
      id: id('patched-coat'),
      label: 'Patch up a padded coat',
      group: 'Mending',
      needs: [
        { tag: 'material:cloth', n: 4 },
        { tag: 'material:fastening', n: 2 },
      ],
      makes: { item: 'padded-coat' },
      minutes: 120,
      hard: 25,
      says: 'It is ugly and thick, and teeth won’t get through it easily.',
    },
  ];
}
