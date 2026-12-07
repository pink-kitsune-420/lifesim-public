# lifesim

A modular, text-based life sim engine. Live in a city, work, meet people, and have what you do tracked and
remembered. The engine knows nothing about cities: every feature (needs, relationships, jobs, weather, the city
itself) is a mod with declared dependencies that can be turned on or off.

![Morning at Bean & Bloom in the source build, with residents and available actions](docs/img/screenshot.png)

The project’s own code is [MIT licensed](LICENSE). Dependencies retain their own licenses. See [third-party notices](THIRD_PARTY_NOTICES.md) and the [changelog](CHANGELOG.md).

## Play the alpha

LifeSim **0.10.0-alpha.3** includes Linden City and Harrow Bay. For a first visit, choose **Start at Bean & Bloom** and inspect a resident to find shared activities. [Player guide and alpha release notes](docs/ALPHA.md) · [Two-visit playtest](docs/CAFE-PLAYTEST.md)

To build the web ZIP from a checkout, run `npm ci` and `npm run release:package`. On Debian-based Linux with the desktop build prerequisites, `npm run release:package -- --linux` builds the web ZIP and a native Debian package together. Packaging requires Python 3.9 or newer. Find the downloads and `SHA256SUMS` under `dist/release/<version>/`. Run `sha256sum -c SHA256SUMS` in the download directory to verify both files.

## Run from source

Use Node.js 22.12 or newer and npm. The source build includes the bundled settings, written dialogue, and built-in scene graphics. The optional illustrated city pack and model weights are outside this source release.

The simulation is complete **with no AI**. Optionally, a language model on your own machine voices the characters in
conversations; it sits on top of the same records and never changes them directly (see
[How the engine works](#how-the-engine-works)).

```
npm ci
npm run dev        # play at http://localhost:5178
npm test           # engine, mod and full-week playthrough tests
npm run typecheck  # engine + mods + the Svelte app
npm run sim -- 7 1 # headless: a bot lives 7 days (seed 1) and prints what it read (--with narrator: optional mods too)
npx playwright install chromium  # once, for the browser tests
npm run e2e        # browser smoke test (Playwright, Chromium); screenshots in test-results/screens
npm run public:check # check tracked files against repository ignore rules
npm run verify     # verify the game, including the browser tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and contribution guidelines.

### Optional hosted illustrations

To serve your own finished illustrations on demand, place the WebP files in `apps/web/public/world-art/` beside a
`manifest.json` like this. Filenames use the listed key followed by `.webp`. Restart the dev server or rebuild
after editing the manifest. This local directory is git-ignored. Include only images you have permission to distribute.

```json
{
  "world": "city",
  "cover": "riverside-park",
  "places": { "riverside.flat": { "morning|clear": "flat-sunny" } },
  "people": { "mara": "mara-portrait" }
}
```

Place keys combine a time (`morning`, `day`, `evening`, `night`) with a sky (`clear`, `grey`, `wet`).
Omit entries to use the built-in graphics or installed art providers. Imported personal pictures take priority.

## People remember

**Promises.** Once someone knows you a little, you can promise to meet them (here, tomorrow or the day after, at a
time they are free), borrow €20 from someone who trusts you, or offer to help them out this week. Each promise has a
deadline the game checks: they turn up for a meeting even if their routine would put them elsewhere, and it is kept
if you are there within the hour; a loan is kept when you pay it back within a week; help is kept when you spend two
hours helping before the deadline. Kept or broken, both of you remember it, and trust moves. A broken promise stays
on their mind until you next talk: their written greeting brings it up, and so does the model (their scene card
lists it as unsettled). `npm run ai:promise` checks that live.

**Shared history.** Every pair of people has a thread: when and where they met, how often they've talked, arguments
(a rude line, or a bad exchange while it's already tense; lines close together count as one argument), promises kept
and broken, swapped numbers. The scene card has a "Between you" section with the counts and the three beats that matter
most (by weight, then recency), each told from the speaker's side, plus anniversaries ("It's a month today since you
met").

**Gossip.** Facts about people are records ("Alex is new in town", "Alex stood Mara Kovač up at Riverside Park"),
and every knowing says who it came from and how: first-hand, told face to face, or heard by phone. Once an hour people
pass fresh news (under two weeks old) to the people they know by name, more readily when they're together somewhere
public, close, talkative (Greta is nosy) and the news is juicy; close friends also call. Nothing jumps between
strangers: a person with no chain of acquaintances never hears it. The listener remembers who told them, so it shows on
their scene card. You can tell people you're new in town, or pass on what someone told you about themselves.

**Beliefs, lies and secrets.** What someone believes can differ from what's true. Miss a meeting and you can admit you
forgot, or say you were ill: the lie is a fact that isn't true, and they believe it unless they already know better.
Whoever saw you somewhere else during that hour knows where you really were, and when that reaches the person you lied
to (the witness tells them, or it travels as gossip) the lie is exposed: they stop believing it, trust you less,
remember that you lied, and that's news too. Secrets work the other way: someone who trusts you enough may tell you
one once you know their ordinary facts. Pass it on and, when it reaches someone they know, it's out, and they know who
they told.

**How things stand.** Each person under People on the pause screen gets a short summary built from the records, with no AI: how
they feel about you and whether that's warmer or cooler than a week ago, how often you've talked and argued, promises
kept and broken, what you owe or arranged, what's still unsettled, a lie they caught, what they've heard about you
second-hand (and from whom), and when you last talked. The same summary, from their side, opens the "Between you"
section of their scene card.

**Residents have lives.** Everyone in Linden City gets hungry, tired and bored, eats out or at home depending on
what they can afford, gets paid on Fridays and pays rent on Mondays. Their mood follows: Tom, behind the bar every
night, is often worn out; Greta, retired, mostly isn't. The model hears it too ("You're tired and hungry." on their
scene card), so a barista at the end of a long shift sounds like one.

**Residents with each other.** When two residents are in the same place they talk, and it goes well or badly
depending on their moods, their history and their personalities. Over weeks that adds up: Mara and Jonas become good
friends behind the counter, Priya and Viktor fall out at the office (or, in another game, don't), and Sam and Nina,
whose shifts hardly overlap, drift apart and break up. Each change is a story event with its reason ("they barely
saw each other: not once in 22 days"), both of them remember it, and it travels as gossip, so you may hear about it
before you see it. New couples form only between adults, and the engine's age guard backs that up.

**You see it happen.** When you are in the room, you see it: each hour somewhere with residents brings a moment, an
argument at the corner table, two friends laughing at a joke only they get, Jonas chalking a special on the board and
rubbing half of it out. A friendship made or a couple breaking up in front of you is narrated as it happens. Moments
are `narrate` events tagged `moment` (with `who`), and `npm run sim` prints how many you saw per hour spent somewhere
public.

**Comings and goings.** People arrive and leave in the weather and the hour: Mara hurries into the café with rain
dripping from her hood, Tom heads home for the night, someone strolls into the park with sunglasses pushed up. When
two residents pass on news beside you, you overhear it ("Did you hear? Priya Nair is leaving Halden & Co."), and you
know it too: it is on record as overheard, from them.

**People come over.** Residents don't only text. Someone with a reason walks up and opens the conversation,
speaking first: Mara, still sore that you never came to the park; Jonas, who needs a hand with the rent rise; a
friend you haven't seen today; Greta, who likes to know who's who and introduces herself. The reason comes from the
records, the model (if connected) finds the words for it, and the written lines cover the rest. Nobody interrupts you
in the middle of something long.

**Everyone has a voice.** Each resident has a voice sheet in the setting's data: how they talk (Tom's "I remember
one time in...", Ffion's "Now then, bach"), what they like and can't stand, what they bring up, what they think of
the people around them, and lines that sound like them. With a model connected, the scene card carries it, so the
model voicing Jonas knows he thinks Mara is the best barista he's had and would never say it to her face. Written
lines use them too: Tom greets you with "Friend! Sit down, sit down.", Jonas grunts. Lines vary with the hour, the
place, the weather, the speaker's mood and how well you know each other, and the game doesn't use a line you were
shown in the last two days while it has others. Small talk is about something real: the rain, Mara's plan to apply
for the art course, your new job at the café, or the news that Jonas is behind on the rent (which you then know,
told by her). `npm run sim` prints how many lines repeat one shown in the last two days (under 5% in a week).

**Scenes with choices.** When something happens to you (a windfall, a burst pipe, a layoff, an old friend calling,
a street festival, a bad night, a lost wallet), it opens as a scene and you decide what to do about it: pay €80 for
an emergency plumber or mop up and wait for the morning, answer the call or let it ring, go back in and ask for a
reference. Dates and hang-outs play the same way, in two choice points: share something to eat, ask about their
day (best when it's been a bad one) or go for a walk; then, when they get onto something they care about, ask more,
tease them (a good evening turns great, a so-so one goes wrong) or offer advice (welcome only from someone they
trust). And the first time Mara knows you well enough, she tells you about the art course, face to face; offer to
help (a promise), tell her to go for it, say it's a long shot, or change the subject, and she remembers which.
Mods add their own scenes to the `storylets` registry ([docs/MODDING.md](docs/MODDING.md#storylets)).

**One scene, one Act button.** The play screen is a top bar (time, weather, how you feel, a chip for a need only
when it matters, money), the scene (the place's picture with its name, the faces of who is here, the story so far)
and an action bar: up to three things that matter now (eat when you're hungry, your shift when it's on, then
whatever this place is for, and a way to wait) and **Act**. Act is one tree of everything you can do: **Go**
(places by area, the one you're in first, nearest first), **Do** (what this place offers by group, and "Not yet (n)"
with the reason for each) and **People** (each person here, then what you can do with them; labels don't repeat
their name). A path at the top steps back, and typing searches the whole tree in everyday words ("get a coffee",
"say hello to the barista"; mods add words with `api.words`). `npm run sim` prints how many options are on screen
(median 4) and the median rows per level of the tree.

On phones the dock shows **Act** and one suggestion. Open Act for the other suggestions. Travel's Back button
restores the previous list position. Browser Back also steps through the in-game phone from Settings to its home
screen and then back to the scene. On the title screen, **Start with defaults** starts a life in the selected
world; **Customize character** takes you to the full setup. Existing lives are listed above both choices.

**Scenes as cards.** A life event, a want or a hang-out comes up as a card over the feed: the place stays in view above
it, earlier lines scroll inside it and its choices stay on screen, at both widths. Conversations still take the screen.

**The pause screen, dressed by the setting.** The button at the top right opens everything that isn't the scene: Me,
Goals, People, Journal, Money, Jobs and Settings, followed by what’s new (rent due soon, goals not yet set). The button shows the setting’s menu name and an unread count.
Returning from a section brings keyboard focus back to the tile or update that opened it. Its look and the sections' names come from the setting mod (`api.look`): in Linden City and Harrow Bay it
is a phone and People are Contacts; a period setting could make it a satchel with a Diary and a Purse. Mods fill its
sections through slots (`SLOTS.me`, `goals`, `money`, `jobs`, `notes`, `settings`). Every feature is within two clicks
of the scene at both widths (`e2e/features.spec.ts`).

**Words, not numbers.** Needs read "hungry, getting worse" or "clean enough", feelings "fond", "wary", "a little";
the numbers are a setting under Settings on the pause screen.

**Wait until something happens.** An open-ended wait (up to three hours) stops when someone you know walks in or
comes over, a scene starts or a text arrives, and the feed says why. At home in the evening, "Your usual evening"
does dinner, a shower if you need one and some time to yourself until 22:30 in one go. `npm run sim` prints the
share of actions that were chores (eating, sleeping, washing, shopping, tidying, laundry): about 10% over a week.

**Talking face to face.** The Talk dialog keeps who you're with at the top: their picture or initials, how they
seem ("Seems good."), how long you've been talking, and the clock, which moves a minute or two with each line.

**A diary.** At midnight the day is written up in your own words from what really happened: where you went, the
scenes you played and what you chose, what you'll remember, and the money ("A long Monday. Moved into Linden Street
12... Went to Bean & Bloom and Riverside Park."). The feed gets a one-line recap ("Tuesday, in short: a pipe burst
at home; met Elif Demir at Old Town Library. €12 down."), the Journal keeps the diary, and loading a save shows a
"Previously" card above the scene with yesterday and where you are. No model involved.

**Everyone wants something.** Each resident has a want: Mara keeps putting off the evening art course, Jonas's
landlord raises the café's rent in week two, Priya is training for the half-marathon, Tom is saving to hire a
bartender, Elif has exams, Daniel is saving a deposit with Joy, Greta hasn't heard from her grandson, Sam's coaching
business needs a website, Viktor needs someone to talk to besides work, and Nina wants off nights. Some come true
with time or money; others need you ("Help Sam build their coaching website", which needs computing level 2). When a
want comes true, or Jonas's deadline passes without help, their life changes: a new routine, new money, a new home
or new hours. They say what they want once you know them a little (People, on the pause screen), and the model hears it on their
scene card.

**They reach out.** Friends with your number text you now and then, and invite you to where they'll be anyway
("I'll be in Riverside Park on Monday at 14:00. Come by?"). Accept from the Phone list and it's a promise like any
other: go and it counts, miss it and it's broken, and they stop inviting you for two weeks. Decline and they shrug;
ignore it and they notice. Neighbours sometimes knock on the door in the evening and stay for a cup of tea.

**Life happens.** The optional Life Events mod (on by default) watches for stretches where nothing notable has
happened, then something does. Mostly it comes from your own life: someone you know asks a favour (a wardrobe up
four flights, plants to water, €20 till Friday), a friend has a spare ticket for a gig, a chance at one of your goals
turns up, or something from the last days with someone comes back to mind. What you choose stays with them: help and
they warm to you and remember it; say no and they cool, and remember that too. Many choices leave a thread that comes
back a few days later: dinner to say thanks, the money paid back, a photo from the gig, a coffee you arranged, a
coolness to mend. After a quiet day and a half the plain surprises can happen too: a tax refund, a €20 note in an old
jacket, a call from an old friend, a street festival, or a cold, a burst pipe (no shower until the plumber comes), a
power cut, a bad night, a lost wallet, a layoff. It follows a tension curve: when you're struggling it's mostly
relief, when you're thriving it's mostly trouble. Other people's lives reach you too: if you're there when two residents break up or fall
out, or you know one of them well enough to hear about it, it's a scene you can step into (sit with them, take a
side, stay out of it). News works the same way: a friend's new job, a move that needs another pair of hands, a plan
that fell through. No opening line comes back within two weeks, and other mods can add
events to its `drama` registry and situations to `drama-situations`. registry. Broken things at home show why ("The shower is out of order.").

**Health.** The optional Health mod (on by default) adds sprains and the flu, with severity, stages and recovery. A
skateboard fall can become a sprain (no skating or cycling for 2 to 7 days: "Not with a sprained ankle."). Flu
incubates for a day, then you're ill for three to five, and immune for a while after. It spreads between people who
share a place for an hour, which mostly means at work, because residents work through a mild flu for two days before
staying home. Linden Pharmacy sells cold & flu tablets and painkillers, the GP at Northgate Medical Practice straps
sprains and signs you off work, and A&E at St Brigid's takes bad sprains. With a job you can call in sick: excused
shifts count as neither worked nor missed.

**What you wear.** The optional Clothes & Grooming mod (on by default) makes first impressions depend on how you
turn up. A smart shirt helps at a job interview and gym clothes hurt (a hire chance of 0.80 vs 0.53 for the barista
job, everything else equal). A going-out outfit is for evenings and dates. Clothes wear with use (three times as fast
at the gym) and get dirty in a few days, which puts people off until you spend €4.50 and ninety minutes at Suds
Laundrette. Buy outfits at Second Look, change at home or in the gym's changing room, and "get ready" in front of a
mirror for a boost that lasts the day. Other mods can add their own effects through core-life's `impressions`
registry.

**Home.** The Home mod lets you furnish where you live from Depot Furniture: a good mattress (30% more energy from
sleep), a sofa (TV is more fun), and plants, posters and a rug (enough decoration and home feels Cosy). You can move
to the attic flat on Market Lane or the two-bed on Depot Road (two weeks' deposit plus the first week), and in a
place with a spare room you can advertise for a flatmate who pays half the rent. Rent is real: three missed weeks
put an eviction notice on your door, and if the fourth goes unpaid too you're out. The furniture stays behind, you
sleep badly in Riverside Hostel's dorm for €126 a week, you can't cook or watch TV, interviews are harder with no
fixed address, and your old landlord won't rent to you again. Paying the arrears from your phone before then takes
the notice down.

**Card and cash.** Withdraw €50 at a bank counter or cash machine. Shops offer a cash price alongside the card option when you are carrying cash. Lucky Noodle and The Anchor take cash only. In Harrow Bay the cash machine is at Pryce's Stores.

**Budget.** Money shows scheduled rent, bills and loan instalments for the next 30 days. The current 30-day month groups income and spending by category. Moving money between your own accounts does not count as spending.

**Statements.** Open Money to see current and savings balances, transfer money, and search transactions by day, payee, account or category. Transfers show both sides. Savings interest has its own entry.

**Money and bills.** The Money & Bills mod gives you a bank account with an initial €200 arranged overdraft (bills can dip into it,
shops can't; it's paid back as money comes in, and costs €5 a week), savings with a little interest, and a small
six-week loan at the bank counter (also at Pryce’s Stores in Harrow Bay). The starting offer is €300 with 10% interest for the whole term, paid in six €55 instalments. Money shows the history behind the next offer. On-time payments can raise the limit to €300 and unlock a €450 loan at 8%. Missed payments can lower the limit to €100 and the loan to €150 at 16%. Existing loans keep their original terms. Your phone bill (Linden Mobile, €15) and
electricity (City Power, €42) arrive every four weeks with a notice three days before. Miss one and it escalates: a
€10 late fee, then a week later the service is cut off (no phone means no texting, invitations, banking app or calling
in sick; no power means no TV or cooking), then a week after that a debt collector, a €25 fee and no loans for two
months. You can always pay at the bank counter, phone or no phone.

**Payslips.** Money lists hours, gross earnings, the local deduction and the deposit. Friday payroll runs at 18:00 in Linden City and 17:00 in Harrow Bay. The fictional deduction applies to pay above €100 per payout, at 10% in the city and 8% in the bay. Final pay also comes with a slip.

**Careers.** Jobs have ladders. Every Friday night your manager reviews you. If you've been in the job long enough, your
standing is great and your skill is up to it, you're promoted (barista → shift lead → assistant manager at the café;
kitchen helper → line cook; picker → team leader; office assistant → office coordinator), with better pay and hours.
Otherwise, four good weeks earn a 5% raise (up to 20%). The Work panel says what the next step needs. Promoted roles
can't be applied for, and a life-event layoff never picks someone in great standing.

**Learning.** You start without a driving licence. Ringroad Driving School in Eastfield sells lessons (€35 an hour).
Once your driving is up to level 4 you can book the test (€62): about half pass first time at the minimum, more with
practice, and a fail means waiting three days to retake. Linden Adult College runs evening classes on fixed nights
(Bookkeeping, Mon/Wed; Home cooking, Tue/Thu). They teach a skill each session and give a certificate at the end, and
a certificate can unlock a job: the office hires a bookkeeper only with one. Mods add courses and exams through the
Learning mod's `courses` and `exams` registries; a job can require a certificate with `{ flag: 'cert:<id>' }`.

**Relationships.** People move through stages: stranger, acquaintance, friend, close friend, dating, partner, living
together. Friendship happens on its own as someone comes to know and like you (and fades if it stops), and each stage
opens its own actions: hang out and confide in friends, lean on a close friend when you're low. Romance is asked for, a
step at a time: ask someone out (only if they're drawn to you, single, and you're not seeing anyone), go on dates at a
café, bar or park, ask to make it official, and after a fortnight ask them to move in (they share the rent like a
flatmate). Each stage has expectations: someone you're dating wants to hear from you every few days and to see you
every week or so, and if they don't, they say so, then end it. You can break up too, and someone you live with moves
back out. Romance only ever happens between adults: the engine filters every Romance action, and no mod can turn
that off. The AI scene card tells the model where you stand, so a partner talks like one.

**Goals.** Pick up to three long-term goals under Goals on the pause screen: get a promotion, put €1,000 aside, make three good
friends, find someone special, pass your driving test, earn a certificate, make your flat a home, get fit. They show
with progress under Goals and are reached only through what actually happens (a promotion from before you set
the goal doesn't count). Reaching one leaves you proud for a day and is remembered. A goal is only offered when the
mod behind it is on; mods add their own to the Aspirations mod's `aspirations` registry.

**The phone.** People on the pause screen keeps your message threads (your texts and their replies, invitations, the manager asking
where you are, bill notices), a call log, and a feed. The feed only shows what you could plausibly see: posts from
people whose name and number you have (new couples, new friends, good news, someone down with the flu), public
notices like a street festival, and news you have actually heard, with who told you. Strangers' news, secrets told in
confidence, and lies you've seen through never appear. Mods write to the phone with `phoneText`, `phoneCall` and
`phonePost` from the Phone mod (no-ops when it's off) and can add panels to `SLOTS.phone`.

**Worlds.** A new game starts with "What world would you like to live in?": pick a setting (any mod tagged
`setting`; filter them by their tags), a scenario from that setting, and world options. The bundled ones are
difficulty (easy: half again the starting money and needs wear down 20% slower; hard: half the money and 25% faster),
life events, catching the flu, and romance (off: friendships only). Options belong to the world: they are saved with
it and can't be changed later.

**Harrow Bay.** A second setting, a small fishing harbour: three parts of town, eleven places, six residents with their
own routines and wants, three jobs (café hand, fish-market porter, boatyard hand) and a cottage whose rent goes to the
shopkeeper as a weekly bill. It is only a mod (`mods/town`): the city is off, every other mod works unchanged through
place tags, and the engine knows nothing about either. It has its own written lines too: waits with gulls and
rigging, evenings with the harbour lights, the shipping forecast on the TV, people at work in the café, the pub and
the library, and each job's shifts. A week there repeats under 3% of its lines. Try it with
`npm run sim -- 7 1 --setting town`, or pick it on the title screen.

**Who you are.** The character creator picks a background (Linden City has five: a fresh start; back home, with a
licence and two old friends; a hospitality veteran; a bookkeeper between jobs, with the certificate; a student on very
little money), up to two personality traits, and your looks. Backgrounds set skills, money, papers and the people you
already know, so the same first week plays out differently. Traits change how you grow: sporty people get fitter
faster and get restless sooner, outgoing people get lonely faster, shy people slower, bookish people learn computing
faster. Strangers see you by your looks ("someone with long red hair and round glasses"), and so does the AI.

## Portraits (optional)

The **Portraits** mod (off by default; turn it on under Mods) shows a picture of each person instead of their
initials. Pictures come from a local [ComfyUI](https://github.com/comfyanonymous/ComfyUI) server, or from simple
placeholders if you don't have one:

- In the mod's settings, set **Checkpoint** to a model file from `ComfyUI/models/checkpoints`. Until you do, people
  keep their initials and Settings says why.
- The browser talks to ComfyUI directly, so start ComfyUI with `--enable-cors-header` (or open the game from the
  same origin).
- Each person has a fixed seed, and the prompt comes from their age and looks, so they keep their face. When their
  looks change (dye your hair at home: Me, "Your looks"), a new picture is drawn. Pictures are drawn one at a
  time and kept next to the saves (see [Scene pictures](#scene-pictures-optional)); they are never part of a save.
- Nobody under 18 gets a picture.

Avatar sources are generic: a mod registers `api.avatar({ id, src(game, who), onChange })` and the UI shows the first
picture it gets (`game.avatarOf(who)`), else initials.

## Scene pictures (optional)

The **Scene pictures** mod (off by default; turn it on under Mods) shows a picture of the place you're in above the
story. Each place is drawn in its world's **art bible**, so a city looks like one city: Linden City is a cinematic
European city of brick, wet asphalt and sodium-orange street lights; the harbour town is whitewashed and slate.
Until a picture is ready, a painted stand-in shows the time of day and the weather.

- **Picture server.** In the mod's settings, pick one:
  - **ComfyUI**: set **Checkpoint** to an SDXL model file from `ComfyUI/models/checkpoints` and start ComfyUI with
    `--enable-cors-header`. This is the only one that can copy a picture's style (needs the IPAdapter nodes and
    models).
  - **KoboldCpp, Forge or A1111** (the "sdapi" API): set the address (KoboldCpp usually `http://127.0.0.1:5001`,
    Forge and A1111 `http://127.0.0.1:7860`). The server draws with the model it has loaded.
  - **Painted placeholders**: no server.
- **Speed.** **Quality: turbo** suits turbo/lightning SDXL models (8 steps); **standard** suits ordinary ones (28
  steps). On a GPU a turbo picture takes seconds; on a CPU, minutes. An 8 GB graphics card can't hold a 9B chat
  model and an SDXL model at once, so drawing may unload the chat model (AI voices fall back to written lines until
  it is back). **Prepare pictures of every place** (in the picture's menu) draws them all in the background, so a
  good time to run it is before you start talking to people.
- **Time and weather.** A place has up to 12 pictures: morning, day, evening and night, each clear, grey or wet.
  They share a seed, so the place keeps its look. **Variety: time of day only** draws 4.
- **The picture's menu** (Picture ⋯): **Draw another** (a new seed for this place), **Previous picture**, **Use my own
  picture…** (any PNG, JPEG or WebP; it shows at every time of day until **Back to drawn pictures**), **Draw every
  place in this picture's style** (ComfyUI with IPAdapter; **Style match** sets how strongly), **Prepare pictures of
  every place**, **Clear drawn pictures** (asks first; your own pictures stay).
- **Moments.** A life event or a scene from someone's life brings a picture of its own (a burst pipe, boxes in a
  hallway, two cups on a café table): things and a setting, never people. While it's open the picture above is the
  moment's: at once if it's already made or came in an art pack, otherwise it is drawn first in the queue and the
  place's picture stays until it's ready. A moment's picture fits wherever it happens, so an art pack takes the ones
  you've seen to another game of the same world. Settings › Pictures lists them under **Moments**.
- **Your own words.** **Style** replaces the art bible's style line; **Avoid** adds to what is left out. The built-in scene prompt asks for places and objects,
  and excludes foreground figures, portraits, and lettering.
- **Where pictures are kept.** Next to the saves: the desktop app's save folder, or the browser's storage. They are
  smaller JPEGs (around 100–200 KB each) and never part of a save file, so a save stays small and a missing picture
  is simply drawn again.

### Making a world's pictures ahead of time

`npm run art -- <world>` makes every picture a world needs before you play: each public place at four times of day
and three skies, and a portrait of each adult who lives there (Linden City: 264 + 10, Harrow Bay: 120 + 6; the
player's own portrait is made in play). It draws one picture at a time through your ComfyUI or a local SD API server (`--source sdapi --endpoint <url>`), including adult residents’ portraits,
skips what is already made, and prints progress with an estimate, so a stopped run picks up where it left off.

```
npm run art -- city --checkpoint sdxl-turbo.safetensors      # everything
npm run art -- town --checkpoint ... --hybrid                 # the pictures you'll see most first, the rest in play
npm run art -- city --checkpoint ... --pack linden.art.json   # and write an art pack (Settings › Pictures imports it)
```

Pictures go to `art/<world>/`. Before the first picture it checks the picture server answers, then asks the local
model server to unload the chat model (`POST /models/unload`, model `qwen3.5-9b-fast`; `--chat-server`,
`--chat-model`, or `--keep-chat` to leave it): an 8 GB card can't hold both. It loads again on the next reply.
Nothing else on the GPU is touched. `npx tsx scripts/fake-comfy.ts` runs a fake ComfyUI to try it without a GPU.

Every picture is also kept under what it shows (its prompt, seed and style, not the server, checkpoint or size), so
any save of a world, an art pack, or another picture server uses a picture already made instead of drawing it again,
and with no server set up the pictures still show.

**While you play,** with a picture server set up, the world's pictures are made in the background: what's on screen
first, then the rest of this place and the people here, then places nearest first; each move puts what you now see
at the front. Pictures take turns with the chat model on the one GPU: a reply or a narration holds it, no picture
starts until it is done, and a picture that finishes while the model wanted the GPU asks ComfyUI to free its memory.
Pictures from both picture mods go one at a time in that one order. Turn it off in Settings › Pictures.

**Settings › Pictures** shows how many of the world's pictures are made, a grid of places and portraits (open one to
see it big and **Redo this picture**), **Make the rest** (what you're about to see first), **Pause** / **Go on**, and
**art packs**: **Save an art pack** writes the world's pictures to one file; **Import an art pack…** keeps them here.
An imported picture is matched by what it shows, so it is used with any picture server or none.

A world mod adds its art bible when the mod is loaded:

```ts
if (api.isLoaded('scenes')) api.registry<ArtBible>('art-bibles').add({ id: 'my-world', style: '…', palette: '…',
  light: { morning: '…', day: '…', evening: '…', night: '…' }, sky: { clear: '…', grey: '…', wet: '…' }, avoid: '…' });
```

Backdrop sources are generic, like avatars: `api.backdrop({ id, src(game, place), menu?, choose?, onChange })`, and
the UI shows `game.backdropOf(place)` with its menu.

## AI characters with a local model (optional)

The game is complete without AI: every line has a written fallback. With the **Local AI** mod on (default), characters
can be voiced by a language model running on your own machine through any OpenAI-compatible server. The target is a
~9B instruct model at Q4–Q5 (about 6 GB of VRAM), for example with llama.cpp:

```
llama-server -m <your-9b-instruct-model>.gguf --port 8080 --ctx-size 8192 --jinja
```

Then open **Game → Settings → Local AI**: the server address defaults to `http://127.0.0.1:8080/v1`, the model
defaults to whatever the server has loaded, and the AI panel above shows whether it's connected. Replies are
constrained to a JSON schema and checked before the game uses them; the model never changes a number directly.
`npm run ai:check -- --n 50` runs 50 scripted calls against your server and writes a scorecard to
`docs/reports/evals/` (git-ignored). Cloud endpoints work too (set the address and an API key; the key stays in your browser).

What the model sees is a fixed **director prefix** (the same text in every request, so llama.cpp reuses its cache)
plus a **scene card** built only from what the speaking character knows: the place, time and weather; their own
bio, traits, mood and facts; their side of the relationship in words, never numbers; the names they have actually
learned (strangers appear by how they look); and their own memories picked by importance, recency and who is
present. Another character's secrets never reach it. The card fits a budget set by **Model size** (about 1,800
tokens for a 7–9B model); `npm run ai:cards` measures the ten golden cards with your server's tokenizer.

**Talking.** Choose **Start at Bean & Bloom** to begin at the café, or visit during any city life. Choose **Talk** beside a resident in the scene or under **Act → People** to open the conversation. Choose **Inspect** to browse their other actions. The first two replies show the words you will say. You can also type a line, browse **More replies**, or leave. Ask about the paint on the barista’s fingers and return later to follow up with her. Choose an illustrated activity in the scene, then choose who joins you. Browsing is free. During Talk, type a line or choose a suggestion below the conversation. Open **Shared activities** to see what you can do together. Choosing an activity starts it with your current companion. **Leave** stays beside their name. Each shows the price and duration. At home you can plan dinner with a visitor. In a library you can read together. Select the room for local actions or open **Act → Find food** to choose what to eat.

The model only voices them. It picks a tone and an intent for its reply from fixed lists (and says what your line
was doing); the game maps those to an outcome, capped by how receptive the character really is (one warm reply
doesn't make a stranger a friend, and rudeness is always bad), then to small relationship changes with hard caps
per exchange (affection ±8, trust ±6, tension ±8, attraction ±5). The model never sets a number; it is told the
character's mood toward you as a word. `npm run ai:talk` runs 20 scripted exchanges against your server and logs
what the model chose and what the game made of it. Their line comes first, in one short request. The three suggested
lines for you come from a second request right after, sharing the first one's cached prompt. Until they arrive
(about a second later) the dialog says it's thinking of what you might say, and the buttons and text box already
work. **No silent waits:** a reply (a retry included) or the suggestions have 3 seconds. After that the written line
plays, the request is cancelled, and the model's answer, if it comes later, is never swapped in, so a line always
shows within 4 seconds of yours. When most recent replies are that late, the model is called slow: the Talk dialog
and Settings › AI say so ("… is slow right now (about 6 s a reply)"), until replies are quick again. **Check the
model** (Settings, Display and AI) asks the server which model is loaded, times two short replies, and says whether
that is quick enough to talk with, next to how replies in play have been lately; with the server down it says why.
It changes nothing in the game.

**Line check.** Every model line is checked before you see it. Stage directions, quote marks and the speaker's own
"Name:" label are removed; a turn written for someone else is cut off; sentences with meta talk ("as an AI...") or
with a name the character can't know (a person they haven't met, an invented street or shop) are removed. A place
name must be known as a whole ("High Street" isn't allowed just because some description says "high windows"). If
nothing usable is left, the model gets one retry, told what to leave out; then a written line is used. Replies cut
off by the token limit are closed and used when what arrived is complete enough. `npm run ai:lines` runs the
55-line suite (eleven scenes × five lines that tempt inventions, gossip and meta talk), saves the raw replies, and can
re-check them offline with `--replay <file>`. Every line is an event, so conversations are in your save and replay without the
model; the last 30 finished conversations are kept. With the AI off or unreachable, everyone answers with written
lines and the dialog says why. Flirting is never offered with anyone under 18 (the engine's age guard).

**Offers and wishes.** Mods can mark an action as something the other person may suggest, in their words
(`offer: 'swap phone numbers'`). Each reply may pick one of the options that are possible right now; it shows as a
"Mara suggests" button, and accepting it runs the normal action with a small bonus for being invited. Nothing
happens on the model's say-so: you accept, and the engine checks the action again first. Something off that list
("see a film together"), or an offer that stopped being possible, becomes a wish: shown under their line and kept as
a memory. Wishes go through the line check too.

**Evals.** `npm run eval` runs the 55-line suite as eleven conversations against a fake model with known faults (no
network; it also runs in the tests), and `npm run eval -- --live <model>` against your server. The scorecard shows
schema validity, latency p50/p95 (first reply in a conversation vs later ones), tokens per reply and how much of the
prompt the server had cached, what the line check caught, invented names that still got through (must be 0),
repetition, how often the model made offers or wishes, the suggestions requests (validity and latency), and how many
lines came within Talk's 3 seconds (the eval itself waits for every reply, to time it). `--save-baseline` stores it under
`docs/reports/evals/baselines/`; later runs print what got worse. The run fails if fewer than 98% of replies are
valid, any invented name is shown, more than 2% of lines are dropped, or (live) p50 is above 2.5 s. To keep the
server's prompt cache useful, the scene card changes only when something real changes (the exact time goes with
each turn). Replies are short, and the suggestions request is too: two flat arrays (`suggest`, `suggest_as`).
Against a local 9B model the line arrives in 1.85 s at the median (2.94 s when suggestions came in the same reply).

### The AI narrator (optional mod)

Turn on **AI narrator** in the mod list under Settings and, while the model is answering, scene openings (every life
event included) and the day's recap are retold in the model's words: the written text appears first and is replaced
in the feed and the scene when the retelling arrives (about a second). A retelling is used only if it passes the
same line check as dialogue with nothing removed (no name the player couldn't know, no real person they haven't met,
no invented place, no talk about itself), and is 20-420 characters; otherwise the written text stays. Choices,
outcomes and numbers are always the engine's. With the AI off, down or not yet confirmed, the mod records nothing:
the game plays and logs exactly as without it. `npm run eval` adds a narration line (16 retellings: ten life events,
three scenes, three recaps) with the same gates.

With the Life Events mod on as well, the model also **writes life events from your own life** (world option
*AI-written life events*, on by default). When the director would play one about someone you know or a goal you set,
it hands the model up to four such situations, with the people in them and what happened recently. The model picks one
and writes its opening, two choices and what each leads to. Each choice gets up to three effects from a fixed menu:
a need ±20, money ±€40, how the person feels about you (−6 to +8), or a memory. Everything is checked: the shape of the
reply and each line of the everyday, platonic event. Every effect is checked against the menu and
its bounds, and the two choices must differ. Anything wrong, no answer, or no reply within an hour of game time, and
the written event plays instead. The model never sets a stat or invents a person. `npm run eval` adds an events line
(36 lives; with the fake model, every planted fault must be caught).

The same mod adds **Ask the narrator** under Act's search box: type "get something to eat" or "walk to the park",
ask, and it offers the real option that fits ("Cook a meal (45 min)?") with **Do it** and **Never mind**. Nothing
happens until you press Do it, which is that option's own button, checked by the engine like any other. With a model
up, the model picks a number from the list of what you can do right now (or none); without one, or if its pick isn't
on the list, word matching does (labels first, then places' names and tags, with everyday words like "hungry",
"telly", "bed").

## Playing by keyboard

Every control is a button, so Tab and Enter reach everything. The short way: **1–3** do the things in Now (the
number shows on each), **1–9** pick a scene card's choices, **A** opens Act (type to search; ↓ into the list, ↑ and
↓ along it, Enter does it; Enter in the box does the best match), **P** or **Esc** pauses, **Esc** closes what is
open, and **?** lists the keys. Nothing fires while you type in a text box, with Ctrl, Alt or ⌘ held, or behind an
open panel or conversation.

**Display.** Settings › Display and AI has **Text size** (normal, large, larger: the whole page scales), **Contrast**
(high: quiet text and lines brighter) and **Motion** (as the device says, or reduced: nothing slides or fades). They
are kept in this browser for every game. Text is at least 4.5:1 against what is behind it, and on a phone every
button is at least 24 px; `e2e/a11y.spec.ts` checks the main screens at both widths, with the larger text too.

## Layout

```
packages/engine/    the engine: world state, event log, mod loader, actions, time, saves. No game content.
packages/bundled/   the list of mods shipped with the game (+ integration tests)
mods/core-life/     needs, mood, money, eating, sleeping, hygiene, shopping, NPC routines, travel (walk, bus)
                    plus the 'travel-modes' registry other mods add ways of getting around to
mods/social/        directed relationships, introductions, small talk, facts, phone numbers, texting
mods/work/          jobs registry, applying, shifts, lateness, missed shifts, Friday paydays
mods/weather/       optional: daily weather; shows how to patch another mod's actions
mods/transport/     bikes, skateboards, rental e-scooters, cars, taxis; vehicles stay where you park them
mods/ai-dialogue/   conversations: the director prefix and scene cards (the Talk dialog arrives in T-203)
mods/ai/            the AI provider: OpenAI-compatible client, JSON-schema replies, status, fallbacks
mods/narrator/      optional: scene openings, life events and recaps retold by the model, checked; written text otherwise
mods/story/         storylets: scenes in steps with choices, played in the dialog, one at a time
mods/diary/         the day written up at midnight: recap, Journal diary, "Previously" on load
mods/drama/         life events: a director casting situations from your own life, threads that come back
mods/city/          "Linden City": 4 districts, 22 places, 10 residents, 5 direct-entry jobs, rent, starting scenarios
apps/web/           the Svelte UI
scripts/simulate.ts headless playthrough
```

## How the engine works

- **World** (`packages/engine/src/types.ts`): plain JSON. Characters, places, districts, directed relations
  (`relations[a][b]` is how *a* sees *b*), memories, flags. Behaviour is never stored in it.
- **Events**: every change goes through `game.emit(type, data)`. A registered reducer applies it and it's appended
  to the log. `Game.replay(content, log)` rebuilds the exact world; the tests check that after random play.
- **Actions**: what a character can do right now. Each one has `visible` / `variants` / `available` (a string
  means "shown but disabled, with this reason"), a duration, an optional `tick` while time passes, and `perform`.
- **Async model calls**: an action can have an async
  `prepare` step (the only place I/O happens) that `game.performAsync` awaits before the ordinary `perform`;
  whatever it produced reaches the world only as events. Actions can also take typed text (`input`) and be
  panel-only (`listed: false`).
- **Age guard**: the engine never offers an action marked `romantic` (or in the `Romance` category) to or by
  anyone under 18, and never changes a `romantic` relation axis (attraction) when a minor is involved. The mark
  survives overrides and patches, so no mod can turn the guard off.
- **Compaction**: `game.compact()` folds old bookkeeping (`noise` events such as needs decay) into a
  `world.checkpoint` and keeps story events forever; replay starts from the last checkpoint. The web app compacts
  before autosaving, so 60 days of play keep a few thousand events instead of ~25k.
- **Systems**: run on 15-minute ticks or on a schedule (`every: 1440, offset: hm(9)` = daily at 09:00).
- **Hooks**: `api.on('stats.add', fn)` reacts to events.
- **Level of detail**: residents (anyone with a routine) eat, sleep, wash, work, go out and pay their way. While
  they're at the player's place they're `lod: 'full'` and live tick by tick; elsewhere they're `'abstract'` and the
  same rates run once an hour, so detail changes how finely time is sliced, not what happens (T-401). A setting gives
  them money through `flags.budget` (weekly income, rent, meal prices) and shift workers a `flags.sleep` window. The
  player's needs are simulated every tick as before. A simulated year of the city takes under a second.

## Desktop app (Linux)

The same game in its own window, with saves as files in `~/.local/share/lifesim/saves` instead of the browser's
storage. It needs Rust (`rustup`) and Tauri's Linux packages once:

```
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev \
  libayatana-appindicator3-dev librsvg2-dev
npm run desktop:dev    # a window on the dev server, reloads as you edit
npm run desktop:build  # apps/desktop/src-tauri/target/release/bundle/{appimage,deb}/
npm run desktop:test   # the save storage's own tests (Rust)
```

A batch of save writes lands together or not at all, even if the app is killed part way. `npm run licenses` also
checks the app's Rust crates when `cargo` is installed.

### Play on your phone

The desktop app can serve the game to your phone, on the same lives as the PC. On the title screen (or Game → Play
on your phone), choose **Turn on phone access** and scan the QR code with the phone's camera. Pick the network the
phone is on: **Wi-Fi** for the same home network, **Tailscale** to play from anywhere on your tailnet.

- **Pairing.** The link carries a pairing code; the phone keeps it and takes it out of the address bar. Saves and AI
  requests are refused without it. **Forget paired phones** makes a new code, so earlier phones have to scan again.
- **Saves** stay on the PC. The phone reads and writes the PC's save folder through the app.
- **The same life on two devices.** The device that opened it last has it. The other one stops saving and offers
  **Take it back**, which carries on from where the other device left off. Nothing is overwritten.
- **AI** requests from the phone go through the PC to the model server the PC's game is set up with, and only to it.
- **Pictures** (scene pictures and portraits) are drawn by the PC's picture server, through the PC, and kept with the
  PC's saves, so the phone shows the pictures the PC already has. Only the calls that draw a picture are relayed.
- **Add to Home Screen** on the phone opens the game full screen, like an app.
- Phone access is off until you turn it on and stops when the app closes. It listens on port 5179 (or the next free
  one up to 5188; `LIFESIM_PHONE_PORT` picks another). If the phone can't connect over Wi-Fi, allow that port
  in the PC's firewall.
- **Security.** On Wi-Fi the connection is plain HTTP, so anyone on that network who can watch traffic could see the
  game and the pairing code. Use it on your own network, and use Tailscale (which encrypts) anywhere else. Nothing
  is opened to the internet.

## Mod packs: content without code

The full guide to packs and code mods is [docs/MODDING.md](docs/MODDING.md); check a pack with `npm run pack:check -- <file>`.

A **pack** is one JSON file (or a zip with one in it) that adds places, people, items, texts, jobs and character actions to a setting. No
TypeScript and no build step: import it under Mods on the title screen (it's kept in the browser and turned on for
your next new game), or load a folder of packs in the headless sim:

```
npm run sim -- 7 1 --packs examples/packs
```

`examples/packs/tea-room.json` adds a tea room to Linden City's Old Town, its owner and her nephew with their weekly
routines, two things on the menu and a weekend job. The shape:

```json
{
  "format": "lifesim-pack",
  "id": "tea-room",
  "name": "The Copper Kettle Tea Room",
  "version": "0.1.0",
  "requires": { "city": "^0.7.0" },
  "items": [{ "id": "tea-room.sponge", "label": "Slice of sponge cake", "price": 3.8, "tags": ["served", "sold:tea-room"] }],
  "places": [{ "id": "tea-room.shop", "name": "The Copper Kettle", "district": "oldtown", "kind": "cafe",
               "tags": ["shop:tea-room", "cafe"], "hours": { "open": "09:00", "close": "17:30", "days": ["tue", "sun"] } }],
  "people": [{ "id": "tea-room.agnes", "name": "Agnes Pell", "descriptor": "a silver-haired woman", "pronouns": "she",
               "age": 63, "home": "oldtown.homes",
               "routine": [{ "days": "daily", "from": "08:30", "to": "18:00", "at": "tea-room.shop", "doing": "pouring tea", "busy": true }] }],
  "ties": [{ "a": "tea-room.agnes", "b": "tea-room.femi", "familiarity": 85, "affection": 70 }],
  "jobs": [{ "id": "tea-room.weekend-server", "title": "Weekend server", "place": "tea-room.shop", "wage": 11.8,
             "shifts": [{ "days": ["sat", "sun"], "from": "10:00", "to": "17:00" }] }]
}
```

Rules:
- Every id starts with the pack's id (`tea-room.`).
- Times are `"HH:MM"`. Days are `"daily"`, `"weekdays"`, `"weekends"` or a list like `["mon", "wed"]`.
- Places use the shared tags (`cafe`, `shop:<what>` with items tagged `sold:<what>`, `park`, `library`, `clinic`...),
  and served items read their line from `texts["served.<item id>"]`.
- A pack is checked when it's imported, and every mistake is listed with where it is. Content that doesn't fit the
  world (a district Harrow Bay doesn't have, say) is skipped and reported, and the rest still loads.
- Packs fill **new** games; an existing save says the pack is new to it.

## Writing a mod

```ts
import type { ModDefinition } from '@lifesim/engine';

export const nightlife: ModDefinition = {
  id: 'nightlife',
  name: 'Nightlife',
  version: '0.1.0',
  requires: { 'core-life': '^0.1.0', social: '^0.1.0' }, // loaded first; missing or wrong version = mod is blocked
  optional: { weather: '^0.1.0' },                       // loaded first if present
  conflicts: ['puritan-mode'],
  setup(api) {
    api.condition({ id: 'hungover', label: 'Hungover', description: 'Everything is too bright.', tone: 'bad', mood: -10 });
    api.action({
      id: 'nightlife.dance',
      label: 'Dance',
      category: 'Leisure',
      visible: (ctx) => ctx.place.tags.includes('bar'),
      available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') < 20 ? 'Too tired to dance.' : true),
      minutes: 45,
      tick: (ctx, m) => ctx.game.addStats(ctx.actor.id, { 'need.fun': (12 * m) / 60, 'need.energy': (-8 * m) / 60 }),
      perform: (ctx) => ctx.game.narrate('You dance until your shirt sticks to your back.'),
    });
    // Mods can add to registries other mods define, and patch their definitions:
    // api.registry<TravelMode>('travel-modes').add({ id: 'horse', label: 'Horse', verb: 'Ride', exposed: true, minutes: (km) => km * 4 });
    // api.registry<JobDef>('jobs').add({...});
    // api.patch('action', 'core-life.walk', (def) => { ... });
    // A gate disables options from every mod, with a reason:
    // api.gate({ id: 'nightlife.banned', check: (ctx, o) => (o.category === 'Order' && banned(ctx) ? "They won't serve you." : true) });
  },
};
```

### Save migrations

Saves live in IndexedDB in save slots (title screen), autosaved after every action; only the newest part of the
event log is written each time. Download and import a save file from Settings and the title screen.

Saves never break. When a mod's saved data changes shape, bump its version and add a step:

```ts
migrations: [
  { to: '0.3.0', describe: 'rent moved from world flags to the player', run(world) { /* change world in place */ } },
],
```

On load, every step between the save's version and the installed one runs in version order, the player sees what was
updated under Settings, and a `world.checkpoint` event records the migrated world so the log still replays. A step
that throws stops the load with a clear message; nothing is half-migrated. A save made with a *newer* mod loads with a
warning.

### Reviewing a roleplay session

On the title screen or under Settings, open **Playtest recorder**. Check **Record this playtest** to start. New tabs start with recording off in development and release builds. The recording preference and log belong to the current browser tab. Use **Stop playtest recording** during play to pause, **Download playtest log** to keep a copy, or **Clear log and stop** to discard it.

To measure a board round on a phone, enable the recorder, play a move against a resident, and let the resident reply. In Settings, open **Playtest recorder → Latest timings**. **Tap to board update** runs from the destination tap to the first animation-frame callback showing the new position. **Opponent reply** runs from that frame to the reply frame and includes the deliberate thinking pause. **Autosave** measures a successful save from the request through queueing and storage completion. These intervals can overlap. Samples spanning a backgrounded tab are discarded. For a handset comparison, play five rounds in the foreground and note the device, browser and save location along with the readings. The downloaded JSON contains each sample in milliseconds.

The timeline records gameplay controls, edits to dialogue and action search, committed actions, world checkpoints and subsequent engine events. It records completed text-model replies with their purpose, timing and outcome. Under **Recent dialogue** you can compare what the player said with the lines the game actually used. In the JSON, `talk.line` distinguishes player, model and authored lines. Each action result refers to its initiating record. Checkpoints mark when a life was opened or recording resumed. Record numbers give the order even when multiple events share a game minute.

The log stays in tab storage and recording stops when its one-million-character budget is full. Download before closing the tab. Gameplay text and character state can contain personal writing. Provider configuration, pairing credentials, request headers and uploaded files are excluded. A log is shared only when you choose to send the downloaded file.

### Playing with a workspace

Stats shows your needs, descriptions and recent trends. Select a need for actions that can help. On desktop the detail can stay beside the room while you play. Layout lets you move, size, dock and pack windows, change the panel order, save a personal layout or restore defaults. Choose **Reading** for Scene and People or **Stats focused** to put needs first. Use **Arrange panels** to change their order. Preview the result, then **Apply** to keep it or **Cancel** to discard the edit. To recover, choose **Restore defaults → Apply**. Phone and desktop choices are kept separately on this device. During a café visit, select a resident and take a short break together for coffee or checkers.

On the title screen, use **Load a save file** or **Mods** beside the quick-start choices. In play, **All actions…** shows what you can do here, what you can do with someone and which actions are unavailable. Search by activity or place, then choose **Show more results** to see further matches. A pressing need gets a shortcut to relevant actions. Open the pause menu for skills, contacts, goals and your journal. In **Settings**, jump directly to saves, display or mod controls.

At home, the café or the library, open **All actions** and search for **Practice checkers solo** or **Practice chess solo**. The computer plays black, pauses briefly to consider each turn, works offline and can suggest a legal move with **Show a hint**. Choose **Same device** to pass the board to a friend, or **Computer** to hand black back. Both controls keep the current turn and position. Each game can earn one point toward its own skill after three of your turns or an earlier win, loss or draw. A chain of jumps counts as one turn. Setting up either board takes two in-game minutes. Each checkers round advances the clock by one minute and each chess round by two, including both players’ moves. Short exchanges fit within a round and do not advance the clock. You can leave the board open while you think.

Inspect a resident from the scene or **All actions → People here**. Open **All actions with this person** to browse their choices by category. **Shared activities** includes board games and other activities at the current venue. **Not yet** explains unavailable choices.

For a resident opponent at Bean & Bloom, choose **Play checkers with…**, pick a resident and select **Play the board**. Your move appears immediately, then the resident thinks for about a second before playing. Use **Resign and leave** at the top of the board to end the match in one tap. In solo play, use **End practice**. Type in **Talk to your opponent** or choose a suggested reply. **Introduce yourself** exchanges names, and quick replies leave any unfinished message in the field. The two latest exchanges stay together while your opponent answers. Under **You could say**, follow up on something they mentioned, share a detail about yourself, or return to play. Expand **Earlier conversation** for older exchanges from the twelve most recently kept at this table. **Moves** opens the board’s move history. On phones, the latest two moves stay next to the board. Residents pause before speaking. Routine moves pass quietly. A continued jump, promotion or game ending can draw a reaction in the resident’s own words. After their reply, choose **Why that move?** to hear their reasoning. Their skill and Intelligence shape the answer. With local AI enabled, residents draw on their voice, memories and the recent moves. Authored dialogue also works offline. You can take your next turn while they think, and a delivered answer stays with the saved board. More experienced residents look ahead for tactics. Their personalities break close choices, so two opponents can answer the same opening differently. Checkers and chess rematches can bring up a jump, promotion, or other move from the last game you played together.

In solo practice, open **Why this move?** beside a hint for one lesson about the suggested move. If you close the game mid-match, the title screen’s **Resume** button identifies the board and opponent or seat type.

### UI panels

Mods own their UI. A mod fills named slots with read-only panels made of plain data blocks; the web app renders them and imports no mod code:

```ts
api.panel({
  id: 'nightlife.tab',
  slot: SLOTS.me, // also goals, money, jobs, notes, settings, person, personLine, phone, act, journal
  order: 50,
  render: (game, ctx) => ({ title: 'Nights out', blocks: [{ type: 'text', text: `${game.stat(ctx.viewer, 'nights')} this month` }] }),
});
```

Block types: `text`, `rows`, `list`, `meter`, `actions` (buttons that perform an action option by key). Return `null`
to show nothing. Needs, skills, conditions, items, relation axes and derived stats (with `describe`) need no panel.
A panel that other mods ask about often (is a conversation open?) can add `open(game, ctx)`: a cheap check without
rendering, which `game.openPanels(slot, ctx)` uses. A render may ask for pictures (someone's face); `open` must not.

### Mod settings

A mod can declare typed settings the player edits under Settings (stored per browser, not per save):

```ts
settings: [
  { id: 'endpoint', label: 'Endpoint', type: 'url', default: 'http://127.0.0.1:8080/v1' },
  { id: 'timeout', label: 'Timeout (s)', type: 'number', default: 30, min: 1, max: 120, integer: true },
  { id: 'climate', label: 'Climate', type: 'select', default: 'mild', options: [{ value: 'mild', label: 'Mild' }] },
],
setup(api) {
  const timeout = api.setting<number>('timeout'); // already checked; bad stored values fall back to the default
},
```

Types: `string`, `secret`, `url` (http/https only), `number` (`min`, `max`, `integer`), `boolean`, `select`, plus an
optional `validate(value)` that returns a reason. A stored value that fails its check never reaches `setup`: the
default is used and the loader reports a `bad-setting` warning. Reading an undeclared setting fails the mod's setup.

### Backgrounds and traits

A setting offers backgrounds through core-life's `backgrounds` registry; its scenario calls
`applyBackground(game, playerId, player.background, baseMoney)` after adding the residents:

```ts
api.registry<BackgroundDef>('backgrounds').add({
  id: 'harbour.fisher',
  label: 'Fisher',
  description: 'Up before dawn, every day.',
  money: 300, // before difficulty
  stats: { 'skill.fitness': 30 },
  flags: { boatLicence: true },
  setup: (game, who) => { /* people you already know, through events */ },
  intro: 'The boat needs paint.',
});
```

Traits can scale stats: `api.trait({ id, label, description, opposes, gains: { 'skill.fitness': 1.3 }, drains:
{ 'need.fun': 1.15 } })` multiplies gains and losses through `game.addStats` for anyone with the trait (core-life
also applies `drains` to the player's needs tick). `pickTraits` keeps at most two, known and not opposed.

### World options

Choices made once, when a world is created, and saved with it (unlike settings, which belong to the player). Same
types as settings; ids are global, so prefix them with your mod id:

```ts
api.worldOption({ id: 'nightlife.bouncers', label: 'Strict bouncers', type: 'boolean', default: true });
// later, anywhere:
if (game.option<boolean>('nightlife.bouncers')) { ... }
```

`Game.create(content, scenario, { player, options })` keeps only known ids with valid values; anything missing reads
as its default, so older worlds work unchanged. A **setting** is a mod tagged `setting` that registers scenarios; the
title screen turns one setting on at a time (`modsForSetting` in `@lifesim/bundled`).

Content conventions: actions check place **tags** (`bed`, `kitchen`, `shop:cafe`, `study:skill.computing`), not
place ids, so a different setting mod can reuse every action. Items are sold where `sold:<cat>` matches a place's
`shop:<cat>`; `served` items are consumed on the spot.

The loader (`resolveMods`) never throws: missing dependencies, version mismatches, conflicts, cycles and a mod whose
`setup` throws are reported, and anything depending on a broken mod is skipped. Saves record their mod list and warn
on load when it differs.


### Shared activities

At Bean & Bloom, **Order…** opens both solo orders and **Share a coffee…**. **All actions… → Games** opens Chess, Checkers and Cards. Choosing a category, inspecting a resident, or backing out is free. Each final choice shows its price or timing where applicable. **Go somewhere**, **People here**, and **Work** are on the first Actions screen. Search also finds actions and planning destinations.

The bar defaults to one shortcut on a phone and two on desktop. Eligible pins come first, followed by urgent actions and local categories. Use **Layout → Action bar shortcuts** to choose zero to three for each screen size. **Shared activities** lets you place companion suggestions in the scene. Use **All actions… → Edit pins**, or star an action in its category. Pins belong to each life. The [picnic pack](examples/packs/picnic.json) adds a shared activity and a layout preset.
