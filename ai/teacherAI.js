import { BALANCE } from "../config/balance.js";
import { TEXTS } from "../config/texts_de.js";
import { angleDiff, castRay, clamp, dist, hasLineOfSight, rectsOverlap } from "../engine/math.js";
import { getSolidRects, getVisionBlockers } from "../world/yachtMap.js";

function pickRandom(arr) {
    if (!arr || arr.length === 0) return "";
    return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Ehrliche Finite-State-Machine für Frau Stöcker.
 * States:
 *   PATROL | SUSPICIOUS | CHASE | SEARCH | INVESTIGATE_POWER |
 *   REPAIR_DELAY | GO_TO_RADIO | TURN_OFF_RADIO | STUNNED | CAPTURE
 */
export class TeacherAI {
    constructor(map, pathfinder, difficultyCfg, audio) {
        this.map = map;
        this.pf = pathfinder;
        this.diff = difficultyCfg;
        this.audio = audio;

        this.reset(map.teacherSpawn.x, map.teacherSpawn.y);
    }

    reset(x, y) {
        this.stuckTimer = 0;
        this.hardStuckTimer = 0;
        this.lastX = x;
        this.lastY = y;

        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.angle = Math.PI; // Blick nach links in den Hauptflur
        this.flipX = true;

        this.size = BALANCE.teacher.size;
        this.hitW = BALANCE.teacher.hitboxW;
        this.hitH = BALANCE.teacher.hitboxH;

        this.state = "PATROL";
        this.stateTimer = 0;

        this.suspicion = 0; // 0..100
        this.memoryTimer = 0; // Echter Erinnerungs-Timer (KEIN Reset pro Frame!)
        this.lastKnownPos = null; // Letzte gesehene/gehörte Position
        this.investigatePos = null;

        this.dirtyTimer = 0; // Kaka-Verlangsamung
        this.stunTimer = 0; // Schläger / Banane Betäubung
        this.captureCooldown = 0; // Schutz nach Betäubung
        this.hitFlashTimer = 0;

        this.path = [];
        this.pathTimer = 0;
        this.targetPos = null;
        this.stuckTimer = 0;
        this.lastX = x;
        this.lastY = y;

        this.canSeePlayer = false;
        this.visionRays = []; // Für Renderer & Debug-Overlay

        this.footprints = [];
        this.footprintTimer = 0;
        this.stepSoundTimer = 0;

        this.walkPhase = 0;
        this.voiceLine = "";
        this.voiceTimer = 0;
        this.voiceCooldown = 2.0;

        this.radioTurnOffTimer = 0;
        this.repairWanderTimer = 0;
        this.returningToFusebox = false;
    }

    setDifficulty(diffCfg) {
        this.diff = diffCfg;
    }

    say(category, force = false) {
        if (!force && this.voiceCooldown > 0) return;
        const list = TEXTS.teacherLines[category];
        if (!list || list.length === 0) return;
        this.voiceLine = pickRandom(list);
        this.voiceTimer = 3.2;
        this.voiceCooldown = BALANCE.teacher.voiceLineCooldown;
    }

    getCenter() {
        return { x: this.x, y: this.y - 18 };
    }

    getHitbox(cx = this.x, cy = this.y) {
        return {
            x: cx - this.hitW / 2,
            y: cy - this.hitH / 2,
            w: this.hitW,
            h: this.hitH
        };
    }

    getDisplayStatus() {
        if (this.state === "STUNNED") return { text: TEXTS.states.STUNNED, color: "#facc15" };
        if (this.state === "CAPTURE") return { text: TEXTS.states.CAPTURE, color: "#ff2e2e" };
        if (this.state === "CHASE") return { text: TEXTS.states.CHASE, color: "#ef4444" };
        if (this.state === "INVESTIGATE_POWER") return { text: TEXTS.states.INVESTIGATE_POWER, color: "#38bdf8" };
        if (this.state === "REPAIR_DELAY") return { text: TEXTS.states.REPAIR_DELAY, color: "#60a5fa" };
        if (this.state === "GO_TO_RADIO") return { text: TEXTS.states.GO_TO_RADIO, color: "#f97316" };
        if (this.state === "TURN_OFF_RADIO") return { text: TEXTS.states.TURN_OFF_RADIO, color: "#fb923c" };
        if (this.state === "SUSPICIOUS" || this.state === "SEARCH") {
            return {
                text: this.suspicion >= 65 ? TEXTS.states.ALERT : TEXTS.states.SUSPICIOUS,
                color: "#f59e0b"
            };
        }
        return { text: TEXTS.states.PATROL, color: "#f8fafc" };
    }

    getCurrentSpeed() {
        const b = BALANCE.teacher;
        let base = b.patrolSpeed;
        if (this.state === "CHASE") base = b.chaseSpeed;
        else if (this.state === "SUSPICIOUS" || this.state === "SEARCH") base = b.suspiciousSpeed;
        else if (this.state === "INVESTIGATE_POWER" || this.state === "GO_TO_RADIO") base = b.radioSpeed;
        else if (this.state === "REPAIR_DELAY") base = b.powerWanderSpeed;
        else if (this.state === "TURN_OFF_RADIO" || this.state === "STUNNED" || this.state === "CAPTURE") base = 0;

        let mult = this.diff.teacherSpeedMult;
        if (this.dirtyTimer > 0) mult *= BALANCE.items.poopSlowMultiplier;
        return base * mult;
    }

    stun(duration, lineCategory = "bat") {
        this.state = "STUNNED";
        this.stunTimer = duration;
        this.captureCooldown = Math.max(this.captureCooldown, duration + BALANCE.teacher.captureCooldownAfterStun);
        this.hitFlashTimer = 0.25;
        this.path = [];
        this.say(lineCategory, true);
    }

    applyPoopHit() {
        this.dirtyTimer = BALANCE.items.poopSlowDuration;
        this.suspicion = Math.min(100, this.suspicion + BALANCE.items.poopSuspicionAdd);
        this.hitFlashTimer = 0.2;
        this.say("poopHit", true);
        if (this.state === "PATROL" || this.state === "SEARCH") {
            this.state = "SUSPICIOUS";
            this.stateTimer = 4.0;
        }
    }

    /**
     * Reagiert auf Geräusche (Schritte, Brecheisen, Türen, Kisten, Kamera, Rekorder).
     * Hinten ist Frau Stöcker deutlich unempfindlicher!
     */
    hearNoise(x, y, radius, source = "generic") {
        if (this.state === "STUNNED" || this.state === "CAPTURE") return;

        // Kassettenrekorder lockt auch über größere Distanz!
        if (source === "radio") {
            if (dist(this.x, this.y, x, y) <= radius) {
                if (
                    this.state !== "CHASE" ||
                    dist(this.x, this.y, this.lastKnownPos?.x || 0, this.lastKnownPos?.y || 0) > 200
                ) {
                    this.investigatePos = { x, y };
                    this.state = "GO_TO_RADIO";
                    this.pathTimer = 0;
                    this.say("radio");
                }
            }
            return;
        }

        // Kamera-Alarm (ignoriert Richtungs-Gehör)
        if (source === "camera") {
            this.lastKnownPos = { x, y };
            this.investigatePos = { x, y };
            this.suspicion = Math.max(this.suspicion, 78);
            if (this.state !== "CHASE") {
                this.state = "SUSPICIOUS";
                this.stateTimer = 5.5;
                this.pathTimer = 0;
                this.say("camera", true);
            }
            return;
        }

        const d = dist(this.x, this.y, x, y);
        const angleToNoise = Math.atan2(y - this.y, x - this.x);
        const diff = Math.abs(angleDiff(angleToNoise, this.angle));

        // Richtungs-Faktor: Hinten stark gedämpft!
        let dirMult = BALANCE.teacher.hearingFrontMult;
        if (diff > Math.PI * 0.65) dirMult = BALANCE.teacher.hearingBackMult;
        else if (diff > Math.PI * 0.35) dirMult = BALANCE.teacher.hearingSideMult;

        // Brecheisen ist extrem laut und übergeht Richtungs-Dämpfung
        const effectiveRadius =
            source === "crowbar" ? radius : Math.min(BALANCE.teacher.hearingMaxDist, radius * dirMult);

        if (d <= effectiveRadius) {
            this.lastKnownPos = { x, y };
            this.investigatePos = { x, y };
            const urgency = source === "crowbar" ? 85 : clamp(1 - d / Math.max(1, effectiveRadius), 0.25, 0.9) * 65;
            this.suspicion = Math.max(this.suspicion, Math.min(95, this.suspicion + urgency * 0.6));

            if (this.state === "PATROL" || this.state === "SEARCH" || this.state === "REPAIR_DELAY") {
                this.state = "SUSPICIOUS";
                this.stateTimer = source === "crowbar" ? 7.5 : 4.5;
                this.pathTimer = 0;
                this.say("suspicious");
            }
        }
    }

    onPowerOut() {
        if (this.state === "CAPTURE") return;
        this.returningToFusebox = false;
        this.investigatePos = {
            x: this.map.fusebox.x + this.map.fusebox.w / 2,
            y: this.map.fusebox.y + this.map.fusebox.h / 2 + 24
        };
        if (this.state !== "STUNNED") {
            this.state = "INVESTIGATE_POWER";
        }
        this.pathTimer = 0;
        this.say("power", true);
    }

    /**
     * Erzeugt Raycast-Kegel und prüft Sichtbarkeit des Spielers.
     */
    updateVision(player, powerOn) {
        const blockers = getVisionBlockers(this.map);
        const originX = this.x;
        const originY = this.y - 10;

        // Bei Stromausfall sieht Frau Stöcker viel kürzer!
        const range = powerOn ? BALANCE.teacher.visionRange : BALANCE.teacher.visionRange * 0.42;
        const halfAngle = BALANCE.teacher.visionAngle / 2;
        const rayCount = 26;

        this.visionRays = [];
        for (let i = 0; i <= rayCount; i++) {
            const a = this.angle - halfAngle + (BALANCE.teacher.visionAngle * i) / rayCount;
            const hit = castRay(originX, originY, a, range, blockers);
            this.visionRays.push(hit);
        }

        const dx = player.x - originX;
        const dy = player.y - originY;
        const d = Math.hypot(dx, dy);
        this.canSeePlayer = false;

        if (d > range) return;
        const angToPlayer = Math.atan2(dy, dx);
        const diff = Math.abs(angleDiff(angToPlayer, this.angle));

        const inCone = diff <= halfAngle;
        const veryClose = d <= BALANCE.teacher.closeSenseRange * (powerOn ? 1 : 0.72);

        if (inCone || veryClose) {
            if (hasLineOfSight(originX, originY, player.x, player.y, blockers)) {
                this.canSeePlayer = true;
            }
        }
    }

    update(dt, ctxGame) {
        const { player, powerOn, unlockedMaxZone, radio, onPowerRestored, onRadioTurnedOff } = ctxGame;

        // Timer herunterzählen
        if (this.dirtyTimer > 0) this.dirtyTimer = Math.max(0, this.dirtyTimer - dt);
        if (this.captureCooldown > 0) this.captureCooldown = Math.max(0, this.captureCooldown - dt);
        if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
        if (this.voiceTimer > 0) this.voiceTimer = Math.max(0, this.voiceTimer - dt);
        if (this.voiceCooldown > 0) this.voiceCooldown = Math.max(0, this.voiceCooldown - dt);
        if (this.pathTimer > 0) this.pathTimer = Math.max(0, this.pathTimer - dt);

        // Fußspuren altern lassen
        for (let i = this.footprints.length - 1; i >= 0; i--) {
            this.footprints[i].life -= dt;
            if (this.footprints[i].life <= 0) this.footprints.splice(i, 1);
        }

        // Capture-Zustand wird von game.js verwaltet
        if (this.state === "CAPTURE") {
            this.vx = 0;
            this.vy = 0;
            return;
        }

        // Betäubung
        if (this.state === "STUNNED") {
            this.vx = 0;
            this.vy = 0;
            this.stunTimer -= dt;
            if (this.stunTimer <= 0) {
                this.state = this.memoryTimer > 0 ? "SEARCH" : "PATROL";
                this.stateTimer = 3.0;
                this.pathTimer = 0;
            }
            return;
        }

        // Sichtprüfung
        this.updateVision(player, powerOn);

        // Verdacht / Erinnerung aktualisieren (KEIN Reset mehr!)
        const distToPlayer = dist(this.x, this.y, player.x, player.y);
        if (this.canSeePlayer) {
            const distFactor = clamp(1.35 - distToPlayer / BALANCE.teacher.visionRange, 0.55, 1.45);
            let rise = BALANCE.teacher.suspicionRiseBase * distFactor * this.diff.suspicionMult;

            // Pappkarton-Stealth: Im Stillstand kaum verdächtig, in Bewegung vor ihren Augen schon!
            if (player.inBox) {
                rise = player.isMoving
                    ? BALANCE.teacher.suspicionRiseBoxMoving * this.diff.suspicionMult
                    : BALANCE.teacher.suspicionRiseBoxStill;
                if (player.isMoving) this.say("suspicious");
            } else if (player.crouching) {
                rise *= 0.8;
            }

            this.suspicion = clamp(this.suspicion + rise * dt, 0, 100);

            if (!player.inBox || player.isMoving || distToPlayer < 55) {
                this.lastKnownPos = { x: player.x, y: player.y };
            }

            if (this.suspicion >= BALANCE.teacher.suspicionThresholdChase) {
                if (this.state !== "CHASE") {
                    this.state = "CHASE";
                    this.audio.playAlarm();
                    this.say("chase", true);
                }
                this.memoryTimer = BALANCE.teacher.memoryDuration;
            } else if (
                this.suspicion >= BALANCE.teacher.suspicionThresholdInvestigate &&
                !["CHASE", "INVESTIGATE_POWER", "TURN_OFF_RADIO"].includes(this.state)
            ) {
                this.state = "SUSPICIOUS";
                this.stateTimer = 4.0;
                this.investigatePos = { x: player.x, y: player.y };
            }
        } else {
            this.suspicion = clamp(this.suspicion - BALANCE.teacher.suspicionDecay * dt, 0, 100);
            if (this.memoryTimer > 0) {
                this.memoryTimer = Math.max(0, this.memoryTimer - dt);
            }
        }

        // State-Maschine ausführen
        const fuseX = this.map.fusebox.x + this.map.fusebox.w / 2;
        const fuseY = this.map.fusebox.y + this.map.fusebox.h + 24;

        switch (this.state) {
            case "CHASE": {
                if (this.canSeePlayer) {
                    this.targetPos = { x: player.x, y: player.y };
                } else if (this.memoryTimer > 0 && this.lastKnownPos) {
                    // Echte Erinnerung: läuft zur letzten bekannten Position!
                    this.targetPos = this.lastKnownPos;
                } else {
                    // Erinnerung abgelaufen -> suchen!
                    this.state = "SEARCH";
                    this.stateTimer = BALANCE.teacher.searchDuration;
                    this.pathTimer = 0;
                    this.targetPos = this.lastKnownPos;
                }
                break;
            }

            case "SUSPICIOUS": {
                this.stateTimer -= dt;
                this.targetPos = this.investigatePos || this.lastKnownPos;
                if (this.targetPos && dist(this.x, this.y, this.targetPos.x, this.targetPos.y) < 42) {
                    this.state = "SEARCH";
                    this.stateTimer = 3.6;
                } else if (this.stateTimer <= 0) {
                    this.state = "PATROL";
                }

                break;
            }

            case "SEARCH": {
                this.stateTimer -= dt;
                if (this.lastKnownPos && dist(this.x, this.y, this.lastKnownPos.x, this.lastKnownPos.y) > 48) {
                    this.targetPos = this.lastKnownPos;
                } else {
                    // Suchend umherblicken
                    this.targetPos = null;
                    this.angle += Math.sin(performance.now() * 0.004) * 2.2 * dt;
                }
                if (this.stateTimer <= 0) {
                    if (!powerOn && ctxGame.powerRepairTimer > 0) {
                        this.state = "REPAIR_DELAY";
                    } else {
                        this.state = "PATROL";
                    }
                    this.pickPatrolTarget(unlockedMaxZone);
                }
                break;
            }

            case "INVESTIGATE_POWER": {
                this.targetPos = { x: fuseX, y: fuseY };
                if (dist(this.x, this.y, fuseX, fuseY) < 62) {
                    if (ctxGame.powerRepairTimer > 0) {
                        // Nicht sofort reparieren -> erst im Dunkeln umherirren!
                        this.state = "REPAIR_DELAY";
                        this.repairWanderTimer = 0;
                        this.say("power");
                    } else {
                        onPowerRestored();
                        this.state = "PATROL";
                    }
                }
                break;
            }

            case "REPAIR_DELAY": {
                if (powerOn) {
                    this.state = "PATROL";
                    break;
                }
                if (ctxGame.powerRepairTimer <= 0) {
                    // Timer abgelaufen -> zurück zum Schaltkasten & reparieren!
                    this.returningToFusebox = true;
                    this.targetPos = { x: fuseX, y: fuseY };
                    if (dist(this.x, this.y, fuseX, fuseY) < 66) {
                        this.returningToFusebox = false;
                        onPowerRestored();
                        this.state = "PATROL";
                    }
                } else {
                    // Im Dunkeln herumirren
                    this.repairWanderTimer -= dt;
                    if (
                        this.repairWanderTimer <= 0 ||
                        !this.targetPos ||
                        dist(this.x, this.y, this.targetPos.x, this.targetPos.y) < 42
                    ) {
                        this.pickPatrolTarget(unlockedMaxZone);
                        this.repairWanderTimer = 5.0;
                    }
                }
                break;
            }

            case "GO_TO_RADIO": {
                if (!radio || !radio.active) {
                    this.state = "PATROL";
                    break;
                }
                this.targetPos = { x: radio.x, y: radio.y };
                if (dist(this.x, this.y, radio.x, radio.y) < 52) {
                    this.state = "TURN_OFF_RADIO";
                    this.radioTurnOffTimer = BALANCE.items.radioTurnOffTime;
                    this.path = [];
                    this.say("radio", true);
                }
                break;
            }

            case "TURN_OFF_RADIO": {
                if (!radio || !radio.active) {
                    this.state = "PATROL";
                    break;
                }
                this.targetPos = null;
                this.radioTurnOffTimer -= dt;
                if (this.radioTurnOffTimer <= 0) {
                    onRadioTurnedOff();
                    this.state = "SEARCH";
                    this.stateTimer = 3.0;
                }
                break;
            }

            case "PATROL":
            default: {
                if (!powerOn && ctxGame.powerRepairTimer <= 0) {
                    this.state = "INVESTIGATE_POWER";
                    break;
                }
                if (!this.targetPos || dist(this.x, this.y, this.targetPos.x, this.targetPos.y) < 42) {
                    this.pickPatrolTarget(unlockedMaxZone);
                }
                break;
            }
        }

        // Bewegung über A*-Pathfinding
        const speed = this.getCurrentSpeed();
        if (this.targetPos && speed > 0) {
            if (this.pathTimer <= 0 || this.path.length === 0) {
                this.path = this.pf.findPath(this.x, this.y, this.targetPos.x, this.targetPos.y);
                this.pathTimer = BALANCE.teacher.pathUpdateInterval;
            }

            while (this.path.length > 0 && dist(this.x, this.y, this.path[0].x, this.path[0].y) < 22) {
                this.path.shift();
            }

            // Если A* не нашёл путь — не идём в упор через стену/дверь
            if (this.path.length === 0) {
                this.vx = 0;
                this.vy = 0;
                this.stuckTimer += dt * 1.5;
                this.hardStuckTimer += dt * 1.5;
            } else {
                const moveTarget = this.path[0];
                const dx = moveTarget.x - this.x;
                const dy = moveTarget.y - this.y;
                const d = Math.hypot(dx, dy);

                if (d > 4) {
                    const stepX = (dx / d) * speed * dt;
                    const stepY = (dy / d) * speed * dt;
                    this.moveWithCollision(stepX, stepY);

                    const desiredAngle = Math.atan2(dy, dx);
                    this.angle += angleDiff(desiredAngle, this.angle) * clamp(dt * 8.5, 0, 1);
                    if (Math.abs(dx) > 4) this.flipX = dx < 0;

                    this.autoOpenDoors();

                    this.walkPhase += dt * (speed / 24);
                    this.footprintTimer -= dt;
                    if (this.footprintTimer <= 0) {
                        this.footprintTimer = BALANCE.teacher.footprintInterval;
                        this.footprints.push({
                            x: this.x + (Math.random() - 0.5) * 10,
                            y: this.y + 8,
                            angle: this.angle,
                            life: BALANCE.teacher.footprintLifetime,
                            maxLife: BALANCE.teacher.footprintLifetime
                        });
                    }

                    this.stepSoundTimer -= dt;
                    if (this.stepSoundTimer <= 0) {
                        this.stepSoundTimer = this.state === "CHASE" ? 0.3 : 0.48;
                        if (distToPlayer < 460) {
                            this.audio.playStep(true, false);
                        }
                    }
                }
            }

            // Anti-Stuck-Überwachung
            const moved = Math.hypot(this.x - this.lastX, this.y - this.lastY);
            if (moved < speed * dt * 0.15) {
                this.stuckTimer += dt;
                this.hardStuckTimer += dt;

                if (this.stuckTimer > 0.75) {
                    this.path = this.pf.findPath(this.x, this.y, this.targetPos.x, this.targetPos.y);
                    this.pathTimer = 0.4;
                    this.stuckTimer = 0;
                }

                if (this.hardStuckTimer > 2.2) {
                    this.path = [];
                    this.hardStuckTimer = 0;
                    this.stuckTimer = 0;
                    if (this.state === "SUSPICIOUS" || this.state === "SEARCH" || this.state === "CHASE") {
                        this.lastKnownPos = null;
                        this.investigatePos = null;
                        this.state = "PATROL";
                    }
                    this.pickPatrolTarget(unlockedMaxZone);
                }
            } else {
                this.stuckTimer = 0;
                this.hardStuckTimer = 0;
            }

            this.lastX = this.x;
            this.lastY = this.y;
        } else {
            this.vx = 0;
            this.vy = 0;
            this.lastX = this.x;
            this.lastY = this.y;
        }
    }

    pickPatrolTarget(unlockedMaxZone) {
        const candidates = this.map.patrolPoints.filter((p) => p.zone <= unlockedMaxZone);
        if (candidates.length === 0) return;
        let choice = pickRandom(candidates);
        for (let i = 0; i < 6; i++) {
            const c = pickRandom(candidates);
            if (dist(this.x, this.y, c.x, c.y) > 220) {
                choice = c;
                break;
            }
        }
        this.targetPos = { x: choice.x, y: choice.y };
        this.pathTimer = 0;
    }

    autoOpenDoors() {
        for (const d of this.map.doors) {
            if (d.locked || d.open) continue;
            const cx = d.x + d.w / 2;
            const cy = d.y + d.h / 2;
            if (dist(this.x, this.y, cx, cy) < 62) {
                d.open = true;
                this.audio.playDoor(true);
            }
        }
    }

    moveWithCollision(dx, dy) {
        // Normale Türen blockieren Stöcker nicht (sie öffnet sie), verschlossene schon!
        const solids = getSolidRects(this.map, false, true);
        for (const d of this.map.doors) {
            if (d.locked && !d.open) solids.push(d);
        }

        const nx = this.x + dx;
        const hbX = this.getHitbox(nx, this.y);
        let hitX = false;
        for (const s of solids) {
            if (rectsOverlap(hbX, s)) {
                hitX = true;
                break;
            }
        }
        if (!hitX) this.x = nx;

        const ny = this.y + dy;
        const hbY = this.getHitbox(this.x, ny);
        let hitY = false;
        for (const s of solids) {
            if (rectsOverlap(hbY, s)) {
                hitY = true;
                break;
            }
        }
        if (!hitY) this.y = ny;

        this.vx = hitX ? 0 : dx;
        this.vy = hitY ? 0 : dy;
    }
}
