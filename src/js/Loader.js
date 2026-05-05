const Loader = {
	load: function(game){
		const scenarioListener = game.load.onFileComplete.add(function(progress, cacheKey, success) {
			if (cacheKey === 'scenario' && success) {
				scenarioListener.detach();
				const scenarioInfo = game.cache.getJSON('scenario');
				scenarioInfo.maps.forEach(function(map){
					const mapId = `chunk_${map.x}-${map.y}`;
					game.load.tilemap(mapId, 'scenario/maps/'+map.filename, null, Phaser.Tilemap.TILED_JSON);
				});
			}
		});

		const tilesetListener = game.load.onFileComplete.add(function(progress, cacheKey, success) {
			if (cacheKey === 'tilesets' && success) {
				tilesetListener.detach();
				const tilesetsInfo = game.cache.getJSON('tilesets');
				tilesetsInfo.forEach(function(tileset){
					game.load.spritesheet(tileset.id, tileset.file.replace("res/", "assets/"), tileset.tileWidth || 16, tileset.tileHeight || 16);
				});
			}
		});

		game.load.json('scenario', 'scenario/scenario.json');
		game.load.json('tilesets', 'scenario/tilesets.json');

		// TODO: Load the tileset based on the content packs related to the scenario
		game.load.image('monsters', 'assets/monsters.png');
		game.load.image('terrain', 'assets/terrain.png');
		game.load.image('dialogBack', 'assets/dialogBack.png')
		game.load.image('title', 'assets/title.png')
		game.load.image('bookBack', 'assets/tempBook.png')
		game.load.image('messageBack', 'assets/messageBack.png')
		game.load.image('inventory', 'assets/inventory.png')
		game.load.image('uiVariants', 'assets/uiVariants_8x8.png')
		game.load.image('mobDescription', 'assets/mobDescription.png')
		game.load.image('blank', 'assets/blank.png')
		game.load.image('white', 'assets/white.png')

		game.load.spritesheet('celestialBodies', 'assets/celestialBodies.png', 32, 32);
		game.load.spritesheet('skies', 'assets/skies.png', 96, 42);

		game.load.spritesheet('ui', 'assets/ui.png', 16, 16);

		game.load.bitmapFont('pixeled', 'assets/font.png', 'assets/font.fnt');

		game.load.image('containerMedium', 'assets/containerMedium.png');
		game.load.image('mobContainer', 'assets/mobContainer.png');
		game.load.image('backpackContainer', 'assets/backpack_test.png');

		game.load.image('gravestone', 'assets/gravestone.png');
		

		game.load.bitmapFont('grayFont', 'assets/grayFont.png', 'assets/font.fnt');
		game.load.bitmapFont('dark', 'assets/darkFont.png', 'assets/font.fnt');

		// game.load.audio('notes-piano', ['assets/keys.mp3']);
		game.load.audio('notes-lute', ['assets/lute.ogg']);
		game.load.audio('notes-harpsichord', ['assets/harpsichord.ogg']);

		game.load.json('mobTypes', 'scenario/mobTypes.json');
		game.load.json('appearances', 'scenario/appearances.json');
		game.load.json('items', 'scenario/items.json');
		game.load.json('npcs', 'scenario/npcs.json');
		game.load.json('objectTypes', 'scenario/objectTypes.json');
	}
}

module.exports = Loader;