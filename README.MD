# OpenArthurianX6

An engine to create games similar to Ultima VI. It comes packed with ready to use content based on Denzi’s cc-by-sa 3.0 oblique tileset so developers can jump straight into map making, NPC design, and scripting to develop their game. (Note that they can use their own graphics too if they want!)

## What kind of game will you be able to create?
The engine allows you to create 2D top-down RPGs using orthogonal grid maps with a hybrid real-time / turn-based mode (real-time for normal gameplay, turn-based for combat).

The core of the engine is inspired by the Ultima VI engine, which means you can model your game world as a continuous single scale map where all action takes place (including combat) and where players talk with NPCs to obtain information and advance the plot, use plot items to solve puzzles and uncover secrets, and explore a vast world to find surprises.

The engine supports the oblique perspective characteristic of the Ultima VI engine. Planned for the future are a 3/4 front facing perspective similar to traditional jRPGs a la RPG Maker, and a full top-down perspective for more symbolic, old school games similar to Ultima V.

It includes a medieval fantasy art pack from Denzi for creating maps with an oblique, Ultima VI-like perspective. A second one, for older school looking top-down games, is planned.

Players can already play musical instruments inside the game. Situational music, triggered by game events or tied to game locations, and sound effects for the game actions are planned.

## Features
- Multiple characters party: NPCs can join your party. They follow you around, and you command them in combat.
- NPC Schedules: They wake up every day to go to their jobs and come back home at night. Schedules are customizable per NPC.
- Day and Night cycles: Reduced visibility during the night.
- Camping: Make camp in the wilderness to recover your strength, but beware of being ambushed!
- Party AI (TODO): When in battle mode, other party members can act on their own optionally, selecting a proper target for attack or running away based on general parameters.
- Dialogs: Create a story which is unveiled by talking with NPCs, finding clues and using the information you obtain from them to travel the world.
- Crafting (TODO): Gather elements from the world and combine them with each other or with other items to create new items. Obtain leather from dead animals and create clothing from it, bake bread (of course!), create weapons using metals in a forge, and more!

## Platforms

Games run on modern browsers, and can be packaged for desktop using Electron. The included packaging script targets Windows; Mac and Linux need a change to its `platform` setting. Mobile (Android and iOS) is planned.

## Supported input modes

- Keyboard: Movement using the arrow keys, plus the commands below.
- Mouse: Hold the button on the map in the direction you want to move (without pathfinding). Drag and drop for inventory management.
- Touch (TODO): Not fully supported yet, since most commands need a keyboard.

| Key | Command |
| --- | --- |
| A | Attack |
| C | Start or leave combat |
| T | Talk |
| L | Look |
| G | Get |
| U | Use |
| I | Inventory |
| F1, F2... | Inventory of each party member |
| 1, 2... | Control a single party member (solo mode) |
| 0 | Back to party mode |
| R | Rest |
| S | Save |
| F | Full screen |
| ESC | Cancel |

## Arthurian Studio

[Arthurian Studio](https://github.com/slashman/arthurian-studio/) is the companion scenario creation tool for the engine. Use it to build your game's maps, NPCs, dialogs and other content without having to edit the data files by hand.

## Scripting and Programming

The engine is written in JavaScript and TypeScript. Scenarios are defined in JSON files and [Tiled](https://www.mapeditor.org/) maps, including NPC dialogs, schedules and event triggers. See [HOWTO.MD](HOWTO.MD) for the format.

A JavaScript API to use from your own game’s code, and to script events and behaviors, is planned.

# Current Status

The engine already allows creating simple games, but it is still in development. See the [roadmap](ROADMAP.md) for what’s missing and the [changelog](CHANGELOG.md) for what’s new.

Please contribute with:

- Bug reports
- Fixes

# Running the game

## First time setup
- Install [Node.js](https://nodejs.org/)
- Run `npm install` in the root directory

## Build the game
- Run `npm run build`

This builds the engine along with the scenario in `scenarios/wod6` into the `build` directory.

## Running in the browser
Once the game is built, you can serve the `build` directory using any HTTP server.

For example, using `http-server`:
- Run `npx http-server build`
- Open `http://localhost:8080` in your browser.

## Running using Electron
The scripts need a POSIX shell. On Windows, use Git Bash.

- Run `npm install` inside `packaging/electron/app`
- Run `./scripts/electronRun.sh` from the root directory

## Pack using Electron
- Run `npm install` inside `packaging/electron/packer`
- Run `./scripts/electronPack.sh` from the root directory
- Use the package generated inside the `packaging/electron/packer` directory.

# License

The code is available under the [MIT License](LICENSE.txt). Denzi’s tileset is licensed under CC BY-SA 3.0. See [CREDITS.MD](CREDITS.MD) for other assets.
