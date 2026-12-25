# Hosting a world

One server can run a whole game for you and your friends: its people, their days, vehicles, animals, things on the ground and everyone's pockets, all kept in one file. Everyone who opens the page it serves lives in the same world, in whichever view they like.

You need Node.js 22 or newer and a copy of the source.

```sh
git clone https://github.com/pink-kitsune-420/lifesim-public.git
cd lifesim-public
npm install
npm run build
npm run world:play -- --world city --serve-web apps/web/dist
```

Open the address it prints and make a character. To let others on your network in, add `--bind lan --invite <code>` and give them the address and the code. The Multiplayer dialog in the game can write the command for you.

## Options

| Option | What it does | Without it |
| --- | --- | --- |
| `--world` | `city`, `town`, `aldermere`, `wrenfield` or `farlight`, or the id of a scenario. Used when the file is new | `city` |
| `--save` | The file the world is kept in | `world-saves/world.json` |
| `--serve-web` | The built game to serve to browsers | Only the world is served |
| `--bind` | `local` for this computer only, `lan` for your network | `local` |
| `--invite` | A code people need to join | Anyone who can reach it may join |
| `--name` | What the world is called | LifeSim Shared Neighborhood |
| `--port` | The port to listen on | 4182 |
| `--day-length` | Real minutes in a game day | 120 |

## How it plays

- **Everyone has a life of their own**: a phone, diary, bills, job and storylines. Housemates can share a home and split its rent.
- **Time** runs for everybody. It speeds up when everyone is busy, and stops when nobody is there.
- **Leaving** is safe. Your character waits as you left them, and you carry on when you come back in the same browser.
- **Together** you can talk, and hand each other things and money.
- **AI replies** are thought up on each player's own computer, with that player's own setup. Keys never go to the server.

## Saves

The world is written every minute and when the server stops (Ctrl+C). The version before it is kept beside it, ending in `.before`. To move or back up a world, stop the server and copy the file. If a connection drops or the server restarts, open games get back in by themselves.

## Before you let people in

- **Invite only people you trust.** The server makes sure nobody acts for another player, but it takes a player's word for what they do themselves.
- **Nothing in a shared world is secret from its players.** Each copy of the game holds the whole world, so someone technical could read another player's messages or diary.
- **Your character belongs to the browser that made it.** Clearing that browser's data for the page loses the way back in.
- **The connection isn't encrypted.** Use it on your own network or a private one such as a VPN, not on the open internet.

## Not there yet

Players can't fight each other, and don't see each other's horses, boats, fishing rods or armour. In Visual Novel, other players aren't drawn outdoors. Imported packs and extensions aren't loaded into a hosted world.

## Meeting without sharing a world

`npm run world:server` starts a meeting place instead: everybody keeps their own game and save, and you can walk about and talk together in it.
