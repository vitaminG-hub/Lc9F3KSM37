import { BALANCE } from "../config/balance.js";
import { getItemDef } from "../config/items.js";
import { castRay } from "./math.js";
import { getVisionBlockers } from "../world/yachtMap.js";
import { DecalPool, TextureCache } from "./textures.js";

/**
 * Hochdetaillierter Pseudo-2.5D Renderer für die Yacht "MS Stöcker".
 * - Gecachte prozedurale Mikro-Texturen (Holz, Teak, Teppich, Riffelblech, Fliesen, Stahl)
 * - Ambient Occlusion an Wandkanten & Ecken + gerichtete Wurfschatten
 * - Gepooltes Decal-System (Abrieb, Wasserlachen, Brandmale, Risse)
 * - Detaillierte Architektur, Möbel, animierter Pool (Kaustik), Rettungsboot
 * - Atmosphärische Partikel (Staub, Meeresnebel, Funken, Glitzer)
 * - Charakter-Rim-Light, Kontakt-Schatten & Sekundär-Animation
 */
export class GameRenderer {
    constructor(assets, lighting) {
        this.assets = assets;
        this.lighting = lighting;
        this.textures = new TextureCache();
        this.decals = new DecalPool(96);

        this.ambientParticles = [];
        this.lastTime = 0;
        this.staticDecalsSeeded = false;
        this.fuseboxScorched = false;
        this.scuffCooldown = 0;
    }

    addDecal(decal) {
        this.decals.push(decal);
    }

    resetVisuals() {
        this.decals.clear();
        this.ambientParticles.length = 0;
        this.staticDecalsSeeded = false;
        this.fuseboxScorched = false;
    }

    seedStaticDecals(map) {
        if (this.staticDecalsSeeded) return;
        this.staticDecalsSeeded = true;
        const T = map.tileSize;
        const permanentLife = 999999;

        // Dezente Wasserlachen am Waschraum & rund um den Pool
        const waterSpots = [
            [15.2 * T, 24.4 * T, 22],
            [22.1 * T, 24.5 * T, 18],
            [18.5 * T, 28.0 * T, 24],
            [76.2 * T, 8.2 * T, 26],
            [79.0 * T, 12.8 * T, 32],
            [84.5 * T, 12.6 * T, 28],
            [87.9 * T, 9.5 * T, 22],
            [81.0 * T, 5.2 * T, 24]
        ];
        for (const [x, y, r] of waterSpots) {
            this.decals.push({ type: "water", x, y, radius: r, rot: (x % 3) * 0.4, life: permanentLife });
        }

        // Subtile Abnutzungs-/Kratzspuren an Türen & im Lager
        const wearSpots = [
            [23.2 * T, 23.4 * T, 18, "scuff"],
            [25.6 * T, 23.5 * T, 20, "scuff"],
            [39.8 * T, 18.2 * T, 20, "crack"],
            [41.5 * T, 17.5 * T, 16, "crack"],
            [29.5 * T, 25.0 * T, 26, "scorch"],
            [34.2 * T, 28.4 * T, 18, "scuff"],
            [43.8 * T, 27.2 * T, 22, "crack"],
            [60.2 * T, 26.8 * T, 20, "scuff"]
        ];
        for (const [x, y, r, type] of wearSpots) {
            this.decals.push({ type, x, y, radius: r, rot: (y % 5) * 0.3, life: permanentLife });
        }
    }

    updateAmbient(dt, map, player, teacher, camera, viewW, viewH, powerOn, gfx) {
        this.decals.setMax(gfx.maxDecals ?? 96);
        this.decals.update(dt);

        // Brandmal & Funken wenn Schaltkasten durchtrennt
        if (map.fusebox.wiresCut && !this.fuseboxScorched) {
            this.fuseboxScorched = true;
            this.decals.push({
                type: "scorch",
                x: map.fusebox.x + map.fusebox.w / 2,
                y: map.fusebox.y + map.fusebox.h + 10,
                radius: 42,
                life: 999999
            });
        }

        // Leichte Dash-/Rutsch-Abriebspuren am Boden
        this.scuffCooldown = Math.max(0, this.scuffCooldown - dt);
        if (player.dashTimer > 0 && this.scuffCooldown <= 0 && gfx.decals !== false) {
            this.scuffCooldown = 0.04;
            this.decals.push({
                type: "scuff",
                x: player.x,
                y: player.y + 8,
                radius: 12,
                rot: Math.atan2(player.dashDirY, player.dashDirX),
                color: "rgba(15,23,42,0.32)",
                life: 16
            });
        }

        // Atmosphärische Partikel (rein visuell, festes Pool-Limit)
        const targetCount = gfx.particles ? gfx.ambientParticles ?? 60 : 0;
        if (targetCount === 0) {
            this.ambientParticles.length = 0;
            return;
        }

        while (this.ambientParticles.length < targetCount) {
            const outdoor = Math.random() < 0.24;
            this.ambientParticles.push({
                x: camera.x + Math.random() * viewW,
                y: camera.y + Math.random() * viewH,
                vx: (Math.random() - 0.35) * (outdoor ? 18 : 9),
                vy: (Math.random() - 0.5) * (outdoor ? 10 : 7) - 3,
                size: outdoor ? 1.4 + Math.random() * 2.2 : 1.0 + Math.random() * 1.8,
                alpha: 0.14 + Math.random() * 0.26,
                life: 3 + Math.random() * 5,
                maxLife: 8,
                kind: teacher.state === "CHASE" && Math.random() < 0.25 ? "ember" : outdoor ? "mist" : "dust"
            });
        }
        if (this.ambientParticles.length > targetCount) {
            this.ambientParticles.length = targetCount;
        }

        // Gelegentliche elektrische Funken am durchtrennten Schaltkasten
        if (map.fusebox.wiresCut && Math.random() < dt * 4.5 && this.ambientParticles.length < targetCount + 12) {
            this.ambientParticles.push({
                x: map.fusebox.x + map.fusebox.w * (0.3 + Math.random() * 0.4),
                y: map.fusebox.y + map.fusebox.h * 0.5,
                vx: (Math.random() - 0.5) * 140,
                vy: -40 + Math.random() * 90,
                size: 1.8 + Math.random() * 1.6,
                alpha: 0.95,
                life: 0.28 + Math.random() * 0.22,
                maxLife: 0.5,
                kind: "spark"
            });
        }

        for (let i = this.ambientParticles.length - 1; i >= 0; i--) {
            const pt = this.ambientParticles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            if (pt.kind === "spark") {
                pt.vy += 260 * dt;
            }
            pt.life -= dt;
            const outOfView =
                pt.x < camera.x - 60 ||
                pt.x > camera.x + viewW + 60 ||
                pt.y < camera.y - 60 ||
                pt.y > camera.y + viewH + 60;
            if (pt.life <= 0 || outOfView) {
                if (pt.kind === "spark") {
                    this.ambientParticles.splice(i, 1);
                } else {
                    pt.x = camera.x + Math.random() * viewW;
                    pt.y = camera.y + Math.random() * viewH;
                    pt.life = 3.5 + Math.random() * 4.5;
                    pt.maxLife = pt.life;
                    pt.kind = teacher.state === "CHASE" && Math.random() < 0.22 ? "ember" : powerOn ? "dust" : "mist";
                }
            }
        }
    }

    render(ctx, viewW, viewH, state) {
        const {
            map,
            player,
            teacher,
            camera,
            time,
            powerOn,
            bullets,
            splats,
            bananas,
            radio,
            particles,
            playerSkin,
            teacherSkin,
            debugMode,
            pathfinder,
            activePrompt,
            interactTarget,
            shakeOffset
        } = state;

        const gfx = state.graphics || {
            textures: true,
            shadows: true,
            particles: true,
            postFx: true,
            aberration: true,
            shadowQuality: 2,
            caustics: 2,
            bloom: true,
            godRays: true,
            filmGrain: true,
            colorGrade: true,
            lightmapScale: 0.78,
            rayCount: 26,
            ambientParticles: 64,
            maxDecals: 96
        };

        const dt = this.lastTime > 0 ? Math.min(0.05, Math.max(0, time - this.lastTime)) : 0.016;
        this.lastTime = time;

        if (gfx.textures) {
            this.textures.init(ctx);
        }
        this.seedStaticDecals(map);
        this.updateAmbient(dt, map, player, teacher, camera, viewW, viewH, powerOn, gfx);

        // Subtiles Kamera-Atmen (rein visuell, verändert game.camera nicht!)
        const breathX = state.mode === "playing" ? Math.sin(time * 0.9) * 1.1 : 0;
        const breathY = state.mode === "playing" ? Math.cos(time * 0.72) * 0.8 : 0;
        const camX = Math.round(camera.x) - shakeOffset.x + breathX;
        const camY = Math.round(camera.y) - shakeOffset.y + breathY;

        // 0) Tiefer Ozean mit prozeduraler Textur & Dünung
        this.drawOceanBackground(ctx, camX, camY, viewW, viewH, time, gfx);

        ctx.save();
        ctx.translate(-camX, -camY);

        // Äußere Yacht-Schatten / Schaumkranz im Wasser
        this.drawHullWake(ctx, map, time);

        // 1) Böden der Räume mit prozeduralen Mikro-Texturen
        this.drawFloors(ctx, map, camera, viewW, viewH, time, gfx);

        // 2) Wand-Ambient-Occlusion (weiche Kontaktschatten entlang jeder Innenwand)
        if (gfx.shadows) {
            this.drawWallAmbientOcclusion(ctx, map, camera, viewW, viewH, gfx);
        }

        // 3) Pool & animierte Kaustik (Sektion 5)
        this.drawPool(ctx, map.pool, time, gfx);

        // 4) Rettungsboot mit Navigationslichtern & Heckwelle (Sektion 5)
        this.drawLifeboat(ctx, map.lifeboat, time, gfx);

        // 5) Gepoolte Umgebungs- & Ereignis-Decals
        this.decals.draw(ctx);

        // 6) Fußspuren von Frau Stöcker (ausblendend mit Sohlenform)
        this.drawFootprints(ctx, teacher.footprints);

        // 7) Boden-Kleckse (Kaka) & Bananenschalen
        for (const s of splats) {
            const alpha = Math.min(1, s.timer / 2.2);
            if (gfx.shadows) {
                ctx.save();
                ctx.globalAlpha = alpha * 0.35;
                ctx.fillStyle = "#2b1608";
                ctx.beginPath();
                ctx.ellipse(s.x, s.y + 3, 28, 15, s.rot, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
            this.assets.drawPoop(ctx, s.x, s.y, 44, 24, s.rot, alpha);
        }
        for (const b of bananas) {
            this.drawBananaTrap(ctx, b, time, gfx);
        }

        // 8) Sichtkegel (Frau Stöcker & Sicherheitskameras)
        this.drawTeacherVisionCone(ctx, teacher, powerOn, time);
        if (powerOn) {
            const blockers = getVisionBlockers(map);
            for (const cam of map.cameras) {
                this.drawCameraCone(ctx, cam, blockers);
            }
        }

        // 9) Tiefensortierte 2.5D-Objekte
        const renderables = [];

        for (const w of map.walls) {
            if (
                !this.isVisible(
                    w.x - 48,
                    w.y - w.wallHeight - 36,
                    w.w + 96,
                    w.h + w.wallHeight + 72,
                    camera,
                    viewW,
                    viewH
                )
            ) {
                continue;
            }
            renderables.push({ sortY: w.y + w.h, draw: () => this.drawWall(ctx, w, gfx, time, powerOn) });
        }

        for (const d of map.doors) {
            if (!this.isVisible(d.x - 24, d.y - 72, d.w + 48, d.h + 96, camera, viewW, viewH)) continue;
            renderables.push({ sortY: d.y + d.h, draw: () => this.drawDoor(ctx, d, time, gfx, powerOn) });
        }

        for (const p of map.props) {
            if (!this.isVisible(p.x - 24, p.y - 40, p.w + 48, p.h + 64, camera, viewW, viewH)) continue;
            renderables.push({ sortY: p.y + p.h, draw: () => this.drawProp(ctx, p, time, gfx) });
        }

        for (const c of map.crates) {
            if (!this.isVisible(c.x - 24, c.y - 30, c.w + 48, c.h + 50, camera, viewW, viewH)) continue;
            const hl = interactTarget?.type === "crate" && interactTarget.ref === c;
            renderables.push({ sortY: c.y + c.h, draw: () => this.drawCrate(ctx, c, hl, time, gfx) });
        }

        // Elektroschaltkasten
        {
            const f = map.fusebox;
            const hl = interactTarget?.type === "fusebox";
            renderables.push({ sortY: f.y + f.h, draw: () => this.drawFusebox(ctx, f, hl, time, gfx) });
        }

        // Boden-Pickups
        for (const pk of map.pickups) {
            if (pk.taken) continue;
            const hl = interactTarget?.type === "pickup" && interactTarget.ref === pk;
            renderables.push({ sortY: pk.y + 10, draw: () => this.drawPickup(ctx, pk, hl, time, gfx) });
        }

        // Aufgestellter Kassettenrekorder
        if (radio && radio.placed) {
            renderables.push({ sortY: radio.y + 12, draw: () => this.drawPlacedRadio(ctx, radio, time, gfx) });
        }

        // Spieler
        renderables.push({
            sortY: player.y + 8,
            draw: () => this.drawPlayer(ctx, player, playerSkin, time, gfx)
        });

        // Frau Stöcker
        renderables.push({
            sortY: teacher.y + 10,
            draw: () => this.drawTeacher(ctx, teacher, teacherSkin, time, gfx)
        });

        renderables.sort((a, b) => a.sortY - b.sortY);
        for (const r of renderables) r.draw();

        // 10) Sicherheitskameras (Gehäuse oben auf den Wänden)
        for (const cam of map.cameras) {
            this.drawCameraBody(ctx, cam, powerOn, time);
        }

        // 11) Fliegende Kaka-Projektile
        for (const b of bullets) {
            ctx.fillStyle = "rgba(0,0,0,0.34)";
            ctx.beginPath();
            ctx.ellipse(b.x, b.y + 6, 13, 5, 0, 0, Math.PI * 2);
            ctx.fill();
            this.assets.drawPoop(ctx, b.x, b.y + b.z, 34, 34, b.rotation, 1);
        }

        // 12) Gameplay-Partikel (mit sanftem Glühkern)
        for (const pt of particles) {
            const a = Math.max(0, pt.life / pt.maxLife);
            ctx.save();
            ctx.globalAlpha = a;
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // 13) Atmosphärische Partikel (Staub, Meeresnebel, Funken, Glutasche)
        if (gfx.particles) {
            this.drawAmbientParticles(ctx, powerOn, time);
        }

        // 14) Diegetischer Interaktions-Hinweis
        if (activePrompt && activePrompt.x !== undefined) {
            this.drawWorldPrompt(ctx, activePrompt, time);
        }

        // 15) Debug-Overlay (Taste 1)
        if (debugMode) {
            this.drawDebugOverlay(ctx, map, pathfinder, teacher, player, powerOn, camera, viewW, viewH);
        }

        ctx.restore();

        // 16) Licht, Bloom, God Rays, Color Grading, Grain & optionale Aberration
        const shakeIntensity = Math.hypot(shakeOffset.x, shakeOffset.y);
        this.lighting.render(
            ctx,
            viewW,
            viewH,
            { x: camX, y: camY },
            { ...state, graphics: gfx, shakeIntensity },
            this.textures
        );

        // 17) Präzises Fadenkreuz im Spielmodus
        if (state.mode === "playing") {
            this.drawCrosshair(
                ctx,
                state.mouseX,
                state.mouseY,
                player.activeItemId === "kaka",
                player.poopCooldown > 0
            );
        }
    }

    isVisible(x, y, w, h, cam, vw, vh) {
        return x + w >= cam.x && x <= cam.x + vw && y + h >= cam.y && y <= cam.y + vh;
    }

    drawOceanBackground(ctx, camX, camY, vw, vh, time, gfx) {
        if (gfx.textures) {
            const pat = this.textures.getPattern(ctx, "ocean");
            if (pat) {
                ctx.save();
                ctx.translate(-(camX % 256) + Math.sin(time * 0.25) * 16, -(camY % 256) + Math.cos(time * 0.2) * 10);
                ctx.fillStyle = pat;
                ctx.fillRect(-64, -64, vw + 384, vh + 384);
                ctx.restore();
            } else {
                ctx.fillStyle = "#04121e";
                ctx.fillRect(0, 0, vw, vh);
            }
        } else {
            ctx.fillStyle = "#061826";
            ctx.fillRect(0, 0, vw, vh);
        }

        // Geschichtete Dünung & Mondlicht-Reflexe
        ctx.save();
        ctx.translate(-camX, -camY);
        const startX = Math.floor(camX / 130) * 130 - 130;
        const startY = Math.floor(camY / 88) * 88 - 88;
        ctx.lineWidth = 2;
        for (let y = startY; y < camY + vh + 88; y += 88) {
            for (let x = startX; x < camX + vw + 130; x += 130) {
                const off = Math.sin(time * 1.15 + x * 0.008 + y * 0.013) * 16;
                ctx.strokeStyle = "rgba(56, 189, 248, 0.16)";
                ctx.beginPath();
                ctx.moveTo(x + off, y);
                ctx.quadraticCurveTo(x + 34 + off, y - 9, x + 68 + off, y);
                ctx.stroke();

                // Feines Mond-Glitzern
                const glint = Math.sin(time * 2.4 + x * 0.05 + y * 0.03);
                if (glint > 0.78) {
                    ctx.fillStyle = `rgba(224, 242, 254, ${(glint - 0.78) * 1.6})`;
                    ctx.fillRect(x + 28 + off, y - 6, 10, 2);
                }
            }
        }
        ctx.restore();
    }

    drawHullWake(ctx, map, time) {
        const pulse = Math.sin(time * 2.1) * 5;
        ctx.save();
        ctx.strokeStyle = "rgba(186, 230, 253, 0.18)";
        ctx.lineWidth = 8;
        ctx.strokeRect(-14 - pulse * 0.5, -14 - pulse * 0.5, map.width + 28 + pulse, map.height + 28 + pulse);
        ctx.strokeStyle = "rgba(14, 165, 233, 0.14)";
        ctx.lineWidth = 20;
        ctx.strokeRect(-26 - pulse, -26 - pulse, map.width + 52 + pulse * 2, map.height + 52 + pulse * 2);
        ctx.restore();
    }

    drawFloors(ctx, map, cam, vw, vh, time, gfx) {
        const flatThemes = {
            hall: { bg: "#2b303a", stripe: "#252a33" },
            carpet: { bg: "#4a2530", stripe: "#3f1e28" },
            galley: { bg: "#cbd5e1", stripe: "#94a3b8", checker: true },
            tile: { bg: "#64748b", stripe: "#475569", checker: true },
            wood: { bg: "#5c4028", stripe: "#4e3520" },
            metal: { bg: "#334155", stripe: "#283548" },
            vip: { bg: "#1e2a4a", stripe: "#17203a" },
            deck: { bg: "#785536", stripe: "#68482c" },
            outdoor: { bg: "#8c6742", stripe: "#7a5836" }
        };

        for (const f of map.floors) {
            if (!this.isVisible(f.x, f.y, f.w, f.h, cam, vw, vh)) continue;

            const pat = gfx.textures ? this.textures.getPattern(ctx, f.theme) : null;
            if (pat) {
                ctx.fillStyle = pat;
                ctx.fillRect(f.x, f.y, f.w, f.h);
            } else {
                const th = flatThemes[f.theme] || flatThemes.hall;
                ctx.fillStyle = th.bg;
                ctx.fillRect(f.x, f.y, f.w, f.h);
                ctx.fillStyle = th.stripe;
                if (th.checker) {
                    const s = 48;
                    for (let y = f.y; y < f.y + f.h; y += s) {
                        for (let x = f.x; x < f.x + f.w; x += s) {
                            if (((Math.round(x / s) + Math.round(y / s)) & 1) === 0) ctx.fillRect(x, y, s, s);
                        }
                    }
                } else {
                    for (let y = f.y; y < f.y + f.h; y += 24) ctx.fillRect(f.x, y, f.w, 2);
                }
            }

            // Teppich-Einfassung / Zierrahmen in Salon & VIP
            if (f.theme === "carpet" || f.theme === "vip") {
                ctx.save();
                ctx.strokeStyle = f.theme === "vip" ? "rgba(217, 173, 74, 0.34)" : "rgba(244, 198, 162, 0.16)";
                ctx.lineWidth = 4;
                ctx.strokeRect(f.x + 18, f.y + 18, f.w - 36, f.h - 36);
                ctx.restore();
            }

            // Dezente Raum-Bodenbeschriftung (leicht eingeprägt)
            if (f.label) {
                ctx.save();
                ctx.fillStyle = f.theme === "galley" ? "rgba(15,23,42,0.28)" : "rgba(255,255,255,0.13)";
                ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
                ctx.textAlign = "center";
                ctx.fillText(f.label.toUpperCase(), f.x + f.w / 2, f.y + f.h / 2);
                ctx.restore();
            }

            // Subtile Innenraum-Ecken-Vignette für Tiefe
            if (gfx.shadows) {
                const rad = Math.max(f.w, f.h) * 0.72;
                const rg = ctx.createRadialGradient(
                    f.x + f.w / 2,
                    f.y + f.h / 2,
                    Math.min(f.w, f.h) * 0.25,
                    f.x + f.w / 2,
                    f.y + f.h / 2,
                    rad
                );
                rg.addColorStop(0, "rgba(0,0,0,0)");
                rg.addColorStop(1, "rgba(2, 6, 14, 0.26)");
                ctx.fillStyle = rg;
                ctx.fillRect(f.x, f.y, f.w, f.h);
            }

            // Mondlicht-Glanz auf dem Außendeck
            if (f.theme === "outdoor") {
                ctx.fillStyle = `rgba(125, 211, 252, ${0.05 + Math.sin(time * 0.8) * 0.018})`;
                ctx.fillRect(f.x, f.y, f.w, f.h);
            }
        }
    }

    drawWallAmbientOcclusion(ctx, map, cam, vw, vh, gfx) {
        const aoSize = gfx.shadowQuality >= 2 ? 24 : 14;
        ctx.save();
        for (const w of map.walls) {
            if (!this.isVisible(w.x - aoSize, w.y - aoSize, w.w + aoSize * 2, w.h + aoSize * 2, cam, vw, vh)) continue;

            // Südlicher Wand-Kontaktschatten (leicht versetzt für Licht aus NW)
            const gS = ctx.createLinearGradient(0, w.y + w.h, 0, w.y + w.h + aoSize);
            gS.addColorStop(0, "rgba(0,0,0,0.46)");
            gS.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = gS;
            ctx.fillRect(w.x - 4, w.y + w.h, w.w + 8, aoSize);

            if (gfx.shadowQuality >= 2) {
                // Östlicher Wurfschatten
                const gE = ctx.createLinearGradient(w.x + w.w, 0, w.x + w.w + 18, 0);
                gE.addColorStop(0, "rgba(0,0,0,0.3)");
                gE.addColorStop(1, "rgba(0,0,0,0)");
                ctx.fillStyle = gE;
                ctx.fillRect(w.x + w.w, w.y, 18, w.h + 12);
            }
        }
        ctx.restore();
    }

    drawPool(ctx, p, time, gfx) {
        ctx.save();
        // Kontaktschatten unter Beckenrand
        if (gfx.shadows) {
            ctx.fillStyle = "rgba(0,0,0,0.32)";
            ctx.fillRect(p.x - 10, p.y - 6, p.w + 26, p.h + 24);
        }

        // Heller Stein-Beckenrand (mehrlagig gefast)
        ctx.fillStyle = "#cbd5e1";
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 3;
        ctx.fillRect(p.x - 12, p.y - 12, p.w + 24, p.h + 24);
        ctx.strokeRect(p.x - 12, p.y - 12, p.w + 24, p.h + 24);
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(p.x - 8, p.y - 8, p.w + 16, p.h + 16);

        // Innenwand-Schatten (Tiefe)
        ctx.fillStyle = "#082f49";
        ctx.fillRect(p.x, p.y, p.w, p.h);

        // Wasser-Verlauf (flach türkis -> tief saphir)
        const grad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
        grad.addColorStop(0, "#0284c7");
        grad.addColorStop(0.25, "#0369a1");
        grad.addColorStop(1, "#075985");
        ctx.fillStyle = grad;
        ctx.fillRect(p.x + 2, p.y + 8, p.w - 4, p.h - 10);

        // Unterwasser-Mosaik-Gitter
        ctx.strokeStyle = "rgba(186, 230, 253, 0.14)";
        ctx.lineWidth = 1;
        for (let x = p.x + 24; x < p.x + p.w; x += 24) {
            ctx.beginPath();
            ctx.moveTo(x, p.y + 8);
            ctx.lineTo(x, p.y + p.h - 2);
            ctx.stroke();
        }
        for (let y = p.y + 24; y < p.y + p.h; y += 24) {
            ctx.beginPath();
            ctx.moveTo(p.x + 2, y);
            ctx.lineTo(p.x + p.w - 2, y);
            ctx.stroke();
        }

        // Animierte Kaustik-Wellen (zwei kreuzende Lagen!)
        const layers = gfx.caustics >= 2 ? 2 : gfx.caustics === 1 ? 1 : 0;
        for (let l = 0; l < layers; l++) {
            ctx.strokeStyle = l === 0 ? "rgba(186, 230, 253, 0.34)" : "rgba(125, 211, 252, 0.22)";
            ctx.lineWidth = l === 0 ? 2.6 : 1.8;
            for (let i = 0; i < 6; i++) {
                const wy = p.y + 30 + i * 44 + l * 14;
                const off = Math.sin(time * (1.8 + l * 0.7) + i * 1.1 + l * 2.2) * (18 + l * 8);
                ctx.beginPath();
                ctx.moveTo(p.x + 18 + off * 0.4, wy);
                ctx.bezierCurveTo(
                    p.x + p.w * 0.3 + off,
                    wy - 12,
                    p.x + p.w * 0.7 - off,
                    wy + 12,
                    p.x + p.w - 18 - off * 0.3,
                    wy
                );
                ctx.stroke();
            }
        }

        // Spekulare Glanzpunkte auf dem Wasser
        for (let i = 0; i < 8; i++) {
            const sx = p.x + 38 + ((i * 63 + Math.sin(time + i) * 20) % (p.w - 76));
            const sy = p.y + 28 + ((i * 39 + Math.cos(time * 0.9 + i) * 14) % (p.h - 56));
            const sp = Math.max(0, Math.sin(time * 3.1 + i * 1.7));
            if (sp > 0.65) {
                ctx.fillStyle = `rgba(240, 249, 255, ${(sp - 0.65) * 2.2})`;
                ctx.beginPath();
                ctx.ellipse(sx, sy, 6, 2, 0.2, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Pool-Unterwasserlampen an der Beckenwand
        for (let i = 0; i < 3; i++) {
            const lx = p.x + 76 + i * 164;
            const lg = ctx.createRadialGradient(lx, p.y + 12, 2, lx, p.y + 12, 54);
            lg.addColorStop(0, "rgba(186, 230, 253, 0.55)");
            lg.addColorStop(1, "rgba(186, 230, 253, 0)");
            ctx.fillStyle = lg;
            ctx.beginPath();
            ctx.arc(lx, p.y + 12, 54, 0, Math.PI * 2);
            ctx.fill();
        }

        // Edelstahl-Leiter mit Glanz
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.x + 26, p.y + p.h - 2);
        ctx.lineTo(p.x + 26, p.y + p.h - 28);
        ctx.moveTo(p.x + 50, p.y + p.h - 2);
        ctx.lineTo(p.x + 50, p.y + p.h - 28);
        ctx.moveTo(p.x + 26, p.y + p.h - 14);
        ctx.lineTo(p.x + 50, p.y + p.h - 14);
        ctx.stroke();
        ctx.restore();
    }

    drawLifeboat(ctx, lb, time, gfx) {
        const bob = Math.sin(time * 2.2) * 3.5;
        const cx = lb.x + lb.w / 2;
        const cy = lb.y + lb.h / 2 + bob;

        ctx.save();
        // Wasser-Schatten & Ringwelle
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.beginPath();
        ctx.ellipse(cx + 4, cy + 8, lb.w * 0.5, lb.h * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();

        const waveR = ((time * 26) % 28) + lb.w * 0.5;
        ctx.strokeStyle = `rgba(186, 230, 253, ${Math.max(0, 0.35 - (waveR - lb.w * 0.5) / 80)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, waveR, waveR * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Festmacher-Seile
        ctx.strokeStyle = "#d4a373";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(lb.x - 10, lb.y + lb.h - 8);
        ctx.quadraticCurveTo(lb.x + 8, cy + 12, lb.x + 24, cy);
        ctx.moveTo(lb.x + lb.w - 10, lb.y + lb.h + 4);
        ctx.quadraticCurveTo(lb.x + lb.w - 16, cy + 20, lb.x + lb.w - 28, cy + 16);
        ctx.stroke();

        // Pulsierender Rettungs-Ring
        const pulse = 0.5 + Math.sin(time * 4) * 0.28;
        ctx.strokeStyle = `rgba(34, 197, 94, ${pulse})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, lb.w * 0.58, lb.h * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Rumpf (mehrlagig mit Verlauf & Scheuerleiste)
        const hullG = ctx.createLinearGradient(lb.x, cy - lb.h * 0.38, lb.x, cy + lb.h * 0.38);
        hullG.addColorStop(0, "#fb923c");
        hullG.addColorStop(0.5, "#f97316");
        hullG.addColorStop(1, "#c2410c");
        ctx.fillStyle = hullG;
        ctx.strokeStyle = "#431407";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lb.x + 12, cy - lb.h * 0.38);
        ctx.lineTo(lb.x + lb.w - 26, cy - lb.h * 0.38);
        ctx.quadraticCurveTo(lb.x + lb.w + 12, cy, lb.x + lb.w - 26, cy + lb.h * 0.38);
        ctx.lineTo(lb.x + 12, cy + lb.h * 0.38);
        ctx.quadraticCurveTo(lb.x - 10, cy, lb.x + 12, cy - lb.h * 0.38);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Innenraum (leicht dunkler)
        ctx.fillStyle = "#9a3412";
        ctx.beginPath();
        ctx.ellipse(cx - 4, cy, lb.w * 0.4, lb.h * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();

        // Holzbänke
        ctx.fillStyle = "#fde68a";
        ctx.strokeStyle = "#92400e";
        ctx.lineWidth = 1.5;
        ctx.fillRect(lb.x + 34, cy - lb.h * 0.24, 16, lb.h * 0.48);
        ctx.strokeRect(lb.x + 34, cy - lb.h * 0.24, 16, lb.h * 0.48);
        ctx.fillRect(lb.x + 76, cy - lb.h * 0.24, 16, lb.h * 0.48);
        ctx.strokeRect(lb.x + 76, cy - lb.h * 0.24, 16, lb.h * 0.48);

        // Positionslichter (Backbord Rot / Steuerbord Grün)
        if (gfx.bloom) {
            ctx.fillStyle = "#ef4444";
            ctx.beginPath();
            ctx.arc(lb.x + lb.w - 20, cy - 18, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#22c55e";
            ctx.beginPath();
            ctx.arc(lb.x + lb.w - 20, cy + 18, 4, 0, Math.PI * 2);
            ctx.fill();
        }

        // Rettungs-Beschriftung
        ctx.fillStyle = "#ecfdf5";
        ctx.strokeStyle = "#064e3b";
        ctx.lineWidth = 3;
        ctx.font = "bold 12px 'Segoe UI', Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.strokeText("FLUCHT!", cx, lb.y - 12 + bob);
        ctx.fillText("FLUCHT!", cx, lb.y - 12 + bob);
        ctx.restore();
    }

    drawWall(ctx, w, gfx, _time, powerOn) {
        const d = Math.round(w.wallHeight * BALANCE.world.wallDepthFactor);
        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#0b1220";

        // Linke Seitenfläche (abgedunkelte Tiefe)
        ctx.fillStyle = w.sideColor || "#1a2530";
        ctx.beginPath();
        ctx.moveTo(w.x, w.y + w.h);
        ctx.lineTo(w.x - d, w.y + w.h - d);
        ctx.lineTo(w.x - d, w.y - d - w.wallHeight);
        ctx.lineTo(w.x, w.y - w.wallHeight);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Vorderseite (mit prozeduraler Schott-/Rumpf-Textur)
        const frontPat = gfx.textures ? this.textures.getPattern(ctx, w.isHull ? "wallHull" : "wallFront") : null;
        ctx.fillStyle = frontPat || w.frontColor || "#2c3a47";
        ctx.fillRect(w.x, w.y - w.wallHeight, w.w, w.h + w.wallHeight);

        // Vertikale Beleuchtungs-Schattierung auf der Wandfront
        const fg = ctx.createLinearGradient(0, w.y - w.wallHeight, 0, w.y + w.h);
        fg.addColorStop(0, "rgba(255,255,255,0.08)");
        fg.addColorStop(0.7, "rgba(0,0,0,0)");
        fg.addColorStop(1, "rgba(0,0,0,0.34)");
        ctx.fillStyle = fg;
        ctx.fillRect(w.x, w.y - w.wallHeight, w.w, w.h + w.wallHeight);

        // Sockelleiste (Baseboard)
        ctx.fillStyle = w.isHull ? "#17212b" : "#1b2430";
        ctx.fillRect(w.x, w.y + w.h - 10, w.w, 10);
        ctx.fillStyle = "rgba(255,255,255,0.1)";
        ctx.fillRect(w.x, w.y + w.h - 10, w.w, 1.5);

        // Bullaugen auf der nördlichen Rumpfwand!
        if (w.isHull && w.w > w.h && w.y < 100) {
            for (let px = w.x + 160; px < w.x + w.w - 160; px += 280) {
                const py = w.y + w.h - 34;
                ctx.fillStyle = "#0f172a";
                ctx.beginPath();
                ctx.arc(px, py, 16, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = powerOn ? "#1e3a5f" : "#091321";
                ctx.beginPath();
                ctx.arc(px, py, 11, 0, Math.PI * 2);
                ctx.fill();
                // Mond-Reflex auf Glas
                ctx.fillStyle = "rgba(186,230,253,0.42)";
                ctx.beginPath();
                ctx.arc(px - 3, py - 3, 4, 0, Math.PI * 2);
                ctx.fill();
                // Messingring
                ctx.strokeStyle = "#b45309";
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(px, py, 13, 0, Math.PI * 2);
                ctx.stroke();
                ctx.strokeStyle = "#0b1220";
                ctx.lineWidth = 2;
            }
        }

        ctx.strokeRect(w.x, w.y - w.wallHeight, w.w, w.h + w.wallHeight);

        // Oberkante / Dachfläche mit Textur & Glanzkante
        const topPat = gfx.textures ? this.textures.getPattern(ctx, "wallTop") : null;
        ctx.fillStyle = w.color;
        ctx.beginPath();
        ctx.moveTo(w.x, w.y - w.wallHeight);
        ctx.lineTo(w.x + w.w, w.y - w.wallHeight);
        ctx.lineTo(w.x + w.w - d, w.y - d - w.wallHeight);
        ctx.lineTo(w.x - d, w.y - d - w.wallHeight);
        ctx.closePath();
        ctx.fill();
        if (topPat) {
            ctx.save();
            ctx.globalAlpha = 0.28;
            ctx.fillStyle = topPat;
            ctx.fill();
            ctx.restore();
        }
        ctx.stroke();

        // Spekulare Rim-Kante oben
        ctx.strokeStyle = "rgba(255,255,255,0.22)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(w.x + 1, w.y - w.wallHeight + 1);
        ctx.lineTo(w.x + w.w - 1, w.y - w.wallHeight + 1);
        ctx.stroke();
        ctx.restore();
    }

    drawDoor(ctx, d, time, gfx, powerOn) {
        ctx.save();
        if (d.open) {
            // Metall-Bodenschwelle
            ctx.fillStyle = "rgba(15, 23, 42, 0.42)";
            ctx.fillRect(d.x, d.y, d.w, d.h);
            ctx.fillStyle = d.isSectionDoor ? d.color : "#64748b";
            if (d.orientation === "vertical") {
                ctx.fillRect(d.x, d.y, d.w, 8);
                ctx.fillRect(d.x, d.y + d.h - 8, d.w, 8);
            } else {
                ctx.fillRect(d.x, d.y, 8, d.h);
                ctx.fillRect(d.x + d.w - 8, d.y, 8, d.h);
            }
            ctx.restore();
            return;
        }

        const h = d.isSectionDoor ? 60 : 46;
        if (gfx.shadows) {
            ctx.fillStyle = "rgba(0,0,0,0.34)";
            ctx.fillRect(d.x + 4, d.y + 4, d.w, d.h + 10);
        }

        const grad = ctx.createLinearGradient(d.x, d.y - h, d.x, d.y + d.h);
        grad.addColorStop(0, d.color);
        grad.addColorStop(1, "#1f2937");
        ctx.fillStyle = grad;
        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 3;
        ctx.fillRect(d.x, d.y - h, d.w, d.h + h);
        ctx.strokeRect(d.x, d.y - h, d.w, d.h + h);

        // Gefahrenstreifen bei der Brecheisen-Tür
        if (d.lockType === "crowbar") {
            ctx.save();
            ctx.beginPath();
            ctx.rect(d.x + 4, d.y - h + 6, d.w - 8, 12);
            ctx.clip();
            ctx.fillStyle = "#facc15";
            ctx.fillRect(d.x, d.y - h + 6, d.w, 12);
            ctx.strokeStyle = "#111827";
            ctx.lineWidth = 6;
            for (let sx = d.x - 16; sx < d.x + d.w + 16; sx += 16) {
                ctx.beginPath();
                ctx.moveTo(sx, d.y - h + 20);
                ctx.lineTo(sx + 10, d.y - h + 2);
                ctx.stroke();
            }
            ctx.restore();
        } else {
            // Dezentes Tür-Fenster (Bullauge)
            const wx = d.x + d.w / 2;
            const wy = d.y - h + 22;
            ctx.fillStyle = powerOn ? "#1e293b" : "#020617";
            ctx.strokeStyle = "#cbd5e1";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(wx, wy, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }

        // Schwere Verriegelung / Schloss-LED
        if (d.locked) {
            const cx = d.x + d.w / 2;
            const cy = d.y - h / 2 + d.h / 2 + 8;
            const pulse = 0.78 + Math.sin(time * 4.2) * 0.22;
            const col = d.lockType === "crowbar" ? `rgba(239,68,68,${pulse})` : `rgba(250,204,21,${pulse})`;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(cx, cy, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#0b1120";
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = "#0f172a";
            ctx.font = "bold 13px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(d.lockType === "crowbar" ? "!" : "🔒", cx, cy + 1);
        }
        ctx.restore();
    }

    drawProp(ctx, p, time, gfx) {
        ctx.save();
        if (gfx.shadows && p.type !== "lounger") {
            ctx.fillStyle = "rgba(0,0,0,0.34)";
            ctx.fillRect(p.x + 8, p.y + 8, p.w, p.h + 2);
        }

        if (p.type === "table") {
            const wood = gfx.textures ? this.textures.getPattern(ctx, "wood") : null;
            // Tischbeine
            ctx.fillStyle = "#2b1a10";
            ctx.fillRect(p.x + 6, p.y + p.h - 10, 10, 12);
            ctx.fillRect(p.x + p.w - 16, p.y + p.h - 10, 10, 12);
            // Platte
            ctx.fillStyle = wood || p.color;
            ctx.strokeStyle = "#2b1a10";
            ctx.lineWidth = 3;
            ctx.fillRect(p.x, p.y - 18, p.w, p.h + 12);
            ctx.strokeRect(p.x, p.y - 18, p.w, p.h + 12);
            // Rim-Glanzkante
            ctx.fillStyle = "rgba(255,240,210,0.16)";
            ctx.fillRect(p.x + 3, p.y - 15, p.w - 6, 4);
            // Kleine Tasse / Tischläufer (Environmental Storytelling)
            ctx.fillStyle = "rgba(241,245,249,0.22)";
            ctx.fillRect(p.x + p.w * 0.25, p.y - 10, p.w * 0.5, p.h - 4);
            ctx.fillStyle = "#f8fafc";
            ctx.beginPath();
            ctx.arc(p.x + 22, p.y + 2, 5, 0, Math.PI * 2);
            ctx.fill();
        } else if (p.type === "bed") {
            // Rahmen
            ctx.fillStyle = "#3b2314";
            ctx.fillRect(p.x - 2, p.y - 14, p.w + 4, p.h + 18);
            // Matratze
            ctx.fillStyle = "#f1f5f9";
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 2.5;
            ctx.fillRect(p.x, p.y - 10, p.w, p.h + 10);
            ctx.strokeRect(p.x, p.y - 10, p.w, p.h + 10);
            // Decke mit Faltenverlauf
            const dg = ctx.createLinearGradient(p.x, p.y + p.h * 0.2, p.x, p.y + p.h);
            dg.addColorStop(0, p.color);
            dg.addColorStop(1, "#0f172a");
            ctx.fillStyle = dg;
            ctx.fillRect(p.x + 4, p.y + p.h * 0.26, p.w - 8, p.h * 0.72);
            // Umschlag
            ctx.fillStyle = "rgba(255,255,255,0.75)";
            ctx.fillRect(p.x + 4, p.y + p.h * 0.22, p.w - 8, 12);
            // Kissen
            ctx.fillStyle = "#e2e8f0";
            ctx.fillRect(p.x + 12, p.y - 4, p.w * 0.36, 20);
            ctx.fillRect(p.x + p.w * 0.52, p.y - 4, p.w * 0.36, 20);
        } else if (p.type === "sofa") {
            ctx.fillStyle = p.color;
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 2.5;
            ctx.fillRect(p.x, p.y - 16, p.w, p.h + 14);
            ctx.strokeRect(p.x, p.y - 16, p.w, p.h + 14);
            // Rückenlehne + Nähte
            ctx.fillStyle = "rgba(0,0,0,0.26)";
            ctx.fillRect(p.x + 4, p.y - 12, p.w - 8, 16);
            ctx.fillStyle = "rgba(255,255,255,0.1)";
            ctx.fillRect(p.x + 6, p.y - 13, p.w - 12, 3);
            ctx.strokeStyle = "rgba(0,0,0,0.28)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(p.x + p.w / 2, p.y + 4);
            ctx.lineTo(p.x + p.w / 2, p.y + p.h - 4);
            ctx.stroke();
        } else if (p.type === "counter" || p.type === "console") {
            const g = ctx.createLinearGradient(p.x, p.y - 22, p.x, p.y + p.h);
            g.addColorStop(0, p.color);
            g.addColorStop(1, "#0f172a");
            ctx.fillStyle = g;
            ctx.strokeStyle = "#0b1220";
            ctx.lineWidth = 3;
            ctx.fillRect(p.x, p.y - 22, p.w, p.h + 22);
            ctx.strokeRect(p.x, p.y - 22, p.w, p.h + 22);

            if (p.type === "console") {
                // Animierte Radar- & Telemetrie-Bildschirme auf der Brücke!
                for (let x = p.x + 14; x < p.x + p.w - 28; x += 42) {
                    ctx.fillStyle = "#071a2b";
                    ctx.fillRect(x, p.y - 14, 30, 14);
                    ctx.fillStyle = "#38bdf8";
                    ctx.fillRect(x + 2, p.y - 12, 26, 10);
                    // Bewegter Scan-Balken
                    const sy = p.y - 12 + ((time * 18 + x) % 9);
                    ctx.fillStyle = "rgba(255,255,255,0.65)";
                    ctx.fillRect(x + 2, sy, 26, 1.5);
                }
            } else {
                // Edelstahl-Arbeitsplatte Glanz
                ctx.fillStyle = "rgba(255,255,255,0.18)";
                ctx.fillRect(p.x + 4, p.y - 18, p.w - 8, 6);
            }
        } else if (p.type === "plant") {
            const cx = p.x + p.w / 2;
            const cy = p.y + p.h / 2;
            const sway = Math.sin(time * 1.9 + p.x * 0.05) * 2.5;
            // Terrakotta-Topf
            ctx.fillStyle = "#9a3412";
            ctx.strokeStyle = "#431407";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy + 4, p.w * 0.34, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // Erde
            ctx.fillStyle = "#291811";
            ctx.beginPath();
            ctx.arc(cx, cy + 2, p.w * 0.26, 0, Math.PI * 2);
            ctx.fill();
            // Mehrlagige Blätter mit sanftem Wiegen
            for (let i = 0; i < 6; i++) {
                const a = (i * Math.PI * 2) / 6 + Math.sin(time * 1.4 + i) * 0.06;
                ctx.save();
                ctx.translate(cx + sway * 0.4, cy - 10);
                ctx.rotate(a);
                ctx.fillStyle = i % 2 === 0 ? "#2d6a4f" : "#40916c";
                ctx.beginPath();
                ctx.ellipse(10, 0, 12, 5.5, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        } else if (p.type === "lounger") {
            ctx.fillStyle = "rgba(0,0,0,0.22)";
            ctx.fillRect(p.x + 4, p.y + 4, p.w, p.h);
            ctx.fillStyle = "#785536";
            ctx.fillRect(p.x, p.y, p.w, p.h);
            ctx.fillStyle = "#e2e8f0";
            ctx.fillRect(p.x + 4, p.y + 4, p.w - 8, p.h - 8);
            // Gestreiftes Handtuch
            ctx.fillStyle = "#0ea5e9";
            ctx.fillRect(p.x + 6, p.y + 6, p.w * 0.68, p.h - 12);
            ctx.fillStyle = "rgba(255,255,255,0.6)";
            ctx.fillRect(p.x + 14, p.y + 6, 8, p.h - 12);
            ctx.fillRect(p.x + 34, p.y + 6, 8, p.h - 12);
        } else if (p.type === "sink") {
            ctx.fillStyle = "#e2e8f0";
            ctx.strokeStyle = "#475569";
            ctx.lineWidth = 2;
            ctx.fillRect(p.x, p.y - 12, p.w, p.h + 12);
            ctx.strokeRect(p.x, p.y - 12, p.w, p.h + 12);
            ctx.fillStyle = "#64748b";
            ctx.beginPath();
            ctx.ellipse(p.x + p.w / 2, p.y + p.h * 0.3, p.w * 0.28, p.h * 0.25, 0, 0, Math.PI * 2);
            ctx.fill();
            // Wasserhahn
            ctx.fillStyle = "#cbd5e1";
            ctx.fillRect(p.x + p.w / 2 - 3, p.y - 10, 6, 14);
        } else {
            ctx.fillStyle = p.color;
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 2;
            ctx.fillRect(p.x, p.y - 14, p.w, p.h + 14);
            ctx.strokeRect(p.x, p.y - 14, p.w, p.h + 14);
            // Diagonal-Verstrebung
            ctx.strokeStyle = "rgba(0,0,0,0.3)";
            ctx.beginPath();
            ctx.moveTo(p.x + 4, p.y - 10);
            ctx.lineTo(p.x + p.w - 4, p.y + p.h - 4);
            ctx.stroke();
        }
        ctx.restore();
    }

    drawCrate(ctx, c, highlight, time, gfx) {
        ctx.save();
        if (gfx.shadows) {
            ctx.fillStyle = "rgba(0,0,0,0.38)";
            ctx.fillRect(c.x + 6, c.y + 8, c.w, c.h);
        }
        if (highlight) {
            ctx.strokeStyle = "#facc15";
            ctx.lineWidth = 3 + Math.sin(time * 8);
            ctx.strokeRect(c.x - 4, c.y - 18, c.w + 8, c.h + 22);
        }

        const isMetal = c.style === "metal";
        const topCol = c.opened ? "#374151" : isMetal ? "#64748b" : c.style === "supply" ? "#b45309" : "#92400e";
        const frontCol = c.opened ? "#1f2937" : isMetal ? "#475569" : c.style === "supply" ? "#78350f" : "#6c2e0a";

        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 2;
        ctx.fillStyle = frontCol;
        ctx.fillRect(c.x, c.y - 14, c.w, c.h + 14);
        ctx.strokeRect(c.x, c.y - 14, c.w, c.h + 14);

        ctx.fillStyle =
            !c.opened && !isMetal && gfx.textures ? this.textures.getPattern(ctx, "woodCrate") || topCol : topCol;
        ctx.fillRect(c.x, c.y - 14, c.w, c.h * 0.62);
        ctx.strokeRect(c.x, c.y - 14, c.w, c.h * 0.62);

        // Metall-Eckwinkel & Kreuzstrebe
        ctx.strokeStyle = "rgba(15,23,42,0.55)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(c.x + 4, c.y - 10);
        ctx.lineTo(c.x + c.w - 4, c.y + c.h * 0.6 - 18);
        ctx.stroke();

        // Glanz-Punkt wenn noch Items drin
        if (!c.opened && c.items.length > 0) {
            const glow = 0.65 + Math.sin(time * 4.5 + c.x) * 0.35;
            ctx.fillStyle = `rgba(253, 224, 71, ${glow})`;
            ctx.beginPath();
            ctx.arc(c.x + c.w / 2, c.y - 2, 4.5, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    drawFusebox(ctx, f, highlight, time, gfx) {
        ctx.save();
        if (gfx.shadows) {
            ctx.fillStyle = "rgba(0,0,0,0.42)";
            ctx.fillRect(f.x + 5, f.y + 6, f.w, f.h);
        }
        // Kabelrohre in die Wand
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(f.x + 12, f.y - 22);
        ctx.lineTo(f.x + 12, f.y - 42);
        ctx.moveTo(f.x + f.w - 12, f.y - 22);
        ctx.lineTo(f.x + f.w - 12, f.y - 42);
        ctx.stroke();

        if (highlight) {
            ctx.strokeStyle = "#facc15";
            ctx.lineWidth = 3;
            ctx.strokeRect(f.x - 5, f.y - 26, f.w + 10, f.h + 30);
        }

        const bg = f.wiresCut ? "#1f2937" : "#475569";
        ctx.fillStyle = bg;
        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 3;
        ctx.fillRect(f.x, f.y - 22, f.w, f.h + 22);
        ctx.strokeRect(f.x, f.y - 22, f.w, f.h + 22);

        // Gelbes Warndreieck oder offenes Kabel-Fach
        if (f.unlocked) {
            ctx.fillStyle = "#0f172a";
            ctx.fillRect(f.x + 7, f.y - 14, f.w - 14, f.h + 4);
            ctx.strokeStyle = f.wiresCut ? "#ef4444" : "#22c55e";
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(f.x + 14, f.y - 10);
            ctx.lineTo(f.x + 14, f.wiresCut ? f.y + 4 : f.y + 24);
            ctx.stroke();
            ctx.strokeStyle = "#38bdf8";
            ctx.beginPath();
            ctx.moveTo(f.x + 26, f.y - 10);
            ctx.lineTo(f.x + 26, f.wiresCut ? f.y + 8 : f.y + 24);
            ctx.stroke();
        } else {
            ctx.fillStyle = "#facc15";
            ctx.font = "bold 20px Arial";
            ctx.textAlign = "center";
            ctx.fillText("⚡", f.x + f.w / 2, f.y + 8);
        }

        if (!f.wiresCut && Math.sin(time * 6) > 0.25) {
            ctx.fillStyle = "#22c55e";
            ctx.beginPath();
            ctx.arc(f.x + f.w - 9, f.y - 13, 3.8, 0, Math.PI * 2);
            ctx.fill();
        } else if (f.wiresCut && Math.random() < 0.22) {
            ctx.fillStyle = "#fef08a";
            ctx.beginPath();
            ctx.arc(f.x + 20, f.y + 4, 4, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    drawPickup(ctx, pk, highlight, time, gfx) {
        const def = getItemDef(pk.itemId);
        const bob = Math.sin(time * 3.5 + pk.x) * 4;
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.beginPath();
        ctx.ellipse(pk.x, pk.y + 12, 16, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        const r = highlight ? 25 : 21;
        if (gfx.bloom) {
            const g = ctx.createRadialGradient(pk.x, pk.y - 4 + bob, 2, pk.x, pk.y - 4 + bob, r + 10);
            g.addColorStop(0, highlight ? "rgba(250,204,21,0.58)" : `${def.color}55`);
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(pk.x, pk.y - 4 + bob, r + 10, 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.fillStyle = highlight ? "rgba(250,204,21,0.45)" : `${def.color}33`;
            ctx.beginPath();
            ctx.arc(pk.x, pk.y - 4 + bob, 20, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.font = "24px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(def.icon, pk.x, pk.y - 4 + bob);
        ctx.restore();
    }

    drawBananaTrap(ctx, b, time, gfx) {
        ctx.save();
        ctx.fillStyle = gfx.bloom ? "rgba(250, 204, 21, 0.28)" : "rgba(250, 204, 21, 0.18)";
        ctx.beginPath();
        ctx.arc(b.x, b.y, 18 + Math.sin(time * 4) * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "24px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("🍌", b.x, b.y);
        ctx.restore();
    }

    drawPlacedRadio(ctx, radio, time, gfx) {
        ctx.save();
        if (radio.active) {
            const wave = ((time * 95) % 78) + 18;
            ctx.strokeStyle = `rgba(251, 146, 60, ${Math.max(0, 1 - wave / 96)})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(radio.x, radio.y, wave, 0, Math.PI * 2);
            ctx.stroke();
            if (gfx.bloom) {
                const w2 = ((time * 95 + 39) % 78) + 18;
                ctx.strokeStyle = `rgba(253, 186, 116, ${Math.max(0, 0.7 - w2 / 96)})`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(radio.x, radio.y, w2, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
        ctx.fillStyle = "rgba(0,0,0,0.38)";
        ctx.beginPath();
        ctx.ellipse(radio.x, radio.y + 10, 18, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "28px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("📻", radio.x, radio.y - 4 + (radio.active ? Math.sin(time * 18) * 2 : 0));
        ctx.restore();
    }

    drawFootprints(ctx, footprints) {
        for (const fp of footprints) {
            const alpha = Math.min(0.45, (fp.life / fp.maxLife) * 0.52);
            ctx.save();
            ctx.translate(fp.x, fp.y);
            ctx.rotate(fp.angle);
            ctx.fillStyle = `rgba(12, 18, 28, ${alpha})`;
            // Schuhsohle + Absatz
            ctx.beginPath();
            ctx.ellipse(2.5, 0, 5.5, 3.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(-5.5, 0, 3.2, 3.0, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    drawTeacherVisionCone(ctx, teacher, powerOn, time) {
        if (!teacher.visionRays || teacher.visionRays.length < 2) return;
        const ox = teacher.x;
        const oy = teacher.y - 10;
        const range = powerOn ? BALANCE.teacher.visionRange : BALANCE.teacher.visionRange * 0.42;

        let rgb = "255, 248, 232";
        if (teacher.state === "CHASE" || teacher.state === "CAPTURE") rgb = "255, 42, 42";
        else if (teacher.state === "SUSPICIOUS" || teacher.state === "SEARCH" || teacher.state === "GO_TO_RADIO")
            rgb = "255, 165, 20";
        else if (teacher.state === "INVESTIGATE_POWER" || teacher.state === "REPAIR_DELAY") rgb = "56, 189, 248";

        const alpha = (teacher.state === "CHASE" ? 0.36 : 0.22) + Math.sin(time * 8) * 0.025;
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        const grad = ctx.createRadialGradient(ox, oy, 4, ox, oy, range);
        grad.addColorStop(0, `rgba(${rgb}, ${alpha})`);
        grad.addColorStop(0.65, `rgba(${rgb}, ${alpha * 0.4})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        for (const pt of teacher.visionRays) ctx.lineTo(pt.x, pt.y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    drawCameraCone(ctx, cam, blockers) {
        const range = BALANCE.cameras.visionRange;
        const half = BALANCE.cameras.visionAngle / 2;
        const rays = 14;
        const rgb = cam.detectMeter > 10 ? "255, 40, 40" : "56, 189, 248";
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        const grad = ctx.createRadialGradient(cam.x, cam.y, 2, cam.x, cam.y, range);
        grad.addColorStop(0, `rgba(${rgb}, ${cam.detectMeter > 10 ? 0.38 : 0.18})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cam.x, cam.y);
        for (let i = 0; i <= rays; i++) {
            const a = cam.angle - half + (BALANCE.cameras.visionAngle * i) / rays;
            const hit = castRay(cam.x, cam.y, a, range, blockers);
            ctx.lineTo(hit.x, hit.y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    drawCameraBody(ctx, cam, powerOn, time) {
        ctx.save();
        ctx.translate(cam.x, cam.y);
        ctx.rotate(cam.angle);
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(-9, -4, 24, 15);
        ctx.fillStyle = "#1e293b";
        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 2;
        ctx.fillRect(-10, -7, 23, 14);
        ctx.strokeRect(-10, -7, 23, 14);
        // Linse
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(10, -4, 4, 8);
        const ledCol = powerOn
            ? cam.detectMeter > 10
                ? "#ef4444"
                : Math.sin(time * 5) > 0
                  ? "#ef4444"
                  : "#38bdf8"
            : "#475569";
        ctx.fillStyle = ledCol;
        ctx.beginPath();
        ctx.arc(6, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    drawPlayer(ctx, p, skin, time, gfx) {
        const shadowScale = Math.max(0.45, 1 - p.z / 130);
        // Kontakt- & leichter Wurfschatten
        if (gfx.shadows) {
            ctx.fillStyle = "rgba(0,0,0,0.22)";
            ctx.beginPath();
            ctx.ellipse(p.x + 8, p.y + 11, 24 * shadowScale, 9 * shadowScale, 0.12, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = "rgba(0,0,0,0.42)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 8, 21 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();

        // Dash-Nachbild
        if (p.dashTimer > 0) {
            ctx.save();
            ctx.globalAlpha = 0.34;
            this.assets.drawCharacter(ctx, skin, p.x - p.dashDirX * 18, p.y + 6 - p.dashDirY * 18, 72, p.flipX);
            ctx.restore();
        }

        const bob = p.isMoving ? Math.sin(p.walkPhase * 2) * 3.5 : Math.sin(time * 2.8) * 1.6;
        const breath = p.isMoving ? 1 : 1 + Math.sin(time * 2.8) * 0.018;
        const squashX = p.crouching ? 1.12 : p.hitFlashTimer > 0 ? 1.2 : 1 / breath;
        const squashY = p.crouching ? 0.78 : p.hitFlashTimer > 0 ? 0.8 : breath;

        if (p.inBox) {
            ctx.save();
            ctx.translate(p.x, p.y + 6 - p.z + bob * 0.4);
            // Wellpappe-Karton mit Klebeband & Augenloch
            ctx.fillStyle = "#b8864b";
            ctx.strokeStyle = "#451a03";
            ctx.lineWidth = 3;
            ctx.fillRect(-26, -54, 52, 52);
            ctx.strokeRect(-26, -54, 52, 52);
            ctx.fillStyle = "#92623a";
            ctx.fillRect(-26, -54, 52, 16);
            ctx.strokeRect(-26, -54, 52, 16);
            // Paketband
            ctx.fillStyle = "rgba(253, 230, 138, 0.55)";
            ctx.fillRect(-5, -54, 10, 52);
            // Schlitz
            ctx.fillStyle = "#1c1917";
            ctx.fillRect(-12, -28, 9, 5);
            ctx.fillRect(3, -28, 9, 5);
            ctx.restore();
        } else {
            this.assets.drawCharacter(ctx, skin, p.x, p.y + 6 - p.z + bob, 72, p.flipX, squashX, squashY);
            // Subtiler Rim-Highlight bei Taschenlampe/Nacht
            if (gfx.bloom && p.flashlightOn) {
                ctx.save();
                ctx.strokeStyle = "rgba(254, 243, 199, 0.35)";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(p.x + Math.cos(p.aimAngle) * 14, p.y - 26 + bob, 6, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
        }

        // Fortschrittsbalken beim Durchsuchen / Brecheisen / Kabelschneiden
        if (p.actionTimer > 0 && p.actionDuration > 0) {
            const pct = 1 - p.actionTimer / p.actionDuration;
            const bw = 66;
            ctx.fillStyle = "rgba(10,18,32,0.9)";
            ctx.fillRect(p.x - bw / 2, p.y - 84, bw, 9);
            ctx.fillStyle = "#facc15";
            ctx.fillRect(p.x - bw / 2 + 1, p.y - 83, (bw - 2) * pct, 7);
        }
        // Реплика игрока (по аналогии с Frau Stöcker)
        if (p.voiceTimer > 0 && p.voiceLine) {
            ctx.save();
            ctx.font = "bold 13px 'Segoe UI', Arial, sans-serif";
            ctx.textAlign = "center";
            const tw = ctx.measureText(p.voiceLine).width + 18;
            const bx = p.x - tw / 2;
            const by = p.y - (p.actionTimer > 0 ? 124 : 102);

            ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(bx, by, tw, 24, 8);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#0f172a";
            ctx.fillText(p.voiceLine, p.x, by + 16);
            ctx.restore();
        }
    }

    drawTeacher(ctx, t, skin, time, gfx) {
        if (gfx.shadows) {
            ctx.fillStyle = "rgba(0,0,0,0.24)";
            ctx.beginPath();
            ctx.ellipse(t.x + 10, t.y + 13, 32, 12, 0.12, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = "rgba(0,0,0,0.44)";
        ctx.beginPath();
        ctx.ellipse(t.x, t.y + 10, 28, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        const isStunned = t.state === "STUNNED";
        const bob = isStunned
            ? 0
            : Math.hypot(t.vx, t.vy) > 0.2
              ? Math.sin(t.walkPhase * 2) * 4
              : Math.sin(time * 2.2) * 1.5;
        const sqX = isStunned ? 1.24 : t.hitFlashTimer > 0 ? 1.2 : 1;
        const sqY = isStunned ? 0.72 : t.hitFlashTimer > 0 ? 0.8 : 1;

        // Gefahr-Aura bei CHASE
        if (gfx.bloom && t.state === "CHASE") {
            const g = ctx.createRadialGradient(t.x, t.y - 26, 8, t.x, t.y - 26, 56);
            g.addColorStop(0, `rgba(239, 68, 68, ${0.28 + Math.sin(time * 9) * 0.1})`);
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(t.x, t.y - 26, 56, 0, Math.PI * 2);
            ctx.fill();
        }

        this.assets.drawCharacter(ctx, skin, t.x, t.y + 8 + bob, 88, t.flipX, sqX, sqY);

        if (t.dirtyTimer > 0) {
            this.assets.drawPoop(ctx, t.x - 14, t.y - 34 + bob, 26, 26, -0.3, 0.9);
            this.assets.drawPoop(ctx, t.x + 12, t.y - 16 + bob, 22, 22, 0.4, 0.9);
        }

        if (isStunned) {
            ctx.font = "18px Arial";
            ctx.textAlign = "center";
            for (let i = 0; i < 3; i++) {
                const a = time * 5 + (i * Math.PI * 2) / 3;
                ctx.fillText("⭐", t.x + Math.cos(a) * 26, t.y - 76 + Math.sin(a) * 7);
            }
        }

        const st = t.getDisplayStatus();
        ctx.save();
        ctx.textAlign = "center";
        ctx.font = "bold 28px 'Segoe UI', Arial, sans-serif";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#0b1120";
        ctx.strokeText(st.text, t.x, t.y - 96);
        ctx.fillStyle = st.color;
        ctx.fillText(st.text, t.x, t.y - 96);

        if (t.suspicion > 1) {
            ctx.fillStyle = "rgba(0,0,0,0.68)";
            ctx.fillRect(t.x - 32, t.y - 88, 64, 7);
            ctx.fillStyle = st.color;
            ctx.fillRect(t.x - 31, t.y - 87, (t.suspicion / 100) * 62, 5);
        }

        if (t.voiceTimer > 0 && t.voiceLine) {
            ctx.font = "bold 13px 'Segoe UI', Arial, sans-serif";
            const tw = ctx.measureText(t.voiceLine).width + 18;
            const bx = t.x - tw / 2;
            const by = t.y - 134;
            ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(bx, by, tw, 24, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#0f172a";
            ctx.fillText(t.voiceLine, t.x, by + 16);
        }
        ctx.restore();
    }

    drawAmbientParticles(ctx, powerOn, time) {
        ctx.save();
        for (let i = 0; i < this.ambientParticles.length; i++) {
            const pt = this.ambientParticles[i];
            const fade = Math.min(1, pt.life / 1.2) * Math.min(1, (pt.maxLife - pt.life) / 0.8 + 0.2);
            ctx.globalAlpha = pt.alpha * fade;
            if (pt.kind === "spark") {
                ctx.fillStyle = "#fef08a";
                ctx.fillRect(pt.x - 1, pt.y - 1, pt.size + 1, pt.size);
            } else if (pt.kind === "ember") {
                ctx.fillStyle = "#fb923c";
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
                ctx.fill();
            } else if (pt.kind === "mist") {
                ctx.fillStyle = "rgba(186, 230, 253, 0.7)";
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, pt.size * 1.4, 0, Math.PI * 2);
                ctx.fill();
            } else {
                const twinkle = 0.7 + Math.sin(time * 2 + pt.x * 0.04) * 0.3;
                ctx.globalAlpha *= twinkle;
                ctx.fillStyle = powerOn ? "#fef3c7" : "#cbd5e1";
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();
    }

    drawWorldPrompt(ctx, prompt, time) {
        const floatY = Math.sin(time * 4.5) * 2;
        ctx.save();
        ctx.font = "bold 13px 'Segoe UI', Arial, sans-serif";
        const tw = ctx.measureText(prompt.text).width + 24;
        const bx = prompt.x - tw / 2;
        const by = prompt.y - 48 + floatY;
        ctx.fillStyle = "rgba(9, 17, 30, 0.92)";
        ctx.strokeStyle = prompt.color || "#facc15";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 27, 8);
        ctx.fill();
        ctx.stroke();
        // Kleiner Zeiger unten
        ctx.fillStyle = prompt.color || "#facc15";
        ctx.beginPath();
        ctx.moveTo(prompt.x - 5, by + 27);
        ctx.lineTo(prompt.x + 5, by + 27);
        ctx.lineTo(prompt.x, by + 33);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.fillText(prompt.text, prompt.x, by + 18);
        ctx.restore();
    }

    drawCrosshair(ctx, mx, my, isThrow, cooling) {
        ctx.save();
        ctx.strokeStyle = cooling ? "rgba(148, 163, 184, 0.45)" : isThrow ? "#f59e0b" : "rgba(248, 250, 252, 0.72)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mx, my, isThrow ? 9 : 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(mx - 12, my);
        ctx.lineTo(mx - 4, my);
        ctx.moveTo(mx + 4, my);
        ctx.lineTo(mx + 12, my);
        ctx.moveTo(mx, my - 12);
        ctx.lineTo(mx, my - 4);
        ctx.moveTo(mx, my + 4);
        ctx.lineTo(mx, my + 12);
        ctx.stroke();
        ctx.restore();
    }

    drawDebugOverlay(ctx, map, pf, teacher, player, powerOn, cam, vw, vh) {
        ctx.save();
        const ts = pf.tileSize;
        const startC = Math.max(0, Math.floor(cam.x / ts));
        const endC = Math.min(pf.cols - 1, Math.ceil((cam.x + vw) / ts));
        const startR = Math.max(0, Math.floor(cam.y / ts));
        const endR = Math.min(pf.rows - 1, Math.ceil((cam.y + vh) / ts));

        ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
        ctx.lineWidth = 1;
        for (let r = startR; r <= endR; r++) {
            for (let c = startC; c <= endC; c++) {
                if (pf.grid[pf.idx(c, r)] === 1) {
                    ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
                    ctx.fillRect(c * ts, r * ts, ts, ts);
                }
                ctx.strokeRect(c * ts, r * ts, ts, ts);
            }
        }

        if (teacher.path && teacher.path.length > 0) {
            ctx.strokeStyle = "#22d3ee";
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(teacher.x, teacher.y);
            for (const node of teacher.path) ctx.lineTo(node.x, node.y);
            ctx.stroke();
            ctx.fillStyle = "#22d3ee";
            for (const node of teacher.path) {
                ctx.beginPath();
                ctx.arc(node.x, node.y, 4, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        ctx.strokeStyle = teacher.canSeePlayer ? "rgba(239,68,68,0.65)" : "rgba(250,204,21,0.35)";
        ctx.lineWidth = 1;
        for (const r of teacher.visionRays) {
            ctx.beginPath();
            ctx.moveTo(teacher.x, teacher.y - 10);
            ctx.lineTo(r.x, r.y);
            ctx.stroke();
        }

        ctx.strokeStyle = "rgba(168, 85, 247, 0.45)";
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(teacher.x, teacher.y, BALANCE.teacher.hearingMaxDist, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        const phb = player.getHitbox();
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = 2;
        ctx.strokeRect(phb.x, phb.y, phb.w, phb.h);

        const thb = teacher.getHitbox();
        ctx.strokeStyle = "#ef4444";
        ctx.strokeRect(thb.x, thb.y, thb.w, thb.h);

        ctx.fillStyle = "#ffffff";
        ctx.font = "11px monospace";
        ctx.textAlign = "left";
        ctx.fillText(
            `STATE:${teacher.state} SUS:${Math.round(teacher.suspicion)} MEM:${teacher.memoryTimer.toFixed(1)}s`,
            teacher.x - 75,
            teacher.y + 30
        );
        ctx.fillText(`POWER:${powerOn ? "ON" : "OFF"}`, map.fusebox.x, map.fusebox.y + map.fusebox.h + 14);
        ctx.restore();
    }
}
