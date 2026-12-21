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

		const assetsListener = game.load.onFileComplete.add(function(progress, cacheKey, success) {
			if (cacheKey === 'assets' && success) {
				assetsListener.detach();
				const assetsInfo = game.cache.getJSON('assets');
				assetsInfo.assets.forEach(function(asset) {
					switch (asset.type) {
						case 'image':
							game.load.image(asset.key, `assets/${asset.url}`);
							break;
						case 'spritesheet':
							game.load.spritesheet(asset.key, `assets/${asset.url}`, asset.width, asset.height);
							if (asset.offsetX || asset.offsetY) {
								Loader.offsetFrames(game, asset);
							}
							break;
						case 'bitmapFont':
							game.load.bitmapFont(asset.key, `assets/${asset.textureUrl}`, `assets/${asset.atlasUrl}`);
							break;
						case 'audio':
							game.load.audio(asset.key, `assets/${asset.url}`);
							break;
					}
				});
			}
		});

		game.load.json('scenario', 'scenario/scenario.json');
		game.load.json('assets', 'scenario/assets.json');

		game.load.json('mobTypes', 'scenario/mobTypes.json');
		game.load.json('appearances', 'scenario/appearances.json');
		game.load.json('items', 'scenario/items.json');
		game.load.json('npcs', 'scenario/npcs.json');
		game.load.json('objectTypes', 'scenario/objectTypes.json');
	},

	/**
	 * Phaser's spritesheet margin is the same for both axes, so sheets whose frames start elsewhere,
	 * like Denzi's paperdolls, get their frames rebuilt from offsetX and offsetY once loaded
	 */
	offsetFrames: function(game, asset) {
		const listener = game.load.onFileComplete.add(function(progress, cacheKey, success) {
			if (cacheKey !== asset.key || !success) {
				return;
			}
			listener.detach();
			const { offsetX = 0, offsetY = 0, width, height } = asset;
			const image = game.cache.getImage(asset.key);
			const frameData = new Phaser.FrameData();
			for (let y = offsetY; y + height <= image.height; y += height) {
				for (let x = offsetX; x + width <= image.width; x += width) {
					frameData.addFrame(new Phaser.Frame(0, x, y, width, height, '')); // addFrame numbers them
				}
			}
			game.cache.updateFrameData(asset.key, frameData);
		});
	}
}

module.exports = Loader;