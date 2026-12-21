window.PIXI   = require('phaser-ce/build/custom/pixi');
window.p2     = require('phaser-ce/build/custom/p2');
window.Phaser = require('phaser-ce/build/custom/phaser-split');

const UI = require('./UI');
const SkyBox = require('./SkyBox');
const ChunkLoader = require('./ChunkLoader');

const NPCFactory = require('./NPCFactory');
const MobFactory = require('./MobFactory');
const PlayerFactory = require('./PlayerFactory');
const AppearanceFactory = require('./AppearanceFactory');
const ItemFactory = require('./ItemFactory');
const ObjectFactory = require('./factories/ObjectFactory');
const Storage = require('./Storage');

const PlayerStateMachine = require('./PlayerStateMachine');

const Timer = require('./Timer');
const Bus = require('./Bus');

const World = require('./model/World.class');
const WorldLoader = require('./WorldLoader');

const OAX6 = {
	run: function(){
		console.log("Running OAX6");
		UI.launch(this.startGame.bind(this));
	},
	startGame: function(game){
		this.scenarioInfo = game.cache.getJSON('scenario');
		AppearanceFactory.init(game.cache.getJSON('appearances'));
		ItemFactory.init(game.cache.getJSON('items'));
		MobFactory.init(game.cache.getJSON('mobTypes'));
		NPCFactory.init(game.cache.getJSON('npcs'));
		ObjectFactory.init(game.cache.getJSON('objectTypes'));
		PlayerStateMachine.init(game);
		ItemFactory.setGame(game);
		ObjectFactory.setGame(game);
		ChunkLoader.init(game, this.scenarioInfo.maps);

		this.playerStateMachine = PlayerStateMachine;

		this.playerStateMachine.switchState(PlayerStateMachine.TITLE);

		game.canvas.oncontextmenu = function (e) {
			e.preventDefault();
		};
	},
	newGame: function(game) {
		const startingState = this.scenarioInfo.startingState;
		const player = PlayerFactory.buildPlayer(game, undefined, 0, 0, 0, startingState.player);
		UI.setActiveMob(player);
		UI.player = player; // TODO: Remove
		const world = new World();
		world.setConfig(this.scenarioInfo.config);
		player.world = world;
		if (startingState.minuteOfDay !== undefined) {
			world.initMinuteOfDay(startingState.minuteOfDay);
		} else {
			world.initMinuteOfDay(0);
		}
		
		Bus.listen('addToParty', npc => player.addMobToParty(npc));
		Bus.listen('removeFromParty', npc => player.removeFromParty(npc));
		startingState.party.forEach(function(partyMember) {
			const npc = NPCFactory.buildNPC(game, partyMember.id, undefined, 0, 0, 0);
			player.addMobToParty(npc);
		});
		WorldLoader.openWorld(startingState.position, player, world);
		player.activateParty();
		UI.updateFOV();

		if (startingState.scene) {
			UI.showScene(startingState.scene);
		}
		
	},
	loadGame: function(game) {
		const player = Storage.loadGame(game);
		PlayerStateMachine.player = player;
		UI.setActiveMob(player);
		UI.player = player; // TODO: Remove
		Bus.listen('addToParty', npc => player.addMobToParty(npc));
		Bus.listen('removeFromParty', npc => player.removeFromParty(npc));
		player.world.setConfig(this.scenarioInfo.config); // The world might have grown since the game was saved
		WorldLoader.restoreWorld(player.world);
		UI.updateFOV();
		UI.restoreComponentState();
	},
	/**
	 * Ends the game being played and shows the title screen, as when the game was launched.
	 *
	 * It does so by reloading the page, on purpose: the state of a game is spread over many
	 * singletons (UI, PlayerStateMachine, Bus listeners, factories, Timer, ChunkLoader, Phaser
	 * display groups...) and mobs keep acting on their own, so resetting it all by hand would
	 * need a teardown for each of them, kept up to date with every new feature, and anything
	 * missed would leak into the next game. A reload can't miss anything, and the assets come
	 * from the cache.
	 *
	 * Anything that leaves the current game should go through here (game over, and in the
	 * future quitting to the title or loading a saved game during play, which can reload with
	 * a note of the game to load). Only replace this with a real reset if keeping something
	 * across games is needed, like music that doesn't restart.
	 */
	returnToTitle: function() {
		window.location.reload();
	}
};

window.OAX6 = {
	runner: OAX6,
	UI: UI,
	Timer: Timer,
	ChunkLoader,
	NPCFactory,
	MobFactory,
	ItemFactory,
	AppearanceFactory,
	PlayerStateMachine,
	ObjectFactory,
	version: '0.13.0'
};

module.exports = OAX6;