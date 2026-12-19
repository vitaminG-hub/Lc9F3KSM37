import { BALANCE } from "../config/balance.js";

const T = BALANCE.world.tileSize; // 48px

/**
 * Hilfsfunktion: Erstellt ein Wandrechteck in Tile-Koordinaten.
 */
function wall(tx, ty, tw, th, opts = {}) {
    return {
        x: tx * T,
        y: ty * T,
        w: tw * T,
        h: th * T,
        wallHeight: opts.h ?? BALANCE.world.defaultWallHeight,
        color: opts.color ?? "#4a5d6e",
        frontColor: opts.frontColor ?? "#2c3a47",
        sideColor: opts.sideColor ?? "#1f2a33",
        isHull: Boolean(opts.isHull),
        blocksVision: opts.blocksVision !== false,
        kind: opts.kind || "wall",
    };
}

/**
 * Hilfsfunktion: Bodenfläche / Raumzone.
 */
function floor(tx, ty, tw, th, theme, label = "", zone = 1) {
    return {
        x: tx * T,
        y: ty * T,
        w: tw * T,
        h: th * T,
        theme, // 'hall', 'carpet', 'galley', 'tile', 'wood', 'metal', 'vip', 'deck', 'outdoor'
        label,
        zone,
    };
}

/**
 * Hilfsfunktion: Tür (Sektions-Nacht-Tür oder normale Zimmertür).
 */
function door(id, tx, ty, tw, th, opts = {}) {
    return {
        id,
        x: tx * T,
        y: ty * T,
        w: tw * T,
        h: th * T,
        orientation: opts.orientation || (tw > th ? "horizontal" : "vertical"),
        open: Boolean(opts.open),
        locked: Boolean(opts.locked),
        lockType: opts.lockType || null, // null | 'key' | 'crowbar'
        requiredItem: opts.requiredItem || null,
        nightUnlock: opts.nightUnlock || null, // 2, 3, 4, 5
        isSectionDoor: Boolean(opts.isSectionDoor),
        label: opts.label || "",
        color: opts.color || (opts.isSectionDoor ? "#d97706" : "#8b5a2b"),
        zoneFrom: opts.zoneFrom || 1,
        zoneTo: opts.zoneTo || 1,
        isUpward: Boolean(opts.isUpward),
    };
}

/**
 * Hilfsfunktion: Kiste zum Durchsuchen.
 */
function crate(id, tx, ty, items = [], style = "wood") {
    return {
        id,
        x: tx * T,
        y: ty * T,
        w: 44,
        h: 38,
        items: [...items],
        opened: false,
        style, // 'wood' | 'metal' | 'supply' | 'medical'
    };
}

/**
 * Hilfsfunktion: Direkt aufnehmbares Item auf dem Boden/Tisch.
 */
function pickup(id, itemId, tx, ty, count = 1) {
    return {
        id,
        itemId,
        x: tx * T + T / 2,
        y: ty * T + T / 2,
        count,
        taken: false,
    };
}

/**
 * Hilfsfunktion: Dekoration (rein visuell oder mit Kollision).
 */
function prop(type, tx, ty, tw, th, solid = true, color = "#5c4033") {
    return {
        type, // 'table', 'bed', 'counter', 'sofa', 'crate_deco', 'lounger', 'plant', 'console', 'sink'
        x: tx * T,
        y: ty * T,
        w: tw * T,
        h: th * T,
        solid,
        color,
    };
}

/**
 * Hilfsfunktion: Sicherheitskamera.
 */
function camera(id, tx, ty, baseAngle, sweepRange = 0.65, sweepSpeed = 0.55, zone = 1, rotating = true) {
    return {
        id,
        x: tx * T + T / 2,
        y: ty * T + T / 2,
        baseAngle,
        angle: baseAngle,
        sweepRange: rotating ? sweepRange : 0,
        sweepSpeed: rotating ? sweepSpeed : 0,
        rotating,
        zone,
        detectMeter: 0,
        alertCooldown: 0,
        pendingAlertTimer: 0,
        pendingAlertPos: null,
        phase: Math.random() * Math.PI * 2,
    };
}

/**
 * Baut die komplette, zusammenhängende Yacht-Karte "MS Stöcker" (96x36 Tiles = 4608x1728px).
 * Alle geöffneten Sektionen bleiben permanent begehbar (Backtracking jederzeit möglich!).
 */
export function createYachtMap() {
    const W = BALANCE.world.width;
    const H = BALANCE.world.height;

    // ------------------------------------------------------------
    // BODENBEREICHE (5 Sektionen: Links -> Rechts + 2x NACH OBEN!)
    // ------------------------------------------------------------
    const floors = [
        // Sektion 1 (Nacht 1): Hauptsalon & Kombüse (x: 2..24, y: 2..33)
        floor(2, 15, 23, 6, "hall", "Hauptflur", 1),
        floor(2, 2, 11, 13, "carpet", "Großer Salon", 1),
        floor(13, 2, 12, 13, "galley", "Kombüse", 1),
        floor(2, 21, 11, 13, "wood", "Bibliothek", 1),
        floor(13, 21, 12, 13, "tile", "Waschraum", 1),

        // Sektion 2 (Nacht 2): Lager & Werkdeck (UNTEN: x: 25..47, y: 17..33)
        floor(25, 17, 12, 17, "metal", "Lagerhalle", 2),
        floor(37, 17, 11, 17, "metal", "Werkdeck", 2),

        // Sektion 3 (Nacht 3): Nordflügel & Oberkabinen (OBEN: x: 25..47, y: 2..15)
        floor(25, 2, 11, 14, "carpet", "Oberkabine West", 3),
        floor(36, 2, 12, 14, "wood", "Nordflur", 3),

        // Sektion 4 (Nacht 4): Brücke, VIP-Suites & Ost-Lounge (x: 48..70, y: 2..33 + x: 71..93, y: 18..33)
        floor(48, 2, 11, 14, "vip", "Brücke", 4),
        floor(59, 2, 12, 14, "vip", "VIP-Suite Nord", 4),
        floor(48, 16, 23, 18, "hall", "Achterdeck-Halle", 4),
        floor(71, 18, 23, 16, "deck", "Ost-Lounge", 4),

        // Sektion 5 (Nacht 5): Außendeck, Pool & Rettungsboot (OBEN OST: x: 71..93, y: 2..17)
        floor(71, 2, 23, 16, "outdoor", "Pooldeck", 5),
    ];

    // ------------------------------------------------------------
    // WÄNDE (äußerer Yacht-Rumpf fest geschlossen — kein Über-Bord-Fallen)
    // ------------------------------------------------------------
    const walls = [
        // Äußerer Rumpf
        wall(0, 0, 96, 2, { isHull: true, h: 68, color: "#52697d", frontColor: "#2e4050" }),
        wall(0, 34, 96, 2, { isHull: true, h: 58, color: "#52697d", frontColor: "#2e4050" }),
        wall(0, 2, 2, 32, { isHull: true, h: 68, color: "#52697d", frontColor: "#2e4050" }),
        wall(94, 2, 2, 32, { isHull: true, h: 68, color: "#52697d", frontColor: "#2e4050" }),

        // ---- SEKTION 1 INNENWÄNDE ----
        // Nord-Räume (y: 14) mit 2-Tile-Türen
        wall(2, 14, 4, 1, { color: "#64748b" }),
        wall(8, 14, 9, 1, { color: "#64748b" }),
        wall(19, 14, 5, 1, { color: "#64748b" }),
        // Trennwand Salon / Kombüse (x: 12)
        wall(12, 2, 1, 12, { color: "#64748b" }),

        // Süd-Räume (y: 21) mit 2-Tile-Türen
        wall(2, 21, 4, 1, { color: "#64748b" }),
        wall(8, 21, 9, 1, { color: "#64748b" }),
        wall(19, 21, 5, 1, { color: "#64748b" }),
        // Trennwand Bibliothek / Waschraum (x: 12)
        wall(12, 22, 1, 12, { color: "#64748b" }),

        // ---- TRENNWAND SEKTION 1 -> SEKTION 2 (x: 24) ----
        // Nacht-Tür 1 liegt bei x: 24, y: 22..24 (3 Tiles hoch!)
        wall(24, 2, 1, 20, { color: "#55687a", h: 62 }),
        wall(24, 25, 1, 9, { color: "#55687a", h: 62 }),

        // ---- SEKTION 2 INNENWÄNDE (Lager & Werkdeck, y: 17..33) ----
        // Trennwand Lagerhalle / Werkdeck (x: 36), breiter Durchgang bei y: 23..26
        wall(36, 17, 1, 6, { color: "#5c6b73" }),
        wall(36, 27, 1, 7, { color: "#5c6b73" }),
        // Sichtschutz-Regal / Nische im Werkdeck für den geheimen Schaltkasten
        wall(28, 27, 4, 1, { color: "#4a5a66", h: 42 }),
        wall(31, 22, 1, 3, { color: "#4a5a66", h: 42 }),

        // ---- HORIZONTALE TRENNWAND SEKTION 2 -> SEKTION 3 (y: 16) ----
        // Nacht-Tür 2 (↑ NACH OBEN, Brecheisen!) bei x: 40..42, y: 16 (3 Tiles breit!)
        wall(25, 16, 15, 1, { color: "#5b4a3f", h: 62 }),
        wall(43, 16, 5, 1, { color: "#5b4a3f", h: 62 }),

        // ---- SEKTION 3 INNENWÄNDE (Nordflügel, x: 25..47, y: 2..15) ----
        // Trennwand Oberkabine West / Nordflur (x: 35), Tür bei y: 7..9
        wall(35, 2, 1, 5, { color: "#736357" }),
        wall(35, 10, 1, 6, { color: "#736357" }),
        // Deko-Trennwand im Nordflur
        wall(41, 6, 1, 4, { color: "#736357", h: 44 }),

        // ---- TRENNWAND SEKTION 3 -> SEKTION 4 (x: 48) ----
        // Nacht-Tür 3 (→ rechts, key_2) liegt bei x: 48, y: 7..9 (3 Tiles hoch!)
        // Unten (y: 10..33) komplett getrennt von Sektion 2!
        wall(48, 2, 1, 5, { color: "#4b5f73", h: 62 }),
        wall(48, 10, 1, 24, { color: "#4b5f73", h: 62 }),

        // ---- SEKTION 4 INNENWÄNDE (Brücke, VIP-Suites, Achterdeck-Halle) ----
        // Trennwand Nord-Bereich (Brücke & VIP) zur Achterdeck-Halle (y: 15), 2 Durchgänge
        wall(49, 15, 4, 1, { color: "#5b6e82" }),
        wall(56, 15, 7, 1, { color: "#5b6e82" }),
        wall(66, 15, 5, 1, { color: "#5b6e82" }),
        // Trennwand Brücke / VIP-Suite (x: 59), Durchgang bei y: 6..8
        wall(59, 2, 1, 4, { color: "#5b6e82" }),
        wall(59, 9, 1, 6, { color: "#5b6e82" }),
        // Mittlere Säule in der Achterdeck-Halle für Stealth-Loops
        wall(56, 22, 6, 3, { color: "#5b6e82", h: 48 }),

        // Wand zwischen Achterdeck-Halle (x: 49..70) und Ost-Lounge (x: 71..93)
        // Oben (y: 2..17) trennt sie VIP-Suite vom Outdoor-Pooldeck!
        // Unten (y: 23..26) breiter Durchgang in die Ost-Lounge!
        wall(71, 2, 1, 21, { color: "#4f6d7a", h: 62 }),
        wall(71, 27, 1, 7, { color: "#4f6d7a", h: 62 }),

        // Stealth-Pfeiler in der Ost-Lounge
        wall(79, 24, 2, 5, { color: "#6c7a89", h: 46 }),
        wall(87, 24, 2, 5, { color: "#6c7a89", h: 46 }),

        // ---- HORIZONTALE TRENNWAND OST-LOUNGE -> SEKTION 5 POOLDECK (y: 17) ----
        // Nacht-Tür 4 (↑ NACH OBEN, key_3) bei x: 81..83, y: 17 (3 Tiles breit!)
        wall(72, 17, 9, 1, { color: "#3d6b7d", h: 62 }),
        wall(84, 17, 10, 1, { color: "#3d6b7d", h: 62 }),
    ];

    // ------------------------------------------------------------
    // POOL (im Außendeck / Sektion 5 — solide Wasserfläche zum Umlaufen!)
    // ------------------------------------------------------------
    const pool = {
        x: 77 * T,
        y: 6 * T,
        w: 10 * T,
        h: 6 * T,
    };

    // ------------------------------------------------------------
    // RETTUNGSBOOT (Fluchtpunkt am Nordost-Rand des Pooldecks!)
    // ------------------------------------------------------------
    const lifeboat = {
        x: 89.5 * T,
        y: 3.5 * T,
        w: 3.2 * T,
        h: 2.0 * T,
    };

    // ------------------------------------------------------------
    // TÜREN (Sektions-Nacht-Türen + normale Kabinentüren)
    // ------------------------------------------------------------
    const doors = [
        // Normale Türen in Sektion 1 (mit E öffnen/schließen!)
        door("d_1a", 6, 14, 2, 1, { orientation: "horizontal", open: false, label: "Großer Salon" }),
        door("d_1b", 17, 14, 2, 1, { orientation: "horizontal", open: false, label: "Kombüse" }),
        door("d_1c", 6, 21, 2, 1, { orientation: "horizontal", open: false, label: "Bibliothek" }),
        door("d_1d", 17, 21, 2, 1, { orientation: "horizontal", open: false, label: "Waschraum" }),

        // Normale Tür in Sektion 3
        door("d_3a", 35, 7, 1, 3, { orientation: "vertical", open: false, label: "Oberkabine West" }),

        // Normale Tür in Sektion 4
        door("d_4a", 59, 6, 1, 3, { orientation: "vertical", open: false, label: "VIP-Suite" }),

        // ==== 4 SEKTIONS-ÜBERGÄNGE (NACHT 1->2, 2->3↑, 3->4, 4->5↑) ====
        door("night_1", 24, 22, 1, 3, {
            orientation: "vertical",
            open: false,
            locked: true,
            lockType: "key",
            requiredItem: "key_1",
            nightUnlock: 2,
            isSectionDoor: true,
            zoneFrom: 1,
            zoneTo: 2,
            color: "#d4a017",
            label: "Schleuse Sektion 2",
        }),
        door("night_2", 40, 16, 3, 1, {
            orientation: "horizontal",
            open: false,
            locked: true,
            lockType: "crowbar",
            requiredItem: "crowbar",
            nightUnlock: 3,
            isSectionDoor: true,
            isUpward: true,
            zoneFrom: 2,
            zoneTo: 3,
            color: "#c0392b",
            label: "Nordflügel (↑)",
        }),
        door("night_3", 48, 7, 1, 3, {
            orientation: "vertical",
            open: false,
            locked: true,
            lockType: "key",
            requiredItem: "key_2",
            nightUnlock: 4,
            isSectionDoor: true,
            zoneFrom: 3,
            zoneTo: 4,
            color: "#2980b9",
            label: "Achterdeck & Brücke",
        }),
        door("night_4", 81, 17, 3, 1, {
            orientation: "horizontal",
            open: false,
            locked: true,
            lockType: "key",
            requiredItem: "key_3",
            nightUnlock: 5,
            isSectionDoor: true,
            isUpward: true,
            zoneFrom: 4,
            zoneTo: 5,
            color: "#e84393",
            label: "Pooldeck (↑)",
        }),
    ];

    // ------------------------------------------------------------
    // ELEKTROSCHALTKASTEN (Position bewusst nicht auf dem HUD verraten!)
    // Versteckt in der südwestlichen Nische der Lagerhalle (Sektion 2).
    // ------------------------------------------------------------
    const fusebox = {
        x: 26.2 * T,
        y: 30.8 * T,
        w: 50,
        h: 42,
        unlocked: false,   // erst mit key_power
        wiresCut: false,   // erst mit cutters
    };

    // ------------------------------------------------------------
    // KISTEN (alle wichtigen Items garantiert erreichbar!)
    // ------------------------------------------------------------
    const crates = [
        // Sektion 1
        crate("c_1_key", 21, 5.6, ["key_1"], "supply"),
        crate("c_1_flash", 21, 29, ["flashlight"], "metal"),
        crate("c_1_kaka1", 15, 29, ["kaka", "kaka"], "wood"),
        crate("c_1_kaka2", 15, 5.6, ["kaka"], "wood"),
        crate("c_1_ban", 4, 29, ["banane"], "wood"),
        crate("c_1_empty", 8, 5, ["kaka"], "wood"),

        // Sektion 2
        crate("c_2_bat1", 28, 19, ["batterie"], "metal"),
        crate("c_2_box", 33, 30, ["box"], "supply"),
        crate("c_2_kaka", 39, 30, ["kaka", "kaka"], "wood"),
        crate("c_2_ban", 44, 20, ["banane"], "wood"),
        crate("c_2_bat", 45, 29, ["schlaeger"], "supply"),

        // Sektion 3 (Nordflügel)
        crate("c_3_kpow", 27, 4, ["key_power"], "metal"),
        crate("c_3_nvg", 32, 12, ["nvg"], "supply"),
        crate("c_3_cut", 39, 4.5, ["cutters"], "metal"),
        crate("c_3_key2", 45, 12, ["key_2"], "supply"),
        crate("c_3_kaka", 27, 12, ["kaka", "banane"], "wood"),

        // Sektion 4 (Brücke, VIP, Achterdeck, Ost-Lounge)
        crate("c_4_key3", 68, 4, ["key_3"], "supply"),
        crate("c_4_bat", 51, 29, ["schlaeger"], "supply"),
        crate("c_4_ban", 66, 28, ["banane", "kaka"], "wood"),
        crate("c_4_kaka", 75, 29, ["kaka", "kaka"], "wood"),
        crate("c_4_ban2", 90, 29, ["banane"], "wood"),
        crate("c_4_empty", 52, 6.2, [], "metal"),

        // Sektion 5 (Pooldeck Vorrat)
        crate("c_5_kaka", 73, 12, ["banane"], "wood"),
    ];

    // ------------------------------------------------------------
    // DIREKTE PICKUPS (Boden / Tische)
    // ------------------------------------------------------------
    const pickups = [
        // Sektion 1
        pickup("p_1_bat", "schlaeger", 8.5, 28.5, 1),
        pickup("p_1_ban", "banane", 8.8, 8.8, 1),

        // Sektion 2 (Brecheisen + einziger Kassettenrekorder!)
        pickup("p_2_crowbar", "crowbar", 43.5, 25.5, 1),
        pickup("p_2_radio", "radio", 32.5, 19.5, 1),

        // Sektion 3 (2. Batterie!)
        pickup("p_3_bat2", "batterie", 43.5, 10.5, 1),

        // Sektion 4
        pickup("p_4_bat", "schlaeger", 64.5, 9.5, 1),
    ];

    // ------------------------------------------------------------
    // DEKORATIONEN (Tische, Betten, Konsolen, Liegen — geben der Yacht Charakter)
    // ------------------------------------------------------------
    const props = [
        // Salon (1A)
        prop("sofa", 3, 4, 3, 1.3, true, "#7c2d12"),
        prop("table", 4, 7, 3, 2, true, "#6b4423"),
        prop("plant", 10.5, 3.2, 0.9, 0.9, true, "#2d6a4f"),
        // Kombüse (1B)
        prop("counter", 14, 3, 9, 1.2, true, "#94a3b8"),
        prop("table", 17, 8, 3, 2, true, "#7f5539"),
        // Bibliothek (1C)
        prop("table", 3.5, 24.5, 2.5, 1.4, true, "#5c3d2e"),
        prop("sofa", 9, 25, 2, 1.3, true, "#4a2545"),
        // Waschraum (1D)
        prop("sink", 14, 23, 2, 1, true, "#cbd5e1"),
        prop("sink", 21, 23, 2, 1, true, "#cbd5e1"),
        // Lager & Werkdeck (2)
        prop("crate_deco", 26, 22, 1.5, 1.5, true, "#5c4033"),
        prop("console", 45, 21, 1.5, 2.5, true, "#334155"),
        // Oberkabine West (3A)
        prop("bed", 26.5, 6.5, 3, 2, true, "#9b2226"),
        prop("table", 30.5, 3.5, 2, 1.2, true, "#6b4423"),
        // Nordflur (3B)
        prop("plant", 37, 13.5, 0.9, 0.9, true, "#2d6a4f"),
        // Brücke (4A)
        prop("console", 50, 2.5, 7, 1.6, true, "#1e293b"),
        prop("table", 50, 9, 3, 1.8, true, "#475569"),
        // VIP-Suite (4B)
        prop("bed", 63, 3.5, 3.2, 2.2, true, "#1d4ed8"),
        prop("sofa", 62, 11.5, 3, 1.2, true, "#312e81"),
        // Ost-Lounge
        prop("plant", 73, 19.5, 1, 1, true, "#2d6a4f"),
        prop("sofa", 74, 24, 3, 1.3, true, "#0f766e"),
        prop("table", 82.5, 27, 2.6, 1.4, true, "#6b4423"),
        // Pooldeck (5) — Liegen (nicht blockierend zum Drüberlaufen, hübsch!)
        prop("lounger", 73.5, 4.5, 2.2, 1.0, false, "#e2e8f0"),
        prop("lounger", 73.5, 7.5, 2.2, 1.0, false, "#e2e8f0"),
        prop("lounger", 88.5, 9.5, 2.2, 1.0, false, "#e2e8f0"),
        prop("lounger", 88.5, 12.0, 2.2, 1.0, false, "#e2e8f0"),
        prop("plant", 72.5, 15.0, 0.9, 0.9, false, "#2d6a4f"),
        prop("plant", 92.0, 15.0, 0.9, 0.9, false, "#2d6a4f"),
    ];

    // ------------------------------------------------------------
    // SICHERHEITSKAMERAS (bei Stromausfall deaktiviert, von Karton ignoriert!)
    // ------------------------------------------------------------
    const cameras = [
        camera("cam_1", 23.0, 15.6, Math.PI * 0.78, 0.55, 0.6, 1, true),
        camera("cam_2", 37.6, 17.5, Math.PI * 0.35, 0.0, 0.0, 2, false),
        camera("cam_3", 47.0, 3.0, Math.PI * 0.72, 0.52, 0.55, 3, true),
        camera("cam_4", 58.0, 16.5, Math.PI * 0.5, 0.68, 0.65, 4, true),
        camera("cam_5", 82.0, 18.5, Math.PI * 0.5, 0.0, 0.0, 4, false),
    ];

    // ------------------------------------------------------------
    // PATROUILLENPUNKTE PRO SEKTION
    // ------------------------------------------------------------
    const patrolPoints = [
        // Sektion 1
        { x: 5 * T, y: 17.5 * T, zone: 1 },
        { x: 11 * T, y: 17.5 * T, zone: 1 },
        { x: 19 * T, y: 17.5 * T, zone: 1 },
        { x: 8 * T, y: 9 * T, zone: 1 },
        { x: 18 * T, y: 9 * T, zone: 1 },
        { x: 7 * T, y: 27 * T, zone: 1 },
        { x: 18 * T, y: 27 * T, zone: 1 },

        // Sektion 2
        { x: 29 * T, y: 20 * T, zone: 2 },
        { x: 33 * T, y: 26 * T, zone: 2 },
        { x: 41 * T, y: 20 * T, zone: 2 },
        { x: 42 * T, y: 28 * T, zone: 2 },
        { x: 28 * T, y: 31 * T, zone: 2 },

        // Sektion 3
        { x: 31 * T, y: 8 * T, zone: 3 },
        { x: 29 * T, y: 13 * T, zone: 3 },
        { x: 39 * T, y: 12 * T, zone: 3 },
        { x: 44 * T, y: 6 * T, zone: 3 },
        { x: 45 * T, y: 12 * T, zone: 3 },

        // Sektion 4
        { x: 53 * T, y: 7 * T, zone: 4 },
        { x: 64 * T, y: 7 * T, zone: 4 },
        { x: 53 * T, y: 19 * T, zone: 4 },
        { x: 65 * T, y: 22 * T, zone: 4 },
        { x: 54 * T, y: 29 * T, zone: 4 },
        { x: 76 * T, y: 22 * T, zone: 4 },
        { x: 84 * T, y: 22 * T, zone: 4 },
        { x: 82 * T, y: 31 * T, zone: 4 },

        // Sektion 5 (Pooldeck)
        { x: 75 * T, y: 14 * T, zone: 5 },
        { x: 82 * T, y: 14 * T, zone: 5 },
        { x: 88 * T, y: 8 * T, zone: 5 },
        { x: 75 * T, y: 5 * T, zone: 5 },
    ];

    // Sichere Wiederbelebungs-Punkte pro Sektion (falls Leicht-Modus Revive)
    const reviveSpawns = {
        1: [
            { x: 4 * T, y: 17.5 * T },
            { x: 20 * T, y: 17.5 * T },
            { x: 7 * T, y: 10 * T },
            { x: 18 * T, y: 28 * T },
        ],
        2: [
            { x: 27 * T, y: 20 * T },
            { x: 44 * T, y: 29 * T },
            { x: 33 * T, y: 20 * T },
        ],
        3: [
            { x: 28 * T, y: 11 * T },
            { x: 45 * T, y: 5 * T },
        ],
        4: [
            { x: 52 * T, y: 20 * T },
            { x: 66 * T, y: 29 * T },
            { x: 75 * T, y: 21 * T },
        ],
        5: [
            { x: 74 * T, y: 14 * T },
            { x: 89 * T, y: 14 * T },
        ],
    };

    return {
        width: W,
        height: H,
        tileSize: T,
        floors,
        walls,
        pool,
        lifeboat,
        doors,
        fusebox,
        crates,
        pickups,
        props,
        cameras,
        patrolPoints,
        reviveSpawns,
        playerSpawn: { x: 4.5 * T, y: 17.5 * T },
        teacherSpawn: { x: 21.5 * T, y: 17.5 * T },
    };
}

/**
 * Liefert alle aktuellen Kollisions-Rechtecke (für Bewegung).
 */
export function getSolidRects(map, includeClosedDoors = true, includePool = true) {
    const solids = [];
    for (const w of map.walls) solids.push(w);
    if (includePool) solids.push(map.pool);
    for (const p of map.props) {
        if (p.solid) solids.push(p);
    }
    if (includeClosedDoors) {
        for (const d of map.doors) {
            if (!d.open) solids.push(d);
        }
    }
    return solids;
}

/**
 * Liefert alle Rechtecke, die Sichtlinien & Raycasting blockieren (Wände + geschlossene Türen).
 */
export function getVisionBlockers(map) {
    const blockers = [];
    for (const w of map.walls) {
        if (w.blocksVision !== false) blockers.push(w);
    }
    for (const d of map.doors) {
        if (!d.open) blockers.push(d);
    }
    return blockers;
}

/**
 * Bestimmt, in welcher Sektion (1..5) ein Weltpunkt liegt.
 */
export function getZoneAt(map, x, y) {
    for (const f of map.floors) {
        if (x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h) {
            return f.zone;
        }
    }
    return 1;
}
