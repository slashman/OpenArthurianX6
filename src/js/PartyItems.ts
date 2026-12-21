import type { Point } from './Geo';
import type Mob from './Mob.class';

type Item = any; // Item.class.js

function getMembers(player: Mob): Mob[] {
	return [player].concat(player.party.filter(m => !m.dead));
}

function getContents(item: Item): Item[] {
	return item.isContainer() ? item.inventory.items.filter((i: Item) => i) : [];
}

/**
 * What's inside a container, and inside the containers within it
 */
function getAllContents(item: Item): Item[] {
	return getContents(item).flatMap(content => [content].concat(getAllContents(content)));
}

/**
 * Lists the carried items of a type, the ones inside containers first so equipped items are taken last.
 * Containers with something inside are not included, or else their contents would be lost with them.
 */
function findItems(player: Mob, itemId: string): Item[] {
	const equipped: Item[] = getMembers(player).flatMap(member => member.getEquippedItems());
	const contained = equipped.flatMap(getAllContents);
	return contained.concat(equipped).filter(item => item.defid === itemId && getContents(item).length === 0);
}

/**
 * Operations over everything carried by the player and its party: in their hands, worn, or inside containers
 */
export default {
	count: function(player: Mob, itemId: string): number {
		return findItems(player, itemId).reduce((total, item) => total + (item.quantity || 1), 0);
	},
	/**
	 * @returns false if the party doesn't have enough, in which case nothing is taken
	 */
	take: function(player: Mob, itemId: string, quantity: number = 1): boolean {
		if (this.count(player, itemId) < quantity) {
			return false;
		}
		let pending = quantity;
		findItems(player, itemId).forEach(item => {
			if (pending === 0) {
				return;
			}
			const available = item.quantity || 1;
			const taken = Math.min(available, pending);
			pending -= taken;
			if (taken < available) {
				item.quantity -= taken;
			} else {
				item.container.removeItem(item); // Either a mob or an inventory
				item.sprite.visible = false;
			}
			item.refreshVisualContainer();
		});
		return true;
	},
	/**
	 * Gives an item to the player, to a companion if the player can't carry it, or leaves it on the ground
	 *
	 * @returns the mob who got it, undefined if it was left on the ground
	 */
	give: function(player: Mob, item: Item): Mob | undefined {
		const owner = getMembers(player).find(m => m.addItem(item));
		if (!owner) {
			const { x, y, z, world } = player;
			const CANDIDATES = 20;
			const spots: Point[] = world._getFreePositionsAround(x, y, z, new Array(CANDIDATES).fill(player))
				.filter((p: Point) => p.x !== x || p.y !== y);
			// Only one item can be picked up from each position, don't hide it under another one
			const position = spots.find(p => !world.getItemAt(p.x, p.y, z)) || spots[0] || player;
			world.addItem(item, position.x, position.y, z);
		}
		return owner;
	},
	/**
	 * @returns true if this party member, not the whole party, carries an item that matches
	 */
	memberCarries: function(member: Mob, matches: (item: Item) => boolean): boolean {
		const equipped: Item[] = member.getEquippedItems();
		return equipped.concat(equipped.flatMap(getAllContents)).some(matches);
	}
}
