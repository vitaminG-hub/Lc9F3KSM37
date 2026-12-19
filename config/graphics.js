/**
 * Grafik-Qualitätsstufen & Effekt-Schalter (rein visuell — keine Auswirkung auf Gameplay).
 */
export const GRAPHICS_PRESETS = {
    low: {
        id: "low",
        label: "Niedrig",
        dprCap: 1.0,
        lightmapScale: 0.45,
        rayCount: 14,
        ambientParticles: 0,
        maxDecals: 24,
        shadowQuality: 0, // 0 = einfache Kontakt-Ellipsen, 1 = gerichtet, 2 = weich mehrlagig
        godRays: false,
        bloom: false,
        filmGrain: false,
        colorGrade: false,
        caustics: 0,
        textures: false,
        shadows: false,
        particles: false,
        postFx: false,
        aberration: false,
    },
    medium: {
        id: "medium",
        label: "Mittel",
        dprCap: 1.25,
        lightmapScale: 0.6,
        rayCount: 20,
        ambientParticles: 34,
        maxDecals: 56,
        shadowQuality: 1,
        godRays: false,
        bloom: true,
        filmGrain: false,
        colorGrade: true,
        caustics: 1,
        textures: true,
        shadows: true,
        particles: true,
        postFx: true,
        aberration: false,
    },
    high: {
        id: "high",
        label: "Hoch",
        dprCap: 1.5,
        lightmapScale: 0.78,
        rayCount: 26,
        ambientParticles: 64,
        maxDecals: 96,
        shadowQuality: 2,
        godRays: true,
        bloom: true,
        filmGrain: true,
        colorGrade: true,
        caustics: 2,
        textures: true,
        shadows: true,
        particles: true,
        postFx: true,
        aberration: true,
    },
    ultra: {
        id: "ultra",
        label: "Ultra",
        dprCap: 2.0,
        lightmapScale: 1.0,
        rayCount: 34,
        ambientParticles: 110,
        maxDecals: 150,
        shadowQuality: 2,
        godRays: true,
        bloom: true,
        filmGrain: true,
        colorGrade: true,
        caustics: 2,
        textures: true,
        shadows: true,
        particles: true,
        postFx: true,
        aberration: true,
    },
};

export const GRAPHICS_ORDER = ["low", "medium", "high", "ultra"];

export function createGraphicsState(presetId = "high") {
    const p = GRAPHICS_PRESETS[presetId] || GRAPHICS_PRESETS.high;
    return {
        preset: p.id,
        dprCap: p.dprCap,
        lightmapScale: p.lightmapScale,
        rayCount: p.rayCount,
        ambientParticles: p.ambientParticles,
        maxDecals: p.maxDecals,
        shadowQuality: p.shadowQuality,
        godRays: p.godRays,
        bloom: p.bloom,
        filmGrain: p.filmGrain,
        colorGrade: p.colorGrade,
        caustics: p.caustics,
        // Benutzer-Schalter
        textures: p.textures,
        shadows: p.shadows,
        particles: p.particles,
        postFx: p.postFx,
        aberration: p.aberration,
    };
}

export function applyGraphicsPreset(state, presetId) {
    const next = createGraphicsState(presetId);
    Object.assign(state, next);
    return state;
}
