How to Create a Game Using OAX6
===============================

Disclaimer
==========
This guide applies for v0.1, first version publicly available to backers. We are in a very early stage still, the engine is limited both in what it can do and on how easy it can be used.

This build is provided for the following reasons:

- So you can fulfill your curiosity on how the game works.
- So you can start having an idea of the capabilities and format of the engine for your future projects using it.
- So that more people (who cares about the project) has access to the source in case something terrible happens.

Setup
=====
After cloning the repository

- Run `npm install`
- Run `npm run build`
- Run `npx http-server build`
- Check `http://localhost:8080`

The default scenario should show up in the browser.

Maps
====
Tiled maps are saved on `scenarios/wod6/maps`. 

Make sure you are using uncompressed JSON format. 

The maps should have the following layers:

- Solid Tiles: Any tile in this layer is considered as solid when loaded on the engine
- Mobs: Tiles placed here should have at least an 'id' custom property, pointing to a valid MobType. It can additionally have a type, which can be 'mob' or 'npc', if the type is npc, then it should have a NPC id instead of a MobType id
  - Buildings: This and the following 4 layers don't have any logical effect, use them to make cool maps.
  - Vegetation
  - Objects
  - Terrain

Teleporters
-----------
To connect two places of the world (ladders, cave entrances, moongates), add an object of type `Teleporter` to the Objects layer, with these custom properties:

- appearanceId: Points to Appearances
- isFloor: true to draw it below the mobs
- targetMap: Name of the destination map in `scenario.json`
- targetX, targetY: Position inside the destination map
- targetZ: Floor in the destination map, 0 by default
- description: Shown when looking at it, optional

The player's party comes along. Teleporters work one way, so place another one in the destination to come back.

NPC triggers can do the same with the `teleportToWorld` action: `{ "type": "teleportToWorld", "value": { "map": "ovetous3", "x": 12, "y": 34, "z": 0 } }`

Maps which shouldn't be reachable by walking, such as dungeons, must not be next to other maps in the `scenario.json` grid: leave an empty row or column between them. Places without a map are solid. Remember to increase `chunksWidth` and `chunksHeight` to fit all maps.

Scenario Data
=============
Set your scenario data in `scenarios/wod6/scenario.json`

config

- monstersDropEquipment: `true` if dead mobs leave everything they carried along with their `loot`, `false` for only the `loot`. Party members always leave what they carried

startingState

- minuteOfDay: Determines the stating time
- map: Points to the list of maps below (name)
- x: Starting player position
- y: Starting player position
- party: List of NPCs in the starting party, id, x and y
- scene: Points to the list of scenes below
 
maps

- name: Identifies the map
- filename: Filename in `scenario/wod6/maps/`

scenes
Key is the scene key, each scene is a list of string which are shown in succession
    
Appearances
===========
Defined in `scenarios/wod6/appearances.json`

- The numbers refer to indexes on the tileset
- The mob appearances include 4 frames for each direction
- Paperdolls, the figures in the inventory windows, are listed like items
- A spritesheet asset can set `offsetX` and `offsetY`, in pixels, if its frames don't start at the top left corner

Items
=====

Defined in `scenarios/wod6/items.json` Each item can have the following attributes:

- id: Identifies the item
- name: Description of the item
- appearance: Referencing an item appearance on Appearances
- flyAppearance: Used when the item is "flying" (for example when thrown)
- throwable: Whether the item can be thrown
- range: Max distance for throwing the item
- flyType: 'rotate' or 'straight' animation to use when throwing the item
- damage: Points of damage caused
    
MobTypes
========

Defined in `scenarios/wod6/mobTypes.json`

- id
- name
- appearance: Points to Appearances
- hp
- damage
- defense
- speed: Determines the order in the queue for combat mode
- corpse: References Items.json, item placed on the floor when the mob dies. Its loot goes inside if the item has type `container`, or else it lands around it
- loot: List of extra items the mob may leave when it dies, optional
  - itemId: References Items.json
  - quantity: A number, or `[minimum, maximum]`. 1 by default
  - chance: Percentage, 100 by default
- intent: 'seekPlayer', 'waitCommand', 'wander', 'combat'
- paperdoll: Points to a paperdoll in Appearances, the figure in its inventory window. Optional, without one the window shows the default figure

NPCs - Basic Data
=================

Defined in `scenarios/wod6/npcs.json`
  
- id
- name
- type: Points to MobTypes
- alignment: 'player' for friendly, 'enemy' for enemy, 'neutral' for neutral. Likely to be revised
- weapon: Points to Items
- paperdoll: Points to a paperdoll in Appearances, the figure in its inventory window. It replaces the one of its type
- firstTalk: Number, will talk to player first if he gets closer than this.
- intent: Same options as MobTypes

NPCs - Conversations
====================
The conversation trees are defined in the "dialog" attribute of each NPC.

They are a list of objects, each object is a dialog fragment, tied to a keyword.

Each dialog fragment can have either

- A list of dialog pieces (see below)
- A list of dialog variants (see below)
- A synonym keyword

A dialog variant contains a condition with a flag name and value, and a list of dialog pieces. If the condition is met the conversation will follow these dialog pieces.

Instead of a flag, the condition can be one of these:

- `{ "joined": true }` checks if the NPC is in the party.
- `{ "item": "goldKey", "quantity": 2 }` checks if the player and its party carry enough of an item, also inside their containers. The quantity is 1 by default. Add `"carried": false` to check that they don't.

A dialog piece can be either

- A string of text
- An object with the following types:
  - "event" is similar to a normal text, except it describes something happening instead of something the NPC is saying.
  - "dialogInterruption" is similar to a normal text, except another NPC is talking
  - "endConversation" finishes the current conversation
  - "joinParty" makes the NPC join the party
  - "setFlag" sets a global flag to a given value
  - "giveItem" gives an item to the player: `itemId`, `quantity` (1 by default) and `text`, which describes what happens (optional). If the player can't carry it, a companion does, or else it's left on the ground.
  - "takeItem" takes an item from the party, it has the same attributes. Use it in a variant with an "item" condition, so they have what is taken.
  - "endGame" wins the game: it shows the scene in `scene` (optional, one of the scenario's scenes), then "THE END", and goes back to the title screen. Put it last, nothing after it is shown. NPC triggers can use it too, as an action, and items as their effect: `"effect": { "type": "endGame", "scene": "readBook" }`, with `"useOnSelf": true` so using them doesn't ask for a direction.
  
There is a special dialog fragment marked as "unknown" which is used when the keyword input by the player doesn't match any dialog fragment or variant.

== Assembling a build

Once you have all data set, you can execute `npm run build`, then the game package will be available in the `build` directory (open the `index.html` file using a web server)