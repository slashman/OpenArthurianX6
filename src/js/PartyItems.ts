type Item = any; // Item.class.js
type World = any; // World.class.js

type Member = {
	x: number;
	y: number;
	z: number;
	dead: boolean;
	world: World;
	party: Member[];
	bodySlots: { [slotId: string]: Item };
	currentMobInventoryWindow?: any; // MobInventory.class.js
	addItem(item: Item): boolean;
	removeItemAtSlot(slotId: string): void;
};

type CarriedItem = {
	item: Item;
	owner: Member;
	slotId?: string; // Only for equipped items
};

type Position = {
	x: number;
	y: number;
};

function getMembers(player: Member): Member[] {
	return [player].concat(player.party.filter(m => !m.dead));
}

function getContents(item: Item): Item[] {
	return item.isContainer() ? item.inventory.items.filter((i: Item) => i) : [];
}

/**
 * Lists the carried items of a type, the ones inside containers first so equipped items are taken last.
 * Containers with something inside are not included, or else their contents would be lost with them.
 */
function findItems(player: Member, itemId: string): CarriedItem[] {
	const contained: CarriedItem[] = [];
	const equipped: CarriedItem[] = [];
	const lookInside = (container: Item, owner: Member) => {
		getContents(container).forEach(item => {
			contained.push({ item, owner });
			lookInside(item, owner);
		});
	};
	getMembers(player).forEach(owner => {
		Object.keys(owner.bodySlots).filter(slotId => slotId !== '_c').forEach(slotId => {
			const item = owner.bodySlots[slotId];
			if (item) {
				equipped.push({ item, owner, slotId });
				lookInside(item, owner);
			}
		});
	});
	return contained.concat(equipped).filter(({ item }) => item.defid === itemId && getContents(item).length === 0);
}

/**
 * Operations over everything carried by the player and its party: in their hands, worn, or inside containers
 */
export default {
	count: function(player: Member, itemId: string): number {
		return findItems(player, itemId).reduce((total, { item }) => total + (item.quantity || 1), 0);
	},
	/**
	 * @returns false if the party doesn't have enough, in which case nothing is taken
	 */
	take: function(player: Member, itemId: string, quantity: number = 1): boolean {
		if (this.count(player, itemId) < quantity) {
			return false;
		}
		let pending = quantity;
		findItems(player, itemId).forEach(({ item, owner, slotId }) => {
			if (pending === 0) {
				return;
			}
			const available = item.quantity || 1;
			const taken = Math.min(available, pending);
			pending -= taken;
			const container = item.container;
			if (taken < available) {
				item.quantity -= taken;
			} else {
				if (slotId) {
					owner.removeItemAtSlot(slotId);
				} else {
					container.removeItem(item);
				}
				item.sprite.visible = false;
			}
			if (!slotId && container.currentContainerWindow) {
				container.currentContainerWindow.refresh();
			}
			if (owner.currentMobInventoryWindow) {
				owner.currentMobInventoryWindow.refresh();
			}
		});
		return true;
	},
	/**
	 * Gives an item to the player, to a companion if the player can't carry it, or leaves it on the ground
	 *
	 * @returns the mob who got it, undefined if it was left on the ground
	 */
	give: function(player: Member, item: Item): Member | undefined {
		const owner = getMembers(player).find(m => m.addItem(item));
		if (!owner) {
			const { x, y, z, world } = player;
			const CANDIDATES = 20;
			const spots: Position[] = world._getFreePositionsAround(x, y, z, new Array(CANDIDATES).fill(player))
				.filter((p: Position) => p.x !== x || p.y !== y);
			// Only one item can be picked up from each position, don't hide it under another one
			const position = spots.find(p => !world.getItemAt(p.x, p.y, z)) || spots[0] || player;
			world.addItem(item, position.x, position.y, z);
		}
		return owner;
	}
}
