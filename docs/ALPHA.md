# LifeSim alpha

LifeSim is a text-based game about getting to know a place and the people who live there. You can play the bundled worlds and talk to residents without an account or a model server.

## Start playing

**Linux (Debian or Ubuntu, x86-64).** Open the LifeSim `.deb` in your software installer. Once installed, open **lifesim** from the applications menu. The installer needs access to your distribution's packages if GTK or WebKitGTK is missing.

**Web download.** Extract the web ZIP into a folder. In that folder, run `python3 -m http.server 8000 --bind 127.0.0.1` and open `http://localhost:8000/`. Keep the server running while playing. Site operators can serve the same extracted files from an HTTPS directory, including a project subdirectory.

1. Choose **Start at Bean & Bloom** to begin at the café in Linden City.
2. Choose **Inspect** on a resident, then **Chess** or **Checkers** under **Play a table game**. The board opens with that resident across from you. You can also practice on your own from the café's actions.
3. Select a piece and its destination. Your opponent takes a moment to reply. Use the conversation field at the table to ask about the game or get to know them.
4. Choose **Resign and leave** to return to the café or **End practice** to finish a solo session.

On a solo board or against a resident, **Autoplay** plays your chess or checkers turns at your current ability. **Skip 5 rounds** speeds through up to five rounds, up to five game minutes for checkers or ten for chess. **Take over** returns control to you. Assisted turns earn half the normal skill and Intelligence practice and the usual Fun. Reloading returns to manual play.

Open **You → Skills** to see learned skills ranked by level. Expand one for its category, rank and next threshold. Captures train Capturing tactics, quiet turns train Piece positioning, and both build Board strategy. Residents learn from their own turns. Solitaire and Poker build Cards. Half of each specialty gain also goes to its parent. Existing practice points carry forward.

At the board, choose **Same device** to pass turns between two people. Choose **Computer** to let the resident or practice opponent play black again. Internet invitations require a host-configured relay. [Relay setup](MODDING.md#private-guest-seats)

## Table games at the café and at home

At an open café, choose **Table games → Play solitaire** to use its deck for free. **Put deck away** saves the deal. You can resume it at the café or at home once you own a deck.

At your flat, open **Table games**. A **deck of playing cards (€4)** unlocks draw-one Klondike Solitaire, five-card draw, and Texas Hold’em. A **chess and checkers set (€16)** unlocks both boards. Follow **Walk to Corner Market**, open **Game equipment**, buy the items you want, and walk home. Equipment stays in your inventory across games and moves. The café supplies its own equipment.

Solitaire and both poker variants train a shared **Cards** skill. In Solitaire, working through the stock earns Fun. Beating the deal’s previous best for cards uncovered and banked also builds Cards and Intelligence. In poker, your first check, call, bet or draw of each round earns the same practice regardless of the stakes. Board games give Fun and a little Intelligence for each full turn you play. Chess and checkers earn a game skill point for every three manual turns, or for finishing a shorter match. The five-minute café quick game gives a quarter point of Checkers practice.

In Solitaire, tap a card or a run to select it, then tap a highlighted destination. Tap your selection again to cancel, or drag directly with a mouse or finger. The patterned backs show how many cards are still face down in each column. Moving the last face-up card or run turns the next card face up in place. Build the four foundations from ace to king. **Hint** cycles through suggested moves. **Undo** and **Redo** work across sessions. Use **Deal options** to restart or replace a deal, and **Finish automatically** when every remaining card can go home. Press **D** to draw, **H** for a hint, or **Ctrl/⌘ Z** to undo. **Put deck away** saves your place. Home poker starts with a computer practice opponent. Use the seat picker to invite someone who is there or add a friend on the same device. The computer plays for fun.

## Café poker

Inspect a resident and choose **Five-card draw** or **Texas Hold’em**. Choose **Deal hand** to play against that resident, or add nearby residents and friends first. A table seats two to four. **Friend on this device** adds a local player who can reveal their hand when the device reaches them. **For fun** is the default. **Play for cash** buys 50 chips for €5 per seat from the characters’ in-game wallets. Your wallet covers same-device friends, and residents fund their own seats. The winner receives the pot and everyone cashes out their remaining chips after each hand. Each new deal starts with equal stacks. The table keeps score across hands. The first play in each betting or draw round advances the clock by one in-game minute. An opening fold takes one minute. A full hand takes three minutes in draw or four in Hold’em. The dealer moves clockwise between hands. Drag the wager slider or type a **Wager total**, then tap **Bet** or **Raise to**, or use **All in** to commit your remaining chips. Expand **This round** to see how much each round added to the pot and any uncalled chips returned at payout. Use **Table talk** to ask a resident about the pot, the last action, or their day. You can take your time chatting and choosing cards. **Pause hand** holds everyone’s turn until you resume. In draw, tap the cards you want to exchange or choose **Stand pat** to keep all five. In Hold’em, two private cards and five community cards make your best five-card hand. Residents can react to a wager, remember a conversation you had with them, and recall a shared hand later. Tap **Reply** to answer a table remark. Only live hands are revealed at showdown. Reloading resumes the same deal.

## Saves and feedback

The game saves as you play. Web saves belong to the browser profile and site address where you started. On the pause screen, open **Settings → Saved game → Download save file** for a backup before switching browsers or updating. On the title screen, **Load a save file** restores it.

For an issue report, include the version shown above the world name, your platform and the steps that led to the problem. [LifeSim public issues](https://github.com/pink-kitsune-420/lifesim-public/issues)

## Preview changes in 0.10.0-alpha.2

Inspect a resident for board games and other shared activities. On a later day, Mara can bring up an actual move from your last café game, talk about it, and offer another game. The board exit stays within reach when the phone keyboard is open.

Both boards take two in-game minutes to set up. A round includes both sides’ moves and takes one more minute in checkers or two in chess. Each conversation exchange at the table takes two minutes. The clock pauses while you read, choose a piece, or wait for a reply. The café’s quick checkers option still plays out the whole game in five minutes.

## What’s in 0.10.0-alpha.1

- Chess and checkers with residents, solo practice with skill progression, and same-device play.
- Conversation at the table, move history, and saved games that resume during an opponent’s turn.
- Resident menus that collect shared activities, social choices and the reasons an action is unavailable.
- Compact phone layouts, keyboard navigation, and customizable panels.

The packaged web and Linux builds use the bundled illustrations and written dialogue. Optional hosted artwork, model weights and a shared multiplayer relay are supplied separately.
