import { BALANCE } from "../config/balance.js";
import { getItemDef } from "../config/items.js";
import { castRay } from "./math.js";
import { getVisionBlockers } from "../world/yachtMap.js";

/**
 * Pseudo-2.5D Renderer für die Yacht "MS Stöcker".
 * Sortiert Wände, Türen, Möbel, Kisten, Spieler & Frau Stöcker korrekt nach sortY.
 */
export class GameRenderer {
    constructor(assets, lighting) {
        this.assets = assets;
        this.lighting = lighting;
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
            shakeOffset,
        } = state;

        // Ozean-Hintergrund außerhalb der Yacht
        ctx.fillStyle = "#061826";
        ctx.fillRect(0, 0, viewW, viewH);

        ctx.save();
        ctx.translate(-Math.round(camera.x) + shakeOffset.x, -Math.round(camera.y) + shakeOffset.y);

        // Subtile Meereswellen um den Rumpf
        this.drawOceanWaves(ctx, camera, viewW, viewH, time);

        // 1) Böden der Räume & Sektionen
        this.drawFloors(ctx, map, camera, viewW, viewH, time);

        // 2) Pool & animiertes Wasser (Sektion 5)
        this.drawPool(ctx, map.pool, time);

        // 3) Rettungsboot (Fluchtziel Sektion 5)
        this.drawLifeboat(ctx, map.lifeboat, time);

        // 4) Fußspuren von Frau Stöcker (ausblendend)
        this.drawFootprints(ctx, teacher.footprints);

        // 5) Boden-Kleckse (Kaka) & Bananenschalen
        for (const s of splats) {
            const alpha = Math.min(1, s.timer / 2.2);
            this.assets.drawPoop(ctx, s.x, s.y, 44, 24, s.rot, alpha);
        }
        for (const b of bananas) {
            this.drawBananaTrap(ctx, b, time);
        }

        // 6) Sichtkegel (Frau Stöcker & Sicherheitskameras)
        this.drawTeacherVisionCone(ctx, teacher, powerOn, time);
        if (powerOn) {
            const blockers = getVisionBlockers(map);
            for (const cam of map.cameras) {
                this.drawCameraCone(ctx, cam, blockers);
            }
        }

        // 7) Tiefensortierte 2.5D-Objekte
        const renderables = [];

        for (const w of map.walls) {
            if (!this.isVisible(w.x - 40, w.y - w.wallHeight - 30, w.w + 80, w.h + w.wallHeight + 60, camera, viewW, viewH)) {
                continue;
            }
            renderables.push({ sortY: w.y + w.h, draw: () => this.drawWall(ctx, w) });
        }

        for (const d of map.doors) {
            renderables.push({ sortY: d.y + d.h, draw: () => this.drawDoor(ctx, d, time) });
        }

        for (const p of map.props) {
            renderables.push({ sortY: p.y + p.h, draw: () => this.drawProp(ctx, p) });
        }

        for (const c of map.crates) {
            const hl = interactTarget?.type === "crate" && interactTarget.ref === c;
            renderables.push({ sortY: c.y + c.h, draw: () => this.drawCrate(ctx, c, hl, time) });
        }

        // Elektroschaltkasten
        {
            const f = map.fusebox;
            const hl = interactTarget?.type === "fusebox";
            renderables.push({ sortY: f.y + f.h, draw: () => this.drawFusebox(ctx, f, hl, time) });
        }

        // Boden-Pickups
        for (const pk of map.pickups) {
            if (pk.taken) continue;
            const hl = interactTarget?.type === "pickup" && interactTarget.ref === pk;
            renderables.push({ sortY: pk.y + 10, draw: () => this.drawPickup(ctx, pk, hl, time) });
        }

        // Aufgestellter Kassettenrekorder
        if (radio && radio.placed) {
            renderables.push({ sortY: radio.y + 12, draw: () => this.drawPlacedRadio(ctx, radio, time) });
        }

        // Spieler
        renderables.push({
            sortY: player.y + 8,
            draw: () => this.drawPlayer(ctx, player, playerSkin, time),
        });

        // Frau Stöcker
        renderables.push({
            sortY: teacher.y + 10,
            draw: () => this.drawTeacher(ctx, teacher, teacherSkin, time),
        });

        renderables.sort((a, b) => a.sortY - b.sortY);
        for (const r of renderables) r.draw();

        // 8) Sicherheitskameras (Gehäuse oben auf den Wänden)
        for (const cam of map.cameras) {
            this.drawCameraBody(ctx, cam, powerOn, time);
        }

        // 9) Fliegende Kaka-Projektile
        for (const b of bullets) {
            // Bodenschatten
            ctx.fillStyle = "rgba(0,0,0,0.28)";
            ctx.beginPath();
            ctx.ellipse(b.x, b.y + 6, 13, 5, 0, 0, Math.PI * 2);
            ctx.fill();
            this.assets.drawPoop(ctx, b.x, b.y + b.z, 34, 34, b.rotation, 1);
        }

        // 10) Partikel
        for (const pt of particles) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // 11) Interaktions-Hinweis direkt über dem Zielobjekt (in Weltkoordinaten)
        if (activePrompt && activePrompt.x !== undefined) {
            this.drawWorldPrompt(ctx, activePrompt);
        }

        // 12) Debug-Overlay (Taste 1)
        if (debugMode) {
            this.drawDebugOverlay(ctx, map, pathfinder, teacher, player, powerOn, camera, viewW, viewH);
        }

        ctx.restore();

        // 13) Beleuchtungs- & Dunkelheits-Ebene (inkl. Taschenlampe & NVG)
        this.lighting.render(ctx, viewW, viewH, camera, state);

        // 14) Kleines Fadenkreuz im Spielmodus
        if (state.mode === "playing") {
            this.drawCrosshair(ctx, state.mouseX, state.mouseY, player.activeItemId === "kaka");
        }
    }

    isVisible(x, y, w, h, cam, vw, vh) {
        return x + w >= cam.x && x <= cam.x + vw && y + h >= cam.y && y <= cam.y + vh;
    }

    drawOceanWaves(ctx, cam, vw, vh, time) {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
        ctx.lineWidth = 2;
        const startX = Math.floor(cam.x / 120) * 120 - 120;
        const startY = Math.floor(cam.y / 90) * 90 - 90;
        for (let y = startY; y < cam.y + vh + 90; y += 90) {
            for (let x = startX; x < cam.x + vw + 120; x += 120) {
                const off = Math.sin(time * 1.4 + x * 0.01 + y * 0.015) * 14;
                ctx.beginPath();
                ctx.moveTo(x + off, y);
                ctx.quadraticCurveTo(x + 30 + off, y - 8, x + 60 + off, y);
                ctx.stroke();
            }
        }
    }

    drawFloors(ctx, map, cam, vw, vh, time) {
        const themes = {
            hall: { bg: "#2b303a", stripe: "#252a33" },
            carpet: { bg: "#4a2530", stripe: "#3f1e28" },
            galley: { bg: "#cbd5e1", stripe: "#94a3b8", checker: true },
            tile: { bg: "#64748b", stripe: "#475569", checker: true },
            wood: { bg: "#5c4028", stripe: "#4e3520" },
            metal: { bg: "#334155", stripe: "#283548" },
            vip: { bg: "#1e2a4a", stripe: "#17203a" },
            deck: { bg: "#785536", stripe: "#68482c" },
            outdoor: { bg: "#8c6742", stripe: "#7a5836" },
        };

        for (const f of map.floors) {
            if (!this.isVisible(f.x, f.y, f.w, f.h, cam, vw, vh)) continue;
            const th = themes[f.theme] || themes.hall;

            ctx.fillStyle = th.bg;
            ctx.fillRect(f.x, f.y, f.w, f.h);

            if (th.checker) {
                ctx.fillStyle = th.stripe;
                const s = 48;
                for (let y = f.y; y < f.y + f.h; y += s) {
                    for (let x = f.x; x < f.x + f.w; x += s) {
                        if (((Math.round(x / s) + Math.round(y / s)) & 1) === 0) {
                            ctx.fillRect(x, y, s, s);
                        }
                    }
                }
            } else {
                ctx.fillStyle = th.stripe;
                for (let y = f.y; y < f.y + f.h; y += 24) {
                    ctx.fillRect(f.x, y, f.w, 2);
                }
            }

            // Raumbezeichnung dezent auf den Boden
            if (f.label) {
                ctx.save();
                ctx.fillStyle = f.theme === "galley" ? "rgba(15,23,42,0.32)" : "rgba(255,255,255,0.16)";
                ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
                ctx.textAlign = "center";
                ctx.fillText(f.label.toUpperCase(), f.x + f.w / 2, f.y + f.h / 2);
                ctx.restore();
            }

            // Leichter Mondlicht-Schimmer auf dem Outdoor-Pooldeck
            if (f.theme === "outdoor") {
                ctx.fillStyle = `rgba(125, 211, 252, ${0.06 + Math.sin(time * 0.8) * 0.02})`;
                ctx.fillRect(f.x, f.y, f.w, f.h);
            }
        }
    }

    drawPool(ctx, p, time) {
        // Heller Beckenrand
        ctx.fillStyle = "#e2e8f0";
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 4;
        ctx.fillRect(p.x - 10, p.y - 10, p.w + 20, p.h + 20);
        ctx.strokeRect(p.x - 10, p.y - 10, p.w + 20, p.h + 20);

        // Wasser
        const grad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
        grad.addColorStop(0, "#0284c7");
        grad.addColorStop(1, "#0369a1");
        ctx.fillStyle = grad;
        ctx.fillRect(p.x, p.y, p.w, p.h);

        // Animierte Wasserlicht-Streifen
        ctx.strokeStyle = "rgba(186, 230, 253, 0.35)";
        ctx.lineWidth = 3;
        for (let i = 0; i < 6; i++) {
            const wy = p.y + 34 + i * 44;
            const off = Math.sin(time * 2.1 + i * 1.1) * 20;
            ctx.beginPath();
            ctx.moveTo(p.x + 26 + off, wy);
            ctx.quadraticCurveTo(p.x + p.w * 0.35 + off, wy - 10, p.x + p.w * 0.6 + off, wy);
            ctx.quadraticCurveTo(p.x + p.w * 0.8 + off, wy + 10, p.x + p.w - 30 + off, wy);
            ctx.stroke();
        }

        // Pool-Leiter
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.x + 26, p.y + p.h - 4);
        ctx.lineTo(p.x + 26, p.y + p.h - 26);
        ctx.moveTo(p.x + 50, p.y + p.h - 4);
        ctx.lineTo(p.x + 50, p.y + p.h - 26);
        ctx.stroke();
    }

    drawLifeboat(ctx, lb, time) {
        const bob = Math.sin(time * 2.4) * 4;
        const cx = lb.x + lb.w / 2;
        const cy = lb.y + lb.h / 2 + bob;

        // Seile zur Yacht
        ctx.strokeStyle = "#d4a373";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(lb.x - 10, lb.y + lb.h - 8);
        ctx.lineTo(lb.x + 24, cy);
        ctx.moveTo(lb.x + lb.w - 10, lb.y + lb.h + 4);
        ctx.lineTo(lb.x + lb.w - 28, cy + 16);
        ctx.stroke();

        // Pulsierender Rettungs-Ring
        const pulse = 0.55 + Math.sin(time * 4) * 0.25;
        ctx.strokeStyle = `rgba(34, 197, 94, ${pulse})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(cx, cy, lb.w * 0.58, lb.h * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Bootskörper (oranges Rettungsboot)
        ctx.fillStyle = "#f97316";
        ctx.strokeStyle = "#431407";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lb.x + 12, cy - lb.h * 0.38);
        ctx.lineTo(lb.x + lb.w - 26, cy - lb.h * 0.38);
        ctx.quadraticCurveTo(lb.x + lb.w + 10, cy, lb.x + lb.w - 26, cy + lb.h * 0.38);
        ctx.lineTo(lb.x + 12, cy + lb.h * 0.38);
        ctx.quadraticCurveTo(lb.x - 8, cy, lb.x + 12, cy - lb.h * 0.38);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Bänke
        ctx.fillStyle = "#fde68a";
        ctx.fillRect(lb.x + 34, cy - lb.h * 0.25, 16, lb.h * 0.5);
        ctx.fillRect(lb.x + 76, cy - lb.h * 0.25, 16, lb.h * 0.5);

        // Text
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 12px Arial";
        ctx.textAlign = "center";
        ctx.fillText("FLUCHT!", cx, lb.y - 12 + bob);
    }

    drawWall(ctx, w) {
        const d = Math.round(w.wallHeight * BALANCE.world.wallDepthFactor);
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#0f172a";

        // Linke Seitenfläche (Tiefe)
        ctx.fillStyle = w.sideColor || "#1f2a33";
        ctx.beginPath();
        ctx.moveTo(w.x, w.y + w.h);
        ctx.lineTo(w.x - d, w.y + w.h - d);
        ctx.lineTo(w.x - d, w.y - d - w.wallHeight);
        ctx.lineTo(w.x, w.y - w.wallHeight);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Vorderseite
        ctx.fillStyle = w.frontColor || "#2c3a47";
        ctx.fillRect(w.x, w.y - w.wallHeight, w.w, w.h + w.wallHeight);
        ctx.strokeRect(w.x, w.y - w.wallHeight, w.w, w.h + w.wallHeight);

        // Oberkante / Dachfläche
        ctx.fillStyle = w.color;
        ctx.beginPath();
        ctx.moveTo(w.x, w.y - w.wallHeight);
        ctx.lineTo(w.x + w.w, w.y - w.wallHeight);
        ctx.lineTo(w.x + w.w - d, w.y - d - w.wallHeight);
        ctx.lineTo(w.x - d, w.y - d - w.wallHeight);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    }

    drawDoor(ctx, d, time) {
        if (d.open) {
            // Geöffnete Tür nur als schmaler Rahmen auf dem Boden
            ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
            ctx.fillRect(d.x, d.y, d.w, d.h);
            if (d.isSectionDoor) {
                ctx.fillStyle = d.color;
                ctx.fillRect(d.x, d.y, d.orientation === "vertical" ? d.w : 10, d.orientation === "vertical" ? 10 : d.h);
            }
            return;
        }

        const h = d.isSectionDoor ? 58 : 44;
        ctx.fillStyle = d.color;
        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 3;
        ctx.fillRect(d.x, d.y - h, d.w, d.h + h);
        ctx.strokeRect(d.x, d.y - h, d.w, d.h + h);

        // Schloss-Badge für Sektions-Türen
        if (d.locked) {
            const cx = d.x + d.w / 2;
            const cy = d.y - h / 2 + d.h / 2;
            const pulse = 0.8 + Math.sin(time * 4) * 0.2;
            ctx.fillStyle = d.lockType === "crowbar" ? `rgba(239,68,68,${pulse})` : `rgba(250,204,21,${pulse})`;
            ctx.beginPath();
            ctx.arc(cx, cy, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#0f172a";
            ctx.font = "bold 14px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(d.lockType === "crowbar" ? "!" : "🔒", cx, cy + 1);
            ctx.textBaseline = "alphabetic";
        }
    }

    drawProp(ctx, p) {
        ctx.save();
        if (p.type === "table") {
            ctx.fillStyle = "rgba(0,0,0,0.28)";
            ctx.fillRect(p.x + 6, p.y + 8, p.w, p.h);
            ctx.fillStyle = p.color;
            ctx.strokeStyle = "#2b1a10";
            ctx.lineWidth = 3;
            ctx.fillRect(p.x, p.y - 16, p.w, p.h + 10);
            ctx.strokeRect(p.x, p.y - 16, p.w, p.h + 10);
        } else if (p.type === "bed") {
            ctx.fillStyle = "#f1f5f9";
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 3;
            ctx.fillRect(p.x, p.y - 10, p.w, p.h + 10);
            ctx.strokeRect(p.x, p.y - 10, p.w, p.h + 10);
            ctx.fillStyle = p.color;
            ctx.fillRect(p.x + 4, p.y + p.h * 0.25, p.w - 8, p.h * 0.7);
            ctx.fillStyle = "#e2e8f0";
            ctx.fillRect(p.x + 10, p.y - 4, p.w - 20, 22);
        } else if (p.type === "sofa") {
            ctx.fillStyle = p.color;
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 3;
            ctx.fillRect(p.x, p.y - 14, p.w, p.h + 12);
            ctx.strokeRect(p.x, p.y - 14, p.w, p.h + 12);
            ctx.fillStyle = "rgba(0,0,0,0.2)";
            ctx.fillRect(p.x + 6, p.y - 10, p.w - 12, 16);
        } else if (p.type === "counter" || p.type === "console") {
            ctx.fillStyle = p.color;
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 3;
            ctx.fillRect(p.x, p.y - 20, p.w, p.h + 20);
            ctx.strokeRect(p.x, p.y - 20, p.w, p.h + 20);
            if (p.type === "console") {
                ctx.fillStyle = "#38bdf8";
                for (let x = p.x + 16; x < p.x + p.w - 24; x += 38) {
                    ctx.fillRect(x, p.y - 12, 24, 10);
                }
            }
        } else if (p.type === "plant") {
            ctx.fillStyle = "#7c2d12";
            ctx.beginPath();
            ctx.arc(p.x + p.w / 2, p.y + p.h / 2, p.w * 0.36, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x + p.w / 2, p.y + p.h / 2 - 12, p.w * 0.45, 0, Math.PI * 2);
            ctx.fill();
        } else if (p.type === "lounger") {
            ctx.fillStyle = p.color;
            ctx.strokeStyle = "#475569";
            ctx.lineWidth = 2;
            ctx.fillRect(p.x, p.y, p.w, p.h);
            ctx.strokeRect(p.x, p.y, p.w, p.h);
            ctx.fillStyle = "#38bdf8";
            ctx.fillRect(p.x + 4, p.y + 4, p.w * 0.72, p.h - 8);
        } else {
            ctx.fillStyle = p.color;
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 2;
            ctx.fillRect(p.x, p.y - 12, p.w, p.h + 12);
            ctx.strokeRect(p.x, p.y - 12, p.w, p.h + 12);
        }
        ctx.restore();
    }

    drawCrate(ctx, c, highlight, time) {
        ctx.save();
        if (highlight) {
            ctx.strokeStyle = "#facc15";
            ctx.lineWidth = 3 + Math.sin(time * 8);
            ctx.strokeRect(c.x - 4, c.y - 18, c.w + 8, c.h + 22);
        }

        const topCol = c.opened ? "#374151" : (c.style === "metal" ? "#64748b" : c.style === "supply" ? "#b45309" : "#92400e");
        const frontCol = c.opened ? "#1f2937" : (c.style === "metal" ? "#475569" : c.style === "supply" ? "#78350f" : "#6c2e0a");

        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.fillRect(c.x + 4, c.y + 6, c.w, c.h);

        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 2;
        ctx.fillStyle = frontCol;
        ctx.fillRect(c.x, c.y - 14, c.w, c.h + 14);
        ctx.strokeRect(c.x, c.y - 14, c.w, c.h + 14);

        ctx.fillStyle = topCol;
        ctx.fillRect(c.x, c.y - 14, c.w, c.h * 0.6);
        ctx.strokeRect(c.x, c.y - 14, c.w, c.h * 0.6);

        if (!c.opened && c.items.length > 0) {
            ctx.fillStyle = "#fde047";
            ctx.beginPath();
            ctx.arc(c.x + c.w / 2, c.y - 2, 4, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    drawFusebox(ctx, f, highlight, time) {
        ctx.save();
        if (highlight) {
            ctx.strokeStyle = "#facc15";
            ctx.lineWidth = 3;
            ctx.strokeRect(f.x - 5, f.y - 26, f.w + 10, f.h + 30);
        }
        ctx.fillStyle = f.wiresCut ? "#1f2937" : "#475569";
        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 3;
        ctx.fillRect(f.x, f.y - 22, f.w, f.h + 22);
        ctx.strokeRect(f.x, f.y - 22, f.w, f.h + 22);

        // Blitz-Symbol
        const glow = f.wiresCut ? "#ef4444" : "#facc15";
        ctx.fillStyle = glow;
        ctx.font = "bold 20px Arial";
        ctx.textAlign = "center";
        ctx.fillText("⚡", f.x + f.w / 2, f.y + 8);

        if (!f.wiresCut && Math.sin(time * 6) > 0.3) {
            ctx.fillStyle = "#22c55e";
            ctx.beginPath();
            ctx.arc(f.x + f.w - 10, f.y - 12, 4, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    drawPickup(ctx, pk, highlight, time) {
        const def = getItemDef(pk.itemId);
        const bob = Math.sin(time * 3.5 + pk.x) * 4;
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.32)";
        ctx.beginPath();
        ctx.ellipse(pk.x, pk.y + 12, 16, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Licht-Aura
        ctx.fillStyle = highlight ? "rgba(250,204,21,0.45)" : `${def.color}33`;
        ctx.beginPath();
        ctx.arc(pk.x, pk.y - 4 + bob, 20, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = "24px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(def.icon, pk.x, pk.y - 4 + bob);
        ctx.restore();
    }

    drawBananaTrap(ctx, b, time) {
        ctx.save();
        ctx.fillStyle = "rgba(250, 204, 21, 0.25)";
        ctx.beginPath();
        ctx.arc(b.x, b.y, 18 + Math.sin(time * 4) * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "24px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("🍌", b.x, b.y);
        ctx.restore();
    }

    drawPlacedRadio(ctx, radio, time) {
        ctx.save();
        if (radio.active) {
            const wave = ((time * 90) % 70) + 18;
            ctx.strokeStyle = `rgba(251, 146, 60, ${Math.max(0, 1 - wave / 88)})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(radio.x, radio.y, wave, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.fillStyle = "rgba(0,0,0,0.35)";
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
            const alpha = Math.min(0.45, (fp.life / fp.maxLife) * 0.5);
            ctx.save();
            ctx.translate(fp.x, fp.y);
            ctx.rotate(fp.angle);
            ctx.fillStyle = `rgba(15, 23, 42, ${alpha})`;
            ctx.beginPath();
            ctx.ellipse(0, 0, 7, 4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    drawTeacherVisionCone(ctx, teacher, powerOn, time) {
        if (!teacher.visionRays || teacher.visionRays.length < 2) return;
        const ox = teacher.x;
        const oy = teacher.y - 10;
        const range = powerOn ? BALANCE.teacher.visionRange : BALANCE.teacher.visionRange * 0.42;

        let rgb = "255, 255, 255";
        if (teacher.state === "CHASE" || teacher.state === "CAPTURE") rgb = "255, 45, 45";
        else if (teacher.state === "SUSPICIOUS" || teacher.state === "SEARCH" || teacher.state === "GO_TO_RADIO") rgb = "255, 165, 0";
        else if (teacher.state === "INVESTIGATE_POWER" || teacher.state === "REPAIR_DELAY") rgb = "56, 189, 248";

        const alpha = (teacher.state === "CHASE" ? 0.34 : 0.2) + Math.sin(time * 8) * 0.025;
        ctx.save();
        const grad = ctx.createRadialGradient(ox, oy, 0, ox, oy, range);
        grad.addColorStop(0, `rgba(${rgb}, ${alpha})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        for (const pt of teacher.visionRays) {
            ctx.lineTo(pt.x, pt.y);
        }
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
        const grad = ctx.createRadialGradient(cam.x, cam.y, 0, cam.x, cam.y, range);
        grad.addColorStop(0, `rgba(${rgb}, ${cam.detectMeter > 10 ? 0.36 : 0.16})`);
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
        ctx.fillStyle = "#1e293b";
        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 2;
        ctx.fillRect(-10, -7, 22, 14);
        ctx.strokeRect(-10, -7, 22, 14);
        ctx.fillStyle = powerOn ? (cam.detectMeter > 10 ? "#ef4444" : (Math.sin(time * 5) > 0 ? "#ef4444" : "#38bdf8")) : "#475569";
        ctx.beginPath();
        ctx.arc(8, 0, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    drawPlayer(ctx, p, skin, time) {
        const shadowScale = Math.max(0.5, 1 - p.z / 130);
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 8, 22 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();

        // Dash-Geisterspur
        if (p.dashTimer > 0) {
            ctx.save();
            ctx.globalAlpha = 0.35;
            this.assets.drawCharacter(ctx, skin, p.x - p.dashDirX * 18, p.y + 6 - p.dashDirY * 18, 72, p.flipX);
            ctx.restore();
        }

        const bob = p.isMoving ? Math.sin(p.walkPhase * 2) * 3.5 : Math.sin(time * 2.8) * 1.6;
        const squashX = p.crouching ? 1.12 : (p.hitFlashTimer > 0 ? 1.2 : 1);
        const squashY = p.crouching ? 0.78 : (p.hitFlashTimer > 0 ? 0.8 : 1);

        if (p.inBox) {
            // Pappkarton über dem Spieler!
            ctx.save();
            ctx.translate(p.x, p.y + 6 - p.z + bob * 0.4);
            ctx.fillStyle = "#b8864b";
            ctx.strokeStyle = "#451a03";
            ctx.lineWidth = 3;
            ctx.fillRect(-26, -54, 52, 52);
            ctx.strokeRect(-26, -54, 52, 52);
            ctx.fillStyle = "#92623a";
            ctx.fillRect(-26, -54, 52, 16);
            ctx.strokeRect(-26, -54, 52, 16);
            // Augenloch
            ctx.fillStyle = "#1c1917";
            ctx.fillRect(-10, -28, 7, 5);
            ctx.fillRect(3, -28, 7, 5);
            ctx.restore();
        } else {
            this.assets.drawCharacter(ctx, skin, p.x, p.y + 6 - p.z + bob, 72, p.flipX, squashX, squashY);
        }

        // Fortschrittsbalken beim Durchsuchen / Brecheisen / Kabelschneiden
        if (p.actionTimer > 0 && p.actionDuration > 0) {
            const pct = 1 - p.actionTimer / p.actionDuration;
            const bw = 64;
            ctx.fillStyle = "rgba(15,23,42,0.85)";
            ctx.fillRect(p.x - bw / 2, p.y - 84, bw, 9);
            ctx.fillStyle = "#facc15";
            ctx.fillRect(p.x - bw / 2 + 1, p.y - 83, (bw - 2) * pct, 7);
        }
    }

    drawTeacher(ctx, t, skin, time) {
        ctx.fillStyle = "rgba(0,0,0,0.38)";
        ctx.beginPath();
        ctx.ellipse(t.x, t.y + 10, 28, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        const isStunned = t.state === "STUNNED";
        const bob = isStunned ? 0 : (Math.hypot(t.vx, t.vy) > 0.2 ? Math.sin(t.walkPhase * 2) * 4 : Math.sin(time * 2.2) * 1.5);
        const sqX = isStunned ? 1.24 : (t.hitFlashTimer > 0 ? 1.2 : 1);
        const sqY = isStunned ? 0.72 : (t.hitFlashTimer > 0 ? 0.8 : 1);

        this.assets.drawCharacter(ctx, skin, t.x, t.y + 8 + bob, 88, t.flipX, sqX, sqY);

        // Kaka-Flecken wenn getroffen
        if (t.dirtyTimer > 0) {
            this.assets.drawPoop(ctx, t.x - 14, t.y - 34 + bob, 26, 26, -0.3, 0.9);
            this.assets.drawPoop(ctx, t.x + 12, t.y - 16 + bob, 22, 22, 0.4, 0.9);
        }

        // Schwindel-Sterne bei Betäubung
        if (isStunned) {
            ctx.font = "18px Arial";
            ctx.textAlign = "center";
            for (let i = 0; i < 3; i++) {
                const a = time * 5 + (i * Math.PI * 2) / 3;
                ctx.fillText("⭐", t.x + Math.cos(a) * 26, t.y - 76 + Math.sin(a) * 7);
            }
        }

        // Status-Symbol + Verdachts-Leiste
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
            ctx.fillStyle = "rgba(0,0,0,0.6)";
            ctx.fillRect(t.x - 32, t.y - 88, 64, 7);
            ctx.fillStyle = st.color;
            ctx.fillRect(t.x - 31, t.y - 87, (t.suspicion / 100) * 62, 5);
        }

        // Humorvolle Sprechblase
        if (t.voiceTimer > 0 && t.voiceLine) {
            ctx.font = "bold 13px 'Segoe UI', Arial, sans-serif";
            const tw = ctx.measureText(t.voiceLine).width + 18;
            const bx = t.x - tw / 2;
            const by = t.y - 134;
            ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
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

    drawWorldPrompt(ctx, prompt) {
        ctx.save();
        ctx.font = "bold 13px 'Segoe UI', Arial, sans-serif";
        const tw = ctx.measureText(prompt.text).width + 20;
        const bx = prompt.x - tw / 2;
        const by = prompt.y - 46;
        ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
        ctx.strokeStyle = prompt.color || "#facc15";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 26, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.fillText(prompt.text, prompt.x, by + 17);
        ctx.restore();
    }

    drawCrosshair(ctx, mx, my, isThrow) {
        ctx.save();
        ctx.strokeStyle = isThrow ? "#f59e0b" : "rgba(248, 250, 252, 0.65)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mx, my, isThrow ? 9 : 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(mx - 12, my); ctx.lineTo(mx - 4, my);
        ctx.moveTo(mx + 4, my); ctx.lineTo(mx + 12, my);
        ctx.moveTo(mx, my - 12); ctx.lineTo(mx, my - 4);
        ctx.moveTo(mx, my + 4); ctx.lineTo(mx, my + 12);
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

        // Navigations-Grid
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

        // Aktueller A*-Pfad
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

        // Raycasting-Strahlen von Frau Stöcker
        ctx.strokeStyle = teacher.canSeePlayer ? "rgba(239,68,68,0.65)" : "rgba(250,204,21,0.35)";
        ctx.lineWidth = 1;
        for (const r of teacher.visionRays) {
            ctx.beginPath();
            ctx.moveTo(teacher.x, teacher.y - 10);
            ctx.lineTo(r.x, r.y);
            ctx.stroke();
        }

        // Hör-Radius (vorne vs hinten)
        ctx.strokeStyle = "rgba(168, 85, 247, 0.45)";
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(teacher.x, teacher.y, BALANCE.teacher.hearingMaxDist, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Hitboxen
        const phb = player.getHitbox();
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = 2;
        ctx.strokeRect(phb.x, phb.y, phb.w, phb.h);

        const thb = teacher.getHitbox();
        ctx.strokeStyle = "#ef4444";
        ctx.strokeRect(thb.x, thb.y, thb.w, thb.h);

        // Info über Lehrerin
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
