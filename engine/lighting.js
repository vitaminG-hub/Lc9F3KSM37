import { BALANCE } from "../config/balance.js";
import { castRay } from "./math.js";
import { getVisionBlockers } from "../world/yachtMap.js";

/**
 * Mehrlagiges Offscreen-Lichtsystem:
 * - Praktische Decken-/Wandlichter pro Yacht-Sektion
 * - Notbeleuchtung & Funken-Flackern bei Stromausfall
 * - Raycast-Taschenlampe mit weichem Falloff & Streulicht
 * - Subtile volumetrische Lichtschächte (God Rays)
 * - Emissiver Bloom, Color Grading, Film Grain & optionale Chromatische Aberration
 */
export class LightingSystem {
    constructor() {
        this.canvas = document.createElement("canvas");
        this.ctx = this.canvas.getContext("2d");
        this.tmpCanvas = null;
        this.tmpCtx = null;
    }

    ensureSize(w, h, scale = 1) {
        const tw = Math.max(64, Math.round(w * scale));
        const th = Math.max(64, Math.round(h * scale));
        if (this.canvas.width !== tw || this.canvas.height !== th) {
            this.canvas.width = tw;
            this.canvas.height = th;
        }
        return { tw, th, scale: tw / w, scaleY: th / h };
    }

    render(mainCtx, viewW, viewH, camera, state, textures) {
        const { player, teacher, map, powerOn, time, radio, mode, shakeIntensity = 0 } = state;
        const gfx = state.graphics || {
            lightmapScale: 0.78,
            rayCount: 24,
            godRays: true,
            bloom: true,
            filmGrain: true,
            colorGrade: true,
            postFx: true,
            aberration: true,
        };

        const { tw, th, scale, scaleY } = this.ensureSize(viewW, viewH, gfx.lightmapScale);
        const lctx = this.ctx;
        lctx.save();
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.clearRect(0, 0, tw, th);
        lctx.scale(scale, scaleY);

        const hasNvg = player.nvgOn;
        let darkness = powerOn ? BALANCE.power.ambientNormalAlpha + 0.14 : BALANCE.power.ambientDarknessAlpha;
        if (hasNvg) {
            darkness = powerOn ? 0.14 : BALANCE.power.nvgDarknessAlpha;
        }

        // 1) Basis-Dunkelheit / Nachtatmosphäre
        lctx.globalCompositeOperation = "source-over";
        lctx.fillStyle = hasNvg
            ? `rgba(4, 24, 12, ${darkness})`
            : powerOn
                ? `rgba(7, 13, 28, ${darkness})`
                : `rgba(3, 6, 14, ${darkness})`;
        lctx.fillRect(0, 0, viewW, viewH);

        // 2) Lichtlöcher ausschneiden
        lctx.globalCompositeOperation = "destination-out";

        const px = player.x - camera.x;
        const py = player.y - 16 - camera.y;

        // Persönlicher Nahbereich des Spielers
        const baseRadius = powerOn ? 270 : (hasNvg ? 460 : 108);
        this.cutRadial(lctx, px, py, baseRadius, 1.0, 0.7);

        // Praktische Raumlichter (bei aktivem Strom)
        const roomLights = this.getPracticalLights(map);
        if (powerOn) {
            for (const lt of roomLights) {
                const lx = lt.x - camera.x;
                const ly = lt.y - camera.y;
                if (lx < -lt.r || lx > viewW + lt.r || ly < -lt.r || ly > viewH + lt.r) continue;
                const flicker = lt.flicker ? 0.88 + Math.sin(time * 9.3 + lt.x * 0.03) * 0.08 + Math.sin(time * 23) * 0.03 : 1;
                this.cutRadial(lctx, lx, ly, lt.r * flicker, lt.strength, 0.55);
            }
        } else {
            // Im Stromausfall: gedimmte Notlichter an Sektions-Türen & Rettungsboot
            for (const d of map.doors) {
                if (!d.isSectionDoor) continue;
                const dx = d.x + d.w / 2 - camera.x;
                const dy = d.y + d.h / 2 - camera.y;
                if (dx < -160 || dx > viewW + 160 || dy < -160 || dy > viewH + 160) continue;
                const p = 0.6 + Math.sin(time * 4.5 + dx * 0.02) * 0.25;
                this.cutRadial(lctx, dx, dy, 128, 0.62 * p, 0.5);
            }
            // Funken-Licht am durchtrennten Schaltkasten
            if (map.fusebox.wiresCut) {
                const fx = map.fusebox.x + map.fusebox.w / 2 - camera.x;
                const fy = map.fusebox.y + map.fusebox.h / 2 - camera.y;
                if (fx > -180 && fx < viewW + 180 && fy > -180 && fy < viewH + 180) {
                    const spark = Math.random() < 0.08 ? 1.0 : 0.42 + Math.sin(time * 12) * 0.12;
                    this.cutRadial(lctx, fx, fy, 110 * spark, 0.85, 0.4);
                }
            }
            // Rettungsboot-Notlicht
            const bx = map.lifeboat.x + map.lifeboat.w / 2 - camera.x;
            const by = map.lifeboat.y + map.lifeboat.h / 2 - camera.y;
            if (bx > -220 && bx < viewW + 220 && by > -220 && by < viewH + 220) {
                this.cutRadial(lctx, bx, by, 210, 0.92, 0.55);
            }
        }

        // Raycast-Taschenlampen-Kegel (weiches doppellagiges Profil!)
        let flashHits = null;
        if (player.flashlightOn) {
            const blockers = getVisionBlockers(map);
            const range = BALANCE.power.flashlightRange * 1.08;
            const halfAngle = BALANCE.power.flashlightAngle / 2;
            const rays = gfx.rayCount || 24;
            const ox = player.x;
            const oy = player.y - 16;

            flashHits = [];
            for (let i = 0; i <= rays; i++) {
                const a = player.aimAngle - halfAngle + (BALANCE.power.flashlightAngle * i) / rays;
                flashHits.push(castRay(ox, oy, a, range, blockers));
            }

            // Innerer heller Strahl
            const fg = lctx.createRadialGradient(px, py, 8, px, py, range);
            fg.addColorStop(0, "rgba(0,0,0,1)");
            fg.addColorStop(0.6, "rgba(0,0,0,0.92)");
            fg.addColorStop(0.88, "rgba(0,0,0,0.45)");
            fg.addColorStop(1, "rgba(0,0,0,0)");
            lctx.fillStyle = fg;
            lctx.beginPath();
            lctx.moveTo(px, py);
            for (const h of flashHits) lctx.lineTo(h.x - camera.x, h.y - camera.y);
            lctx.closePath();
            lctx.fill();

            // Breiteres Spill-Licht um den Spieler
            this.cutRadial(lctx, px, py, 145, 0.52, 0.4);
        }

        // Frau Stöckers Taschenlampen-Ausschnitt im Dunkeln
        if (!powerOn) {
            const tx = teacher.x - camera.x;
            const ty = teacher.y - 12 - camera.y;
            this.cutRadial(lctx, tx, ty, 130, 0.72, 0.5);
        }

        lctx.restore();

        // 3) Offscreen-Dunkelheit auf Haupt-Canvas komponieren
        mainCtx.save();
        mainCtx.drawImage(this.canvas, 0, 0, viewW, viewH);

        // 4) Additive Lichtfarben & Emissive Bloom-Glanz
        if (gfx.bloom && !hasNvg) {
            mainCtx.save();
            mainCtx.globalCompositeOperation = "screen";

            if (powerOn) {
                for (const lt of roomLights) {
                    const lx = lt.x - camera.x;
                    const ly = lt.y - camera.y;
                    if (lx < -lt.r || lx > viewW + lt.r || ly < -lt.r || ly > viewH + lt.r) continue;
                    const g = mainCtx.createRadialGradient(lx, ly, 4, lx, ly, lt.r * 0.72);
                    g.addColorStop(0, lt.tint);
                    g.addColorStop(1, "rgba(0,0,0,0)");
                    mainCtx.fillStyle = g;
                    mainCtx.beginPath();
                    mainCtx.arc(lx, ly, lt.r * 0.72, 0, Math.PI * 2);
                    mainCtx.fill();
                }
            } else {
                // Notlicht-Rot an Sektions-Türen
                for (const d of map.doors) {
                    if (!d.isSectionDoor) continue;
                    const dx = d.x + d.w / 2 - camera.x;
                    const dy = d.y + d.h / 2 - camera.y;
                    if (dx < -150 || dx > viewW + 150 || dy < -150 || dy > viewH + 150) continue;
                    const pulse = 0.14 + Math.sin(time * 4.5 + dx * 0.02) * 0.08;
                    const g = mainCtx.createRadialGradient(dx, dy, 2, dx, dy, 120);
                    g.addColorStop(0, `rgba(239, 68, 68, ${pulse})`);
                    g.addColorStop(1, "rgba(0,0,0,0)");
                    mainCtx.fillStyle = g;
                    mainCtx.beginPath();
                    mainCtx.arc(dx, dy, 120, 0, Math.PI * 2);
                    mainCtx.fill();
                }
            }

            // Pool-Reflexions-Bloom
            const pool = map.pool;
            const pcx = pool.x + pool.w / 2 - camera.x;
            const pcy = pool.y + pool.h / 2 - camera.y;
            if (pcx > -pool.w && pcx < viewW + pool.w && pcy > -pool.h && pcy < viewH + pool.h) {
                const pg = mainCtx.createRadialGradient(pcx, pcy, 20, pcx, pcy, Math.max(pool.w, pool.h) * 0.85);
                pg.addColorStop(0, "rgba(56, 189, 248, 0.2)");
                pg.addColorStop(1, "rgba(0,0,0,0)");
                mainCtx.fillStyle = pg;
                mainCtx.beginPath();
                mainCtx.arc(pcx, pcy, Math.max(pool.w, pool.h) * 0.85, 0, Math.PI * 2);
                mainCtx.fill();
            }

            // Rettungsboot-Beacon-Bloom
            const bx = map.lifeboat.x + map.lifeboat.w / 2 - camera.x;
            const by = map.lifeboat.y + map.lifeboat.h / 2 - camera.y;
            if (bx > -200 && bx < viewW + 200 && by > -200 && by < viewH + 200) {
                const bp = 0.22 + Math.sin(time * 4) * 0.08;
                const bg = mainCtx.createRadialGradient(bx, by, 6, bx, by, 145);
                bg.addColorStop(0, `rgba(34, 197, 94, ${bp})`);
                bg.addColorStop(1, "rgba(0,0,0,0)");
                mainCtx.fillStyle = bg;
                mainCtx.beginPath();
                mainCtx.arc(bx, by, 145, 0, Math.PI * 2);
                mainCtx.fill();
            }

            // Aktiver Radio-Impuls-Glow
            if (radio && radio.placed && radio.active) {
                const rx = radio.x - camera.x;
                const ry = radio.y - camera.y;
                const rp = 0.18 + Math.sin(time * 12) * 0.06;
                const rg = mainCtx.createRadialGradient(rx, ry, 4, rx, ry, 96);
                rg.addColorStop(0, `rgba(251, 146, 60, ${rp})`);
                rg.addColorStop(1, "rgba(0,0,0,0)");
                mainCtx.fillStyle = rg;
                mainCtx.beginPath();
                mainCtx.arc(rx, ry, 96, 0, Math.PI * 2);
                mainCtx.fill();
            }

            mainCtx.restore();
        }

        // 5) Warmer Lichtschein der Taschenlampe (geclippt an echtem Raycast!)
        if (player.flashlightOn && flashHits && !hasNvg) {
            mainCtx.save();
            mainCtx.globalCompositeOperation = "screen";
            const range = BALANCE.power.flashlightRange * 1.05;
            const beamGrad = mainCtx.createRadialGradient(px, py, 6, px, py, range);
            beamGrad.addColorStop(0, "rgba(255, 245, 200, 0.34)");
            beamGrad.addColorStop(0.55, "rgba(255, 232, 165, 0.15)");
            beamGrad.addColorStop(1, "rgba(255, 220, 140, 0)");
            mainCtx.fillStyle = beamGrad;
            mainCtx.beginPath();
            mainCtx.moveTo(px, py);
            for (const h of flashHits) mainCtx.lineTo(h.x - camera.x, h.y - camera.y);
            mainCtx.closePath();
            mainCtx.fill();
            mainCtx.restore();
        }

        // 6) Subtile volumetrische Lichtschächte (God Rays) auf Salon / Brücke / Pooldeck
        if (gfx.postFx && gfx.godRays && !hasNvg && powerOn) {
            this.drawGodRays(mainCtx, map, camera, viewW, viewH, time);
        }

        // 7) Nachtsichtgerät-Shader vs. Color Grading & Film-Vignette
        if (hasNvg) {
            mainCtx.fillStyle = "rgba(28, 190, 92, 0.15)";
            mainCtx.fillRect(0, 0, viewW, viewH);
            mainCtx.fillStyle = "rgba(0, 0, 0, 0.14)";
            const offset = Math.floor(time * 28) % 4;
            for (let y = offset; y < viewH; y += 4) {
                mainCtx.fillRect(0, y, viewW, 1);
            }
            const nv = mainCtx.createRadialGradient(
                viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.28,
                viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.68
            );
            nv.addColorStop(0, "rgba(0,0,0,0)");
            nv.addColorStop(1, "rgba(0,16,6,0.78)");
            mainCtx.fillStyle = nv;
            mainCtx.fillRect(0, 0, viewW, viewH);
        } else {
            // Cohesive Color Grading / Tone Mapping (kühle Schatten, dezente Wärme in Lichtern)
            if (gfx.postFx && gfx.colorGrade) {
                mainCtx.save();
                mainCtx.globalCompositeOperation = "soft-light";
                const grade = mainCtx.createLinearGradient(0, 0, viewW, viewH);
                if (!powerOn) {
                    grade.addColorStop(0, "rgba(18, 42, 74, 0.28)");
                    grade.addColorStop(1, "rgba(42, 14, 24, 0.22)");
                } else if (teacher.state === "CHASE") {
                    grade.addColorStop(0, "rgba(96, 18, 22, 0.24)");
                    grade.addColorStop(1, "rgba(18, 24, 48, 0.26)");
                } else {
                    grade.addColorStop(0, "rgba(255, 224, 178, 0.08)");
                    grade.addColorStop(0.5, "rgba(12, 24, 42, 0.04)");
                    grade.addColorStop(1, "rgba(18, 52, 82, 0.16)");
                }
                mainCtx.fillStyle = grade;
                mainCtx.fillRect(0, 0, viewW, viewH);
                mainCtx.restore();
            }

            // Dynamische filmische Vignette (pulsierend bei Verfolgung / Fang!)
            const chaseBoost = teacher.state === "CHASE" || mode === "qte" ? 0.28 : 0;
            const vig = mainCtx.createRadialGradient(
                viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.28,
                viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.74
            );
            vig.addColorStop(0, "rgba(0,0,0,0)");
            vig.addColorStop(
                1,
                chaseBoost > 0
                    ? `rgba(88, 6, 10, ${0.44 + chaseBoost * (0.45 + 0.55 * Math.abs(Math.sin(time * 5.2)))})`
                    : powerOn
                        ? "rgba(2, 6, 16, 0.44)"
                        : "rgba(0, 2, 8, 0.62)"
            );
            mainCtx.fillStyle = vig;
            mainCtx.fillRect(0, 0, viewW, viewH);
        }

        // 8) Dezenter Film-Grain (gecachtes Muster, kein Per-Frame-Alloc)
        if (gfx.postFx && gfx.filmGrain && textures) {
            const grain = textures.getGrainPattern(mainCtx);
            if (grain) {
                mainCtx.save();
                mainCtx.translate((Math.sin(time * 37) * 64) | 0, (Math.cos(time * 29) * 64) | 0);
                mainCtx.fillStyle = grain;
                mainCtx.fillRect(-64, -64, viewW + 128, viewH + 128);
                mainCtx.restore();
            }
        }

        // 9) Subtile Chromatische Aberration nur bei Extrem-Zuständen (Fang/QTE, starker Shake, Verfolgung)
        if (gfx.postFx && gfx.aberration) {
            const strength =
                mode === "qte"
                    ? 0.9
                    : Math.min(1, shakeIntensity * 0.14 + (teacher.state === "CHASE" ? 0.22 * (0.5 + 0.5 * Math.sin(time * 6)) : 0));
            if (strength > 0.08) {
                this.drawChromaticEdges(mainCtx, viewW, viewH, strength);
            }
        }

        mainCtx.restore();
    }

    cutRadial(ctx, x, y, r, strength = 1, midStop = 0.6) {
        const g = ctx.createRadialGradient(x, y, 4, x, y, r);
        g.addColorStop(0, `rgba(0,0,0,${strength})`);
        g.addColorStop(midStop, `rgba(0,0,0,${strength * 0.65})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }

    getPracticalLights(map) {
        if (this._cachedLights && this._cachedMap === map) return this._cachedLights;
        this._cachedMap = map;
        const T = map.tileSize;
        this._cachedLights = [
            // Sektion 1 (warme Salonlampen, kühle Kombüse/Waschraum)
            { x: 7.5 * T, y: 8 * T, r: 300, strength: 0.72, tint: "rgba(255, 200, 130, 0.14)" },
            { x: 18.5 * T, y: 8 * T, r: 310, strength: 0.78, tint: "rgba(210, 232, 255, 0.12)" },
            { x: 7.5 * T, y: 27 * T, r: 280, strength: 0.68, tint: "rgba(255, 196, 120, 0.14)" },
            { x: 18.5 * T, y: 27 * T, r: 270, strength: 0.72, tint: "rgba(190, 230, 255, 0.12)" },
            { x: 12.5 * T, y: 17.5 * T, r: 320, strength: 0.72, tint: "rgba(255, 210, 150, 0.12)", flicker: true },
            // Sektion 2 (Lager / Werkdeck)
            { x: 30.5 * T, y: 21 * T, r: 280, strength: 0.62, tint: "rgba(255, 180, 100, 0.13)", flicker: true },
            { x: 42 * T, y: 24 * T, r: 290, strength: 0.66, tint: "rgba(255, 198, 130, 0.12)" },
            // Sektion 3 (Nordflügel)
            { x: 30 * T, y: 9 * T, r: 270, strength: 0.7, tint: "rgba(255, 208, 150, 0.12)" },
            { x: 42 * T, y: 8.5 * T, r: 280, strength: 0.7, tint: "rgba(255, 214, 160, 0.12)" },
            // Sektion 4 (Brücke, VIP, Halle, Lounge)
            { x: 54 * T, y: 8 * T, r: 300, strength: 0.76, tint: "rgba(120, 200, 255, 0.15)" },
            { x: 64.5 * T, y: 8 * T, r: 290, strength: 0.74, tint: "rgba(255, 205, 145, 0.14)" },
            { x: 59 * T, y: 22 * T, r: 340, strength: 0.7, tint: "rgba(255, 208, 150, 0.11)" },
            { x: 82 * T, y: 25 * T, r: 340, strength: 0.7, tint: "rgba(145, 215, 240, 0.11)" },
            // Sektion 5 (Mondlicht-Pooldeck)
            { x: 82 * T, y: 9 * T, r: 440, strength: 0.85, tint: "rgba(125, 211, 252, 0.12)" },
        ];
        return this._cachedLights;
    }

    drawGodRays(ctx, map, cam, vw, vh, time) {
        const shafts = [
            { x: 6.5 * map.tileSize, y: 3 * map.tileSize, w: 150, h: 360, col: "rgba(255,220,165,0.065)" },
            { x: 53.5 * map.tileSize, y: 3 * map.tileSize, w: 190, h: 340, col: "rgba(140,215,255,0.075)" },
            { x: 78 * map.tileSize, y: 2.5 * map.tileSize, w: 280, h: 480, col: "rgba(186,230,253,0.085)" },
        ];

        ctx.save();
        ctx.globalCompositeOperation = "screen";
        for (const s of shafts) {
            const sx = s.x - cam.x;
            const sy = s.y - cam.y;
            if (sx < -s.w - 180 || sx > vw + 180 || sy < -s.h || sy > vh + s.h) continue;
            const sway = Math.sin(time * 0.45 + s.x * 0.005) * 14;
            const g = ctx.createLinearGradient(sx, sy, sx + 120 + sway, sy + s.h);
            g.addColorStop(0, s.col);
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + s.w, sy);
            ctx.lineTo(sx + s.w + 150 + sway, sy + s.h);
            ctx.lineTo(sx + 105 + sway, sy + s.h);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }

    drawChromaticEdges(ctx, vw, vh, strength) {
        const shift = 4 + strength * 8;
        ctx.save();
        ctx.globalCompositeOperation = "screen";

        // Linke rote / rechte cyan Rand-Dispersion (extrem günstig & performant!)
        const leftG = ctx.createLinearGradient(0, 0, shift * 14, 0);
        leftG.addColorStop(0, `rgba(255, 36, 56, ${0.14 * strength})`);
        leftG.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = leftG;
        ctx.fillRect(0, 0, shift * 14, vh);

        const rightG = ctx.createLinearGradient(vw, 0, vw - shift * 14, 0);
        rightG.addColorStop(0, `rgba(34, 211, 238, ${0.12 * strength})`);
        rightG.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = rightG;
        ctx.fillRect(vw - shift * 14, 0, shift * 14, vh);
        ctx.restore();
    }
}
