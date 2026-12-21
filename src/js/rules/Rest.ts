import Constants from '../Constants';
import Geo from '../Geo';
import PartyItems from '../PartyItems';
import Timer from '../Timer';
import type Mob from '../Mob.class';

type Item = any; // Item.class.js

/**
 * The "rest" section of the scenario's config
 */
type RestConfig = {
	hpPercentPerHour: number; // Of each party member's max HP
	hpPercentPerHourWithBed: number; // For party members carrying an item with isBed
	hungerAffectsHealing: boolean; // Healing goes down as hunger goes up, none when starving
	morningHour: number; // When resting until morning ends
	ambushDistance: number; // Enemies this close may come at the party while it rests
}

const DEFAULTS: RestConfig = {
	hpPercentPerHour: 5,
	hpPercentPerHourWithBed: 10,
	hungerAffectsHealing: false,
	morningHour: 6,
	ambushDistance: 30
};

const PARTY_TOGETHER_DISTANCE = 6; // Companions farther than this from the player can't rest with the party
const AMBUSH_STEPS_PER_HOUR = 5;
const RESTING_UNTIL_MORNING_FROM = 17; // Hour of the day
const RESTING_UNTIL_MORNING_UNTIL = 2;
const FADE_TIME = 1000;
const DARKNESS = 0.6; // The party can still be seen sleeping
const AMBUSH_MESSAGE_TIME = 2000; // To read it before combat messages replace it
const HOUR_DELAY = 300; // Lets the player see the hours go by

function getConfig(): RestConfig {
	return Object.assign({}, DEFAULTS, OAX6.runner.scenarioInfo.config.rest);
}

function getMembers(player: Mob): Mob[] {
	return [player].concat(player.party.filter(m => !m.dead));
}

function getEnemies(player: Mob): Mob[] {
	return player.world.getMobsOfAlignment(Constants.Alignments.ENEMY).filter((m: Mob) => !m.dead);
}

function heal(member: Mob, config: RestConfig): void {
	const hasBed = PartyItems.memberCarries(member, (item: Item) => !!item.def.isBed);
	const percent = hasBed ? config.hpPercentPerHourWithBed : config.hpPercentPerHour;
	let amount = member.hp.max * percent / 100;
	if (config.hungerAffectsHealing) {
		amount *= 1 - member.hunger.current / member.hunger.max;
	}
	member.hp.increase(Math.round(amount));
}

function canStep(mob: Mob, dx: number, dy: number): boolean {
	const { world, x, y, z } = mob;
	if ((dx === 0 && dy === 0) || !world.canMoveFrom(x, y, z, dx, dy) || world.getMobAt(x + dx, y + dy, z)) {
		return false;
	}
	// Stepping on these would take the mob somewhere else
	const object = world.getObjectAt(x + dx, y + dy, z);
	return !object || (object.type != 'Stairs' && object.type != 'Teleporter');
}

/**
 * Moves an enemy towards the sleeping party, without walking animations since hours go by in moments.
 * It stops as soon as it gets close enough to start a combat.
 */
function approach(mob: Mob, player: Mob): void {
	const { world } = mob;
	for (let i = 0; i < AMBUSH_STEPS_PER_HOUR && !world.isNearParty(mob); i++) {
		let { dx, dy } = world.findNearPath(mob, player, mob.z, mob.alignment, true);
		if (!canStep(mob, dx, dy)) {
			// Too far for the path finder: head straight to the party, or along one axis if that's blocked
			const sx = Math.sign(player.x - mob.x);
			const sy = Math.sign(player.y - mob.y);
			const options = [{ dx: sx, dy: sy }, { dx: sx, dy: 0 }, { dx: 0, dy: sy }];
			const option = options.find(o => canStep(mob, o.dx, o.dy));
			if (!option) {
				return;
			}
			({ dx, dy } = option);
		}
		mob.relocate(mob.x + dx, mob.y + dy);
	}
}

/**
 * @returns the first enemy that gets close enough to the party to wake it up, if any
 */
function moveAmbushers(player: Mob, config: RestConfig): Mob | undefined {
	const ambushers = getEnemies(player).filter(m =>
		m.z === player.z &&
		m.intent !== 'waitCommand' && // These keep their post
		Geo.flatDist(m.x, m.y, player.x, player.y) <= config.ambushDistance
	);
	ambushers.forEach(m => approach(m, player));
	return ambushers.find(m => player.world.isNearParty(m));
}

/**
 * Camping: the party sleeps for some hours and heals, unless enemies come and wake it up
 */
export default {
	/**
	 * @returns the reason why the party can't rest now, or undefined if it can
	 */
	getReasonNotToRest(player: Mob): string | undefined {
		if (getEnemies(player).some(m => player.world.isNearParty(m))) {
			return "Cannot rest with enemies nearby.";
		}
		const scattered = player.party.some(m => !m.dead &&
			(m.z !== player.z || Geo.flatDist(m.x, m.y, player.x, player.y) > PARTY_TOGETHER_DISTANCE));
		if (scattered) {
			return "The party must be together to rest.";
		}
		return undefined;
	},

	canRestUntilMorning(player: Mob): boolean {
		const hour = player.world.getHourOfDay();
		return hour >= RESTING_UNTIL_MORNING_FROM || hour < RESTING_UNTIL_MORNING_UNTIL;
	},

	getHoursUntilMorning(player: Mob): number {
		return (getConfig().morningHour - player.world.getHourOfDay() + 24) % 24;
	},

	async rest(player: Mob, hours: number): Promise<void> {
		// Not imported: PlayerStateMachine requires this module, it would get it before it's ready
		const { PlayerStateMachine } = OAX6;
		const config = getConfig();
		const members = getMembers(player);
		PlayerStateMachine.switchState(PlayerStateMachine.NOTHING); // Stops the clock and the mobs
		PlayerStateMachine.actionEnabled = false;
		OAX6.UI.showMessage("The party rests...");
		await OAX6.UI.fadeToDark(DARKNESS, FADE_TIME);
		members.forEach(m => m.showAsleep(true));
		let hoursRested = 0;
		let ambusher: Mob | undefined;
		while (hoursRested < hours && !ambusher) {
			await Timer.delay(HOUR_DELAY);
			player.world.passHour();
			members.filter(m => !m.dead).forEach(m => heal(m, config));
			hoursRested++;
			ambusher = moveAmbushers(player, config);
		}
		members.forEach(m => m.showAsleep(false));
		const duration = hoursRested + (hoursRested === 1 ? " hour" : " hours");
		if (ambusher) {
			// Still out of WORLD state, so nothing acts while the message is read
			OAX6.UI.showMessage(ambusher.getDescription() + " wakes the party up after " + duration + "!");
			await OAX6.UI.fadeToDark(0, FADE_TIME);
			await Timer.delay(AMBUSH_MESSAGE_TIME);
			PlayerStateMachine.resetState();
			PlayerStateMachine.startCombat(true);
		} else {
			await OAX6.UI.fadeToDark(0, FADE_TIME);
			PlayerStateMachine.resetState();
			OAX6.UI.showMessage("The party rests for " + duration + ".");
		}
	}
};
