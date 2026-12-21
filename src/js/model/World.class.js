const circular = require('circular-functions');
const PF = require('pathfinding');

const ChunkLoader = require('../ChunkLoader');
const Constants = require('../Constants');
const Geo = require('../Geo').default;
const SkyBox = require('../SkyBox');
const Timer = require('../Timer');
const Line = require('../Line');

function World () {
    this._c = circular.register('World');
	this.currentMinuteOfDay = 0;
	this.mobs = [];
	this.chunksMap = {};
	this.chunks = []; //TODO: Add some logic to deactivate chunks and take them into disk
}

circular.registerClass('World', World, {
	transients: {
		chunksMap: true,
	},
	reviver: function(world) {
		world.chunks.forEach(c => {
			world.chunksMap[c.mapId] = c;
		});
	}
});

const COMBAT_DISTANCE = 10;

World.prototype = {
	setConfig: function(config) {
		this.chunkSize = config.chunkSize;
		this.width = config.chunkSize * config.chunksWidth;
		this.height = config.chunkSize * config.chunksHeight;
	},
	timeOfDayPass: function(){
		if (OAX6.PlayerStateMachine.state !== OAX6.PlayerStateMachine.WORLD){
			Timer.delay(100).then(() => this.timeOfDayPass());
			return;
		}
		this.currentMinuteOfDay += 5; // This should add up to 60 or else hourly notifications are not sent
		if (this.currentMinuteOfDay >= 60 * 24) {
		  this.currentMinuteOfDay = 0;
		}
		const currentMinuteOfHour = ((this.currentMinuteOfDay % 60) / 60) * 100;
		if (currentMinuteOfHour === 100) {
		  currentMinuteOfHour = 0;
		}
		if (currentMinuteOfHour == 0) {
			this.hourlyNotification();
			this.setFogColor();
		}
		SkyBox.render();
		Timer.delay(1000).then(()=>this.timeOfDayPass());
	},

	initMinuteOfDay(minuteOfDay) {
		this.currentMinuteOfDay = minuteOfDay;
		this.timeOfDayPass();
		this.setFogColor();
	},

	/**
	 * Moves the clock an hour forward at once, with everything that happens every hour
	 */
	passHour () {
		this.currentMinuteOfDay = (this.currentMinuteOfDay + 60) % (60 * 24);
		this.hourly();
		this.setFogColor();
		SkyBox.render();
	},

	hourlyNotification () {
		OAX6.UI.player.world.hourly();
	},

	getHourOfDay () {
		return Math.floor(this.currentMinuteOfDay / 60);
	},

	setFogColor () {
		const hourOfTheDay = this.getHourOfDay();
		if (hourOfTheDay < 5 || hourOfTheDay > 19) {
			OAX6.UI.setFogColor(0.4, 0x00008b);
		} else if (hourOfTheDay < 6 || hourOfTheDay > 18) {
			OAX6.UI.setFogColor(0.2, 0x0000b9);
		} else if (hourOfTheDay < 7) {
			// Dawn
			OAX6.UI.setFogColor(0.1, 0x0000b9);
		} else if (hourOfTheDay > 17) {
			// Sunset
			OAX6.UI.setFogColor(0.1, 0x0000b9);
		} else {
			OAX6.UI.setFogColor(0, 0);
		}
	},

	getMobAt: function(x, y, z){
		// TODO: Replace for this.mobs.find
		for (var i=0,mob;mob=this.mobs[i];i++) {
			if (mob.x == x && mob.y == y && mob.z == z) {
				return this.mobs[i];
			}
		}
		return false;
	},
	addMob: function(mob){
		this.mobs.push(mob);
	},
	removeMob: function(mob){
		this.mobs.splice(this.mobs.indexOf(mob), 1);
	},
	/**
	 * When in combat mode, determines the next mob to act, and calls its `act` function
	 */
	 actNext: function(){
		if (this.destroyed) {
			// This world is no longer active, so stop processing the queue
			return;
		}
		if (OAX6.PlayerStateMachine.isGameOver()) { return; }
		if (OAX6.PlayerStateMachine.state !== OAX6.PlayerStateMachine.COMBAT) {
			// There was a state transition and the world is no longer
			// in charge of handling the mob actions
			return;
		}

		const nextActor = this.mobs[this.currentTurnCounter++];
		if (this.currentTurnCounter >= this.mobs.length) {
			this.currentTurnCounter = 0;
		}

		if (!nextActor || nextActor.dead || !this.isInCombat(nextActor)){
			return this.actNext();
		}
		OAX6.UI.showMessage(nextActor.getBattleDescription()+":");
		if (nextActor.isPartyMember()){
			OAX6.UI.locateMarker(nextActor);
			nextActor.act();
			// Player will take its time, then call actNext himself
			// via the PlayerStateMachine
		} else {
			Timer.delay(250)
			.then(()=>{
				OAX6.UI.hideMarker();
			});
			Promise.resolve()
			.then(()=>{
				// Follow the fight to other floors, with a pause so it's clear where the action happens
				const viewChanged = nextActor.getNearbyTarget() && OAX6.UI.showFight(nextActor);
				return viewChanged ? Timer.delay(250) : undefined;
			})
			.then(()=>nextActor.act())
			// A failure only costs the mob its turn, the combat must go on
			.catch(error => console.error(`${nextActor.getDescription()} failed to act`, error))
			.then(()=>{
				if (OAX6.UI.activeMob !== nextActor){
					OAX6.UI.hideMarker();
					this.actNext();
				}
			});
		} 
	},
	isMobActive: function(){
		return this.mobs.find(m=>m.executingAction === true);
	},
	getMobsOfAlignment: function(alignment){
		return this.mobs.filter(m=>m.alignment === alignment);
	},
	getCloserMobTo: function(x, y, z, alignment){
		const mobs = this.mobs.filter(m => m.alignment === alignment && m.z == z);
		if (mobs.length > 0){
			const sorted = mobs.sort((a,b)=>Geo.flatDist(x,y,a.x,a.y)-Geo.flatDist(x,y,b.x,b.y));
			return sorted[0];
		}
		return false;
	},
	/**
	 * Finds a "long" path to a far location, this is used by NPC schedules AI to walk to their destinations,
	 * It ignores unlocked doors as blocking spaces, because the NPC can and will open them.
	 * 
	 * @param {*} to 
	 * @param {*} from 
	 * @param {*} z 
	 * @param {*} includeMobsOfAlignment 
	 */
	findLongPath: function(chunkTo, from, z, includeMobsOfAlignment){
		const chunkFrom = {
			x: from.x % this.chunkSize,
			y: from.y % this.chunkSize
		}

		const chunkX = Math.floor(from.x / this.chunkSize);
		const chunkY = Math.floor(from.y / this.chunkSize);

		const blockedPositions = this._getPositionsBlockedByMobs(chunkX, chunkY, includeMobsOfAlignment);
		blockedPositions.splice(blockedPositions.findIndex(p => p.x == chunkFrom.x && p.y == chunkFrom.y), 1);

		const currentChunk = this._getChunk(chunkX, chunkY);
		return currentChunk.findLongPath(chunkTo, chunkFrom, z, blockedPositions)
	},

	_getMobsInChunk(chunkX, chunkY) {
		return this.mobs.filter(m => m.x > chunkX * this.chunkSize && 
			m.x < ((chunkX+1) * this.chunkSize - 1) && 
			m.y > chunkY * this.chunkSize && 
			m.y < ((chunkY+1) * this.chunkSize - 1)
		);
	},

	_getPositionsBlockedByMobs(chunkX, chunkY, includeMobsOfAlignment) {
		const blockedPositions = [];
		const includeAlignments = [Constants.Alignments.NEUTRAL, includeMobsOfAlignment];
		const chunkMobs = this._getMobsInChunk(chunkX, chunkY);
		includeAlignments.forEach((alignment) => {
			if (alignment){
				const mobs = chunkMobs.filter(m => m.alignment === alignment);
				mobs.forEach(m=> {
					blockedPositions.push({
						x: m.x % this.chunkSize,
						y: m.y % this.chunkSize
					});
				});
			}
		});
		return blockedPositions;
	},

	/**
	 * Gets next step towards something, sampling an area of the world around the initial position.
	 */
	findNearPath: function (from, to, z, removeAlignment, openEnded) {
		const xRange = Math.abs(from.x - to.x);
		const yRange = Math.abs(from.y - to.y);
		// TODO: Create a non-square area with some margins based on from and to, more optimal.
		const range = yRange > xRange ? yRange + 2 : xRange + 2;
		if (range > 15) {
			// Too far, we cannot help sorry.
			return {dx:0, dy:0};
		}
		const spred = range * 2 + 1;
		const toX = to.x - from.x + range;
		const toY = to.y - from.y + range;
		const grid = new PF.Grid(spred, spred);
		const isParty = !!from.isPartyMember && from.isPartyMember();
		for (let x = 0; x < spred; x++) {
			for (let y = 0; y < spred; y++) {
				const worldX = from.x - range + x;
				const worldY = from.y - range + y;
				const solid = this.isSolid(worldX, worldY, z);
				const object = !solid && this.getObjectAt(worldX, worldY, z);
				// Stepping on these would take the mob somewhere else
				const isPassage = !!object && (object.type == 'Stairs' || object.type == 'Teleporter');
				grid.setWalkableAt(x, y, !solid && !isPassage);
				if (!solid && removeAlignment) {
					const mob = this.getMobAt(worldX, worldY, z);
					// Companions on the move will be out of the way soon, or else the ones behind would stop
					const isMovingCompanion = !!mob && isParty && mob.isPartyMember() && !!mob.sprite.currentTween;
					if (mob && mob.alignment == removeAlignment && !isMovingCompanion)
						grid.setWalkableAt(x, y, false);
				}
			}
		}
		if (openEnded) {
			grid.setWalkableAt(range, range, true);
			grid.setWalkableAt(toX, toY, true);
		}
		//TODO: Single finder object?
		const finder = new PF.AStarFinder({
			allowDiagonal: true,
			dontCrossCorners: false,
			diagonalMovement: PF.DiagonalMovement.Always
		});
		const path = finder.findPath(range, range, toX, toY, grid);
		if (path.length < 2){
			// There's no path, or both are in the same position
			return {dx:0, dy:0};
		}
		return {
			dx: Math.sign(path[1][0]-range),
			dy: Math.sign(path[1][1]-range)
		};
	},

	sortForCombat: function(playerGoesFirst){
		this.currentTurnCounter = 0;
		this.mobs = this.mobs.sort((a,b)=>a.speed.current - b.speed.current);
		
		const player = OAX6.UI.player;
		if (!player.dead && playerGoesFirst){
			this.removeMob(player);
			this.mobs.unshift(player);
		}
	},
	/**
	 * @returns true if there are no enemies close to any of the party members
	 */
	isPartySafe: function(panickedAreDangerous){
		const { player } = OAX6.UI;
		return !this.mobs.find(m =>
			m.alignment !== Constants.Alignments.NEUTRAL &&
			m.alignment !== player.alignment &&
			(panickedAreDangerous || !m.isPanicked) &&
			this.isNearParty(m)
		);
	},
	/**
	 * @returns true if the mob is close to a living party member, on the same floor
	 */
	isNearParty: function(mob){
		const { player } = OAX6.UI;
		return [player].concat(player.party).some(p =>
			!p.dead && p.z === mob.z && Geo.flatDist(p.x, p.y, mob.x, mob.y) < COMBAT_DISTANCE
		);
	},
	activateAll: function(){
		this.mobs.forEach(m=>m.activate());	
	},
	isInCombat: function(mob) {
		return mob.hasBeenAttacked || this.isNearParty(mob);
	},
	// Changes the intent of all enemy mobs with 'waitCommand' intent to 'seekPlayer'
	activateHostile() {
		const mobs = this.getMobsOfAlignment(Constants.Alignments.ENEMY);
		mobs.forEach(m=> {
			if (m.intent === 'waitCommand') {
				m.intent = 'seekPlayer';
			}
		});
	},
	destroy() {
		// Silently kill all mobs except player party.
		this.mobs.forEach(m => {
			if (!m.isPartyMember()) {
				m.dead = true;
			}
		});
		this.destroyed = true;
		this.mobs = null;	
	},

	hourly() {
		OAX6.UI.player.party.forEach(function(partyMember) {
			partyMember.hunger.increase(1);
		});
		// Check for NPCs that should wake up
		this.mobs.filter(m => m.isAsleep).forEach(m => m.hourlyWakeupCheck());
		OAX6.UI.updateFOV(); // Because the new hour may have less visibility
	},

	isLineClear: function (xa, ya, xb, yb, z) {
		return !Line.checkInLine(xa, ya, xb, yb, (x, y) => this.isSolid(x, y, z));
	},

	isSolid: function(x, y, z){
		return this._getFromChunk(x, y, z, 'isSolid');
	},
	isOpaque: function(x, y, z){
		return this._getFromChunk(x, y, z, 'isOpaque');
	},
	getDoorAt: function(x, y, z) {
		return this._getFromChunk(x, y, z, 'getDoorAt');
	},
	getObjectAt: function(x, y, z) {
		return this._getFromChunk(x, y, z, 'getObjectAt');
	},
	getItemAt: function(x, y, z) {
		return this._getFromChunk(x, y, z, 'getItemAt');
	},
	_getFromChunk(x, y, z, functionName) {
		const chunkX = Math.floor(x / this.chunkSize);
		const chunkY = Math.floor(y / this.chunkSize);
		if (!ChunkLoader.hasChunk(chunkX, chunkY)) {
			// There's no map here: nobody can walk or see into it
			return functionName === 'isSolid' || functionName === 'isOpaque' ? true : null;
		}
		const chunk = this._getChunk(chunkX, chunkY);
		const chunkInX = x % this.chunkSize;
		const chunkInY = y % this.chunkSize;
		return chunk[functionName](chunkInX, chunkInY, z);
	},
	removeItem: function(item) {
		const chunkX = Math.floor(item.x / this.chunkSize);
		const chunkY = Math.floor(item.y / this.chunkSize);
		const chunk = this._getChunk(chunkX, chunkY);
		return chunk.removeItem(item);
	},
	addItem: function(item, x, y, z) {
		const chunkX = Math.floor(x / this.chunkSize);
		const chunkY = Math.floor(y / this.chunkSize);
		const chunk = this._getChunk(chunkX, chunkY);
		const chunkInX = x % this.chunkSize;
		const chunkInY = y % this.chunkSize;
		item.x = x;
		item.y = y;
		item.z = z;
		OAX6.UI.addItemSprite(item, x, y, z);
		return chunk.addItem(item, chunkInX, chunkInY, z);
	},
	returnItem: function (item) {
		this.addItem(item, item.x, item.y, item.z);
	},
	canMoveFrom: function(x, y, z, dx, dy) {
		if (!this.isValidCoordinate(x + dx, y + dy)) {
			return false;
		}
		if (dx === 0 || dy === 0){
			return !this.isSolid(x + dx, y + dy, z);
		}
		if (this.isSolid(x + dx, y, z) && this.isSolid(x, y + dy, z)){
			return false;
		}
		return !this.isSolid(x + dx, y + dy, z);
	},
	isValidCoordinate(x, y) {
		if (x < 0 || x > this.width || y < 0 || y > this.height) {
			return false;
		}
		return true;
	},
	/**
	 * WARNING: This function should be use sparsely because it breaks the
	 * chunk abstraction.
	 * 
	 * @param {*} x
	 * @param {*} y
	 */
	getCurrentChunk(x, y) {
		const chunkX = Math.floor(x / this.chunkSize);
		const chunkY = Math.floor(y / this.chunkSize);
		return this._getChunk(chunkX, chunkY);
	},

	_getChunk(x, y) {
		const mapId = `chunk_${x}-${y}`;
		if (this.chunksMap[mapId]) {
			return this.chunksMap[mapId];
		} else {
			const chunkData = ChunkLoader.getChunk(x, y, this);
			this.chunksMap[mapId] = chunkData.chunk;
			this.chunks.push(chunkData.chunk);
			chunkData.mobs.forEach(m => m.activate());
			return chunkData.chunk;
		}
	},

	/**
	 * Takes the player and its party to a position inside one of the scenario maps.
	 *
	 * @param {*} destination { map: name of the map, x, y, z: position inside the map }
	 * @returns false if the destination is not valid, in which case nobody moves
	 */
	teleportParty({ map, x, y, z = 0 }) {
		const mapData = ChunkLoader.getMapByName(map);
		if (!mapData) {
			console.error(`Can't teleport, map [${map}] is not in the scenario`);
			return false;
		}
		const worldX = mapData.x * this.chunkSize + x;
		const worldY = mapData.y * this.chunkSize + y;
		if (!this._getChunk(mapData.x, mapData.y).hasFloor(z) || this.isSolid(worldX, worldY, z)) {
			console.error(`Can't teleport, invalid position ${x},${y},${z} in map [${map}]`);
			return false;
		}
		const player = OAX6.UI.player;
		const [position = { x: worldX, y: worldY }] = this._getFreePositionsAround(worldX, worldY, z, [player]);
		player.teleportTo(position.x, position.y, z);
		// The rest of the party comes out of the same spot after the player, one by one, see Mob.followToPlayerFloor
		this.setPlayerArrival(position.x, position.y, z);
		player.party.filter(m => !m.dead).forEach(m => { m.followingThroughPassage = true; });
		OAX6.UI.updateFOV();
		return true;
	},

	/**
	 * Remembers where the player came out of the stairs, so the party can follow
	 */
	setPlayerArrival(x, y, z) {
		this.playerArrival = { x, y, z, _c: circular.setSafe() };
	},

	/**
	 * @returns the position where the player entered its current floor, if it's still close enough to follow
	 */
	getPlayerArrival() {
		const MAX_DISTANCE = 12; // Mobs can't find a path to the player from too far, see findNearPath
		const { player } = OAX6.UI;
		const arrival = this.playerArrival;
		if (!arrival || arrival.z !== player.z ||
			Math.max(Math.abs(arrival.x - player.x), Math.abs(arrival.y - player.y)) > MAX_DISTANCE) {
			return undefined;
		}
		return arrival;
	},

	/**
	 * Takes a party member to the player's side, for when it can't follow through the stairs
	 *
	 * @returns false if there's no room around the player
	 */
	bringToPlayer(mob) {
		const { x, y, z } = OAX6.UI.player;
		const [position] = this._getFreePositionsAround(x, y, z, [mob]);
		if (!position) {
			return false;
		}
		mob.teleportTo(position.x, position.y, z);
		return true;
	},

	/**
	 * Finds a spot for each of the mobs, walking outwards from a position so nobody ends up behind a wall
	 */
	_getFreePositionsAround(x, y, z, mobs) {
		const MAX_DISTANCE = 5;
		const free = [];
		const pending = [{ x, y }];
		const visited = { [`${x}-${y}`]: true };
		while (pending.length && free.length < mobs.length) {
			const current = pending.shift();
			const mob = this.getMobAt(current.x, current.y, z);
			if ((!mob || mobs.includes(mob)) && !this.getObjectAt(current.x, current.y, z)) {
				free.push(current);
			}
			for (let dx = -1; dx <= 1; dx++) {
				for (let dy = -1; dy <= 1; dy++) {
					const next = { x: current.x + dx, y: current.y + dy };
					const key = `${next.x}-${next.y}`;
					if (visited[key] || Math.abs(next.x - x) > MAX_DISTANCE || Math.abs(next.y - y) > MAX_DISTANCE) {
						continue;
					}
					if (this.canMoveFrom(current.x, current.y, z, dx, dy)) {
						visited[key] = true;
						pending.push(next);
					}
				}
			}
		}
		return free;
	},

	vanishNearbyMobs(position, alignment, range) {
		this.mobs.filter(m => m.alignment === alignment && Geo.flatDist(position.x, position.y, m.x, m.y) <= range)
			.forEach(m => m.vanish());
	}

}

module.exports = World;