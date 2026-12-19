# Roadmap

What OpenArthurianX6 still needs to support a complete game, as of December 2026. This list comes from a read through the code, not from a full playthrough.

The engine can already carry a short, story-driven adventure: exploration, dialogs, party, NPC schedules, inventory, turn-based combat, saving, and dungeons connected by teleporters all work. Most of what's missing is what sustains a longer RPG.

## Essential for a small complete game

- [ ] **Items in dialogs:** let NPCs give items, take items, and check what the player carries. Dialogs can currently only set flags, change party membership, end the conversation or turn the NPC hostile. Needed for fetch quests, rewards and shops.
- [ ] **Loot:** dead mobs should drop what they carry. They currently leave only their corpse item.
- [ ] **Healing and rest:** add camping or sleeping for the party. Potions are the only healing so far.
- [ ] **Game over and endings:** offer to reload or return to the title when the party dies, instead of only showing "GAME OVER!". Add a victory ending.
- [x] **Companions on stairs:** the party follows the player between floors.

## Needed for a longer RPG

- [ ] **Monster spawners:** mobs are placed by hand in the maps and never come back once killed.
- [ ] **Progression:** experience and levels.
- [ ] **Combat depth:** hit chance, damage variation, critical hits and status effects. Attacks currently always hit, and damage is attack minus defense.
- [ ] **Economy:** gold and shops.
- [ ] **Magic:** spells. Mana and mana potions exist, but nothing uses mana.
- [ ] **More triggers:** map areas, item use and deaths. Triggers currently belong to NPCs and only react to player distance or combat turns.

## Polish

- [ ] **Sound:** background music and sound effects. Only playable instruments make sound.
- [ ] **Hunger:** apply it to the player too, and give it consequences. It currently rises only for companions and has no effect.
- [ ] **Saves:** more than one slot.
- [ ] **Tests:** there are no automated tests in the repo.

## Suggested order

1. Items in dialogs
2. Loot
3. Healing and rest
4. Game over and endings
5. Monster spawners, together with progression, so that fighting respawning monsters is rewarding

The first four should be enough for a one-hour game with hand-placed monsters.

Let a small quest drive the work, such as "Iolo asks you to recover something from Covetous", and build only what it needs. The cave is already connected to Yew Road and has no monsters or items yet.
