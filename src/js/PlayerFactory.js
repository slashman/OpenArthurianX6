const NPCFactory = require('./NPCFactory');
const PlayerStateMachine = require('./PlayerStateMachine');
const PartyStatus = require('./ui/PartyStatus');
const Constants = require('./Constants');

const PlayerFactory = {
	buildPlayer: function(game, world, x, y, z, npcId){
		const mob = NPCFactory.buildNPC(game, npcId || "avatar", world, x, y, z);
		mob.canStartDialog = true;
		PlayerStateMachine.inventory = mob.inventory;
		mob.alignment = Constants.Alignments.PLAYER;
		PlayerStateMachine.player = mob;
		PartyStatus.addMob(mob);
		return mob;
	}
}

module.exports = PlayerFactory;
