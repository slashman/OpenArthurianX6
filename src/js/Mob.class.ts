const circular = require('circular-functions');

import Bus from "./Bus";
import Random from './Random';
import Timer from './Timer';
import PlayerStateMachine from './PlayerStateMachine';
import Geo from './Geo';
import PartyStatus from './ui/PartyStatus';
import Constants from './Constants';
import Loot from './Loot';

/**
 * Represents a being living inside a world
 * Can be the player, an enemy, a party member, or a NPC.
 */

class Mob {
	sprite: any; // Access granted to circular
	defid: string = "";
	definition: any; // Access granted to circular
	npcDefid: string = "";
	npcDefinition: any; // Access granted to circular
	
	world: any; // World.ts
	x: number;
	y: number;
	z: number;
	private isTalking: boolean;
	private canStartDialog: boolean;
	private speed: any; // Stat.ts
	party: Mob[];
	private bodySlots: any; // Map<string, any> | undefined; // Item.ts (map)
	private flags: any; // Map<string, boolean>;
	private combatTurns: number;
	private scheduleCheckTurns: number
	private baseSightRange: any;
	private _c: any;
	private isAsleep: boolean = false;
	private isPanicked: boolean = false;
	private hasBeenAttacked: boolean = false;
	dead: boolean = false;
	intent: string | undefined;
	private scheduleNextActivity: any;
	private lastScheduledActivityId: string | undefined;
	private hoursToWakeUp: number = 0;
	alignment: "player" | "enemy" | "neutral" = "neutral";

	private damage: any; // Stat
	private defense: any; // Stat
	hp: any; // Stat
	hunger: any; // Stat
	private name: string | undefined;

	private executingAction: boolean = false;

	// Activation logic
	private isActive: boolean = false; // Is the mob acting on its own? See keepActing
	private deactivateNext: boolean = false;
	public followingThroughPassage: boolean = false; // Is it still to come out of the passage the player went through? See World.teleportParty
	private deactivatedDuringDialog: boolean = false;

	currentMobInventoryWindow: any; // MobInventory.class.js

	constructor (world: any, x: number, y: number, z: number){
		this.sprite = null;
		this.definition = null;
		this.world = world;
		this.x = x;
		this.y = y;
		this.z = z;
		this.isTalking = false;
		this.canStartDialog = false; // Only player "mob" can start dialog
		//TODO: FAR: Dialogs between NPCs
		this.speed = null;
		this.party = [];
		this.bodySlots = null;
		this.flags = {};
		(this.flags as any)._c = circular.setSafe();
		this.combatTurns = 0;
		this.scheduleCheckTurns = 0;
		this.baseSightRange = 13;
		this._c = circular.register('Mob');
	}

	/**	
	 * Mobs are prompted to act depending on
	 * the current game mode, controlled by the 
	 * mob scheduler
	 */
	private async act():Promise<void> {
		if (this.isPartyMember() && PlayerStateMachine.state === PlayerStateMachine.COMBAT){
			PlayerStateMachine.actionEnabled = true;
			OAX6.UI.setCombatTurn(this);
			return Promise.resolve();
		}
		if (!PlayerStateMachine.allowMobsActing()) {
			this.reportAction("Stand by");
			return Timer.delay(1000);
		}
		if (this.isAsleep) {
			return Timer.delay(1000);
		}
		return this.__executeAI().then(() => this.__checkTriggers());
	}
	private async __checkTriggers(): Promise<void> {
		const player = OAX6.UI.player;
		const promises: Promise<void>[] = [];
		if (this.npcDefinition && this.npcDefinition.triggers) {
			const playerDistanceTriggers = this.__getActiveTriggersByType('playerDistance');
			playerDistanceTriggers.forEach(t => {
				if (Geo.flatDist(player.x, player.y, this.x, this.y) < t.value) {
					promises.push(this.executeTriggerActions(t));
				}
			});
		}
		if (promises.length) {
			await Promise.all(promises);
		}
	}
	private __getActiveTriggersByType(triggerType: string): any[] {
		if (!this.npcDefinition || !this.npcDefinition.triggers) {
			return [];
		}
		return this.npcDefinition.triggers.filter((t: any) => t.type === triggerType && !this.flags['trigger_' + t.id]);
	}
	private async __executeAI(): Promise<void> {
		const player = OAX6.UI.player;
		// If mob is too far from player and hasn't been attacked, it mustn't act (except if it's following a schedule)
		if (!this.world.isInCombat(this) && this.intent !== 'followSchedule') {
			return Timer.delay(1000);	
		}
		let subIntent = this.intent; // While we have a general intent, it may change for this action
		if (this.isPartyMember()){
			//TODO: Fix issue with pathfinding empty routes to player
			if (this.x === player.x && this.y === player.y && this.z === player.z){
				//TODO: Move to an open space?
				subIntent = 'waitCommand';
			} else if (this.z != player.z || this.followingThroughPassage){
				if (PlayerStateMachine.state === PlayerStateMachine.WORLD) {
					return this.followToPlayerFloor();
				}
				subIntent = 'waitCommand';
			} else {
				subIntent = 'seekPlayer';
			}
		} else {
			// Surviving is the most important, so always look for enemies first
			// Note that neutral enemies will by default have no target
			const nearbyTarget = this.getNearbyTarget();
			if (this.isPanicked && nearbyTarget) {
				subIntent = 'flee';
			} else if (nearbyTarget) {
				subIntent = 'combat';
			} else if (subIntent === 'seekPlayer' && !this.canTrack(player)) {
				subIntent = 'waitCommand';
			}
		}
		if (subIntent === 'waitCommand') {
			this.reportAction("Stand by");
			if (PlayerStateMachine.state === PlayerStateMachine.COMBAT){
				return Promise.resolve();
			} else {
				return Timer.delay(1000);
			}
		} else if (subIntent === 'seekPlayer') {
			return this.bumpTowards(player);
		} else if (subIntent === 'followSchedule') {
			return this.followSchedule();
		} else if (subIntent === 'wander') {
			// TODO: Follow schedule
			var dx = Random.num(-1,1);
			var dy = Random.num(-1,1);
			if (dx === 0 && dy === 0){
				dx = 1;
			}
			return this.moveTo(dx, dy);
		} else if (subIntent === 'combat') {
			return this.onCombatTurn().then(() => this.combatAction());
		} else if (subIntent === 'flee') {
			// Find the way out of danger
			return this.fleeAction();
		} else {
			return Timer.delay(1000);
		}
	}
	private async fleeAction(): Promise<void> {
		if (this.dead){
			return Promise.resolve();
		}
		const nearbyEnemy = this.getNearbyTarget();
		if (!nearbyEnemy){
			if (Random.chance(50)){
				return this.moveRandomly();
			} else {
				// Do nothing
				this.reportAction("Stand by");
				return Timer.delay(1000);
			}
		} else {
			return this.bumpAwayFrom(nearbyEnemy);
		}
	}
	private async moveRandomly(): Promise<void> {
		var dx = Random.num(-1,1);
		var dy = Random.num(-1,1);
		if (dx === 0 && dy === 0){
			dx = 1;
		}
		return this.moveTo(dx, dy);
	}
	private async combatAction(): Promise<void> {
		if (this.dead){
			return Promise.resolve();
		}
		const nearbyTarget = this.getNearbyTarget();
		if (!nearbyTarget){
			if (Random.chance(50)){
				return this.moveRandomly();
			} else {
				// Do nothing
				this.reportAction("Stand by");
				return Timer.delay(1000);
			}
		} else {
			const weapon = this.getWeapon();
			if (weapon && 
				weapon.def.range && 
				Geo.flatDist(nearbyTarget.x, nearbyTarget.y, this.x, this.y) <= weapon.def.range &&
				this.world.isLineClear(this.x, this.y, nearbyTarget.x, nearbyTarget.y, this.z)
				) {
				const attacked = await this.attackToPosition(nearbyTarget.x, nearbyTarget.y);
				//TODO: Actually flow `attacked` upstream
				return;
			} else {
				return this.bumpTowards(nearbyTarget);
			}
		} 
	}
	private async bumpAwayFrom(targetMob: Mob): Promise<void> {
		const nextStep = this.world.findNearPath(this, targetMob, this.z, this.alignment, true);
		let dx = -nextStep.dx;
		let dy = -nextStep.dy;
		if (this.world.canMoveFrom(this.x, this.y, this.z, dx, dy)) {
			return this.bumpOnDirection(dx, dy);
		} else {
			return this.moveRandomly();
		}
	}
	private async followSchedule(): Promise<void> {
		this.scheduleCheckTurns--;
		if (this.scheduleCheckTurns > 0) {
			if (!this.scheduleNextActivity) {
				return this.moveRandomly();
			} else {
				return this.gotoNextActivity();
			}
		}
		this.scheduleCheckTurns = 3;
		const nextActivity = this.getDesiredLocationBySchedule();
		// console.log(OAX6.UI.player.world.getHourOfDay() + ', time to '+ nextActivity.id);
		const dist = Geo.flatDist(nextActivity.location.x, nextActivity.location.y, this.x % this.world.chunkSize, this.y % this.world.chunkSize);
		if (nextActivity.id !== this.lastScheduledActivityId) {
			delete this.lastScheduledActivityId;
		}
		this.scheduleNextActivity = nextActivity;
		if (dist > (nextActivity.actionRadius || 3)) {
			return this.gotoNextActivity();
		} else {
			// We are close enough
			return this.__arrivedAtActivity();
		}
	}
	private async __arrivedAtActivity(): Promise<void> {
		const activity = this.scheduleNextActivity;
		delete this.scheduleNextActivity;
		if (activity.action) {
			if (activity.action.once && activity.id === this.lastScheduledActivityId) {
				// If we already did it, then we move randomly
				return this.moveRandomly();		
			}
			this.lastScheduledActivityId = activity.id;
			if (activity.action.type === 'sleep') {
				this.gotoSleep(activity.action.hours)
				return Promise.resolve();
			}
		} else {
			return this.moveRandomly();
		}
	}
	private async gotoNextActivity(): Promise<void> {
		if (!this.scheduleNextActivity) {
			return this.moveRandomly();
		}
		if (this.scheduleNextActivity.location.x == this.x &&
			this.scheduleNextActivity.location.y == this.y) {
			return this.__arrivedAtActivity();
		}
		return this.walkTowardsActivity(this.scheduleNextActivity);
	}
	private getDesiredLocationBySchedule(): any {
		if (!this.npcDefinition || !this.npcDefinition.schedule) {
			return undefined;
		}
		this.npcDefinition.schedule.sort((a: any, b: any) => b.time - a.time); // TODO: Don't do this every time.
		const timeOfDay = OAX6.UI.player.world.getHourOfDay();
		// Get the prior scheduled unit based on timeOfDay, wrapping to the previous day if needed.
		let nextActivity;
		for (let i = 0; i < this.npcDefinition.schedule.length; i++) {
			const activity = this.npcDefinition.schedule[i];
			if (activity.time <= timeOfDay) {
				nextActivity = activity;
				break;
			}
		}
		if (!nextActivity) {
			nextActivity = this.npcDefinition.schedule[0];
		}
		const ret = Object.assign({}, nextActivity);
		ret._c = circular.setSafe();
		return ret;
	}
	private async walkTowardsActivity(activity: any): Promise<void> {
		const nextStep = this.world.findLongPath(activity.location, this, this.z, this.alignment);
		if (!nextStep) {
			return this.moveRandomly();
		}
		let dx = nextStep.dx;
		let dy = nextStep.dy;
		const door = this.world.getDoorAt(this.x + dx, this.y + dy, this.z);
		if (door && !door.open) {
			if (door.isLocked()) {
				return this.moveRandomly();
			}
			if (door.openDoor(this, false)) {
				return this.bumpOnDirection(dx, dy);
			} else {
				return this.moveRandomly();
			}
		} else {
			return this.bumpOnDirection(dx, dy);
		}
	}
	/*
	 * Comes out of the stairs or passage the player used, once nobody is standing on them
	 */
	private async followToPlayerFloor(): Promise<void> {
		const stairs = this.world.getPlayerArrival();
		const occupant = stairs && this.world.getMobAt(stairs.x, stairs.y, stairs.z);
		if (!occupant || !occupant.isPartyMember()) {
			this.catchUpWithPlayer();
		}
		return Timer.delay(100);
	}
	/*
	 * Comes out of the stairs or passage the player used, or else appears next to the player so it isn't left behind
	 *
	 * Returns false if there was no room for it
	 */
	private catchUpWithPlayer(): boolean {
		const stairs = this.world.getPlayerArrival();
		if (stairs && !this.world.getMobAt(stairs.x, stairs.y, stairs.z)) {
			this.teleportTo(stairs.x, stairs.y, stairs.z);
		} else if (!this.world.bringToPlayer(this)) {
			return false;
		}
		this.followingThroughPassage = false;
		return true;
	}
	private async bumpTowards(targetMob: Mob): Promise<void> {
		let { dx, dy } = this.world.findNearPath(this, targetMob, this.z, this.alignment, true);
		if (dx === 0 && dy === 0 && this.isPartyMember()) {
			// No way through, probably other companions are blocking it: get as close as possible
			// along the way there would be if nobody was in it, and wait if somebody is on the next step
			({ dx, dy } = this.world.findNearPath(this, targetMob, this.z, undefined, true));
			if (this.world.getMobAt(this.x + dx, this.y + dy, this.z)) {
				return Timer.delay(1000);
			}
		}
		return this.bumpOnDirection(dx, dy);
	}
	private async bumpOnDirection(dx: number, dy: number): Promise<void> {
		const mob = this.world.getMobAt(this.x + dx, this.y + dy, this.z);
		if (mob){
			if (mob.alignment !== this.alignment){
				return this.attackOnDirection(dx, dy);
			} else {
				return Timer.delay(1000);
			}
		} else {
			return this.moveTo(dx, dy);
		}
	}
	private async onCombatTurn(): Promise<void> {
		return Promise.resolve().then(() => {
			if (PlayerStateMachine.state !== PlayerStateMachine.COMBAT){
				return;
			}
			// combatTurnsOver triggers
			if (!this.npcDefinition) {
				return;
			}
			let promise = Promise.resolve();
			this.combatTurns++;
			const combatTurnsOverTriggers = this.__getActiveTriggersByType('combatTurnsOver');
			combatTurnsOverTriggers.forEach(t => {
				if (this.combatTurns >= t.value) {
					promise = promise.then(() => this.executeTriggerActions(t));
				}
			});
			return promise;
		});
	}
	private async executeTriggerActions(trigger: any) {
		for (let i = 0; i < trigger.actions.length; i++) {
			const a = trigger.actions[i];
			switch (a.type) {
				case 'console':		
					console.log(a.value);
					break;
				case 'cutscene':
					await OAX6.UI.showScene(a.value);
					break;
				case 'vanishNearbyMobs':
					await this.world.vanishNearbyMobs(this, this.alignment, 20);
					break;
				case 'teleportToWorld':
					// Fighting mobs would be left behind, use 'endCombat' before this if needed
					this.world.teleportParty(a.value);
					break;
				case 'endCombat':
					await PlayerStateMachine.endCombat();
					break;
				case 'talk':
					// TODO: Chain this to the promise
					Bus.emit('startDialog', {mob: this, dialog: this.npcDefinition.dialog, player: OAX6.UI.player});
					break;
				case 'showMessage':
					OAX6.UI.showMessage(a.value);
					break;
				case 'endGame':
					await OAX6.UI.showVictory(a.scene);
					break;
			}
			this.flags['trigger_' + trigger.id] = true;
		}
	}
	private canTrack (mob: Mob): boolean {
		if (mob.z != this.z) {
			return false;
		}
		if (mob === OAX6.UI.player && this.isPartyMember()) {
			return true;
		}
		// TODO: Use Memory (last known position)
		const dist = Geo.flatDist(mob.x, mob.y, this.x, this.y);
		if (dist > 20) {
			return false;
		}
		// Else trace a line and check no opaque tiles hit
		return this.world.isLineClear(mob.x, mob.y, this.x, this.y, this.z);
	}
	private isHostileMob(): boolean{
		return this.alignment === Constants.Alignments.ENEMY;
	}
	isPartyMember(): boolean{
		return this == OAX6.UI.player || OAX6.UI.player.party.indexOf(this) !== -1;
	}
	private getNearbyTarget(): Mob | false {
		if (this.alignment === Constants.Alignments.NEUTRAL) {
			// TODO: If was attacked, target the offender
			// TODO: Wild animals may attack randomly
			return false;
		}
		if (this.intent === 'waitCommand') {
			return false;
		}
		const targetAlignment = this.isHostileMob() ? Constants.Alignments.PLAYER : Constants.Alignments.ENEMY;
		const closerMob = this.world.getCloserMobTo(this.x, this.y, this.z, targetAlignment);
		if (closerMob && this.canTrack(closerMob)) {
			return closerMob;
		} else {
			return false;
		}
	}
	private deactivate(): void {
		// It stops after the current action. If it isn't active there's nothing to stop
		this.deactivateNext = this.isActive;
	}
	private activate(): void {
		this.deactivateNext = false;
		if (this.isActive) {
			return; // Or else it'd act twice at the same time
		}
		this.isActive = true;
		this.keepActing();
	}
	/*
	 * Acts over and over, until there's a reason to stop
	 */
	private keepActing(): void {
		if (this.stopIfNeeded()) {
			return;
		}
		this.executingAction = true;
		let failed = false;
		this.act().catch(error => {
			// Keep the mob going, or else it'd be stuck and combat would never start waiting for it
			console.error(`${this.getDescription()} failed to act`, error);
			failed = true;
		}).then(()=>{
			this.executingAction = false;
			if (PlayerStateMachine.state === PlayerStateMachine.COMBAT_SYNC){
				PlayerStateMachine.checkCombatReady();
			} 
			if (failed) {
				return Timer.delay(1000);
			}
			if (this.isHostileMob() || this.isPartyMember() || this.intent === 'seekPlayer' || this.scheduleNextActivity){
				// Reactivate immediately
				return Timer.next();
			} else {
				return Timer.delay(Random.num(500, 3000));
			}
			//return Timer.delay(Random.num(500, 3000));
		}).then(()=>{this.keepActing();});
	}
	/*
	 * Stops acting if there's a reason to, and does what each reason requires
	 *
	 * Returns true if the mob stopped
	 */
	private stopIfNeeded(): boolean {
		const isInDialogOrCombat = this.isTalking || PlayerStateMachine.state === PlayerStateMachine.COMBAT;
		const isCombatStarting = PlayerStateMachine.state === PlayerStateMachine.COMBAT_SYNC;
		const isControlledByPlayer = OAX6.UI.activeMob === this;
		if (!this.dead && !this.deactivateNext && !isInDialogOrCombat && !isCombatStarting && !isControlledByPlayer) {
			return false;
		}
		this.isActive = false;
		if (this.dead) {
			return true;
		}
		if (this.deactivateNext) {
			this.deactivateNext = false;
		} else if (isInDialogOrCombat) {
			//TODO: May be check state === DIALOG instead of this.isTalking?
			this.deactivatedDuringDialog = true;
		} else if (isCombatStarting) {
			PlayerStateMachine.checkCombatReady();
		}
		return true;
	}
	private lookAt(dx: number, dy: number): void {
		var dir = OAX6.UI.selectDir(dx, dy);
		this.sprite.animations.play('walk_'+dir, 0);
	}
	private async moveTo(dx: number, dy: number){
		if (!this.world.canMoveFrom(this.x, this.y, this.z, dx, dy)){
			this.reportAction("Move - Blocked");
			return Timer.delay(500);
		}
		var mob = this.world.getMobAt(this.x + dx, this.y + dy, this.z);
		let blockedByMob = false;
		const specialMovementRules = OAX6.UI.activeMob === this && PlayerStateMachine.state === PlayerStateMachine.WORLD;
		if (mob){
			blockedByMob = true;
			if (specialMovementRules) {
				if (mob.isPartyMember()) {
					// TODO: Autoswap positions
					blockedByMob = false; // Step on mob. Pray nothing bad happens.
				}
			}
		} 
		if (blockedByMob) {
			this.reportAction("Move - Blocked");
			return Timer.delay(specialMovementRules ? 50 : 500);
		}
		const object = this.world.getObjectAt(this.x + dx, this.y + dy, this.z);
		if (object && !object.hidden && object.type == 'Stairs') {
			// Autouse if possible

			return Promise.resolve().then(() => object.use(this, dx, dy))
		}
		if (object && !object.hidden && object.type == 'Teleporter') {
			// Only the player decides when to travel, the party comes along
			if (this === OAX6.UI.player) {
				return object.use(this, dx, dy);
			}
			this.reportAction("Move - Blocked");
			return Timer.delay(500);
		}
		if (this.sprite.x !== this.x * 16 || this.sprite.y !== this.y * 16) {
			// The step below hides it by walking to the exact tile, so make some noise
			console.error(`${this.getDescription()} started a step off the grid, is it acting twice?`);
		}
		// Position changes before the tween to "reserve" the spot
		this.x += dx;
		this.y += dy;
		if (this === OAX6.UI.activeMob){
			OAX6.UI.updateFOV();
		}
		var dir = OAX6.UI.selectDir(dx, dy);
		this.sprite.animations.play('walk_'+dir, OAX6.UI.WALK_FRAME_RATE);
		this.reportAction("Move");

		// Walk to the exact tile, so the sprite gets back on the grid no matter where it was
		return OAX6.UI.executeTween(this.sprite, {x: this.x * 16, y: this.y * 16}, OAX6.UI.WALK_DELAY);
	}
	
	/*
	 * Relocates the mob without a tween, for example when the world loads
	 */
	public relocate (x: number, y: number): void {
		this.x = x;
		this.y = y;
		this.sprite.x = this.x * 16;
		this.sprite.y = this.y * 16;
	}
	/*
	 * Moves the mob to any position and floor of the world, interrupting its current step.
	 */
	private teleportTo (x: number, y: number, z: number): void {
		OAX6.UI.finishTween(this.sprite);
		this.z = z;
		this.relocate(x, y);
		OAX6.UI.floorLayers[z].mobsLayer.add(this.sprite);
	}
	addItem(item: any): boolean {
		const backpack = this.getBackpack();
		if (!this.getItemAtSlot("rightHand")) {
			this.setItemAtSlot("rightHand", item);
		} else if (backpack && backpack.isContainer()) {
			backpack.addItem(item);
		} else if (!this.getItemAtSlot("leftHand")) {
			this.setItemAtSlot("leftHand", item);
		} else {
			return false;
		}
		item.refreshVisualContainer();
		if (this.currentMobInventoryWindow) {
			this.currentMobInventoryWindow.refresh();
		}
		return true;
	}
	private getOnDirection(dx: number, dy: number): void{
		var item = this.world.getItemAt(this.x + dx, this.y + dy, this.z);
		if (item) {
			const pickedQuantity = item.quantity;
			// addItem() (via setItemAtSlot) deletes item.x/y/z once the item is held, so the
			// chunk it came from must be captured before that, not looked up afterward.
			const itemChunk = item.container;
			const added = this.addItem(item);
			if (added) {
				itemChunk.removeItem(item);
				if (item.quantity === 1) {
					this.reportAction("Got a " + item.def.name);  
				} else {
					this.reportAction("Got " + pickedQuantity + " " + item.def.name);  
				}
			} else {
				this.reportAction("Get - Cannot carry!");
			}
		} else {
			this.reportAction("Get - Nothing there!");
		}
	}
	private useOnDirection(dx: number, dy: number) {
		return this.useInPosition(this.x + dx, this.y + dy, dx, dy);
	}
	private useInPosition(x: number, y: number, dx: number, dy: number) {
		if (!dx) {
			dx = x - this.x;
			dy = y - this.y;
		}
		var door = this.world.getDoorAt(x, y, this.z);
		var object = this.world.getObjectAt(x, y, this.z);
		var item = this.world.getItemAt(x, y, this.z);
		var mob = this.world.getMobAt(x, y, this.z);
		if (mob) {
			return this.useMobInPosition(x, y, mob);
		} else if (door) {
			if (door.isLocked()) {
				OAX6.UI.showMessage("Locked!");
			} else {
				if (door.openDoor(this, false)) {
					if (door.open) {
						OAX6.UI.showMessage("Use - Opened door");
					} else {
						OAX6.UI.showMessage("Use - Closed door");
					}
				}
			}
		} else if (object && !object.hidden) {
			return object.use(this, dx, dy);
		} else if (item) {
			return this.useItemInPosition(x, y, item);
		} else {
			this.reportAction("Use - Nothing there!");
		}
	}
	private useMobInPosition(x: number, y: number, mob: Mob) {
		const mobEffect = mob.definition.useEffect
		if (!mobEffect) {
			OAX6.UI.showMessage("Cannot be used");
			return;
		}
		switch (mobEffect.type) {
			case 'milk':
			this.tryMilk(mob);
			break;
		}
	}
	private tryMilk(cow: Mob): void {
		const bucket = this.findBucket();
		if (!bucket) {
			OAX6.UI.showMessage("You need an empty bucket to milk the cow.");
			return;
		}
		OAX6.UI.showMessage("You milk the cow.");
		bucket.switchItemDefinition('milkBucket');
	}
	private findBucket(): any {
		const emptyBucketDefId = 'emptyBucket';
		let bucket = this.findItemAroundById(emptyBucketDefId);
		if (!bucket) {
			bucket = this.getItemAtSlot("rightHand");
			if (!bucket || bucket.defid != emptyBucketDefId) {
				bucket = undefined;
			}
		}
		if (!bucket) {
			bucket = this.getItemAtSlot("leftHand");
			if (!bucket || bucket.defid != emptyBucketDefId) {
				bucket = undefined;
			}
		}
		return bucket;
	}
	private findItemAroundById(id: string): any {
		for (let xx = -1; xx <= 1; xx++) {
			for (let yy = -1; yy <= 1; yy++) {
				const item = this.world.getItemAt(this.x + xx, this.y + yy, this.z);
				if (!item) {
					continue;
				}
				if (item.defid == id) {
					return item;
				}
			}
		}
		return undefined;
	}
	private useItemOnDirection(dx: number, dy: number, item: any): void{
		return this.useItemInPosition(this.x + dx, this.y + dy, item);
	}
	private useItemInPosition(x: number, y: number, item: any): void {
		const itemEffect = item.def.effect
		if (!itemEffect) {
			OAX6.UI.showMessage("Cannot be used");
			return;
		}
		const mob = this.world.getMobAt(x, y, this.z);
		// TODO: If there is no mob there, and I used the item in the ground, the active mob should be the target of the action.
		const door = this.world.getDoorAt(x, y, this.z);
		let used = false;
		switch (itemEffect.type) {
			case 'unlockDoor':
				if (door) {
					if (door.isLocked()) {
						if (door.unlock(item)) {
							OAX6.UI.showMessage("Door Unlocked");
							door.openDoor(this, false);
							used = true;
						} else {
							OAX6.UI.showMessage("Wrong key!");
						}
					} else {
						OAX6.UI.showMessage("Door is not locked");
					}
				} else {
					this.reportAction("Use - Nothing there!");
				}
				break;
			case 'recoverHP':
				if (mob) {
					item.recoverHP(mob);
					used = true;
				} else {
					this.reportAction("Use - Noone there!");
				}
				break;
			case 'recoverMP':
				if (mob) {
					item.recoverMP(mob);
					used = true;
				} else {
					this.reportAction("Use - Noone there!");
				}
				break;
			case 'reduceHunger': 
				if (mob) {
					item.recoverHunger(mob);
					used = true;
				} else {
					this.reportAction("Use - Noone there!");
				}
			break;
			case 'playMusic': 
				OAX6.UI.showMessage("Playing " + item.def.name + ', press 1 - 9 to play, ESC to finish.');
				PlayerStateMachine.switchToMusicState(item);
				break;
			case 'toggleLit':
				item.toggleLit();
				OAX6.UI.showMessage('Use - You turn ' + (item.isLit ? 'on' : 'off') + ' the ' + item.def.name + '.');
				used = true;
				break;
			case 'endGame':
				OAX6.UI.showVictory(itemEffect.scene);
				break;
		}
		if (used) {
			if (item.def.spendable) {
				item.reduceItemQuantity();
			}
			if (itemEffect.transformTo) {
				item.switchItemDefinition(itemEffect.transformTo);
			}
			item.refreshVisualContainer();
		}
		
	}
	public async attackToPosition(x: number, y: number): Promise<boolean>{
		const weapon = this.getWeapon();
		const range = weapon ? (weapon.def.range || 1) : 1;
		const dist = Geo.flatDist(this.x, this.y, x, y);
		if (dist > range){
			this.reportAction("Attack - Out of range!");
			return Promise.resolve(false);
		}
		const isRangedAttack = dist > 1; 
		//TODO: Handle case of diagonals (cannot use simple flatDist, diff geometry)
		/*
		 * TODO: Define this based on the weapon.
		 * Some weapons should allow ranged attacks at close range, some others should prevent it
		 * some others will allow a weaker attack that doesn't use ammo, etc
		 * For now, we'll do a melee attack if too close
		 */
		if (isRangedAttack){
			const ammoInfo = this.getAmmunitionFor(weapon);
			if (!ammoInfo) {
				this.reportAction("Attack - No Ammo.");
				return Promise.resolve(false);
			}
			const ammo = ammoInfo.ammo;
			this.consumeAmmunition(ammoInfo);
			// Here we must check in advance if this attack will trigger the combat mode!
			// We cannot wait til the projectile animation is over!
			var mob = this.world.getMobAt(x, y, this.z);
			if (mob) {
				PlayerStateMachine.requestCombat(true);
			}
			return weapon.playProjectileAnimation(ammo, this.x, this.y, x, y).then(()=> {
				if (ammo.def.throwable) {
					this.world.addItem(ammo, x, y, this.z);
				}
				return this._attackPosition(x, y);
			});
		} else if (dist <= 1){
			// Simple melee attack? but use the weapon's melee mode instead of ranged
			// Or may be prevent attack from happening, depends on the weapon
			return this.attackOnDirection(Math.sign(x-this.x), Math.sign(y-this.y));
		} else {
			this.reportAction("Attack - Out of range!");
			return Promise.resolve(false);
		}
	}
	private getAmmunitionFor(weapon: any): any {
		const ammoType = weapon.def.usesProjectileType;
		if (ammoType) {
			const backItem = this.getBackpack();
			if (backItem) {
				if (backItem.inventory) {
					const ammo = backItem.inventory.getItemById(ammoType);
					if (ammo) {
						return {
							ammo,
							container: backItem
						};
					}
				} else if (backItem.defid == ammoType) {
					return {
						ammo: backItem,
						slotId: 'back'
					}
				}
			} else {
				const leftItem = this.getItemAtSlot('leftHand');
				if (leftItem && leftItem.defid == ammoType) {
					return {
						ammo: leftItem,
						slotId: 'leftHand'
					}
				}
			}
			return false;
		} else {
			// No ammo, throw the weapon!
			return {
				ammo: weapon,
				slotId: 'rightHand'
			}
		}
	}

	private consumeAmmunition (ammoInfo: any): void {
		const { slotId, container, ammo } = ammoInfo;
		if (slotId) {
			this.reduceItemQuantityAtSlot(slotId);
		} else if (container) {
			ammo.reduceItemQuantity();
		} else {
			throw new Error("Invalid consumeAmmunition operation."); // Shouldn't happen, ammo can only be on the backpack, or weapon for now
		}
	}

	private reduceItemQuantityAtSlot(slotId: string, variation: number = 1): void {
		variation = variation || 1;
		const item = this.getItemAtSlot(slotId);
		if (item.quantity) {
			if (item.quantity > variation) {
				item.quantity -= variation;
			} else if (item.quantity < variation) {
				throw new Error('Not enough quantity of item ' + item.name + ' to reduce by ' + variation);
			} else {
				this.removeItemAtSlot(slotId);
			}
		} else {
			this.removeItemAtSlot(slotId);
		}
	}

	public async attackOnDirection(dx: number, dy: number){
		return this._attackPosition(this.x + dx, this.y + dy);
	}
	private async _attackPosition(x: number, y: number){
		var mob = this.world.getMobAt(x, y, this.z);
		if (mob){
			// Attack!
			OAX6.UI.showIcon(2, mob.x, mob.y);
			return Timer.delay(500)
			.then(()=>{
				OAX6.UI.hideIcon();
				return this.attack(mob);
			});
		} else if (this.world.isSolid(x, y, this.z)) {
			// TODO: Attack the map
			this.reportAction("Attack - No one there!");
			return Timer.delay(500);
		} else {
			this.reportAction("Attack - No one there!");
			return Timer.delay(500);
		}
	}
	private async attack(mob: Mob){
		mob.hasBeenAttacked = true;
		//TODO: Should only happen if party member was attacked.
		PlayerStateMachine.requestCombat(true);
		if (mob.alignment === Constants.Alignments.NEUTRAL) {
			mob.isPanicked = true;
		}
		// Party members take friendly fire but stay in the party's side, or else combat would never end
		const turnsAgainst = mob.alignment === Constants.Alignments.NEUTRAL ||
			(mob.alignment === this.alignment && !mob.isPartyMember());
		if (turnsAgainst) {
			if (this.alignment == Constants.Alignments.ENEMY) {
				mob.alignment = 'player';
			} else {
				mob.alignment = 'enemy';
			}
		}
		if (mob.isAsleep) {
			mob.wakeUp();
		}
		const weapon = this.getWeapon();
		const armor = mob.getArmor();
		const combinedDamage = this.damage.current + (weapon ? weapon.damage.current : 0);
		const combinedDefense = mob.defense.current + (armor ? armor.defense.current : 0);
		let damage = combinedDamage - combinedDefense;
		if (damage < 0)
			damage = 0;
		// The outcome must be read before the next turn or the end of the combat replaces it
		if (damage === 0){
			this.reportOutcome(mob.getDescription()+" shrugs off the attack!");
			return Timer.delay(OUTCOME_DELAY);
		}
		const kills = damage >= mob.hp.current;
		if (!kills) {
			// When it kills, "dies" says it all, see _damage
			let proportion = damage / mob.hp.max;
			if (proportion > 1){
				proportion = 1;
			}
			proportion = Math.floor(proportion * 100 / 25);
			this.reportOutcome(mob.getDescription()+" is "+ATTACK_DESCRIPTIONS[proportion]+"wounded.");
		}
		mob._damage(damage);
		return Timer.delay(kills ? DEATH_DELAY : OUTCOME_DELAY);
	}
	// Make the mob disappear from the world (like death, but without a corpse or anything.)
	private vanish(): void {
		this.dead = true;
		this.sprite.destroy();
		this.world.removeMob(this);
	}
	private _damage(damage: number): void{
		this.hp.reduce(damage);
		if (this.hp.empty()){
			this.reportOutcome(this.getDescription()+" dies.");
			this.dead = true;
			this.sprite.destroy();
			this.world.removeMob(this);
			Loot.drop(this);
			if (this.isPartyMember()){
				this.checkForGameOver();
				if (this != OAX6.UI.player) {
					OAX6.UI.player.removeFromParty(this);
				}
			}
		}
	}
	private climb (dz: number): void{

	}
	private reportAction(action: string): void {
		if (PlayerStateMachine.state === PlayerStateMachine.COMBAT){
			OAX6.UI.showMessage(this.getBattleDescription()+": "+action);
		} else if (OAX6.UI.activeMob == this){ 
			if (PlayerStateMachine.state === PlayerStateMachine.TARGETTING){
				OAX6.UI.showMessage(action);
			}
		}
	}
	private reportOutcome(outcome: any): void {
		OAX6.UI.showMessage(outcome);
		PlayerStateMachine.showTargetingAgain();
	}
	/**
	 * @returns the appearance id of the figure in its inventory window, if it has one
	 */
	public getPaperdoll(): string | undefined {
		return (this.npcDefinition && this.npcDefinition.paperdoll) || this.definition.paperdoll;
	}
	public getBattleDescription(): string{
		let desc = null;
		if (this.name){
			desc = this.name;
		} else {
			desc = this.definition.name;
		}
		const weapon = this.getWeapon();
		if (weapon){
			desc += " armed with " + weapon.def.name;
		}
		return desc;
	}
	public getDescription(): string {
		if (this.name){
			return this.name;
		} else {
			return 'The '+ this.definition.name;
		}
	}
	private isMobOnParty(mob: Mob): boolean{
		return this.party.indexOf(mob) != -1;
	}
	private addMobToParty(mob: Mob): void {
		if (this.isMobOnParty(mob))
			return;
		this.party.push(mob);
		PartyStatus.addMob(mob);
	}
	private removeFromParty(mob: Mob): void{
		this.party.splice(this.party.indexOf(mob), 1);
		PartyStatus.removeMob(mob);
	}
	private checkForGameOver(): void {
		// The game is over when the player dies, even if some companions are still alive
		if (this === OAX6.UI.player) {
			OAX6.UI.showGameOver();
		}
	}
	private activateParty(): void {
		this.party.forEach(m => m.activate());	
	}
	private deactivateParty(): void {
		this.party.forEach(m => m.deactivate());	
	}
	private talkWithMob(mob: Mob): void {
		Bus.emit('startDialog', {mob: mob, dialog: mob.npcDefinition.dialog, player: OAX6.UI.player});
		const dx = Math.sign(mob.x - this.x);
		const dy = Math.sign(mob.y - this.y);
		this.lookAt(dx, dy);
		mob.lookAt(-dx, -dy);
	}
	private getContainerId(): string {
		return "mob" + this._c.uid;
	}
	private getItemAtSlot(slotId: string): any {
		return this.bodySlots[slotId];
	}
	private setItemAtSlot(slotId: string, item: any) {
		this.bodySlots[slotId] = item;
		if (item) {
			item.container = this;
			item.isOnFloor = false;
			item.currentSlotId = slotId;
			delete item.x;
			delete item.y;
			delete item.z;
		}
		// TODO: If there is an item already, put in backpack
	}
	private removeItemAtSlot(slotId: string): void {
		const currentItem = this.bodySlots[slotId];
		if (currentItem) {
			currentItem.currentSlotId = false;
			delete currentItem.currentMobInventoryWindow; // Or else closing the window wouldn't clear it
		}
		delete this.bodySlots[slotId];
	}
	/**
	 * @returns everything the mob has in its hands or is wearing, not including what's inside containers
	 */
	getEquippedItems(): any[] {
		return Object.keys(this.bodySlots)
			.filter(slotId => slotId !== '_c' && this.bodySlots[slotId])
			.map(slotId => this.bodySlots[slotId]);
	}
	/**
	 * Takes away everything the mob has in its hands or is wearing. Containers keep what they have inside
	 *
	 * @returns the removed items
	 */
	removeAllItems(): any[] {
		const items = this.getEquippedItems();
		items.forEach(item => this.removeItem(item));
		return items;
	}
	public getWeapon(): any {
		return this.getItemAtSlot('rightHand');
	}
	private setWeapon(item: any): void {
		this.setItemAtSlot('rightHand', item);
	}
	private removeWeapon(): void {
		this.removeItemAtSlot('rightHand');
	}
	private getArmor(): any {
		return this.getItemAtSlot('torso');
	}
	private setArmor(item: any): void {
		this.setItemAtSlot('torso', item);
	}
	private removeArmor(): void {
		this.removeItemAtSlot('torso');
	}
	private getBackpack(): any {
		return this.getItemAtSlot('back');
	}
	private setBackpack(item: any): void {
		this.setItemAtSlot('back', item);
	}
	private canReach(item: any): boolean {
		if (this.x != item.x || this.y != item.y || this.z != item.z) {
			const path = this.world.findNearPath(this, item, this.z, undefined, true);
			if (path.dx == 0 && path.dy == 0) {
				OAX6.UI.showMessage("Unreachable.");
				return false;
			}
		}
		return true;
	}
	private tryDrop(item: any, position: any): boolean {
		const worldItem = this.world.getItemAt(position.x, position.y, position.z);
		if (this.x != position.x || this.y != position.y || this.z != position.z) {
			const containerAtTarget = worldItem && worldItem.isContainer();
			const path = this.world.findNearPath(this, position, this.z, undefined, containerAtTarget);
			if (path.dx == 0 && path.dy == 0) {
				OAX6.UI.showMessage("Unreachable - Cannot Drop");
				return false;
			}
		}
		const mob = this.world.getMobAt(position.x, position.y, position.z);
		if (mob) {
			return mob.addItem(item);
		}
		if (worldItem) {
			if (worldItem.isContainer()) {
				worldItem.addItem(item);
				item.refreshVisualContainer();
				return true;
			} else {
				OAX6.UI.showMessage("Blocked");
				return false;
			}
		}
		this.world.addItem(item, position.x, position.y, this.z);
		return true;
	}
	removeItem(item: any): void {
		if (item.currentSlotId) {
			this.removeItemAtSlot(item.currentSlotId);
			if (this.currentMobInventoryWindow) {
				this.currentMobInventoryWindow.refresh();
			}
		}
	}
	private gotoSleep(numberOfHours: number): void {
		this.isAsleep = true;
		this.sprite.animations.play('sleep', 0);
		this.hoursToWakeUp = numberOfHours;
	}
	private wakeUp(): void {
		this.isAsleep = false;
	}
	/**
	 * Only changes how the mob looks, for the party while it rests
	 */
	public showAsleep(asleep: boolean): void {
		if (asleep) {
			this.sprite.animations.play('sleep', 0);
		} else {
			this.sprite.animations.play('walk_s');
			this.sprite.animations.stop(null, true);
		}
	}
	private hourlyWakeupCheck (): void {
		this.hoursToWakeUp--;
		if (this.hoursToWakeUp < 0) {
			this.wakeUp();
		}
	}
	private getSightRange(): number {
		const hourOfTheDay = OAX6.UI.player.world.getHourOfDay();
		let malus = 0;
		if (hourOfTheDay < 5 || hourOfTheDay > 19) {
			malus = 5;
		} else if (hourOfTheDay < 6 || hourOfTheDay > 18) {
			malus = 4;
		} else if (hourOfTheDay < 7 || hourOfTheDay > 17) {
			malus = 3;
		} 
		return this.baseSightRange - malus;
	}
}

const OUTCOME_DELAY = 1200; // Time to read what an attack did
const DEATH_DELAY = 1500;

const ATTACK_DESCRIPTIONS = [
	"barely ",
	"lightly ",
	"",
	"critically ",
	"critically "
];

circular.registerClass('Mob', Mob, {
	transients: {
		sprite: true,
		definition: true,
		npcDefinition: true,
		isActive: true, // Nobody is acting when a game is loaded
		currentMobInventoryWindow: true // UI, see MobInventory
	},
	reviver(mob: Mob, data: any) {
		mob.definition = OAX6.MobFactory.getDefinition(mob.defid);
		if (mob.npcDefid) {
			mob.npcDefinition = OAX6.NPCFactory.getDefinition(mob.npcDefid);
		}
		mob.sprite = OAX6.MobFactory.getSpriteForMob(data.phaserGame, mob);
	}
});

export default Mob;