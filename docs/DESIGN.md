# Design notes

## LifeSim design principles

1. **The model is a voice, not the source of truth.** Everything that must persist (stats, relationships, items,
   promises, who knows what) lives in typed records. When the AI arrives, it reads a short slice of those records
   and answers in a few structured fields. The engine checks each field before anything changes.
2. **The sim has to be fun with the AI off.** Routine actions use authored text templates: cheap, instant,
   consistent. The AI is for conversations and real story beats, never for "you take a shower".
3. **Directed, multi-axis relationships.** How Mara sees you (affection, trust, familiarity, attraction, tension) is
   separate from how you see her. NPC reactions read their side.
4. **Who knows what.** You learn names by introducing yourself and facts by talking. Memories are per character
   (`world.memories`, with salience), so NPCs remember you as well as the reverse. Next steps: witnesses, gossip,
   beliefs that can be wrong.
5. **Show disabled choices with a reason.** "You don't know her well enough yet" teaches the rules better than a
   missing button.
6. **Everything is a mod, every change is an event.** The event log gives replay tests, save diffs, a story
   inspector and "previously on" summaries for free.

## One world, many views

The engine owns the world: where everyone is, what lies on the ground, which way a parked bike points. A view only draws it and turns what you press into actions, so every view offers the same things with the same reasons, and a game can move between views, saves and a server without changing. Anything that happens over time (residents' days, crops, animals' needs) is worked out in the engine from the clock and must work with no view open.

## Several players

The world belongs to everybody and has a seat for each player. Whoever acts sits in the player's seat with their own flags, so mods written for one player work for many. The host runs the engine and is the only one to move time on. Each browser keeps a copy, shows its own changes at once, and starts afresh from the host when a fingerprint shows the two have drifted apart. [Rules for mods](MODDING.md#several-people-in-one-world)

## Known gaps

- Eviction stops at a notice; the flat isn't taken away yet.

## Player money ledger

Core-life records player account movements as events. The opening balances plus up to 120 days of statement entries reconcile to the stored balances. Older entries fold into the opening balances.

## Visits and conversation

A resident card previews up to three current actions. The place card and Act tree use the same action keys. Disclosures and searches belong to the interface. A shared activity changes the world when the player selects the priced or timed choice. The game checks the companion, location and availability again at that point.

All actions… opens the complete activity and action menu. At a venue, a shared shortcut shows its price and duration and opens a companion picker. During Talk the same activity acts directly with its speaker. The phone dock has room for two shortcuts when solo and shared choices are available, and the desktop dock shows up to three. Solo and shared actions use the same button. The All actions opening screen groups them under On your own and With someone and opens local categories directly. Valid per-life pins take priority. Urgent needs compete for the remaining positions. Layout can move activities into the scene independently on each screen size. An explicit choice takes priority over a pack preset. Pressing Enter in action search focuses a result for inspection before commitment.

The city café opening and the flat opening use the same world setup. The sketch callback tests Mara’s memory of this player raising the topic. Readers at the library, visitors at home and companions at the quay can also remember a completed activity. These records and the conversation transcript travel with the life.
