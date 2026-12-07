# Two visits to Bean & Bloom

## First session

Start with a fresh browser profile and choose **Start at Bean & Bloom**. For a cellular test, use a hosted build the phone can reach. Give the player only this prompt.

> Meet someone at the café and play a game with them.

Start the timer when they open the game. Stop at the first legal move. Record their first hesitation or request for help using their own words. After the move, ask whose turn it is, invite them to send their opponent a message, then ask them to return to the café. Keep any help until after they have tried.

## Second session

Use the **Next-morning save** if the playtest host provides it. From a source checkout, run the following commands to generate the same save locally.

```sh
npm ci
mkdir -p saves
npx tsx scripts/cafe-review-save.ts saves/next-morning.json
```
Open the game and choose **Load a save file** on the title screen. Importing creates a separate life named Robin. This life was made by playing a chess move with Mara on Monday, leaving the table, going home, and walking back on Tuesday.

Ask the player to talk to the barista. Afterward ask, “What did she remember?” and “What would you like to do next?” Record their answer before showing them the move history or opening the rematch. A fresh life is the comparison for an ordinary first greeting.

## Interruption checks

| Situation | What the reviewer should see |
| --- | --- |
| Switch apps on the phone while the computer is thinking. Return, then reload and resume. | One reply to the player's saved move. The board accepts the next legal move. |
| Leave the browser after the first capture in a double jump. Resume. | The same piece must finish its jump. |
| Create a private invitation. Have a guest move, then disconnect the host. Reopen the host life. | The guest can tell that the host left. Reconnection restores the same seat, move count, and forced continuation. |
| Open the phone keyboard to send a message. Read the reply and leave the table. | The input stays reachable. The exit returns to the scene in one tap. |
| Read the clock, play a round, then send one message. | Checkers advances one minute per round and chess advances two. Sending a message adds two minutes. Reading the reply costs no extra time. |
| Play a turn using only the desktop keyboard. | Piece, destination, conversation, and exit are reachable with a visible focus indicator. |

## Record the five sessions

Use participant numbers. Record the device and browser, whether they used cellular, elapsed time to the first legal move, first hesitation, any help, and what they remember from the return visit. Keep the session records locally.

Include a physical iPhone using Safari and an Android phone using Chrome. Aim for four of five new players to make a first move within two minutes, uncoached. Select the next interface fix from the most frequent observed obstacle. A lost save, a wrong-seat move or a repeatable softlock blocks promotion of this preview.

## Action timing reference

Opening the resident picker, reading, taking a hint and resuming a save leave the clock where it was. Saying hello takes one minute. A spoken exchange takes two, and saying goodbye takes one. A hang-out takes one hour across its two choices, and a date takes an hour and a half. The park date is free. A venue date shows its €15 charge in the ledger.

The timing audit sampled the default Linden City and Harrow Bay lives at 07:30, 13:00, 21:30 and 23:00 across 33 locations. All 833 enabled cases matched the quoted elapsed time. The 111 disabled cases consumed no time or account balance, and all 672 sampled shop and travel prices matched the amount charged. Separate regression tests cover live board play, conversation, outings, class admission and partial shifts.
