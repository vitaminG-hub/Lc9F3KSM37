/**
 * Zentrale deutsche Textdatei für "Five Nights at Stöcker".
 * 100% der Spieltexte liegen hier.
 */

// =====================================================================
// TODO: HIER EIGENEN TEXT EINFÜGEN (Startbildschirm & Autoren-Hinweis)
// =====================================================================
export const MANUAL_START_TEXT = {
    // TODO: HIER EIGENEN TEXT EINFÜGEN — Kurze Beschreibung / Story auf dem Startbildschirm
    introTitle: "Über dieses Spiel",
    introBody:
        "TODO: HIER EIGENEN TEXT EINFÜGEN — Fünf Nächte an Bord einer riesigen Luxusyacht, " +
        "allein mit Frau Stöcker. Finde Schlüssel, Brecheisen und Werkzeuge, schalte notfalls " +
        "den Strom ab und entkomme in Nacht 5 über das Pooldeck ins Rettungsboot!",

    // TODO: HIER EIGENEN TEXT EINFÜGEN — Autor / Entwickler / Danksagung
    authorLabel: "Entwickler",
    authorBody: "TODO: HIER EIGENEN TEXT EINFÜGEN — Dein Name / Klasse / Credits hier eintragen.",
};
// =====================================================================

export const TEXTS = {
    title: "Five Nights at Stöcker",
    subtitle: "Stealth-Überleben an Bord der Yacht MS Stöcker",

    buttons: {
        start: "Spiel starten",
        skins: "Skins",
        close: "Schließen",
        resume: "Weiterspielen",
        restart: "Neu starten",
        toMenu: "Zum Hauptmenü",
        continueNight: "Weiter zur nächsten Nacht",
        soundOn: "Ton: AN",
        soundOff: "Ton: AUS",
        playAgain: "Nochmal spielen",
        back: "Zurück",
    },

    difficulty: {
        label: "Schwierigkeitsgrad",
        leicht: "Leicht",
        leichtDesc: "Machbares QTE beim Fang + 1 kostenlose Wiederbelebung in derselben Sektion.",
        schwer: "Schwer",
        schwerDesc: "Ohne Baseballschläger kaum zu entkommen. Keine Wiederbelebung!",
    },

    controlsHint: [
        ["WASD / Pfeile", "Bewegen"],
        ["Shift", "Sprint (Ausdauer)"],
        ["Strg / C", "Schleichen"],
        ["Leertaste", "Springen"],
        ["Q / F", "Dash (Ausweichen)"],
        ["E", "Benutzen / Kisten / Türen"],
        ["Mausrad", "Slot wechseln"],
        ["LKS", "Item benutzen / werfen"],
        ["1", "Debug-Modus"],
        ["Esc / P", "Pause"],
    ],

    hud: {
        night: "Nacht",
        ofFive: "/ 5",
        stamina: "Ausdauer",
        dash: "Dash",
        reviveLeft: "Rettung",
        powerOn: "Strom: AN",
        powerOff: "Strom: AUS",
        crouch: "Schleichen",
        box: "Im Karton",
        nvg: "Nachtsicht",
        flashlight: "Lampe",
        radioReady: "Rekorder bereit!",
        radioNeedsBatteries: "Rekorder: {n}/2 Batterien",
        keyring: "Schlüsselbund",
        noKeys: "Keine Schlüssel",
        poopCooldown: "Nachladen...",
    },

    states: {
        PATROL: "...",
        SUSPICIOUS: "?",
        ALERT: "?!",
        CHASE: "!",
        SEARCH: "?",
        INVESTIGATE_POWER: "⚡!",
        REPAIR_DELAY: "⚡?",
        GO_TO_RADIO: "♪?",
        TURN_OFF_RADIO: "♪!",
        STUNNED: "★",
        CAPTURE: "!!",
    },

    zones: {
        1: "Sektion 1 — Hauptsalon & Kombüse",
        2: "Sektion 2 — Lager & Werkdeck",
        3: "Sektion 3 — Nordflügel & Oberkabinen",
        4: "Sektion 4 — Brücke & VIP-Suites",
        5: "Sektion 5 — Außendeck, Pool & Rettungsboot",
    },

    nightComplete: {
        1: {
            title: "Du hast Nacht 1 überlebt!",
            subtitle: "Die nächste Sektion ist nun geöffnet. Achte auf das Brecheisen!",
        },
        2: {
            title: "Du hast Nacht 2 überlebt!",
            subtitle: "Du hast die Tür lautstark aufgebrochen! Der Weg nach Norden ist frei.",
        },
        3: {
            title: "Du hast Nacht 3 überlebt!",
            subtitle: "Achterdeck freigeschaltet. Bleib leise und nutze deine Ausrüstung!",
        },
        4: {
            title: "Du hast Nacht 4 überlebt!",
            subtitle: "Letzte Nacht! Erreiche den Pool auf dem Außendeck und flieh mit dem Boot!",
        },
    },

    screens: {
        pauseTitle: "Pause",
        pauseText: "Frau Stöcker wartet im Flur...",
        skinsTitle: "Skins auswählen",
        skinsHint: "Fehlende Platzhalter-Bilder werden automatisch sicher dargestellt.",
        skinsPlayer: "Spieler",
        skinsTeacher: "Frau Stöcker",
        gameOverTitle: "GAME OVER",
        gameOverText: "Frau Stöcker hat dich erwischt! Nachsitzen bis zum Morgengrauen.",
        reviveTitle: "Zweite Chance!",
        reviveText: "Du hast deine kostenlose Wiederbelebung genutzt. Dein Fortschritt bleibt erhalten!",
        victoryTitle: "Entkommen!",
        victoryText: "Du hast das Rettungsboot erreicht und alle 5 Nächte bei Frau Stöcker überlebt!",
        qteTitle: "ERWISCHT!",
        qteHint: "Drücke schnell [E] oder [LKS], um dich loszureißen!",
        qteBatSaved: "Baseballschläger eingesetzt! Frau Stöcker ist betäubt!",
    },

    prompts: {
        openCrate: "[E] Kiste durchsuchen",
        crateEmpty: "Leer",
        crateSearching: "Durchsuche...",
        pickup: "[E] Aufheben: {item}",
        openDoor: "[E] Tür öffnen",
        closeDoor: "[E] Tür schließen",
        lockedKey: "Verschlossen — braucht {key}",
        lockedCrowbar: "Vernagelt — braucht Brecheisen",
        pryCrowbar: "[E] Mit Brecheisen aufbrechen (LAUT!)",
        prying: "Breche auf...",
        fuseboxLocked: "Schaltkasten — braucht Schaltkasten-Schlüssel",
        fuseboxOpenNeedCutters: "Geöffnet — braucht Seitenschneider",
        fuseboxCut: "[E] Kabel durchschneiden (Strom aus!)",
        fuseboxCutting: "Schneide Kabel...",
        fuseboxCutDone: "Kabel durchtrennt — Strom ausgefallen",
        fuseboxOk: "Stromversorgung aktiv",
        radioPickup: "[E] Kassettenrekorder nehmen",
        radioPlace: "[LKS] Aufstellen & starten",
        radioNeedBat: "Rekorder braucht {n} Batterie(n)",
        radioActive: "Läuft laut! Lockt Frau Stöcker an",
        escapeBoat: "[E] Mit dem Rettungsboot fliehen!",
    },

    toasts: {
        pickedUp: "+ {item}",
        inventoryFull: "Inventar voll! Lege zuerst etwas ab oder nutze einen Slot.",
        batteryInserted: "Batterie in den Rekorder eingesetzt ({n}/2)!",
        radioStarted: "Kassettenrekorder läuft! Alle herhören...",
        radioStopped: "Frau Stöcker hat den Rekorder ausgeschaltet!",
        powerOut: "STROMAUSFALL! Kameras sind offline!",
        powerRestored: "Der Strom ist wieder da! Kameras laufen wieder.",
        cameraAlert: "Sicherheitskamera hat dich entdeckt!",
        poopHit: "Volltreffer! Frau Stöcker ist verlangsamt!",
        poopEmpty: "Keine Kaka mehr! Finde Nachschub in Kisten.",
        bananaPlaced: "Bananenschale ausgelegt!",
        bananaSlip: "RUTSCH! Frau Stöcker ist ausgerutscht!",
        batSaved: "BONK! Der Schläger ist zerbrochen, aber du bist frei!",
        boxOn: "Pappkarton aufgesetzt — Kameras sehen dich nicht.",
        boxOff: "Pappkarton abgenommen.",
        flashlightOn: "Taschenlampe AN",
        flashlightOff: "Taschenlampe AUS",
        nvgOn: "Nachtsichtgerät AN",
        nvgOff: "Nachtsichtgerät AUS",
        crowbarNoise: "KRAAACK! Das war extrem laut!",
        doorUnlocked: "Tür entriegelt!",
        noRevives: "Keine Wiederbelebung mehr übrig!",
        debugOn: "Debug-Modus AKTIV (Taste 1)",
        debugOff: "Debug-Modus AUS",
    },

    // Humorvolle deutsche Sprüche von Frau Stöcker
    teacherLines: {
        chase: [
            "Stehen bleiben!",
            "Ab auf den Flur!",
            "Kein Rennen auf der Yacht!",
            "Das gibt einen Verweis!",
            "Sofort herkommen!",
        ],
        suspicious: [
            "Wer war das?",
            "Hab ich da was gehört?",
            "Ein Karton?! Mitten im Flur?",
            "Hm... sehr verdächtig!",
        ],
        poopHit: [
            "IGITT! Was soll das?!",
            "Das riecht hier verdächtig!",
            "SOFORT zum Direktor!",
            "Meine schöne Jacke!",
        ],
        banana: [
            "WHOAAA! Wer legt hier Obst hin?!",
            "Aua! Mein Rücken!",
        ],
        bat: [
            "AU! Das ist Sachbeschädigung!",
            "Hey! Nicht ins Gesicht!",
        ],
        power: [
            "Wer hat das Licht ausgemacht?!",
            "Na warte... wo ist der Kasten?",
            "Kein Strom, kein Spaß!",
        ],
        radio: [
            "Diese Musik ist zu laut!",
            "Sofort ausmachen!",
        ],
        camera: [
            "Die Kamera lügt nie!",
            "Aha! Auf dem Monitor gesehen!",
        ],
    },

    debug: {
        title: "DEBUG-MODUS (Taste 1)",
        giveAll: "Alle Items geben",
        tpNextDoor: "Zur nächsten Tür",
        tpBoat: "Zum Rettungsboot",
        togglePower: "Strom An/Aus",
        shortenPower: "Licht-Timer = 5s",
        stunTeacher: "Stöcker betäuben",
        skipNight: "Nacht freischalten",
        refillKaka: "Kaka auffüllen",
    },
};
