import { BALANCE } from "../config/balance.js";
import { applyGraphicsPreset, createGraphicsState } from "../config/graphics.js";
import { getItemDef } from "../config/items.js";
import { SKINS, getSkinById } from "../config/skins.js";
import { TEXTS } from "../config/texts_de.js";
import { AssetManager } from "./assets.js";
import { InputManager } from "./input.js";
import { LightingSystem } from "./lighting.js";
import { GameRenderer } from "./renderer.js";
import { clamp, dist, hasLineOfSight, angleDiff, rectsOverlap } from "./math.js";
import { createYachtMap, getSolidRects, getVisionBlockers, getZoneAt } from "../world/yachtMap.js";
import { Pathfinder } from "../world/pathfinding.js";
import { TeacherAI } from "../ai/teacherAI.js";
import { AudioManager } from "../audio/audio.js";
import { UIManager } from "../ui/ui.js";

const STORAGE_KEY = "five_nights_stoecker_settings_v1";

/**
 * Hauptklasse: Spielschleife, Physik, Inventar, Stromausfall, Kameras, QTE, Debug & Persistenz.
 */
export class Game {
    constructor() {
        this.canvas = document.getElementById("gameCanvas");
        this.ctx = this.canvas.getContext("2d");

        this.settings = this.loadSettings();
        this.assets = new AssetManager();
        this.input = new InputManager(this.canvas);
        this.audio = new AudioManager();
        this.audio.setMuted(this.settings.muted);
        this.lighting = new LightingSystem();
        this.renderer = new GameRenderer(this.assets, this.lighting);
        this.graphics = createGraphicsState("high");
        this.viewW = window.innerWidth;
        this.viewH = window.innerHeight;
        this.ui = new UIManager(this);

        this.mode = "menu"; // menu | playing | paused | nightComplete | qte | revive | gameOver | victory
        this.debugMode = false;
        this.time = 0;
        this.lastFrame = 0;
        this.shakeTimer = 0;
        this.shakeAmp = 0;

        this.resize();
        window.addEventListener("resize", () => this.resize());

        this.initRun();

        this.assets.preloadAll().then(() => {
            this.ui.syncSettings(this.settings);
            this.ui.syncGraphics(this.graphics);
            this.ui.renderSkinsModal();
            this.ui.showScreen("menu");
            requestAnimationFrame((ts) => this.loop(ts));
        });
    }

    loadSettings() {
        const defaults = {
            difficulty: "leicht",
            muted: false,
            playerSkin: SKINS.player[0].id,
            teacherSkin: SKINS.teacher[0].id
        };
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return defaults;
            const parsed = JSON.parse(raw);
            return { ...defaults, ...parsed };
        } catch {
            return defaults;
        }
    }

    saveSettings() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
        } catch {
            // ignorieren
        }
    }

    getDifficultyCfg() {
        return BALANCE.difficulties[this.settings.difficulty] || BALANCE.difficulties.leicht;
    }

    resize() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const dprCap = this.graphics ? this.graphics.dprCap : 1.5;
        const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
        this.viewW = w;
        this.viewH = h;
        this.canvas.width = Math.max(1, Math.round(w * dpr));
        this.canvas.height = Math.max(1, Math.round(h * dpr));
        this.canvas.style.width = `${w}px`;
        this.canvas.style.height = `${h}px`;
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    setGraphicsPreset(presetId) {
        applyGraphicsPreset(this.graphics, presetId);
        this.resize();
        this.ui.syncGraphics(this.graphics);
    }

    toggleGraphicsOption(key) {
        if (typeof this.graphics[key] !== "boolean") return;
        this.graphics[key] = !this.graphics[key];
        this.ui.syncGraphics(this.graphics);
    }

    initRun() {
        this.diffCfg = this.getDifficultyCfg();
        this.map = createYachtMap();
        this.pathfinder = new Pathfinder(this.map);
        this.teacher = new TeacherAI(this.map, this.pathfinder, this.diffCfg, this.audio);

        this.currentNight = 1;
        this.unlockedMaxZone = 1;
        this.revivesLeft = this.diffCfg.revives;

        this.powerOn = true;
        this.powerRepairTimer = 0;
        this.audio.setPowerOutMood(false);

        this.bullets = [];
        this.splats = [];
        this.bananas = [];
        this.particles = [];
        this.renderer.resetVisuals();
        this.radio = {
            placed: false,
            active: false,
            x: 0,
            y: 0,
            playTimer: 0,
            pulseTimer: 0,
            batteries: 0
        };

        this.player = {
            x: this.map.playerSpawn.x,
            y: this.map.playerSpawn.y,
            z: 0,
            vz: 0,
            isJumping: false,
            flipX: false,
            aimAngle: 0,
            isMoving: false,
            crouching: false,
            inBox: false,
            flashlightOn: false,
            nvgOn: false,
            stamina: BALANCE.player.maxStamina,
            exhausted: false,
            dashTimer: 0,
            dashCooldown: 0,
            dashDirX: 0,
            dashDirY: 0,
            poopCooldown: 0,
            poopCooldown: 0,
            voiceLine: "",
            voiceTimer: 0,
            voiceCooldown: 0,
            poopLineIndex: 0,

            hitFlashTimer: 0,
            walkPhase: 0,
            stepTimer: 0,
            noiseTimer: 0,
            // Laufende E-Aktion (Kiste, Brecheisen, Kabel)
            actionType: null,
            actionTarget: null,
            actionTimer: 0,
            actionDuration: 0,
            // Inventar (8 Slots + separater Schlüsselbund)
            hotbar: Array(BALANCE.player.hotbarSlots).fill(null),
            selectedSlot: 0,
            keyring: new Set(),
            activeItemId: "kaka",
            getHitbox: (cx = this.player.x, cy = this.player.y) => ({
                x: cx - BALANCE.player.hitboxW / 2,
                y: cy - BALANCE.player.hitboxH / 2,
                w: BALANCE.player.hitboxW,
                h: BALANCE.player.hitboxH
            })
        };

        // Start-Kaka (begrenzt mit Cooldown!)
        this.player.hotbar[0] = { id: "kaka", count: BALANCE.items.poopStartAmmo };

        this.camera = {
            x: clamp(this.player.x - this.viewW / 2, 0, Math.max(0, this.map.width - this.viewW)),
            y: clamp(this.player.y - this.viewH / 2, 0, Math.max(0, this.map.height - this.viewH))
        };

        this.qte = {
            active: false,
            progress: 0,
            timeLeft: 0,
            maxTime: 5
        };

        this.interactTarget = null;
        this.activePrompt = null;
        this.pendingNightComplete = null;
        this.ui.updateHotbar(this.player, this.radio);
        this.ui.updateHUD(this);
    }

    startGame() {
        this.audio.unlock();
        this.initRun();
        this.mode = "playing";
        this.ui.showScreen(null);
        this.ui.showToast(TEXTS.zones[1], "info");
    }

    setDifficulty(diffId) {
        if (!BALANCE.difficulties[diffId]) return;
        this.settings.difficulty = diffId;
        this.saveSettings();
        this.ui.syncSettings(this.settings);
    }

    toggleMute() {
        this.audio.unlock();
        this.settings.muted = !this.settings.muted;
        this.audio.setMuted(this.settings.muted);
        this.saveSettings();
        this.ui.syncSettings(this.settings);
    }

    selectSkin(role, skinId) {
        if (role === "player") this.settings.playerSkin = skinId;
        if (role === "teacher") this.settings.teacherSkin = skinId;
        this.saveSettings();
        this.ui.renderSkinsModal();
    }

    togglePause() {
        if (this.mode === "playing") {
            this.mode = "paused";
            this.ui.showScreen("pause");
        } else if (this.mode === "paused") {
            this.mode = "playing";
            this.ui.showScreen(null);
        }
    }

    returnToMenu() {
        this.mode = "menu";
        this.debugMode = false;
        this.ui.setDebugVisible(false);
        this.ui.showScreen("menu");
    }

    continueAfterNight() {
        if (this.mode !== "nightComplete") return;
        this.mode = "playing";
        this.ui.showScreen(null);
        const zoneText = TEXTS.zones[this.currentNight];
        if (zoneText) this.ui.showToast(zoneText, "info");
    }

    continueAfterRevive() {
        if (this.mode !== "revive") return;
        this.mode = "playing";
        this.ui.showScreen(null);
    }

    triggerShake(amp = 6, duration = 0.22) {
        this.shakeAmp = amp;
        this.shakeTimer = duration;
    }

    // ------------------------------------------------------------
    // INVENTAR-HILFSFUNKTIONEN
    // ------------------------------------------------------------
    hasItem(itemId) {
        if (this.player.keyring.has(itemId)) return true;
        return this.player.hotbar.some((s) => s && s.id === itemId && s.count > 0);
    }

    countItem(itemId) {
        let total = 0;
        for (const s of this.player.hotbar) {
            if (s && s.id === itemId) total += s.count;
        }
        return total;
    }

    addItem(itemId, count = 1, silent = false) {
        const def = getItemDef(itemId);

        // Schlüssel gehen immer an den Schlüsselbund (kein Slot-Blockieren!)
        if (def.category === "key") {
            this.player.keyring.add(itemId);
            if (!silent) {
                this.audio.playKeyPickup();
                this.ui.showToast(TEXTS.toasts.pickedUp.replace("{item}", def.name), "key");
            }
            this.ui.updateHotbar(this.player, this.radio);
            return true;
        }

        // Batterie direkt in den Rekorder laden, wenn vorhanden
        if (itemId === "batterie" && this.hasItem("radio")) {
            const need = BALANCE.items.radioBatteriesRequired - this.radio.batteries;
            if (need > 0) {
                const insert = Math.min(need, count);
                this.radio.batteries += insert;
                count -= insert;
                if (!silent) {
                    this.audio.playPickup();
                    this.ui.showToast(
                        TEXTS.toasts.batteryInserted.replace("{n}", String(this.radio.batteries)),
                        "good"
                    );
                }
                this.ui.updateHotbar(this.player, this.radio);
                if (count <= 0) return true;
            }
        }

        // Stapelbare Items auffüllen
        if (def.stackable) {
            const existing = this.player.hotbar.find((s) => s && s.id === itemId);
            if (existing) {
                const max = def.maxStack || 9;
                const room = max - existing.count;
                if (room > 0) {
                    const add = Math.min(room, count);
                    existing.count += add;
                    if (!silent) {
                        this.audio.playPickup();
                        this.ui.showToast(TEXTS.toasts.pickedUp.replace("{item}", def.name), "good");
                    }
                    this.ui.updateHotbar(this.player, this.radio);
                    return true;
                }
            }
        }

        // Freien Slot suchen
        const emptyIdx = this.player.hotbar.findIndex((s) => s === null);
        if (emptyIdx === -1) {
            if (!silent) this.ui.showToast(TEXTS.toasts.inventoryFull, "warn");
            return false;
        }

        const amount = def.stackable ? Math.min(def.maxStack || 9, count) : 1;
        this.player.hotbar[emptyIdx] = { id: itemId, count: amount };

        // Falls Rekorder aufgenommen wurde -> bereits eingesammelte Batterien automatisch einsetzen!
        if (itemId === "radio") {
            const batSlotIdx = this.player.hotbar.findIndex((s) => s && s.id === "batterie");
            if (batSlotIdx !== -1) {
                const bats = this.player.hotbar[batSlotIdx];
                const move = Math.min(BALANCE.items.radioBatteriesRequired - this.radio.batteries, bats.count);
                this.radio.batteries += move;
                bats.count -= move;
                if (bats.count <= 0) this.player.hotbar[batSlotIdx] = null;
            }
        }

        if (!silent) {
            this.audio.playPickup();
            this.ui.showToast(TEXTS.toasts.pickedUp.replace("{item}", def.name), "good");
        }
        this.ui.updateHotbar(this.player, this.radio);
        return true;
    }

    consumeItem(itemId, count = 1) {
        for (let i = 0; i < this.player.hotbar.length; i++) {
            const s = this.player.hotbar[i];
            if (!s || s.id !== itemId) continue;
            s.count -= count;
            if (s.count <= 0) {
                // Gear-Status zurücksetzen falls entfernt
                if (itemId === "box") this.player.inBox = false;
                if (itemId === "flashlight") this.player.flashlightOn = false;
                if (itemId === "nvg") this.player.nvgOn = false;
                this.player.hotbar[i] = null;
            }
            this.ui.updateHotbar(this.player, this.radio);
            return true;
        }
        return false;
    }

    selectSlot(idx) {
        const total = BALANCE.player.hotbarSlots;
        this.player.selectedSlot = ((idx % total) + total) % total;
        const slot = this.player.hotbar[this.player.selectedSlot];
        this.player.activeItemId = slot ? slot.id : null;
        this.ui.updateHotbar(this.player, this.radio);
    }

    // ------------------------------------------------------------
    // HAUPTSCHLEIFE
    // ------------------------------------------------------------
    loop(timestamp) {
        if (!this.lastFrame) this.lastFrame = timestamp;
        const rawDt = (timestamp - this.lastFrame) / 1000;
        this.lastFrame = timestamp;
        const dt = Math.min(0.05, Math.max(0.001, rawDt));

        this.handleGlobalKeys();

        if (this.mode === "playing") {
            this.updatePlaying(dt);
        } else if (this.mode === "qte") {
            this.updateQTE(dt);
        } else if (this.mode === "menu") {
            this.time += dt;
            // Sanfte Hintergrund-Kamerafahrt auf der Yacht im Hauptmenü
            this.camera.x = 120 + Math.sin(this.time * 0.12) * 180 + 180;
            this.camera.y = 440 + Math.cos(this.time * 0.1) * 90;
        }

        if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        const shakeOffset =
            this.shakeTimer > 0
                ? {
                      x: (Math.random() - 0.5) * this.shakeAmp * 2,
                      y: (Math.random() - 0.5) * this.shakeAmp * 2
                  }
                : { x: 0, y: 0 };

        const playerSkin = getSkinById("player", this.settings.playerSkin);
        const teacherSkin = getSkinById("teacher", this.settings.teacherSkin);

        this.renderer.render(this.ctx, this.viewW, this.viewH, {
            map: this.map,
            player: this.player,
            teacher: this.teacher,
            camera: this.camera,
            time: this.time,
            powerOn: this.powerOn,
            bullets: this.bullets,
            splats: this.splats,
            bananas: this.bananas,
            radio: this.radio,
            particles: this.particles,
            playerSkin,
            teacherSkin,
            debugMode: this.debugMode,
            pathfinder: this.pathfinder,
            activePrompt: this.mode === "playing" ? this.activePrompt : null,
            interactTarget: this.mode === "playing" ? this.interactTarget : null,
            shakeOffset,
            mode: this.mode,
            mouseX: this.input.mouseX,
            mouseY: this.input.mouseY,
            graphics: this.graphics
        });

        this.input.endFrame();
        requestAnimationFrame((ts) => this.loop(ts));
    }

    handleGlobalKeys() {
        // Taste 1 = Debug-Modus (jederzeit im Spiel umschaltbar)
        if (this.input.wasPressed("Digit1")) {
            this.debugMode = !this.debugMode;
            this.ui.setDebugVisible(this.debugMode);
            this.ui.showToast(this.debugMode ? TEXTS.toasts.debugOn : TEXTS.toasts.debugOff, "info");
        }

        if (this.input.wasPressed("Escape", "KeyP")) {
            if (this.mode === "playing" || this.mode === "paused") {
                this.togglePause();
            }
        }
    }

    updatePlaying(dt) {
        this.time += dt;
        const p = this.player;

        // Slot-Wechsel über Mausrad
        const wheel = this.input.consumeWheel();
        if (wheel !== 0) {
            this.selectSlot(p.selectedSlot + wheel);
        }
        const activeSlot = p.hotbar[p.selectedSlot];
        p.activeItemId = activeSlot ? activeSlot.id : null;

        // Zielwinkel zur Maus
        const worldMouseX = this.input.mouseX + this.camera.x;
        const worldMouseY = this.input.mouseY + this.camera.y;
        p.aimAngle = Math.atan2(worldMouseY - (p.y - 16), worldMouseX - p.x);

        // Cooldowns
        if (p.poopCooldown > 0) p.poopCooldown = Math.max(0, p.poopCooldown - dt);
        if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
        if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
        if (p.voiceTimer > 0) p.voiceTimer = Math.max(0, p.voiceTimer - dt);
        if (p.voiceCooldown > 0) p.voiceCooldown = Math.max(0, p.voiceCooldown - dt);

        // Sprung (Leertaste)
        if (this.input.wasPressed("Space") && !p.isJumping) {
            p.vz = BALANCE.player.jumpVelocity;
            p.isJumping = true;
            this.audio.playJump();
        }
        if (p.isJumping) {
            p.z += p.vz * dt;
            p.vz -= BALANCE.player.gravity * dt;
            if (p.z <= 0) {
                p.z = 0;
                p.vz = 0;
                p.isJumping = false;
                this.teacher.hearNoise(p.x, p.y, BALANCE.player.noiseJumpLand, "jump");
            }
        }

        // Schleichen (Strg oder C)
        p.crouching = this.input.isDown("ControlLeft", "ControlRight", "KeyC");

        // Dash (Q oder F)
        if (
            this.input.wasPressed("KeyQ", "KeyF") &&
            p.dashCooldown <= 0 &&
            !p.exhausted &&
            !p.inBox &&
            p.stamina >= BALANCE.player.dashStaminaCost
        ) {
            let ix = 0,
                iy = 0;
            if (this.input.isDown("KeyW", "ArrowUp")) iy -= 1;
            if (this.input.isDown("KeyS", "ArrowDown")) iy += 1;
            if (this.input.isDown("KeyA", "ArrowLeft")) ix -= 1;
            if (this.input.isDown("KeyD", "ArrowRight")) ix += 1;
            const len = Math.hypot(ix, iy);
            if (len > 0) {
                p.dashDirX = ix / len;
                p.dashDirY = iy / len;
            } else {
                p.dashDirX = Math.cos(p.aimAngle);
                p.dashDirY = Math.sin(p.aimAngle);
            }
            p.dashTimer = BALANCE.player.dashDuration;
            p.dashCooldown = BALANCE.player.dashCooldown;
            p.stamina = Math.max(0, p.stamina - BALANCE.player.dashStaminaCost);
            this.audio.playDash();
            this.teacher.hearNoise(p.x, p.y, BALANCE.player.noiseDash, "dash");
            this.spawnParticles(p.x, p.y, "#bae6fd", 8, 90);
        }

        // Bewegung
        let mdx = 0,
            mdy = 0;
        if (this.input.isDown("KeyW", "ArrowUp")) mdy -= 1;
        if (this.input.isDown("KeyS", "ArrowDown")) mdy += 1;
        if (this.input.isDown("KeyA", "ArrowLeft")) {
            mdx -= 1;
            p.flipX = true;
        }
        if (this.input.isDown("KeyD", "ArrowRight")) {
            mdx += 1;
            p.flipX = false;
        }

        const wantSprint =
            this.input.isDown("ShiftLeft", "ShiftRight") && (mdx !== 0 || mdy !== 0) && !p.crouching && !p.inBox;
        let sprinting = false;
        if (wantSprint && !p.exhausted && p.stamina > 0) {
            sprinting = true;
            p.stamina = Math.max(0, p.stamina - BALANCE.player.staminaDrainPerSec * dt);
            if (p.stamina <= 0) p.exhausted = true;
        } else {
            const regen =
                BALANCE.player.staminaRegenPerSec * (p.exhausted ? BALANCE.player.staminaRegenExhaustedMult : 1);
            p.stamina = Math.min(BALANCE.player.maxStamina, p.stamina + regen * dt);
            if (p.exhausted && p.stamina >= BALANCE.player.exhaustedRecoveryThreshold) {
                p.exhausted = false;
            }
        }

        // Laufende Aktion abbrechen falls der Spieler wegläuft
        if ((mdx !== 0 || mdy !== 0) && p.actionTimer > 0) {
            p.actionTimer = 0;
            p.actionType = null;
            p.actionTarget = null;
        }

        if (p.dashTimer > 0) {
            p.dashTimer -= dt;
            this.movePlayer(p.dashDirX * BALANCE.player.dashSpeed * dt, p.dashDirY * BALANCE.player.dashSpeed * dt);
            p.isMoving = true;
        } else if (mdx !== 0 || mdy !== 0) {
            const len = Math.hypot(mdx, mdy);
            let spd = BALANCE.player.walkSpeed;
            if (p.inBox) spd = BALANCE.player.boxSpeed;
            else if (p.crouching) spd = BALANCE.player.crouchSpeed;
            else if (sprinting) spd = BALANCE.player.sprintSpeed;

            this.movePlayer((mdx / len) * spd * dt, (mdy / len) * spd * dt);
            p.isMoving = true;
            p.walkPhase += dt * (spd / 26);

            p.stepTimer -= dt;
            if (p.stepTimer <= 0) {
                p.stepTimer = sprinting ? 0.26 : p.crouching || p.inBox ? 0.56 : 0.39;
                this.audio.playStep(false, p.crouching);
                const noise = sprinting
                    ? BALANCE.player.noiseSprint
                    : p.crouching || p.inBox
                      ? BALANCE.player.noiseCrouch
                      : BALANCE.player.noiseWalk;
                this.teacher.hearNoise(p.x, p.y, noise, "step");
            }
        } else {
            p.isMoving = false;
        }

        // LKS: Aktives Item benutzen / werfen
        if (this.input.consumeLeftClick()) {
            this.useActiveItem();
        }

        // Interaktionsziel suchen & E verarbeiten
        this.updateInteraction(dt);

        // Kamera weich folgen
        const targetCamX = clamp(p.x - this.viewW / 2, 0, Math.max(0, this.map.width - this.viewW));
        const targetCamY = clamp(p.y - this.viewH / 2, 0, Math.max(0, this.map.height - this.viewH));
        this.camera.x += (targetCamX - this.camera.x) * clamp(dt * 8, 0, 1);
        this.camera.y += (targetCamY - this.camera.y) * clamp(dt * 8, 0, 1);

        // Stromausfall-Timer
        if (!this.powerOn && this.powerRepairTimer > 0) {
            this.powerRepairTimer = Math.max(0, this.powerRepairTimer - dt);
        }

        // Sicherheitskameras
        this.updateCameras(dt);

        // Kassettenrekorder
        this.updateRadio(dt);

        // Frau Stöcker KI
        this.teacher.update(dt, {
            player: p,
            powerOn: this.powerOn,
            powerRepairTimer: this.powerRepairTimer,
            unlockedMaxZone: this.unlockedMaxZone,
            radio: this.radio,
            onPowerRestored: () => this.restorePower(),
            onRadioTurnedOff: () => this.stopRadio(true)
        });

        // Projektile, Kleckse, Bananenfallen, Partikel
        this.updateBulletsAndTraps(dt);

        // Fang-Prüfung
        const dTeacher = dist(p.x, p.y, this.teacher.x, this.teacher.y);
        if (
            dTeacher < BALANCE.teacher.captureDistance &&
            p.z < 26 &&
            this.teacher.state !== "STUNNED" &&
            this.teacher.captureCooldown <= 0
        ) {
            this.handlePlayerCaptured();
        }

        // HUD aktualisieren
        this.ui.updateHUD(this);
    }

    movePlayer(dx, dy) {
        const solids = getSolidRects(this.map, true, true);
        const nx = this.player.x + dx;
        const hbX = this.player.getHitbox(nx, this.player.y);
        let hitX = false;
        for (const s of solids) {
            if (rectsOverlap(hbX, s)) {
                hitX = true;
                break;
            }
        }
        if (!hitX) this.player.x = nx;

        const ny = this.player.y + dy;
        const hbY = this.player.getHitbox(this.player.x, ny);
        let hitY = false;
        for (const s of solids) {
            if (rectsOverlap(hbY, s)) {
                hitY = true;
                break;
            }
        }
        if (!hitY) this.player.y = ny;

        // Sicherheitsgrenzen (Yacht-Rumpf)
        this.player.x = clamp(this.player.x, 108, this.map.width - 108);
        this.player.y = clamp(this.player.y, 108, this.map.height - 108);
    }
    sayPlayerPoopLine() {
        const lines = TEXTS.playerLines?.poopThrow;
        if (!lines || lines.length === 0) return;
        if (this.player.voiceCooldown > 0) return;

        const idx = this.player.poopLineIndex % lines.length;
        this.player.voiceLine = lines[idx];
        this.player.poopLineIndex = (idx + 1) % lines.length;
        this.player.voiceTimer = 2.6;
        this.player.voiceCooldown = 1.0;
    }

    useActiveItem() {
        const p = this.player;
        const id = p.activeItemId;
        if (!id) return;

        if (id === "kaka") {
            if (p.poopCooldown > 0) return;
            if (this.countItem("kaka") <= 0) {
                this.ui.showToast(TEXTS.toasts.poopEmpty, "warn");
                return;
            }
            this.consumeItem("kaka", 1);
            p.poopCooldown = BALANCE.items.poopCooldown;
            this.audio.playPoopThrow();
            this.sayPlayerPoopLine();
            this.bullets.push({
                x: p.x,
                y: p.y - 12,
                z: -16,
                vz: BALANCE.items.poopArcVz,
                vx: Math.cos(p.aimAngle) * BALANCE.items.poopSpeed,
                vy: Math.sin(p.aimAngle) * BALANCE.items.poopSpeed,
                rotation: 0,
                rotSpeed: (Math.random() - 0.5) * 14,
                active: true
            });
            return;
        }

        if (id === "banane") {
            this.consumeItem("banane", 1);
            this.bananas.push({ x: p.x, y: p.y + 8 });
            this.audio.playPickup();
            this.ui.showToast(TEXTS.toasts.bananaPlaced, "good");
            return;
        }

        if (id === "schlaeger") {
            // Nahkampf-Schlag falls direkt vor Frau Stöcker
            if (dist(p.x, p.y, this.teacher.x, this.teacher.y) < 110 && this.teacher.state !== "STUNNED") {
                this.consumeItem("schlaeger", 1);
                this.teacher.stun(BALANCE.items.batStunDuration, "bat");
                this.audio.playBatBonk();
                this.triggerShake(9, 0.28);
                this.spawnParticles(this.teacher.x, this.teacher.y - 24, "#facc15", 16, 150);
                this.ui.showToast(TEXTS.toasts.batSaved, "good");
            }
            return;
        }

        if (id === "flashlight") {
            p.flashlightOn = !p.flashlightOn;
            this.audio.playToggleClick();
            this.ui.updateHotbar(this.player, this.radio);
            this.ui.showToast(p.flashlightOn ? TEXTS.toasts.flashlightOn : TEXTS.toasts.flashlightOff, "info");
            return;
        }

        if (id === "nvg") {
            p.nvgOn = !p.nvgOn;
            this.audio.playToggleClick();
            this.ui.updateHotbar(this.player, this.radio);
            this.ui.showToast(p.nvgOn ? TEXTS.toasts.nvgOn : TEXTS.toasts.nvgOff, "info");
            return;
        }

        if (id === "box") {
            p.inBox = !p.inBox;
            this.audio.playToggleClick();
            this.ui.updateHotbar(this.player, this.radio);
            this.ui.showToast(p.inBox ? TEXTS.toasts.boxOn : TEXTS.toasts.boxOff, "info");
            return;
        }

        if (id === "radio") {
            if (this.radio.batteries < BALANCE.items.radioBatteriesRequired) {
                const need = BALANCE.items.radioBatteriesRequired - this.radio.batteries;
                this.ui.showToast(TEXTS.prompts.radioNeedBat.replace("{n}", String(need)), "warn");
                return;
            }
            this.consumeItem("radio", 1);
            this.radio.placed = true;
            this.radio.active = true;
            this.radio.x = p.x;
            this.radio.y = p.y + 8;
            this.radio.playTimer = BALANCE.items.radioPlayDuration;
            this.radio.pulseTimer = 0;
            this.audio.playRadioPulse();
            this.teacher.hearNoise(this.radio.x, this.radio.y, BALANCE.items.radioLureRadius, "radio");
            this.ui.showToast(TEXTS.toasts.radioStarted, "good");
        }
    }

    updateInteraction(dt) {
        const p = this.player;
        const range = BALANCE.player.interactRange;

        // Laufende Aktion (Kiste, Brecheisen, Kabelschneiden)
        if (p.actionTimer > 0) {
            p.actionTimer -= dt;
            if (p.actionTimer <= 0) {
                this.completeAction(p.actionType, p.actionTarget);
                p.actionType = null;
                p.actionTarget = null;
            }
            return;
        }

        let best = null;
        let bestDist = range;

        // 1) Rettungsboot (Sieg!)
        const lb = this.map.lifeboat;
        const lbx = lb.x + lb.w / 2;
        const lby = lb.y + lb.h / 2;
        const dBoat = dist(p.x, p.y, lbx, lby);
        if (dBoat < 145) {
            best = {
                type: "lifeboat",
                ref: lb,
                x: lbx,
                y: lb.y,
                text: TEXTS.prompts.escapeBoat,
                color: "#22c55e"
            };
            bestDist = 0;
        }

        // 2) Boden-Pickups
        for (const pk of this.map.pickups) {
            if (pk.taken) continue;
            const d = dist(p.x, p.y, pk.x, pk.y);
            if (d < bestDist) {
                bestDist = d;
                best = {
                    type: "pickup",
                    ref: pk,
                    x: pk.x,
                    y: pk.y,
                    text: TEXTS.prompts.pickup.replace("{item}", getItemDef(pk.itemId).name),
                    color: "#38bdf8"
                };
            }
        }

        // 3) Kisten (AUCH IM PAPPKARTON benutzbar!)
        for (const c of this.map.crates) {
            if (c.opened) continue;
            const cx = c.x + c.w / 2;
            const cy = c.y + c.h / 2;
            const d = dist(p.x, p.y, cx, cy);
            if (d < bestDist) {
                bestDist = d;
                best = {
                    type: "crate",
                    ref: c,
                    x: cx,
                    y: c.y,
                    text: TEXTS.prompts.openCrate,
                    color: "#facc15"
                };
            }
        }

        // 4) Elektroschaltkasten
        const fb = this.map.fusebox;
        const fbx = fb.x + fb.w / 2;
        const fby = fb.y + fb.h / 2;
        const dFuse = dist(p.x, p.y, fbx, fby);
        if (dFuse < bestDist) {
            let text = TEXTS.prompts.fuseboxOk;
            let color = "#94a3b8";
            if (!fb.unlocked) {
                text = this.hasItem("key_power") ? "[E] Schaltkasten aufschließen" : TEXTS.prompts.fuseboxLocked;
                color = this.hasItem("key_power") ? "#facc15" : "#ef4444";
            } else if (!fb.wiresCut) {
                text = this.hasItem("cutters") ? TEXTS.prompts.fuseboxCut : TEXTS.prompts.fuseboxOpenNeedCutters;
                color = this.hasItem("cutters") ? "#38bdf8" : "#f59e0b";
            } else {
                text = TEXTS.prompts.fuseboxCutDone;
            }
            bestDist = dFuse;
            best = { type: "fusebox", ref: fb, x: fbx, y: fb.y, text, color };
        }

        // 5) Türen
        for (const dr of this.map.doors) {
            const dx = dr.x + dr.w / 2;
            const dy = dr.y + dr.h / 2;
            const d = dist(p.x, p.y, dx, dy);
            if (d < bestDist + 24) {
                let text = dr.open ? TEXTS.prompts.closeDoor : TEXTS.prompts.openDoor;
                let color = "#cbd5e1";
                if (dr.locked) {
                    if (dr.lockType === "crowbar") {
                        text = this.hasItem("crowbar") ? TEXTS.prompts.pryCrowbar : TEXTS.prompts.lockedCrowbar;
                        color = this.hasItem("crowbar") ? "#ef4444" : "#94a3b8";
                    } else {
                        const keyName = getItemDef(dr.requiredItem).name;
                        text = this.hasItem(dr.requiredItem)
                            ? `[E] Mit ${keyName} öffnen`
                            : TEXTS.prompts.lockedKey.replace("{key}", keyName);
                        color = this.hasItem(dr.requiredItem) ? "#facc15" : "#ef4444";
                    }
                }
                bestDist = d;
                best = { type: "door", ref: dr, x: dx, y: dr.y, text, color };
            }
        }

        this.interactTarget = best;
        this.activePrompt = best;

        if (best && this.input.wasPressed("KeyE")) {
            this.executeInteraction(best);
        }
    }

    executeInteraction(target) {
        const p = this.player;
        if (target.type === "lifeboat") {
            this.audio.playVictory();
            this.mode = "victory";
            this.ui.showScreen("victory");
            return;
        }

        if (target.type === "pickup") {
            const pk = target.ref;
            if (this.addItem(pk.itemId, pk.count)) {
                pk.taken = true;
            }
            return;
        }

        if (target.type === "crate") {
            p.actionType = "crate";
            p.actionTarget = target.ref;
            p.actionDuration = BALANCE.items.crateSearchDuration;
            p.actionTimer = BALANCE.items.crateSearchDuration;
            this.teacher.hearNoise(p.x, p.y, BALANCE.player.noiseCrate, "crate");
            return;
        }

        if (target.type === "fusebox") {
            const fb = target.ref;
            if (!fb.unlocked) {
                if (this.hasItem("key_power")) {
                    fb.unlocked = true;
                    this.audio.playKeyPickup();
                    this.ui.showToast("Schaltkasten aufgeschlossen!", "good");
                } else {
                    this.ui.showToast(TEXTS.prompts.fuseboxLocked, "warn");
                }
            } else if (!fb.wiresCut && this.hasItem("cutters")) {
                p.actionType = "cutWires";
                p.actionTarget = fb;
                p.actionDuration = BALANCE.items.cuttersDuration;
                p.actionTimer = BALANCE.items.cuttersDuration;
            } else if (!fb.wiresCut) {
                this.ui.showToast(TEXTS.prompts.fuseboxOpenNeedCutters, "warn");
            }
            return;
        }

        if (target.type === "door") {
            const dr = target.ref;
            if (dr.locked) {
                if (dr.lockType === "crowbar") {
                    if (!this.hasItem("crowbar")) {
                        this.ui.showToast(TEXTS.prompts.lockedCrowbar, "warn");
                        return;
                    }
                    // Lautes Aufbrechen!
                    p.actionType = "crowbarDoor";
                    p.actionTarget = dr;
                    p.actionDuration = BALANCE.items.crowbarOpenDuration;
                    p.actionTimer = BALANCE.items.crowbarOpenDuration;
                    this.audio.playCrowbar();
                    this.ui.showToast(TEXTS.toasts.crowbarNoise, "danger");
                    this.teacher.hearNoise(dr.x + dr.w / 2, dr.y + dr.h / 2, BALANCE.player.noiseCrowbar, "crowbar");
                    return;
                }
                if (this.hasItem(dr.requiredItem)) {
                    dr.locked = false;
                    dr.open = true;
                    this.pathfinder.rebuild();
                    this.audio.playDoor(true);
                    this.ui.showToast(TEXTS.toasts.doorUnlocked, "good");
                    if (dr.isSectionDoor && dr.nightUnlock) {
                        this.triggerNightTransition(dr.nightUnlock);
                    }
                } else {
                    this.ui.showToast(
                        TEXTS.prompts.lockedKey.replace("{key}", getItemDef(dr.requiredItem).name),
                        "warn"
                    );
                }
            } else {
                dr.open = !dr.open;
                this.audio.playDoor(dr.open);
                this.teacher.hearNoise(dr.x + dr.w / 2, dr.y + dr.h / 2, BALANCE.player.noiseDoor, "door");
            }
        }
    }

    completeAction(type, target) {
        if (type === "crate" && target) {
            target.opened = true;
            if (target.items.length === 0) {
                this.ui.showToast(TEXTS.prompts.crateEmpty, "info");
            } else {
                for (const itemId of target.items) {
                    this.addItem(itemId, 1);
                }
                target.items = [];
            }
        } else if (type === "crowbarDoor" && target) {
            target.locked = false;
            target.open = true;
            this.pathfinder.rebuild();
            this.audio.playDoor(true);
            this.triggerShake(8, 0.25);
            if (target.isSectionDoor && target.nightUnlock) {
                this.triggerNightTransition(target.nightUnlock);
            }
        } else if (type === "cutWires" && target) {
            target.wiresCut = true;
            this.cutPower();
        }
    }

    triggerNightTransition(newNight) {
        if (newNight <= this.unlockedMaxZone) return;
        const completedNight = newNight - 1;
        this.unlockedMaxZone = newNight;
        this.currentNight = newNight;
        this.audio.playNightComplete();
        this.mode = "nightComplete";
        const info = TEXTS.nightComplete[completedNight] || {
            title: `Du hast Nacht ${completedNight} überlebt!`,
            subtitle: ""
        };
        this.ui.showNightComplete(info.title, info.subtitle);
    }

    cutPower() {
        this.powerOn = false;
        this.map.fusebox.unlocked = true;
        this.map.fusebox.wiresCut = true;
        this.powerRepairTimer = BALANCE.power.repairDelaySeconds * this.diffCfg.powerRepairDelayMult;
        this.audio.playWireCut();
        this.audio.setPowerOutMood(true);
        this.triggerShake(10, 0.3);
        this.spawnParticles(this.map.fusebox.x + 25, this.map.fusebox.y + 16, "#facc15", 22, 180);
        this.teacher.onPowerOut();
        this.ui.showToast(TEXTS.toasts.powerOut, "danger");
    }

    restorePower() {
        this.powerOn = true;
        this.powerRepairTimer = 0;
        this.map.fusebox.wiresCut = false;
        this.audio.playPowerRestore();
        this.audio.setPowerOutMood(false);
        this.ui.showToast(TEXTS.toasts.powerRestored, "warn");
    }

    updateCameras(dt) {
        if (!this.powerOn) {
            for (const cam of this.map.cameras) {
                cam.detectMeter = 0;
                cam.pendingAlertTimer = 0;
            }
            return;
        }

        const blockers = getVisionBlockers(this.map);
        for (const cam of this.map.cameras) {
            if (cam.rotating) {
                cam.phase += dt * cam.sweepSpeed;
                cam.angle = cam.baseAngle + Math.sin(cam.phase) * cam.sweepRange;
            }
            if (cam.alertCooldown > 0) cam.alertCooldown -= dt;

            if (cam.pendingAlertTimer > 0) {
                cam.pendingAlertTimer -= dt;
                if (cam.pendingAlertTimer <= 0 && cam.pendingAlertPos) {
                    this.teacher.hearNoise(cam.pendingAlertPos.x, cam.pendingAlertPos.y, 9999, "camera");
                    cam.pendingAlertPos = null;
                }
            }

            // Karton: Kameras ignorieren Spieler komplett!
            if (this.player.inBox) {
                cam.detectMeter = Math.max(0, cam.detectMeter - BALANCE.cameras.detectDecaySpeed * dt);
                continue;
            }

            const d = dist(cam.x, cam.y, this.player.x, this.player.y);
            let sees = false;
            if (d <= BALANCE.cameras.visionRange) {
                const ang = Math.atan2(this.player.y - cam.y, this.player.x - cam.x);
                if (Math.abs(angleDiff(ang, cam.angle)) <= BALANCE.cameras.visionAngle / 2) {
                    if (hasLineOfSight(cam.x, cam.y, this.player.x, this.player.y, blockers)) {
                        sees = true;
                    }
                }
            }

            if (sees) {
                cam.detectMeter = Math.min(100, cam.detectMeter + BALANCE.cameras.detectFillSpeed * dt);
                if (cam.detectMeter >= 100 && cam.alertCooldown <= 0) {
                    cam.alertCooldown = BALANCE.cameras.cooldownAfterAlert;
                    cam.pendingAlertTimer = BALANCE.cameras.alertDelay;
                    cam.pendingAlertPos = { x: this.player.x, y: this.player.y };
                    this.audio.playCameraAlert();
                    this.ui.showToast(TEXTS.toasts.cameraAlert, "danger");
                }
            } else {
                cam.detectMeter = Math.max(0, cam.detectMeter - BALANCE.cameras.detectDecaySpeed * dt);
            }
        }
    }

    updateRadio(dt) {
        if (!this.radio.active) return;
        this.radio.playTimer -= dt;
        this.radio.pulseTimer -= dt;
        if (this.radio.pulseTimer <= 0) {
            this.radio.pulseTimer = BALANCE.items.radioPulseInterval;
            if (dist(this.player.x, this.player.y, this.radio.x, this.radio.y) < 620) {
                this.audio.playRadioPulse();
            }
            this.teacher.hearNoise(this.radio.x, this.radio.y, BALANCE.items.radioLureRadius, "radio");
        }
        if (this.radio.playTimer <= 0) {
            this.stopRadio(false);
        }
    }

    stopRadio(byTeacher) {
        this.radio.active = false;
        this.radio.playTimer = 0;
        if (byTeacher) {
            this.ui.showToast(TEXTS.toasts.radioStopped, "warn");
        }
    }

    updateBulletsAndTraps(dt) {
        const solids = getSolidRects(this.map, true, false);

        for (let i = this.bullets.length - 1; i >= 0; i--) {
            const b = this.bullets[i];
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            b.z += b.vz * dt;
            b.vz += BALANCE.items.poopGravity * dt;
            b.rotation += b.rotSpeed * dt;

            // Wand-Treffer
            let hitWall = false;
            const bRect = { x: b.x - 8, y: b.y - 8, w: 16, h: 16 };
            for (const s of solids) {
                if (rectsOverlap(bRect, s)) {
                    hitWall = true;
                    break;
                }
            }

            // Treffer auf Frau Stöcker
            const hitTeacher = dist(b.x, b.y, this.teacher.x, this.teacher.y - 16) < 42 && b.z > -75;

            if (hitTeacher) {
                this.teacher.applyPoopHit();
                this.audio.playPoopSplat();
                this.splats.push({ x: b.x, y: b.y, rot: b.rotation, timer: BALANCE.items.poopSplatDuration });
                this.spawnParticles(b.x, b.y - 12, "#8d5524", 12, 120);
                this.ui.showToast(TEXTS.toasts.poopHit, "good");
                this.triggerShake(5, 0.16);
                this.bullets.splice(i, 1);
                continue;
            }

            if (hitWall || b.z >= 0) {
                this.audio.playPoopSplat();
                this.splats.push({ x: b.x, y: b.y, rot: b.rotation, timer: BALANCE.items.poopSplatDuration });
                this.teacher.hearNoise(b.x, b.y, BALANCE.player.noisePoopHit, "poop");
                this.spawnParticles(b.x, b.y, "#8d5524", 8, 80);
                this.bullets.splice(i, 1);
            }
        }

        // Bananenschalen
        for (let i = this.bananas.length - 1; i >= 0; i--) {
            const trap = this.bananas[i];
            if (dist(trap.x, trap.y, this.teacher.x, this.teacher.y) < 40 && this.teacher.state !== "STUNNED") {
                this.teacher.stun(BALANCE.items.bananaStunDuration, "banana");
                this.audio.playBananaSlip();
                this.spawnParticles(trap.x, trap.y, "#facc15", 14, 130);
                this.ui.showToast(TEXTS.toasts.bananaSlip, "good");
                this.triggerShake(6, 0.2);
                this.bananas.splice(i, 1);
            }
        }

        for (let i = this.splats.length - 1; i >= 0; i--) {
            this.splats[i].timer -= dt;
            if (this.splats[i].timer <= 0) this.splats.splice(i, 1);
        }

        for (let i = this.particles.length - 1; i >= 0; i--) {
            const pt = this.particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.life -= dt;
            if (pt.life <= 0) this.particles.splice(i, 1);
        }
    }

    spawnParticles(x, y, color, count, speed) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = (0.35 + Math.random() * 0.65) * speed;
            this.particles.push({
                x,
                y,
                vx: Math.cos(a) * s,
                vy: Math.sin(a) * s,
                size: 2.5 + Math.random() * 3.5,
                color,
                life: 0.35 + Math.random() * 0.35,
                maxLife: 0.7
            });
        }
    }

    // ------------------------------------------------------------
    // FANG, BASEBALLSCHLÄGER, QTE & WIEDERBELEBUNG
    // ------------------------------------------------------------
    handlePlayerCaptured() {
        // Automatischer Retter: Baseballschläger!
        if (this.hasItem("schlaeger")) {
            this.consumeItem("schlaeger", 1);
            this.teacher.stun(BALANCE.items.batStunDuration, "bat");
            this.audio.playBatBonk();
            this.triggerShake(11, 0.32);
            this.spawnParticles(this.teacher.x, this.teacher.y - 24, "#facc15", 20, 170);
            this.ui.showToast(TEXTS.screens.qteBatSaved, "good");
            return;
        }

        this.audio.playCapture();
        this.teacher.state = "CAPTURE";
        this.mode = "qte";
        this.qte = {
            active: true,
            progress: 18,
            timeLeft: this.diffCfg.qteMaxTime,
            maxTime: this.diffCfg.qteMaxTime
        };
        this.ui.showQTE(true, this.qte.progress, this.qte.timeLeft / this.qte.maxTime);
    }

    pressQTE() {
        if (this.mode !== "qte" || !this.qte.active) return;
        this.qte.progress += this.diffCfg.qteGainPerPress;
        this.audio.playToggleClick();
        this.triggerShake(3, 0.08);
    }

    updateQTE(dt) {
        if (!this.qte.active) return;

        this.qte.timeLeft -= dt;
        this.qte.progress = Math.max(0, this.qte.progress - this.diffCfg.qteDecayPerSec * dt);

        if (this.input.wasPressed("KeyE", "Space") || this.input.consumeLeftClick()) {
            this.pressQTE();
        }

        this.ui.showQTE(true, this.qte.progress, Math.max(0, this.qte.timeLeft / this.qte.maxTime));

        if (this.qte.progress >= this.diffCfg.qteGoal) {
            // Befreit!
            this.qte.active = false;
            this.ui.showQTE(false);
            this.teacher.stun(2.6, "bat");
            this.mode = "playing";
            this.ui.showToast("Knapp entkommen!", "good");
            return;
        }

        if (this.qte.timeLeft <= 0) {
            this.qte.active = false;
            this.ui.showQTE(false);
            this.handleQTEFailed();
        }
    }

    handleQTEFailed() {
        if (this.revivesLeft > 0) {
            this.revivesLeft -= 1;
            const zone = getZoneAt(this.map, this.player.x, this.player.y);
            const candidates = this.map.reviveSpawns[zone] || this.map.reviveSpawns[1];
            // Weitesten Punkt von Frau Stöcker wählen
            let bestSpawn = candidates[0];
            let bestDist = -1;
            for (const c of candidates) {
                const d = dist(c.x, c.y, this.teacher.x, this.teacher.y);
                if (d > bestDist) {
                    bestDist = d;
                    bestSpawn = c;
                }
            }
            this.player.x = bestSpawn.x;
            this.player.y = bestSpawn.y;
            this.player.stamina = BALANCE.player.maxStamina;
            this.player.exhausted = false;
            this.teacher.state = "PATROL";
            this.teacher.suspicion = 0;
            this.teacher.memoryTimer = 0;
            this.teacher.captureCooldown = 3.0;
            this.teacher.pickPatrolTarget(this.unlockedMaxZone);
            this.mode = "revive";
            this.ui.showScreen("revive");
        } else {
            this.mode = "gameOver";
            this.ui.showScreen("gameOver");
        }
    }

    // ------------------------------------------------------------
    // DEBUG-AKTIONEN (Taste 1)
    // ------------------------------------------------------------
    debugGiveAllItems() {
        const list = [
            ["kaka", 8],
            ["banane", 3],
            ["schlaeger", 2],
            ["radio", 1],
            ["batterie", 2],
            ["crowbar", 1],
            ["cutters", 1],
            ["flashlight", 1],
            ["nvg", 1],
            ["box", 1],
            ["key_1", 1],
            ["key_2", 1],
            ["key_3", 1],
            ["key_power", 1]
        ];
        for (const [id, cnt] of list) {
            this.addItem(id, cnt, true);
        }
        this.radio.batteries = 2;
        this.ui.updateHotbar(this.player, this.radio);
        this.ui.showToast("Debug: Alle Items erhalten!", "info");
    }

    debugTeleportNextDoor() {
        const nextDoor = this.map.doors.find((d) => d.isSectionDoor && d.locked);
        if (!nextDoor) {
            this.debugTeleportBoat();
            return;
        }
        this.player.x = nextDoor.x + nextDoor.w / 2 + (nextDoor.orientation === "vertical" ? -78 : 0);
        this.player.y = nextDoor.y + nextDoor.h / 2 + (nextDoor.orientation === "horizontal" ? 78 : 0);
        this.ui.showToast(`Debug: Teleport zu ${nextDoor.label}`, "info");
    }

    debugTeleportBoat() {
        this.player.x = this.map.lifeboat.x - 42;
        this.player.y = this.map.lifeboat.y + this.map.lifeboat.h / 2;
        this.ui.showToast("Debug: Teleport zum Rettungsboot", "info");
    }

    debugTogglePower() {
        if (this.powerOn) this.cutPower();
        else this.restorePower();
    }

    debugShortenPowerTimer() {
        if (!this.powerOn) {
            this.powerRepairTimer = Math.min(this.powerRepairTimer, BALANCE.power.debugShortenSeconds);
            this.ui.showToast("Debug: Licht-Timer auf 5s gesetzt!", "info");
        } else {
            this.ui.showToast("Strom ist bereits AN.", "warn");
        }
    }

    debugStunTeacher() {
        this.teacher.stun(6.0, "bat");
        this.ui.showToast("Debug: Frau Stöcker betäubt (6s)", "info");
    }

    debugUnlockNextNight() {
        const nextDoor = this.map.doors.find((d) => d.isSectionDoor && d.locked);
        if (!nextDoor) return;
        nextDoor.locked = false;
        nextDoor.open = true;
        this.pathfinder.rebuild();
        this.triggerNightTransition(nextDoor.nightUnlock);
    }

    debugRefillKaka() {
        this.addItem("kaka", BALANCE.items.poopMaxAmmo, true);
        this.ui.showToast("Debug: Kaka aufgefüllt!", "info");
    }
}
