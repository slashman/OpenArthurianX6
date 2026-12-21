const Container = require('./Container');

const BODY_TYPES = {
    normal: {
        slots: [
            {
                id: 'head',
                x: 35,
                y: 23
            },
            {
                id: 'torso',
                x: 15,
                y: 27
            },
            {
                id: 'back',
                x: 57,
                y: 27
            },
            {
                id: 'leftHand',
                x: 59,
                y: 50
            },
            {
                id: 'rightHand',
                x: 13,
                y: 50
            }
        ],
        spriteId: 'mobContainer',
        paperdollSpriteId: 'mobContainerBack', // The same window without a figure, for mobs with a paperdoll
        paperdollPosition: { x: 35, y: 30 }, // Top center of the figure
        size: { w: 70, h: 84 },
        closeButton: { x: 57, y: 0, w: 13, h: 13 }
    }
};

/**
 * Represents a window with a mob and its body slots
 */
function MobInventory(game, parent, containerId, mob) {
    this.sizeDef = mob.bodyType ? BODY_TYPES[mob.bodyType] : BODY_TYPES.normal;
    this.slots = this.sizeDef.slots;
    const paperdoll = mob.getPaperdoll();
    Container.call(this, game, parent, containerId, paperdoll ? this.sizeDef.paperdollSpriteId : this.sizeDef.spriteId);
    mob.currentMobInventoryWindow = this;
    this.mob = mob;
    this.lastItemSlot = undefined;
    if (paperdoll) {
        this._addPaperdoll(paperdoll);
    }
    this._initSlots();
    this.marker.bringToTop();
}

MobInventory.prototype = Object.create(Container.prototype);

/**
 * Draws the mob's figure under the slots
 */
MobInventory.prototype._addPaperdoll = function(paperdollId) {
    const appearance = OAX6.AppearanceFactory.getAppearance(paperdollId);
    if (!appearance) {
        throw new Error('Invalid paperdoll: [' + paperdollId + ']');
    }
    const { x, y } = this.sizeDef.paperdollPosition;
    const figure = this.game.add.image(x, y, appearance.tileset, appearance.i);
    figure.anchor.set(0.5, 0);
    this.group.add(figure);
};

MobInventory.prototype._initSlots = function() {
    this.displayItems = {};
    this.slots.forEach(slot => {
        const x = slot.x;
        const y = slot.y;
        const slotSprite = this.game.add.sprite(x, y, 'ui', 7);
        slotSprite.anchor.set(0.5);
        const itemSprite = this.game.add.image(x,y,'ui');
        itemSprite.anchor.set(0.5);
        itemSprite.visible = false;
        const quantityLabel = this.game.add.bitmapText(x + 8, y + 8, 'pixeled', '0', 12);
        quantityLabel.anchor.visible = false;
        this.displayItems[slot.id] = {
            itemSprite,
            quantityLabel
        };
        this.group.add(slotSprite);
        this.group.add(itemSprite);
        this.group.add(quantityLabel);
    });
};

MobInventory.prototype._syncInventoryIcons = function() {
    this.marker.visible = false;
    Object.keys(this.displayItems).forEach(key => {
        const displayItem = this.displayItems[key];
        const item = this.mob.getItemAtSlot(key);
        if (item) {
            item.currentMobInventoryWindow = this;
            this.__setupDisplayItem(displayItem, item);
        } else {
            this.__resetDisplayItem(displayItem);
        }
    });
};

MobInventory.prototype._getSlotIdAtPoint = function(point) {
    // TODO: Check vs popup boundaries
    const x = point.x;
    const y = point.y;
    const slot = this.slots.find(slot => {
        if (x >= slot.x - 8 && x <= slot.x + 8 && y >= slot.y - 8 && y <= slot.y + 8) {
            return true;
        }
    });
    if (slot) {
        return slot.id;
    } else {
        return null;
    }
};

MobInventory.prototype.isCursorOnItem = function () {
    const slotId = this._getSlotIdAtPoint(this.cursor);
    const item = this.mob.getItemAtSlot(slotId);
    if (item) {
        return true;
    } else {
        return false;
    }
};

MobInventory.prototype.__startDraggingItem = function() {
    const slotId = this._getSlotIdAtPoint(this.cursor),
        item = this.mob.getItemAtSlot(slotId);

    if (item) {
        this.mob.removeItemAtSlot(slotId);
        this.lastItemSlot = slotId;
        this._syncInventoryIcons();
        this.UI.dragItem(item, this);
    }
};

MobInventory.prototype.returnItem = function(item) {
    this.mob.setItemAtSlot(this.lastItemSlot, item);
    this._syncInventoryIcons();
};

MobInventory.prototype.addItem = function(item, originalContainer, mousePointer) {
    this.cursor.x = mousePointer.x - this.group.x;
    this.cursor.y = mousePointer.y - this.group.y;

    const slotId = this._getSlotIdAtPoint(this.cursor);

    if (slotId == null) {
        return originalContainer.returnItem(item);
    }

    const replacementItem = this.mob.getItemAtSlot(slotId);
    if (replacementItem) {
        // Items held lose their position, so the replaced one couldn't be put back on the floor
        const isFromFloor = originalContainer === this.mob.world;
        if (isFromFloor || replacementItem.isContainer()) {
            return originalContainer.returnItem(item);
        } else {
            // Swap
            originalContainer.returnItem(replacementItem); // We are not really returning an item here, we are adding it!
        }
    }
    this.mob.setItemAtSlot(slotId, item);
    this._syncInventoryIcons();
};

MobInventory.prototype.close = function() {
    delete this.mob.currentMobInventoryWindow;
    Object.keys(this.displayItems).forEach(key => {
        const item = this.mob.getItemAtSlot(key);
        if (item) {
            delete item.currentMobInventoryWindow;
        }
    });
    Container.prototype.close.call(this);
}

module.exports = MobInventory;