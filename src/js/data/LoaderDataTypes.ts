//TODO: Use these types in Loader.js once it's migrated to TS

type AppearanceItem = {
	id: string;
	i: number;
	solid?: boolean;
}

type AppearanceMob = {
	id: string;
	u: number[];
	d: number[];
	l: number[];
	r: number[];
	asleep?: number;
}

export type AppearanceRecord = {
	tileset: string;
	items?: AppearanceItem[];
	mobs?: AppearanceMob[];
}

export type LootRecord = {
	itemId: string;
	quantity?: number | [number, number]; // Fixed, or between a minimum and a maximum
	chance?: number; // Percentage
}

export type MobTypeRecord = {
	id: string;
	appearance: string;
	name: string;
	description?: string;
	hp: number;
	damage: number;
	defense: number;
	speed: number;
	corpse: string;
	weapon?: string;
	portrait?: string;
	paperdoll?: string; // Appearance id of the figure in the inventory window
	alignment?: string;
	intent?: string;
	useEffect?: {
		type: string;
	};
	items?: {
		itemId: string;
		quantity: number;
	}[];
	loot?: LootRecord[];
}

export type ItemRecord = {
	id: string;
	appearance?: string;
	name: string;
	description?: string;
	damage?: number;
	defense?: number;
	throwable?: boolean;
	range?: number;
	flyType?: string;
	flyAppearance?: string;
	usesProjectileType?: string;
	stackLimit?: number;
	capacity?: number;
	closedAppearance?: string;
	openAppearance?: string;
	fixed?: boolean;
	linked?: {
		x: number;
		y: number;
	};
	isBook?: boolean;
	isBed?: boolean; // Resting while carrying it heals more, see rules/Rest.ts
	title?: string;
	contents?: string;
	effect?: {
		type: string;
		audioAssetKey?: string;
		offset?: number;
		timingType?: string;
		fragments?: number[];
		fragmentLength?: number;
		keys?: number;
		transformTo?: string;
		hungerRecovery?: number;
		hpRecovery?: number;
		scene?: string; // For endGame
	};
	spendable?: boolean;
	useOnSelf?: boolean;
	type?: string;
	appearances?: {
		lit: string;
		off: string;
	};
	lightRadius?: number;
	solid?: boolean;
	containerType?: string;
}

export type DialogCondition = {
	flag?: string;
	value?: any;
	joined?: boolean;
	item?: string;
	quantity?: number;
	carried?: boolean;
}

export type DialogRecord = {
	key: string;
	dialog?: string | string[] | any;
	variants?: {
		condition: DialogCondition;
		dialog: string | string[] | any;
	}[];
	synonym?: string;
}

export type ActionRecord = {
	type: string;
	text?: string;
	value?: any;
	flagName?: string;
	name?: string;
	itemId?: string;
	quantity?: number;
	scene?: string; // For endGame, shown before going back to the title screen
}

export type TriggerRecord = {
	id: string;
	type: string;
	value: number;
	actions: ActionRecord[];
}

export type ScheduleRecord = {
	id: string;
	time: number;
	location: {
		x: number;
		y: number;
	};
	action?: {
		type: string;
		hours?: number;
		once?: boolean;
	};
}

export type NPCRecord = {
	id: string;
	name: string;
	description?: string;
	type: string;
	alignment?: string;
	armor?: string;
	weapon?: string;
	backpack?: string;
	paperdoll?: string; // Appearance id of the figure in the inventory window, instead of its type's
	items?: {
		itemId: string;
		quantity: number;
	}[];
	intent?: string;
	triggers?: TriggerRecord[];
	schedule?: ScheduleRecord[];
	dialog?: DialogRecord[];
}

export type ObjectTypeRecord = {
	id: string;
	closedAppearance?: string;
	openAppearance?: string;
	background?: string;
	appearance?: string;
}
