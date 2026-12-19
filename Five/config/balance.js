/**
 * Zentrale Balance- und Timing-Konfiguration für "Five Nights at Stöcker".
 * Alle Zeiten sind in Sekunden, alle Geschwindigkeiten in Pixel pro Sekunde (px/s).
 * Ideal zum schnellen Testen und Feintuning.
 */
export const BALANCE = {
    world: {
        tileSize: 48,
        // Gesamte Yacht-Karte (deutlich breiter als hoch, alle Sektionen verbunden)
        width: 4608,  // 96 Tiles
        height: 1728, // 36 Tiles
        wallDepthFactor: 0.34,
        defaultWallHeight: 56,
    },

    player: {
        size: 62,
        hitboxW: 34,
        hitboxH: 26,
        hitboxOffsetY: 32,
        walkSpeed: 215,
        sprintSpeed: 315,
        crouchSpeed: 112,
        boxSpeed: 98,
        jumpVelocity: 390,
        gravity: 1180,

        // Ausdauer (Sprint)
        maxStamina: 100,
        staminaDrainPerSec: 34,
        staminaRegenPerSec: 22,
        staminaRegenExhaustedMult: 0.65,
        exhaustedRecoveryThreshold: 30,

        // Dash (Q / F)
        dashSpeed: 640,
        dashDuration: 0.17,
        dashCooldown: 2.8,
        dashStaminaCost: 18,

        // Inventar
        hotbarSlots: 8,
        interactRange: 88,

        // Geräusch-Radien (px)
        noiseCrouch: 45,
        noiseWalk: 145,
        noiseSprint: 290,
        noiseDash: 240,
        noiseJumpLand: 210,
        noiseCrate: 165,
        noiseCrowbar: 560,
        noiseDoor: 185,
        noisePoopHit: 240,
    },

    items: {
        poopStartAmmo: 5,
        poopMaxAmmo: 8,
        poopCooldown: 1.5,
        poopSpeed: 540,
        poopArcVz: -230,
        poopGravity: 680,
        poopSlowDuration: 5.5,
        poopSlowMultiplier: 0.50,
        poopSplatDuration: 12.0,
        poopSuspicionAdd: 34,

        bananaStunDuration: 4.5,
        batStunDuration: 5.2,

        radioBatteriesRequired: 2,
        radioLureRadius: 950,
        radioPlayDuration: 36.0,
        radioTurnOffTime: 4.0,
        radioPulseInterval: 1.6,

        crateSearchDuration: 0.85,
        crowbarOpenDuration: 1.9,
        cuttersDuration: 1.2,
    },

    power: {
        // Nach dem Durchtrennen der Kabel irrt Frau Stöcker zuerst im Dunkeln umher,
        // bevor sie den Schaltkasten tatsächlich repariert (2 Min = 120s).
        repairDelaySeconds: 120,
        // Wie schnell der Debug-Button den Timer verkürzt
        debugShortenSeconds: 5,
        ambientDarknessAlpha: 0.94,
        ambientNormalAlpha: 0.24,
        flashlightRange: 390,
        flashlightAngle: 0.78, // Radianten
        nvgDarknessAlpha: 0.36,
    },

    teacher: {
        size: 76,
        hitboxW: 38,
        hitboxH: 28,
        hitboxOffsetY: 42,

        patrolSpeed: 148,
        suspiciousSpeed: 196,
        chaseSpeed: 242,       // Etwas schneller als Gehen (215), langsamer als Sprint (315)
        powerWanderSpeed: 152,
        radioSpeed: 224,

        visionRange: 390,
        visionAngle: 1.15,     // Gesamtwinkel in Radianten
        closeSenseRange: 72,   // Sehr nahe Wahrnehmung von hinten/Seite
        hearingFrontMult: 1.0,
        hearingSideMult: 0.65,
        hearingBackMult: 0.28, // Hinten fast taub!
        hearingMaxDist: 440,

        suspicionRiseBase: 46, // pro Sekunde in Sicht
        suspicionRiseBoxMoving: 30,
        suspicionRiseBoxStill: 5,
        suspicionDecay: 14,
        suspicionThresholdInvestigate: 35,
        suspicionThresholdChase: 100,

        memoryDuration: 5.5,   // Sekunden echte Erinnerung an letzte Position
        searchDuration: 5.0,
        captureDistance: 46,
        captureCooldownAfterStun: 1.4,

        pathUpdateInterval: 0.28,
        footprintInterval: 0.42,
        footprintLifetime: 11.0,
        voiceLineCooldown: 7.5,
    },

    cameras: {
        visionRange: 320,
        visionAngle: 0.72,
        alertDelay: 1.15,      // Verzögerung bis Stöcker das Kamerasignal prüft
        detectFillSpeed: 105,  // % pro Sekunde
        detectDecaySpeed: 55,
        cooldownAfterAlert: 6.0,
    },

    difficulties: {
        leicht: {
            id: "leicht",
            revives: 1,
            teacherSpeedMult: 0.94,
            suspicionMult: 0.85,
            qteGoal: 100,
            qteGainPerPress: 14.5,
            qteDecayPerSec: 17,
            qteMaxTime: 9.0,
            powerRepairDelayMult: 1.0,
        },
        schwer: {
            id: "schwer",
            revives: 0,
            teacherSpeedMult: 1.05,
            suspicionMult: 1.25,
            qteGoal: 100,
            qteGainPerPress: 6.2,
            qteDecayPerSec: 40,
            qteMaxTime: 4.5,
            powerRepairDelayMult: 0.68, // Etwas kürzere Dunkelheit im Schwer-Modus
        },
    },
};
