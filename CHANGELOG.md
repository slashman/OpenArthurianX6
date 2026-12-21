# Changelog

## 0.13.0 - 2026-12-21

### Added
- Resting: the party sleeps for a chosen number of hours, or until morning in the evening, and heals each hour. Carrying a bed item such as a bedroll heals more, and hunger can slow healing. Hostile mobs nearby may approach and ambush the party in its sleep. Healing rates are set per scenario.
- Victory: dialogs, triggers and items can end the game with a closing scene. The test scenario ends when Oolo's lute is returned. Its Journal of Cabirio item has an alternate ending, but isn't placed in the world yet.
- Inventory paperdolls: mob types and NPCs can set a figure drawn in their inventory window, from Denzi's paper doll set.
- Spritesheet assets can set `offsetX` and `offsetY` for grids that don't start at the top left corner.
- Game over: the player's death ends the game even if companions survive, and returns to the title screen.
- Loot: dead mobs leave a body with their items inside.
- Teleporters between maps, with the party coming out one by one behind the player.
- Stairs: the party follows the player between floors, and combat works across floors.
- Items in dialogs: conversations can check for, take and give items. Added the quest for Oolo's lute.

### Changed
- Melee and ranged attacks are a single attack command (A), with targeting limited to the equipped weapon's range. R is now Rest.
- Party members hit by friendly fire stay on the party's side.
- Cancelling an attack in combat keeps the turn and shows the prompt again.
- Combat outcome messages stay on screen long enough to read before the turn passes or combat ends.
- The view stays centered on the active party member during combat.
- Synced the test scenario with the version modified in ArthurianStudio, with new names for its people and places.

### Fixed
- Saving failing after moving items out of an inventory window; a failed save now gives control back.
- Combat not starting when an attack landed while the player was picking a target, and the targeting prompt not coming back after being hit.
- Mobs starting the game fully starved.
- ESC needed twice to leave the inventory after opening another one.
- Items lost when dragged from the floor onto an occupied hand, when added to a full stack, or when they couldn't be dropped.
- Items dropped with the mouse landing one tile off.
- Saving after visiting maps with stairs.
- Party members not following after leaving solo mode, and companions getting stuck behind each other.
- Player or companions walking two steps at once when combat starts or when switching to solo mode.
- Mobs acting twice when combat ended during their turns, and mob sprites drifting off the grid.
- The game freezing when an action fails.
