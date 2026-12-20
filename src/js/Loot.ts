import ItemFactory from './ItemFactory';
import Random from './Random';
import type { Point } from './Geo';
import type Mob from './Mob.class';
import type { LootRecord } from './data/LoaderDataTypes';

type Item = any; // Item.class.js

function rollExtras(loot: LootRecord[] = []): Item[] {
	return loot
		.filter(({ chance = 100 }) => Math.random() * 100 < chance)
		.map(({ itemId, quantity = 1 }) => ItemFactory.createItem({
			itemId,
			quantity: Array.isArray(quantity) ? Random.num(quantity[0], quantity[1]) : quantity
		}));
}

function scatter(items: Item[], { x, y, z, world }: Mob): void {
	const CANDIDATES = 20;
	const spots: Point[] = world._getFreePositionsAround(x, y, z, new Array(CANDIDATES).fill(undefined));
	items.forEach(item => {
		// Only one item can be picked up from each position, don't hide it under another one
		const position = spots.find(p => !world.getItemAt(p.x, p.y, z)) || { x, y };
		world.addItem(item, position.x, position.y, z);
	});
}

export default {
	/**
	 * Leaves the body of a mob in the world, with its loot inside. If the body can't hold items, they land around it.
	 *
	 * Party members always leave their equipment, the rest only if the scenario has monstersDropEquipment
	 */
	drop: function(mob: Mob): void {
		const dropsEquipment = mob.isPartyMember() || OAX6.runner.scenarioInfo.config.monstersDropEquipment;
		const items = (dropsEquipment ? mob.removeAllItems() : []).concat(rollExtras(mob.definition.loot));
		const corpseId = mob.definition.corpse;
		const corpse: Item = corpseId && ItemFactory.createItem({ itemId: corpseId });
		if (corpse) {
			mob.world.addItem(corpse, mob.x, mob.y, mob.z);
		}
		if (corpse && corpse.isContainer()) {
			items.forEach(item => corpse.addItem(item));
		} else {
			scatter(items, mob);
		}
	}
}
