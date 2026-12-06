# LifeSim alpha

LifeSim is a text-based game about getting to know a place and the people who live there. You can play the bundled worlds and talk to residents without an account or a model server.

## Start playing

**Linux (Debian or Ubuntu, x86-64).** Open the LifeSim `.deb` in your software installer. Once installed, open **lifesim** from the applications menu. The installer needs access to your distribution's packages if GTK or WebKitGTK is missing.

**Web download.** Extract the web ZIP into a folder. In that folder, run `python3 -m http.server 8000 --bind 127.0.0.1` and open `http://localhost:8000/`. Keep the server running while playing. Site operators can serve the same extracted files from an HTTPS directory, including a project subdirectory.

1. Choose **Start at Bean & Bloom** to begin at the café in Linden City.
2. Choose **Inspect** on a resident, then **Shared activities**. Pick chess or checkers to play against them. You can also practice on your own from the café's actions.
3. Select a piece and its destination. Your opponent takes a moment to reply. Use the conversation field at the table to ask about the game or get to know them.
4. Choose **Resign and leave** to return to the café or **End practice** to finish a solo session.

For two people on one device, open **Other seat…** at the table and choose **Play same-device turns**. Internet invitations require a host-configured relay. [Relay setup](MODDING.md#private-guest-seats)

## Saves and feedback

The game saves as you play. Web saves belong to the browser profile and site address where you started. On the pause screen, open **Settings → Saved game → Download save file** for a backup before switching browsers or updating. On the title screen, **Load a save file** restores it.

For an issue report, include the version shown above the world name, your platform and the steps that led to the problem. [LifeSim public issues](https://github.com/pink-kitsune-420/lifesim-public/issues)

## Preview changes in 0.10.0-alpha.2

Inspect a resident to open **Shared activities** directly. On a later day, Mara can bring up an actual move from your last café game, talk about it, and offer another game. The board exit stays within reach when the phone keyboard is open.

Both boards take two in-game minutes to set up. A round includes both sides’ moves and takes one more minute in checkers or two in chess. Each conversation exchange at the table takes two minutes. The clock pauses while you read, choose a piece, or wait for a reply. The café’s quick checkers option still plays out the whole game in five minutes.

## What’s in 0.10.0-alpha.1

- Chess and checkers with residents, solo practice with skill progression, and same-device play.
- Conversation at the table, move history, and saved games that resume during an opponent’s turn.
- Resident menus that collect shared activities, social choices and the reasons an action is unavailable.
- Compact phone layouts, keyboard navigation, and customizable panels.

The packaged web and Linux builds use the bundled illustrations and written dialogue. Optional hosted artwork, model weights and a shared multiplayer relay are supplied separately.
