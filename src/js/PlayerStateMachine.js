const Bus = require('./Bus');
const Timer = require('./Timer');
const Geo = require('./Geo').default;
const Random = require('./Random');
const Storage = require('./Storage');
const MobDescription = require('./MobDescription');
const MusicManager = require('./manager/MusicManager.class');
const Rest = require('./rules/Rest').default;


const PlayerStateMachine = {
    NOTHING     : 0,
    WORLD       : 1,
    DIALOG      : 2,
    COMBAT      : 3,
    COMBAT_SYNC : 4,
    TARGETTING  : 5,
    ITEM_TRANSFERRING : 6,
    MESSAGE_BOX : 7,
    FLOATING_ITEM : 8,
    LOOK_BOX    : 9,
    MUSIC       : 10,
    TITLE       : 11,
    REST_PROMPT : 12,

    state: 0,
    actionEnabled: false,
    executingAction: false, // Is an action of the player in progress? (i.e. walking a step)
    combatWaitingForPlayer: false, // Combat will start as soon as the action in progress is over
    pendingCombat: null, // Combat requested while the player was busy, e.g. picking a target, see requestCombat
    targeting: null, // While the player picks a target: its prompt, like "Attack - Where?", and cursor. See showTargetingAgain
    targetingTimer: 0,

    init: function(game) {
        this.game = game;
        this.cursors = this.game.input.keyboard.createCursorKeys();

        this.state = PlayerStateMachine.NOTHING;
        this.stateStack = [];
        this.actionEnabled = true;

        PlayerStateMachine.inventory = [];

        this.cursorSprite = this.game.add.sprite(0, 0, 'ui');
        this.cursorSprite.visible = false;
        OAX6.UI.UILayer.add(this.cursorSprite);

        this.inputDialog = "";
        this.inputTextDelay = Phaser.Timer.SECOND * 0.3;
        this.inputDialogCallback = null; // Call a function when pressing enter instead of allowing normal input
        this.directionCallback = null;
        this.actionCallback = null;
        this.cursors.up.onDown.add(this.listenDirections, this);
        this.cursors.down.onDown.add(this.listenDirections, this);
        this.cursors.left.onDown.add(this.listenDirections, this);
        this.cursors.right.onDown.add(this.listenDirections, this);
        this.game.input.keyboard.addKey(Phaser.Keyboard.ENTER).onDown.add(this.listenAction, this);
        this.game.input.keyboard.addKey(Phaser.Keyboard.ESC).onDown.add(this.cancelAction, this);
        this.game.input.mouse.enabled = true;
        this.game.input.mouse.capture = true;
    },
    setCursor: function(tileset, frame) {
        this.cursorSprite.loadTexture(tileset, frame);
        this.cursorSprite.visible = true;
    },
    updateCursorPosition: function() {
        this.cursorSprite.position.set(this.game.input.activePointer.x, this.game.input.activePointer.y);
    },
    listenDirections: function(){
        if (this.directionCallback){
            var varx = 0;
            var vary = 0;
            if(this.cursors.up.isDown) {
                vary = -1;
            } else if(this.cursors.down.isDown) {
                vary = 1;
            }
            if(this.cursors.left.isDown) {
                varx = -1;
            } else if(this.cursors.right.isDown) {
                varx = 1;
            }
            this.directionCallback({x: varx, y: vary});
        }
    },
    listenAction: function(){
        if (this.actionCallback){
            this.actionCallback();
        } else if (this.directionCallback) {
            // For actions such as pick item in place
            return this.directionCallback({x: 0, y: 0});
        } else if (this.state == PlayerStateMachine.DIALOG) {
            if (this.inputDialogCallback) {
                this.inputDialogCallback();
            } else {
                Bus.emit('sendInput', this.inputDialog);
                this.inputDialog = '';
                Bus.emit('updateDialogInput', this.inputDialog);
            }
        }
    },
    cancelAction: function() {
        if (this.state == PlayerStateMachine.ITEM_TRANSFERRING) {
            OAX6.UI.closeAllContainers();
            PlayerStateMachine.resetState();
        } else {
            if (this.directionCallback) {
                this.directionCallback(null, true);
            }
            if (this.actionCallback){
                this.actionCallback(true);
            }
        }
    },
    checkMovement: function() {
        var varx = 0;
        var vary = 0;
        if(this.cursors.up.isDown) {
            vary = -1;
        } else if(this.cursors.down.isDown) {
            vary = 1;
        }
        if(this.cursors.left.isDown) {
            varx = -1;
        } else if(this.cursors.right.isDown) {
            varx = 1;
        }

        if (this.game.input.activePointer.isDown ) {
            // Should only do this if we didn't click on an item,
            // and consider the dragging delay too.
            if (OAX6.UI.dragStatus == 'idle') {
                const pointer = this.game.input.activePointer;
                const varObj = OAX6.UI.selectQuadrant(pointer.position);
                varx = varObj.x;
                vary = varObj.y;
            }
        }

        if (varx !== 0 || vary !== 0){
            OAX6.UI.hideMarker(); 
            this.actionEnabled = false;
            const activeMob = OAX6.UI.activeMob || this.player;
            return activeMob.moveTo(varx, vary);
        } else {
            return false;
        }
    },

    enableAction: function() {
        this.actionEnabled = true;
    },

    switchState: function(stateId) {
        //TODO: Maybe restrict switches, like don't switch to dialog from combat
        if (stateId == this.state) {
            // Already there, e.g. opening another inventory: one resetState must still take it back
            return;
        }
        this.stateStack.push(this.state);
        this.state = stateId;
        OAX6.UI.stateLabel.text = 'State ' + this.state;
    },

    switchToMusicState: function(instrument) {
        this.switchState(PlayerStateMachine.MUSIC);
        this.clearActionCallback(); // TODO: Streamline action and direction callbacks, make them respond to state machine states?
        this.clearDirectionCallback();
        this.__musicManager = new MusicManager(this.game, instrument);
    },

    resetState: function(holdAction) {
        let previousState = this.stateStack.pop();
        if (!previousState) {
            previousState = PlayerStateMachine.NOTHING;
        }
        this.state = previousState;
        OAX6.UI.stateLabel.text = 'State ' + this.state;
        if (!holdAction) {
            this.actionEnabled = true;
        }
    },

    setInputDialogCallback: function(callback, context) {
        this.inputDialogCallback = callback.bind(context);
    },

    clearInputDialogCallback: function() {
        this.inputDialogCallback = null;
    },

    setDirectionCallback: function(cb){
        this.directionCallback = cb;
    },

    clearDirectionCallback: function(){
        this.directionCallback = null;
    },

    setActionCallback: function(cb){
        this.actionCallback = cb;
    },

    clearActionCallback: function(){
        this.actionCallback = null;
    },

    _inkey: function(){
        var key = this.game.input.keyboard.lastKey;
        if (key && key.isDown && key.repeats == 1) {
            return key.keyCode;
        } else {
            return false;
        }
    },

    updateMessageBoxAction: function() {
        const keyCode = this._inkey();
        if (keyCode == Phaser.KeyCode.SPACEBAR || keyCode == Phaser.KeyCode.ENTER) {
            Bus.emit('nextMessage');
        }
    },

    updateDialogAction: function() {
        var key = this.game.input.keyboard.lastKey;
        if (key && key.isDown && key.repeats == 1) {
            var keyCode = key.keyCode;
            if ((keyCode >= Phaser.KeyCode.A && keyCode <= Phaser.KeyCode.Z) || (keyCode >= Phaser.KeyCode.ZERO && keyCode <= Phaser.KeyCode.NINE) || keyCode == Phaser.KeyCode.SPACEBAR) {
                if (this.inputDialog.length < 20) { // Not measured anywhere but why would you put more than 20 characters
                    var keyChar = String.fromCharCode(keyCode);
                    this.inputDialog += (key.shiftKey)? keyChar : keyChar.toLowerCase();
                    Bus.emit('updateDialogInput', this.inputDialog);
                }
            } else if (keyCode == Phaser.KeyCode.BACKSPACE) {
                this.inputDialog = this.inputDialog.substring(0, this.inputDialog.length - 1);
                Bus.emit('updateDialogInput', this.inputDialog);
            }
        }
    },

    /**
     * Attacks a position picked with the cursor, within the range of the equipped weapon.
     * Melee reaches the 8 surrounding tiles, ranged weapons reach as far as attackToPosition allows
     */
    attackCommand: function(){
        const activeMob = OAX6.UI.activeMob || this.player;
        const weapon = activeMob.getWeapon();
        const isRanged = weapon && weapon.def.range > 1;
        const isAdjacent = (x, y) => Math.max(Math.abs(x - activeMob.x), Math.abs(y - activeMob.y)) <= 1;
        const isInRange = isRanged
            ? (x, y) => isAdjacent(x, y) || Geo.flatDist(activeMob.x, activeMob.y, x, y) <= weapon.def.range
            : isAdjacent;
        return this._selectPosition('Attack', isInRange).then(position => {
            // Returns false when there was no attack, so the turn isn't lost
            if (position === null || (position.x === activeMob.x && position.y === activeMob.y)) {
                activeMob.reportAction("Canceled");
                return false;
            }
            if (isRanged) {
                return activeMob.attackToPosition(position.x, position.y);
            }
            return activeMob.attackOnDirection(position.x - activeMob.x, position.y - activeMob.y);
        }).then(acted => {
            this.resetState();
            if (acted !== false) {
                return;
            }
            if (this.state !== PlayerStateMachine.COMBAT) {
                return false;
            }
            // Still the same turn: let the outcome be read, then ask again. Input waits until then
            return Timer.delay(1000).then(() => {
                OAX6.UI.showMessage(activeMob.getBattleDescription() + ":");
                OAX6.UI.locateMarker(activeMob); // Targeting hid it
                return false;
            });
        });
    },

    getCommand: function() {
        return this._selectDirection('Get').then(dir => {
            if (dir != null) {
                const activeMob = OAX6.UI.activeMob || this.player;
                return activeMob.getOnDirection(dir.x, dir.y);
            }
        }).then(()=>{
            this.resetState();
        });
    },

    /**
     * Uses things in the world.
     */
    useCommand: function() {
        return this._selectDirection('Use').then(dir=>{
            this.resetState();
            if (dir != null) {
                const activeMob = OAX6.UI.activeMob || this.player;
                return activeMob.useOnDirection(dir.x, dir.y);
            }
        });
    },

    /**
     * Utility function to set the UI in "Select direction" mode,
     * resolves to a fiven direction, or null if the player cancelled.
     *
     * Other user actions make use of this to implement specific logic
     */
    _selectDirection(verb) {
        const activeMob = OAX6.UI.activeMob || this.player;
        return new Promise((resolveSelection)=>{
            const resolve = value => {
                this.targeting = null;
                resolveSelection(value);
            };
            this.switchState(PlayerStateMachine.TARGETTING);
            this.actionEnabled = false;
            this.targeting = { prompt: verb + " - Where?", icon: { index: 3, x: activeMob.x, y: activeMob.y } };
            activeMob.reportAction(this.targeting.prompt);
            OAX6.UI.hideMarker();
            OAX6.UI.showIcon(3, activeMob.x, activeMob.y);
            this.setDirectionCallback((dir, cancelled) => {
                OAX6.UI.hideIcon();
                this.targeting = null; // Picked, it's not to be shown again
                this.clearDirectionCallback();
                if (cancelled) {
                    return resolve(null);
                }
                activeMob.reportAction(verb + " - " + Geo.getDirectionName(dir));
                Timer.delay(500).then(()=>resolve(dir));
            });
        });
    },

    /**
     * @param isInRange optional (x, y) => boolean, the cursor doesn't move to positions out of range
     */
    _selectPosition(verb, isInRange) {
        const activeMob = OAX6.UI.activeMob || this.player;
        return new Promise((resolveSelection)=>{
            const resolve = value => {
                this.targeting = null;
                resolveSelection(value);
            };
            this.switchState(PlayerStateMachine.TARGETTING);
            this.actionEnabled = false;
            let cursor = {
                index: 4,
                x: activeMob.x,
                y: activeMob.y
            };
            this.targeting = { prompt: verb + " - Where?", icon: cursor };
            activeMob.reportAction(this.targeting.prompt);
            OAX6.UI.hideMarker();
            OAX6.UI.showIcon(4, cursor.x, cursor.y);
            this.setDirectionCallback((dir, cancelled) => {
                if (cancelled) {
                    return;
                }
                const x = cursor.x + dir.x;
                const y = cursor.y + dir.y;
                if (isInRange && !isInRange(x, y)) {
                    return;
                }
                cursor.x = x;
                cursor.y = y;
                OAX6.UI.showIcon(4, cursor.x, cursor.y);
            });
            this.setActionCallback((cancelled) => {
                this.clearDirectionCallback();
                this.clearActionCallback();
                OAX6.UI.hideIcon();
                resolve(cancelled ? null : { x: cursor.x, y: cursor.y });
            });
        });
    },

    toggleFullScreen() {
        OAX6.UI.toggleFullScreen();
    },

    /**
     * Saves the game
     */
    saveCommand() {
        const activeMob = OAX6.UI.activeMob || this.player;
        return Promise.resolve()
        .then(()=>{
            this.switchState(PlayerStateMachine.NOTHING);
            this.actionEnabled = false;
            OAX6.UI.showMessage("Saving Game...");
            return Storage.saveGame(this.player);
        }).then(()=>{
            OAX6.UI.showMessage("Game Saved.");
            this.resetState();
        }).catch(error => {
            // Give control back, or else the game would be stuck
            console.error('Saving failed', error);
            OAX6.UI.showMessage("Could not save the game.");
            this.resetState();
        });
    },

    talkCommand(){
        return this._selectPosition('Talk').then(position => {
            if (position != null) {
                const {x, y} = position;
                if (OAX6.UI.isFOVBlocked(x,y)) {
                    return false;
                }
                const {activeMob} = OAX6.UI;
                const mob = activeMob.world.getMobAt(x, y, activeMob.z);
                if (mob && activeMob.canStartDialog) {
                    if (mob.isAsleep) {
                        OAX6.UI.showMessage(mob.getDescription() + " is asleep.");
                        return false;
                    } else if (mob.npcDefinition && mob.npcDefinition.dialog) {
                        // Conversations only work in WORLD state. We assume we come from that state.
                        this.resetState();
                        activeMob.talkWithMob(mob);
                        return true;
                    }
                }
                return false;
            } else {
                return false;
            }
        }).then(talked => {
            if (!talked) {
                this.resetState();
            }
        });
    },
    lookCommand(){
        return this._selectPosition('Look').then(position => {
            if (position != null) {
                this.resetState(true);
                PlayerStateMachine.switchState(PlayerStateMachine.LOOK_BOX);
                this.__lookCommand(position, false);
            } else {
                this.__resetAfterLook(false);
            }
        });
    },
    lookMouseCommand(position) {
        // Only works in WORLD state
        if (this.state !== PlayerStateMachine.WORLD) {
            return;
        }
        // Only one thing can be examined at a time
        if (this.examining) {
            return;
        }
        this.actionEnabled = false;
        PlayerStateMachine.switchState(PlayerStateMachine.LOOK_BOX);
        this.__lookCommand(position, true);
    },

    __lookCommand(position) {
        const shown = this.__lookAtPosition(position.x, position.y);
        this.__lookCommandAftermath(shown);
    },

    __lookCommandAftermath(shown) {
        if (shown == 'basic') {
            this.setActionCallback(() => {
                this.clearActionCallback();
                MobDescription.hide();
                this.__resetAfterLook();
            });
        } else if (shown == 'book') {
            this.setActionCallback(() => {
                this.clearActionCallback();
                this.clearDirectionCallback();
                OAX6.UI.hideBook();
                this.__resetAfterLook();
            });
            this.setDirectionCallback((dir) => {
                if (dir && dir.x) {
                    OAX6.UI.flipBook(dir.x);
                }
            });
        } else {
            this.__resetAfterLook();
        }
    },

    __resetAfterLook() {
        this.examining = false;
        this.resetState();
        OAX6.UI.hideIcon();
    },

    __lookAtItem(item) {
        this.examining = true;
        if (item.def.isBook) {
            OAX6.UI.readBook(item);
            return 'book';
        } else {
            MobDescription.showItem(item);
            return 'basic';
        }
    },

    __lookAtPosition(x, y) {
        if (OAX6.UI.isFOVBlocked(x,y)) {
            return null;
        }
        const {activeMob} = OAX6.UI;
        const object = activeMob.world.getObjectAt(x, y, activeMob.z);
        if (object) {
            if (object.hidden) {
                object.hidden = false;
                object.reveal();
                OAX6.UI.showMessage("Look - You find a " + object.getDescription());
            } else {
                if (object.isSign) {
                    OAX6.UI.showSign(object);
                } else {
                    OAX6.UI.showMessage("Look - You see a " + object.getDescription());
                }
            }
            return 'text';
        }
        const mob = activeMob.world.getMobAt(x, y, activeMob.z);
        if (mob){
            MobDescription.showMob(mob);
            this.examining = true;
            return 'basic';
        }
        var item = activeMob.world.getItemAt(x, y, activeMob.z);
        if (item) {
            this.examining = true;
            if (item.def.isBook) {
                OAX6.UI.readBook(item);
                return 'book';
            } else {
                MobDescription.showItem(item);
                return 'basic';
            }
        }
        return null;
    },

    activateInventory: function(partyMemberIndex) {
        if (partyMemberIndex == undefined) {
            partyMemberIndex = OAX6.UI.getActiveMobIndex();
        }
        return new Promise((resolve) => {
            let mob;
            if (partyMemberIndex == 0) {
                mob = OAX6.UI.player;
            } else {
                mob = OAX6.UI.player.party[partyMemberIndex - 1]
            }
            OAX6.UI.showContainerForMob(mob);
            const opened = true; // TODO: Check cases where inventory cannot be opened?
            if (opened) {
                PlayerStateMachine.switchState(PlayerStateMachine.ITEM_TRANSFERRING);
            }
            resolve(true);
        });
    },
    
    updateTitleAction: function() {
        const keyCode = this._inkey();
        if (keyCode) {
            OAX6.UI.titleScreen.input(keyCode);
        }
    },

    updateWorldAction: function() {
        if (this.executingAction) {
            return; // One action at a time
        }
        if (this.pendingCombat && this.state === PlayerStateMachine.WORLD) {
            return this.startCombat(this.pendingCombat.ensurePlayerFirst);
        }
        this.executingAction = true;
        Promise.resolve()
        .then(()=>{
            const keyCode = this._inkey();
            if (keyCode) {
                if (keyCode === Phaser.KeyCode.C){
                    if (this.state === PlayerStateMachine.WORLD) {
                        return this.startCombat(true);
                    } else {
                        const endedCombat = this.tryToEndCombat(false);
                        if (!endedCombat) {
                            OAX6.UI.showMessage("Cannot leave combat mode");
                        }
                        return endedCombat;
                    }
                } else if (keyCode === Phaser.KeyCode.A){
                    return this.attackCommand();
                } else if (keyCode === Phaser.KeyCode.R) {
                    return this.restCommand();
                } else if (keyCode === Phaser.KeyCode.T) {
                    return this.talkCommand();
                } else if (keyCode === Phaser.KeyCode.G){
                    return this.getCommand();
                } else if (keyCode === Phaser.KeyCode.S){
                    return this.saveCommand();
                } else if (keyCode === Phaser.KeyCode.U) {
                    return this.useCommand();
                } else if (keyCode === Phaser.KeyCode.L) {
                    return this.lookCommand();
                } else if (keyCode === Phaser.KeyCode.I) {
                    return this.activateInventory();
                } else if (keyCode === Phaser.KeyCode.F) {
                    return this.toggleFullScreen();
                } else if (keyCode >= Phaser.KeyCode.F1 && keyCode <= Phaser.KeyCode.F1 + this.player.party.length) {
                    const partyMemberIndex = keyCode - Phaser.KeyCode.F1;
                    return this.activateInventory(partyMemberIndex);
                } else if (keyCode >= Phaser.KeyCode.ONE && keyCode <= Phaser.KeyCode.ONE + this.player.party.length) {
                    const partyMemberIndex = keyCode - Phaser.KeyCode.ONE;
                    return this.activateSoloMode(partyMemberIndex);
                } else if (keyCode == Phaser.KeyCode.ZERO) {
                    return this.activatePartyMode();
                }
            }

            return this.checkMovement();
        }).catch(error => {
            // Count it as an action, so the player gets control back or the combat continues
            console.error('Player action failed', error);
            return Timer.delay(500); // Don't retry on every frame if the key is held
        }).then((acted)=>{ 
            this.executingAction = false;
            if (this.combatWaitingForPlayer) {
                // A combat started during this action, the turns begin now
                this.combatWaitingForPlayer = false;
                this.checkCombatReady();
                return;
            }
            if (acted === false){
                return;
            }
            switch (this.state) {
                case PlayerStateMachine.WORLD:
                case PlayerStateMachine.DIALOG:
                    this.enableAction();
                    break;
                case PlayerStateMachine.COMBAT:
                    // End combat if no enemies nearby
                    if (!this.tryToEndCombat(true)) {
                        this.actionEnabled = false; // Until a party member gets its turn
                        this.player.world.actNext(); // TODO: Change for this.currentWorld
                    }
                    break;
            }
        });
    },

    tryToEndCombat: function (panickedAreDangerous) {
        if (this.player.world.isPartySafe(panickedAreDangerous)){
            this.endCombat();
            OAX6.UI.showMessage("Combat is over!");
            OAX6.UI.hideMarker();
            return true;
        } else {
            return false;
        }
    },

    updateInventoryAction() {
        const keyCode = this._inkey();
        if (keyCode) {
            if (keyCode === Phaser.KeyCode.D){
                return this.dropItem();
            } else if (keyCode === Phaser.KeyCode.U){
                return this.useInventoryItem();
            } else if (keyCode === Phaser.KeyCode.L){
                return this.lookAtInventoryItem();
            }
        }

        const UI = OAX6.UI,
            mousePointer = this.game.input.mousePointer;

        if (UI.isDraggingItem()) {
            UI.updateDragItem(mousePointer);
            if (mousePointer.leftButton.isUp) {
                const item = UI.draggingItem.item,
                    originalContainer = UI.draggingItem.container;

                UI.releaseDrag();

                const container = UI.getContainerAtPoint(mousePointer);
                if (container) {
                    container.addItem(item, originalContainer, mousePointer);
                } else {
                    const activeMob = OAX6.UI.activeMob || this.player;
                    const dropped = activeMob.tryDrop(item, UI.getWorldPosition(mousePointer));
                    if (!dropped) {
                        originalContainer.returnItem(item);
                    }
                }
                if (!UI.hasOpenContainers()) {
                    PlayerStateMachine.resetState();
                }
            }
            return;
        }

        const inventory = UI.getContainerAtPoint(mousePointer);
        if (!inventory) { return; }

        if (mousePointer.leftButton.isDown) {
            inventory.bringToTop();
            inventory.onMouseDown(mousePointer);
        } else if (mousePointer.leftButton.isUp) {
            inventory.onMouseUp();
            
            if (!UI.hasOpenContainers()) {
                PlayerStateMachine.resetState();
            }
        }
    },

    updateMusicAction() {
        const keyCode = this._inkey();
        if (keyCode) {
            if (keyCode >= Phaser.KeyCode.ONE && keyCode <= Phaser.KeyCode.NINE){
                return this.__musicManager.playNote(keyCode - Phaser.KeyCode.ONE + 1);
            } else if (keyCode === Phaser.KeyCode.ESC){
                OAX6.UI.showMessage("You stop playing.");
                this.resetState();
            }
        }
    },

    /**
     * Asks how many hours to rest, see updateRestPromptAction
     */
    restCommand() {
        if (this.state !== PlayerStateMachine.WORLD) {
            OAX6.UI.showMessage("Cannot rest during combat.");
            return;
        }
        const reason = Rest.getReasonNotToRest(this.player);
        if (reason) {
            OAX6.UI.showMessage(reason);
            return;
        }
        const untilMorning = Rest.canRestUntilMorning(this.player) ? ", M until morning" : "";
        OAX6.UI.showMessage("Rest how many hours? 1-9" + untilMorning + ", ESC to cancel.");
        this.switchState(PlayerStateMachine.REST_PROMPT);
    },

    updateRestPromptAction() {
        const keyCode = this._inkey();
        let hours;
        if (keyCode >= Phaser.KeyCode.ONE && keyCode <= Phaser.KeyCode.NINE) {
            hours = keyCode - Phaser.KeyCode.ONE + 1;
        } else if (keyCode === Phaser.KeyCode.M && Rest.canRestUntilMorning(this.player)) {
            hours = Rest.getHoursUntilMorning(this.player);
        } else if (keyCode === Phaser.KeyCode.ESC) {
            OAX6.UI.showMessage("Canceled.");
            this.resetState();
            return;
        } else {
            return;
        }
        this.resetState(); // Back to WORLD, Rest takes it from there
        Rest.rest(this.player, hours);
    },

    /**
     * Something happening in the world, like being hit, replaced the prompt and the cursor while the player
     * picks a target: shows them again once the last of those messages could be read
     */
    showTargetingAgain: function() {
        const targeting = this.targeting;
        if (!targeting) {
            return;
        }
        const timer = ++this.targetingTimer;
        Timer.delay(1500).then(() => {
            if (this.targeting === targeting && this.targetingTimer === timer) {
                OAX6.UI.showMessage(targeting.prompt);
                const { index, x, y } = targeting.icon;
                OAX6.UI.showIcon(index, x, y); // Where the player left it
            }
        });
    },

    /**
     * Starts a combat for an attack, unless there's one already. If the player is busy, for example
     * picking a target, it starts once the game is back to exploring
     */
    requestCombat: function(ensurePlayerFirst) {
        if (this.state === PlayerStateMachine.WORLD) {
            return this.startCombat(ensurePlayerFirst);
        }
        const isCombat = state => state === PlayerStateMachine.COMBAT || state === PlayerStateMachine.COMBAT_SYNC;
        if (isCombat(this.state) || isCombat(this.stateStack[this.stateStack.length - 1])) {
            return; // Already fighting, or busy during a combat turn
        }
        this.pendingCombat = { ensurePlayerFirst };
    },

    startCombat: function(ensurePlayerFirst){
        this.pendingCombat = null;
        OAX6.UI.modeLabel.text = 'Combat';
        this.actionEnabled = false;
        this.playerGoesFirst = ensurePlayerFirst || Random.chance(50);
        this.switchState(PlayerStateMachine.COMBAT_SYNC);
        // When the state is switched, all mobs will try to make their last move,
        // Calling "checkCombatReady" after acting
        return 0;
    },

    checkCombatReady: function(){
        // Sync all enemies, make sure they are ready for TBS.
        if (this.state === PlayerStateMachine.COMBAT){
            return;
        }
        if (this.executingAction) {
            // Mobs controlled by the player don't count as active, wait for them too
            this.combatWaitingForPlayer = true;
            return;
        }
        if (!this.player.world.isMobActive()){ // TODO: Change for this.currentWorld
            this._combatStarted();
        }
    },

    _combatStarted: function(){
        // Eventually, the player's "act" function will be called,
        // And action will be enabled.
        this.switchState(PlayerStateMachine.COMBAT);
        this.player.world.sortForCombat(this.playerGoesFirst);
        this.player.world.actNext();
    },

    /*
     * Whenever combat ends, we need to make sure the actors are back
     * into the "real time" mode and the UI is given back to the player
     * to control.
     */
    endCombat: function () {
        if (this.state !== PlayerStateMachine.COMBAT){
            return;
        }
        OAX6.UI.modeLabel.text = 'Exploration';
        // Drop the last battle line ("Mob: action"), it is stale once combat is over
        OAX6.UI.clearMessage();
        this.switchState(PlayerStateMachine.WORLD);
        // Give control back to the player first, the active mob isn't activated
        OAX6.UI.setActiveMob(this.player);
        OAX6.UI.updateFOV();
        this.player.world.activateAll();
        this.enableAction();
    },

    dropItem: function() {
        var item = this.selectedItem;
        if (!item) {
            return;
        }
        this.clearActionCallback();
        return this._selectDirection('Drop').then(dir => {
            if (dir !== null) {
                const activeMob = OAX6.UI.activeMob || this.player;
                const previousContainer = item.container;
                const previousMobInventoryWindow = item.currentMobInventoryWindow; // Removing the item clears it
                previousContainer.removeItem(item);
                const dropped = activeMob.tryDrop(item, {x: activeMob.x + dir.x, y: activeMob.y + dir.y });
                if (dropped) {
                    if (previousContainer && previousContainer.currentContainerWindow) {
                        previousContainer.currentContainerWindow.refresh();
                    } else if (previousMobInventoryWindow){
                        previousMobInventoryWindow.refresh();
                    }
                }
                this.selectedItem = false;
            }
            this.resetState();
        });
    },

    lookAtInventoryItem: function() {
        var item = this.selectedItem;
        if (!item) {
            return;
        }
        this.clearActionCallback();
        this.clearDirectionCallback();
        PlayerStateMachine.switchState(PlayerStateMachine.LOOK_BOX);
        const shown = this.__lookAtItem(item);
        this.__lookCommandAftermath(shown);
    },

    useInventoryItem: function() {
        var item = this.selectedItem;
        if (!item) {
            return;
        }
        this.clearActionCallback();
        return this.useItem(OAX6.UI.activeMob, item);
    },

    useItem: function (mob, item) {
        return Promise.resolve()
        .then(() => {
            if (item.def.useOnSelf) {
                return { x: 0, y: 0 };
            } else {
                return this._selectDirection('Use');
            }
        }).then(dir => {
            if (dir !== null) {
                mob.useItemOnDirection(dir.x, dir.y, item);
            }
            if (this.state == PlayerStateMachine.TARGETTING) {
                this.resetState();
            }
        });
    },

    itemClicked: function (item, leftClick, rightClick) {
        if (!this.actionEnabled) { return; }
        const activeMob = OAX6.UI.activeMob || this.player;
        switch (this.state) {
            case PlayerStateMachine.WORLD:
                if (rightClick) {
                    OAX6.PlayerStateMachine.lookMouseCommand({x: item.x, y: item.y}); 
                } else {
                    if (item.isContainer() && activeMob.canReach(item)) {
                        OAX6.UI.showContainerForItem(item);
                        PlayerStateMachine.switchState(PlayerStateMachine.ITEM_TRANSFERRING);
                    }
                }
                break;
            case PlayerStateMachine.ITEM_TRANSFERRING:
                this.selectedItem = item;
                if (item.isContainer() && (!item.isOnFloor || activeMob.canReach(item))) {
                    OAX6.UI.showContainerForItem(item);
                }
                break;
            default:
                break;

        }
    },

    itemDoubleClicked: function (item, leftClick, rightClick) {
        if (!this.actionEnabled) { return; }
        switch (this.state) {
            case PlayerStateMachine.WORLD: case PlayerStateMachine.ITEM_TRANSFERRING:
                if (leftClick) {
                    this.useItem(OAX6.UI.activeMob, item); // TODO: Who is using it?
                }
                break;
            default:
                break;
        }
    },

    update: function() {
        if (!this.actionEnabled) { return; }

        this.updateCursorPosition();

        switch (this.state) {
            case PlayerStateMachine.TITLE:
                this.updateTitleAction();
                break;
            case PlayerStateMachine.WORLD:
            case PlayerStateMachine.COMBAT:
                this.updateWorldAction();
                break;

            case PlayerStateMachine.DIALOG:
                this.updateDialogAction();
                break;

            case PlayerStateMachine.MESSAGE_BOX:
                this.updateMessageBoxAction();
                break;

            case PlayerStateMachine.ITEM_TRANSFERRING:
                this.updateInventoryAction();
                break;
            case PlayerStateMachine.MUSIC:
                this.updateMusicAction();
                break;
            case PlayerStateMachine.REST_PROMPT:
                this.updateRestPromptAction();
                break;

        }
    },

    /**
     * @returns true once the player is dead, see Mob.checkForGameOver
     */
    isGameOver: function() {
        return this.player.dead;
    },

    allowMobsActing() {
        switch (this.state) {
            case PlayerStateMachine.WORLD:
            case PlayerStateMachine.COMBAT:
            case PlayerStateMachine.COMBAT_SYNC: // Note: Must check if needed.
                return true;
        }
        return false;
    },

    allowConversation() {
        switch (this.state) {
            case PlayerStateMachine.WORLD:
                return true;
        }
        return false;
    },

    clickOnDoor(door) {
        const {activeMob} = OAX6.UI;
        if (this.state == PlayerStateMachine.WORLD) {
            if (!door.inRange(activeMob)) {
                OAX6.UI.showMessage("Too far");
                return;
            }
            activeMob.useInPosition(door.x, door.y);
        } else if (this.state == PlayerStateMachine.FLOATING_ITEM) {
            if (!door.inRange(activeMob)) {
                OAX6.UI.showMessage("Too far");
                Inventory.resetFloatingItem();
                return;
            }
            activeMob.useItemInPosition(door.x, door.y, Inventory.useItemOn);
            Inventory.resetFloatingItem();
        }
    },

    clickOnMob(mob, leftClick, rightClick) {
        if (this.state !== PlayerStateMachine.WORLD && this.state !== PlayerStateMachine.ITEM_TRANSFERRING){
            return;
        }
        if (rightClick) {
            this.lookMouseCommand({x: mob.x, y: mob.y}); 
        } else if (leftClick) {
            if (mob == OAX6.UI.player) {
                this.activateInventory(0);
            } else if (mob.isPartyMember()){
                const partyMemberIndex = OAX6.UI.player.party.indexOf(mob);
                this.activateInventory(partyMemberIndex + 1);
            }
        }
    },

    activateFloatingItem() {
        this.switchState(PlayerStateMachine.FLOATING_ITEM);
        this.clearActionCallback();
        this.clearDirectionCallback();
        this.setActionCallback((cancelled) => {
            if (cancelled) {
                this.clearActionCallback();
                Inventory.resetFloatingItem();
            }
        });
    },

    activateSoloMode(partyMemberIndex) {
        this.soloMode = true;
        this.player.deactivateParty();
        if (partyMemberIndex == 0) {
            OAX6.UI.setActiveMob(OAX6.UI.player);
        } else {
            OAX6.UI.setActiveMob(OAX6.UI.player.party[partyMemberIndex - 1]);
        }
        OAX6.UI.showMessage("Solo Mode activated for " + OAX6.UI.activeMob.getDescription());
        OAX6.UI.updateFOV();
        // It might be in the middle of a step, can't be controlled until it's over
        this.actionEnabled = false;
        return OAX6.UI.waitForTween(OAX6.UI.activeMob.sprite);
    },
    activatePartyMode() {
        this.soloMode = false;
        OAX6.UI.showMessage("Party Mode activated");
        OAX6.UI.setActiveMob(OAX6.UI.player);
        this.player.activateParty();
        OAX6.UI.updateFOV();
    },
    canDragItems() {
        return this.state == PlayerStateMachine.WORLD || this.state == PlayerStateMachine.ITEM_TRANSFERRING;
    }
};

module.exports = PlayerStateMachine;