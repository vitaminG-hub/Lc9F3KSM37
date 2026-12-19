import { BALANCE } from "../config/balance.js";
import { getItemDef } from "../config/items.js";
import { SKINS } from "../config/skins.js";
import { MANUAL_START_TEXT, TEXTS } from "../config/texts_de.js";

/**
 * Verwaltet das gesamte deutsche HTML-HUD, Hotbar, Menüs, Skin-Auswahl, QTE, Toasts & Debug-Panel.
 */
export class UIManager {
    constructor(game) {
        this.game = game;
        this.toastTimer = null;

        this.cacheElements();
        this.populateStaticGermanTexts();
        this.bindEvents();
    }

    cacheElements() {
        // HUD
        this.hud = document.getElementById("hud");
        this.hudNight = document.getElementById("hudNight");
        this.hudZone = document.getElementById("hudZone");
        this.hudPower = document.getElementById("hudPower");
        this.hudRevive = document.getElementById("hudRevive");
        this.hudStaminaFill = document.getElementById("hudStaminaFill");
        this.hudDashFill = document.getElementById("hudDashFill");
        this.hudStatusChips = document.getElementById("hudStatusChips");
        this.keyringList = document.getElementById("keyringList");
        this.hotbarEl = document.getElementById("hotbar");
        this.activeItemTip = document.getElementById("activeItemTip");

        // Mute HUD button
        this.hudMuteBtn = document.getElementById("hudMuteBtn");
        this.hudPauseBtn = document.getElementById("hudPauseBtn");

        // Overlays
        this.screens = {
            menu: document.getElementById("menuScreen"),
            pause: document.getElementById("pauseScreen"),
            nightComplete: document.getElementById("nightScreen"),
            revive: document.getElementById("reviveScreen"),
            gameOver: document.getElementById("gameOverScreen"),
            victory: document.getElementById("victoryScreen"),
            skins: document.getElementById("skinsModal"),
            graphics: document.getElementById("graphicsModal"),
        };

        this.qteOverlay = document.getElementById("qteOverlay");
        this.qteBarFill = document.getElementById("qteBarFill");
        this.qteTimerFill = document.getElementById("qteTimerFill");
        this.toastEl = document.getElementById("toast");

        // Debug
        this.debugPanel = document.getElementById("debugPanel");
        this.debugInfo = document.getElementById("debugInfo");
    }

    populateStaticGermanTexts() {
        // Startbildschirm
        this.setText("menuTitle", TEXTS.title);
        this.setText("menuSubtitle", TEXTS.subtitle);
        this.setText("diffLabel", TEXTS.difficulty.label);
        this.setText("btnDiffLeicht", TEXTS.difficulty.leicht);
        this.setText("btnDiffSchwer", TEXTS.difficulty.schwer);
        this.setText("diffDesc", TEXTS.difficulty.leichtDesc);
        this.setText("btnStart", TEXTS.buttons.start);
        this.setText("btnSkins", TEXTS.buttons.skins);

        // Manueller Textblock (config/texts_de.js)
        this.setText("manualIntroTitle", MANUAL_START_TEXT.introTitle);
        this.setText("manualIntroBody", MANUAL_START_TEXT.introBody);
        this.setText("manualAuthorLabel", MANUAL_START_TEXT.authorLabel);
        this.setText("manualAuthorBody", MANUAL_START_TEXT.authorBody);

        // Steuerungs-Liste
        const ctrlList = document.getElementById("controlsList");
        if (ctrlList) {
            ctrlList.innerHTML = TEXTS.controlsHint
                .map(([k, v]) => `<li><kbd>${k}</kbd><span>${v}</span></li>`)
                .join("");
        }

        // Pause / Revive / GameOver / Victory / Skins / QTE
        this.setText("pauseTitle", TEXTS.screens.pauseTitle);
        this.setText("pauseText", TEXTS.screens.pauseText);
        this.setText("btnResume", TEXTS.buttons.resume);
        this.setText("btnPauseRestart", TEXTS.buttons.restart);
        this.setText("btnPauseMenu", TEXTS.buttons.toMenu);

        this.setText("btnNightContinue", TEXTS.buttons.continueNight);

        this.setText("reviveTitle", TEXTS.screens.reviveTitle);
        this.setText("reviveText", TEXTS.screens.reviveText);
        this.setText("btnReviveContinue", TEXTS.buttons.resume);

        this.setText("gameOverTitle", TEXTS.screens.gameOverTitle);
        this.setText("gameOverText", TEXTS.screens.gameOverText);
        this.setText("btnGameOverRestart", TEXTS.buttons.restart);
        this.setText("btnGameOverMenu", TEXTS.buttons.toMenu);

        this.setText("victoryTitle", TEXTS.screens.victoryTitle);
        this.setText("victoryText", TEXTS.screens.victoryText);
        this.setText("btnVictoryRestart", TEXTS.buttons.playAgain);
        this.setText("btnVictoryMenu", TEXTS.buttons.toMenu);

        this.setText("skinsTitle", TEXTS.screens.skinsTitle);
        this.setText("skinsHint", TEXTS.screens.skinsHint);
        this.setText("skinsPlayerTitle", TEXTS.screens.skinsPlayer);
        this.setText("skinsTeacherTitle", TEXTS.screens.skinsTeacher);
        this.setText("btnCloseSkins", TEXTS.buttons.close);

        this.setText("qteTitle", TEXTS.screens.qteTitle);
        this.setText("qteHint", TEXTS.screens.qteHint);

        this.setText("debugTitle", TEXTS.debug.title);
        this.setText("dbgGiveAll", TEXTS.debug.giveAll);
        this.setText("dbgNextDoor", TEXTS.debug.tpNextDoor);
        this.setText("dbgBoat", TEXTS.debug.tpBoat);
        this.setText("dbgPower", TEXTS.debug.togglePower);
        this.setText("dbgShortenPower", TEXTS.debug.shortenPower);
        this.setText("dbgStun", TEXTS.debug.stunTeacher);
        this.setText("dbgSkipNight", TEXTS.debug.skipNight);
        this.setText("dbgKaka", TEXTS.debug.refillKaka);
    }

    setText(id, val) {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    }

    bindEvents() {
        const bind = (id, fn) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener("click", fn);
        };

        bind("btnDiffLeicht", () => this.game.setDifficulty("leicht"));
        bind("btnDiffSchwer", () => this.game.setDifficulty("schwer"));
        bind("btnStart", () => this.game.startGame());
        bind("btnSkins", () => this.openSkinsModal());
        bind("btnCloseSkins", () => this.closeSkinsModal());
        bind("btnMenuMute", () => this.game.toggleMute());
        bind("btnMenuGraphics", () => this.openGraphicsModal());
        bind("btnPauseGraphics", () => this.openGraphicsModal());
        bind("btnCloseGraphics", () => this.closeGraphicsModal());

        bind("gfxLow", () => this.game.setGraphicsPreset("low"));
        bind("gfxMedium", () => this.game.setGraphicsPreset("medium"));
        bind("gfxHigh", () => this.game.setGraphicsPreset("high"));
        bind("gfxUltra", () => this.game.setGraphicsPreset("ultra"));

        bind("gfxTextures", () => this.game.toggleGraphicsOption("textures"));
        bind("gfxShadows", () => this.game.toggleGraphicsOption("shadows"));
        bind("gfxParticles", () => this.game.toggleGraphicsOption("particles"));
        bind("gfxPostFx", () => this.game.toggleGraphicsOption("postFx"));
        bind("gfxAberration", () => this.game.toggleGraphicsOption("aberration"));

        bind("hudMuteBtn", () => this.game.toggleMute());
        bind("hudPauseBtn", () => this.game.togglePause());

        bind("btnResume", () => this.game.togglePause());
        bind("btnPauseRestart", () => this.game.startGame());
        bind("btnPauseMenu", () => this.game.returnToMenu());

        bind("btnNightContinue", () => this.game.continueAfterNight());
        bind("btnReviveContinue", () => this.game.continueAfterRevive());

        bind("btnGameOverRestart", () => this.game.startGame());
        bind("btnGameOverMenu", () => this.game.returnToMenu());

        bind("btnVictoryRestart", () => this.game.startGame());
        bind("btnVictoryMenu", () => this.game.returnToMenu());

        // Debug buttons
        bind("dbgGiveAll", () => this.game.debugGiveAllItems());
        bind("dbgNextDoor", () => this.game.debugTeleportNextDoor());
        bind("dbgBoat", () => this.game.debugTeleportBoat());
        bind("dbgPower", () => this.game.debugTogglePower());
        bind("dbgShortenPower", () => this.game.debugShortenPowerTimer());
        bind("dbgStun", () => this.game.debugStunTeacher());
        bind("dbgSkipNight", () => this.game.debugUnlockNextNight());
        bind("dbgKaka", () => this.game.debugRefillKaka());

        this.qteOverlay?.addEventListener("mousedown", () => this.game.pressQTE());
    }

    syncSettings(settings) {
        const leicht = document.getElementById("btnDiffLeicht");
        const schwer = document.getElementById("btnDiffSchwer");
        if (leicht && schwer) {
            leicht.classList.toggle("active", settings.difficulty === "leicht");
            schwer.classList.toggle("active", settings.difficulty === "schwer");
        }
        this.setText(
            "diffDesc",
            settings.difficulty === "schwer" ? TEXTS.difficulty.schwerDesc : TEXTS.difficulty.leichtDesc
        );

        const soundLabel = settings.muted ? TEXTS.buttons.soundOff : TEXTS.buttons.soundOn;
        this.setText("btnMenuMute", soundLabel);
        if (this.hudMuteBtn) this.hudMuteBtn.textContent = settings.muted ? "🔇" : "🔊";
    }

    showScreen(name) {
        for (const [key, el] of Object.entries(this.screens)) {
            if (!el || key === "skins" || key === "graphics") continue;
            el.classList.toggle("hidden", key !== name);
        }
        if (this.hud) {
            this.hud.classList.toggle("hidden", name === "menu");
        }
    }

    openGraphicsModal() {
        this.syncGraphics(this.game.graphics);
        this.screens.graphics?.classList.remove("hidden");
    }

    closeGraphicsModal() {
        this.screens.graphics?.classList.add("hidden");
    }

    syncGraphics(gfx) {
        if (!gfx) return;
        const mapPreset = {
            low: "gfxLow",
            medium: "gfxMedium",
            high: "gfxHigh",
            ultra: "gfxUltra",
        };
        for (const [preset, id] of Object.entries(mapPreset)) {
            document.getElementById(id)?.classList.toggle("active", gfx.preset === preset);
        }
        const toggles = [
            ["gfxTextures", "textures", "Texturen"],
            ["gfxShadows", "shadows", "Schatten & AO"],
            ["gfxParticles", "particles", "Partikel"],
            ["gfxPostFx", "postFx", "Post-FX & Licht"],
            ["gfxAberration", "aberration", "Aberration (Impact)"],
        ];
        for (const [id, key, label] of toggles) {
            const el = document.getElementById(id);
            if (!el) continue;
            const on = Boolean(gfx[key]);
            el.textContent = `${label}: ${on ? "AN" : "AUS"}`;
            el.classList.toggle("on", on);
        }
    }

    openSkinsModal() {
        this.renderSkinsModal();
        this.screens.skins?.classList.remove("hidden");
    }

    closeSkinsModal() {
        this.screens.skins?.classList.add("hidden");
    }

    renderSkinsModal() {
        const fill = (containerId, role) => {
            const box = document.getElementById(containerId);
            if (!box) return;
            box.innerHTML = "";
            const currentId = role === "player" ? this.game.settings.playerSkin : this.game.settings.teacherSkin;
            for (const skin of SKINS[role]) {
                const card = document.createElement("button");
                card.type = "button";
                card.className = `skin-card ui-block ${skin.id === currentId ? "selected" : ""}`;
                const loaded = this.game.assets.get(skin.src);
                const thumb = loaded
                    ? `<img src="${skin.src}" alt="${skin.name}" />`
                    : `<div class="skin-fallback" style="background:${skin.accentColor}33;border-color:${skin.accentColor}">${skin.fallbackEmoji || "🎭"}</div>`;
                card.innerHTML = `${thumb}<span>${skin.name}</span>`;
                card.addEventListener("click", () => this.game.selectSkin(role, skin.id));
                box.appendChild(card);
            }
        };
        fill("skinsPlayerList", "player");
        fill("skinsTeacherList", "teacher");
    }

    showNightComplete(title, subtitle) {
        this.setText("nightCompleteTitle", title);
        this.setText("nightCompleteSub", subtitle);
        this.showScreen("nightComplete");
    }

    showQTE(visible, progress = 0, timePct = 1) {
        if (!this.qteOverlay) return;
        this.qteOverlay.classList.toggle("hidden", !visible);
        if (this.qteBarFill) this.qteBarFill.style.width = `${Math.max(0, Math.min(100, progress))}%`;
        if (this.qteTimerFill) this.qteTimerFill.style.width = `${Math.max(0, Math.min(100, timePct * 100))}%`;
    }

    showToast(text, kind = "info") {
        if (!this.toastEl) return;
        this.toastEl.textContent = text;
        this.toastEl.className = `toast ${kind}`;
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => {
            this.toastEl.classList.add("hidden");
        }, 2800);
    }

    setDebugVisible(visible) {
        this.debugPanel?.classList.toggle("hidden", !visible);
    }

    updateHotbar(player, radio) {
        if (!this.hotbarEl) return;
        this.hotbarEl.innerHTML = "";

        for (let i = 0; i < BALANCE.player.hotbarSlots; i++) {
            const slot = player.hotbar[i];
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `slot ui-block ${i === player.selectedSlot ? "active" : ""}`;
            if (slot) {
                const def = getItemDef(slot.id);
                let extra = "";
                if (def.stackable || slot.count > 1) extra = `<span class="slot-count">${slot.count}</span>`;
                if (slot.id === "radio") {
                    extra = `<span class="slot-count">${radio.batteries}/2</span>`;
                }
                if (
                    (slot.id === "flashlight" && player.flashlightOn) ||
                    (slot.id === "nvg" && player.nvgOn) ||
                    (slot.id === "box" && player.inBox)
                ) {
                    btn.classList.add("equipped");
                }
                btn.innerHTML = `<span class="slot-icon">${def.icon}</span><span class="slot-label">${def.shortName}</span>${extra}`;
            } else {
                btn.innerHTML = `<span class="slot-empty">·</span>`;
            }
            btn.addEventListener("click", () => this.game.selectSlot(i));
            this.hotbarEl.appendChild(btn);
        }

        // Aktive Item-Erklärung
        const active = player.hotbar[player.selectedSlot];
        if (this.activeItemTip) {
            if (active) {
                const def = getItemDef(active.id);
                this.activeItemTip.textContent = `${def.name}: ${def.description}`;
            } else {
                this.activeItemTip.textContent = "";
            }
        }

        // Schlüsselbund
        if (this.keyringList) {
            if (player.keyring.size === 0) {
                this.keyringList.innerHTML = `<span class="key-empty">${TEXTS.hud.noKeys}</span>`;
            } else {
                this.keyringList.innerHTML = [...player.keyring]
                    .map(id => {
                        const d = getItemDef(id);
                        return `<span class="key-badge" style="border-color:${d.color};color:${d.color}">${d.icon} ${d.shortName}</span>`;
                    })
                    .join("");
            }
        }
    }

    updateHUD(game) {
        const p = game.player;
        if (this.hudNight) {
            this.hudNight.textContent = `${TEXTS.hud.night} ${game.currentNight} ${TEXTS.hud.ofFive}`;
        }
        if (this.hudZone) {
            this.hudZone.textContent = TEXTS.zones[game.currentNight] || "";
        }
        if (this.hudPower) {
            this.hudPower.textContent = game.powerOn
                ? `⚡ ${TEXTS.hud.powerOn}`
                : `⚡ ${TEXTS.hud.powerOff} (${Math.ceil(game.powerRepairTimer)}s)`;
            this.hudPower.classList.toggle("off", !game.powerOn);
        }
        if (this.hudRevive) {
            this.hudRevive.textContent =
                game.settings.difficulty === "leicht"
                    ? `♥ ${TEXTS.hud.reviveLeft}: ${game.revivesLeft}`
                    : `☠ ${TEXTS.difficulty.schwer}`;
        }
        if (this.hudStaminaFill) {
            this.hudStaminaFill.style.width = `${p.stamina}%`;
            this.hudStaminaFill.classList.toggle("exhausted", p.exhausted);
        }
        if (this.hudDashFill) {
            const pct = (1 - p.dashCooldown / BALANCE.player.dashCooldown) * 100;
            this.hudDashFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
        }
        if (this.hudStatusChips) {
            const chips = [];
            if (p.crouching) chips.push(`<span class="chip">${TEXTS.hud.crouch}</span>`);
            if (p.inBox) chips.push(`<span class="chip box">${TEXTS.hud.box}</span>`);
            if (p.flashlightOn) chips.push(`<span class="chip light">${TEXTS.hud.flashlight}</span>`);
            if (p.nvgOn) chips.push(`<span class="chip nvg">${TEXTS.hud.nvg}</span>`);
            if (p.activeItemId === "kaka" && p.poopCooldown > 0) {
                chips.push(`<span class="chip warn">💩 ${p.poopCooldown.toFixed(1)}s</span>`);
            }
            this.hudStatusChips.innerHTML = chips.join("");
        }

        if (game.debugMode && this.debugInfo) {
            const t = game.teacher;
            this.debugInfo.innerHTML =
                `POS: ${Math.round(p.x)}, ${Math.round(p.y)}<br>` +
                `AI: <b>${t.state}</b> | SUS: ${Math.round(t.suspicion)}%<br>` +
                `MEM: ${t.memoryTimer.toFixed(1)}s | STUN: ${t.stunTimer.toFixed(1)}s<br>` +
                `STROM: ${game.powerOn ? "AN" : `AUS (${game.powerRepairTimer.toFixed(0)}s)`}<br>` +
                `PFAD: ${t.path.length} Knoten`;
        }
    }
}
