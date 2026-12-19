const circular = require('circular-functions');

const Timer = require('../Timer');

const FADE_IN_TIME = 300;

/**
 * Takes the player and its party to another place in the world: ladders, cave entrances, moongates...
 *
 * Properties (set on the Tiled object):
 * - appearanceId
 * - targetMap: Name of the destination map, as defined in scenario.json
 * - targetX, targetY: Position inside the destination map
 * - targetZ: Floor in the destination map, 0 by default
 * - description: Shown when looking at it, optional
 */
class Teleporter {
	constructor() {
		this._c = circular.register('Teleporter');
	}
	async use(mob, dx, dy) {
		const { PlayerStateMachine, UI } = OAX6;
		if (PlayerStateMachine.state === PlayerStateMachine.COMBAT) {
			UI.showMessage("Can't leave during combat!");
			return Timer.delay(500);
		}
		// Nobody acts during the transition
		PlayerStateMachine.switchState(PlayerStateMachine.NOTHING);
		PlayerStateMachine.actionEnabled = false;
		// Walk into the teleporter while the screen fades. Only the sprite moves, the mob is still in its place
		const { tileWidth, tileHeight } = OAX6.runner.scenarioInfo.config;
		const dir = UI.selectDir(Math.sign(dx), Math.sign(dy));
		mob.sprite.animations.play('walk_' + dir, UI.WALK_FRAME_RATE);
		await Promise.all([
			UI.executeTween(mob.sprite, { x: this.x * tileWidth, y: this.y * tileHeight }, UI.WALK_DELAY),
			UI.fadeOut(UI.WALK_DELAY)
		]);
		// Put the sprite back with the mob, in case it ends up staying
		mob.relocate(mob.x, mob.y);
		// An action which was already in progress might have started a combat, in that case we stay
		if (PlayerStateMachine.state === PlayerStateMachine.NOTHING) {
			this._teleport(mob);
			// Loading a map can take long, let those frames pass or else they'd consume the fade in
			await Timer.delay(1);
			await Timer.delay(1);
		}
		await UI.fadeIn(FADE_IN_TIME);
		if (PlayerStateMachine.state === PlayerStateMachine.NOTHING) {
			PlayerStateMachine.resetState();
		}
	}
	_teleport(mob) {
		const teleported = mob.world.teleportParty({
			map: this.targetMap,
			x: this.targetX,
			y: this.targetY,
			z: this.targetZ
		});
		if (!teleported) {
			OAX6.UI.showMessage("The way is blocked");
		}
	}
	getAppearanceId() {
		return this.appearanceId;
	}
	getDescription() {
		return this.description || 'a passage';
	}
}

circular.registerClass('Teleporter', Teleporter, {
  transients: {
    sprite: true
  },
  reviver: function(teleporter, data) {
    teleporter.sprite = OAX6.ObjectFactory.getSpriteForObject(data.phaserGame, teleporter);
  }
});

module.exports = Teleporter;
