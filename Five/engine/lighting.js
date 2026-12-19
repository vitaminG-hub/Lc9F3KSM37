import { BALANCE } from "../config/balance.js";
import { castRay } from "./math.js";
import { getVisionBlockers } from "../world/yachtMap.js";

/**
 * Offscreen-Lichtsystem für Atmosphäre, Stromausfall, Taschenlampe & Nachtsichtgerät.
 */
export class LightingSystem {
    constructor() {
        this.canvas = document.createElement("canvas");
        this.ctx = this.canvas.getContext("2d");
    }

    ensureSize(w, h) {
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
        }
    }

    render(mainCtx, viewW, viewH, camera, state) {
        const { player, teacher, map, powerOn, time } = state;
        this.ensureSize(viewW, viewH);

        const lctx = this.ctx;
        lctx.clearRect(0, 0, viewW, viewH);

        const hasNvg = player.nvgOn;
        let darkness = powerOn ? BALANCE.power.ambientNormalAlpha : BALANCE.power.ambientDarknessAlpha;
        if (hasNvg) {
            darkness = powerOn ? 0.14 : BALANCE.power.nvgDarknessAlpha;
        }

        // Basis-Dunkelheit zeichnen
        lctx.globalCompositeOperation = "source-over";
        lctx.fillStyle = hasNvg
            ? `rgba(4, 24, 12, ${darkness})`
            : `rgba(4, 8, 18, ${darkness})`;
        lctx.fillRect(0, 0, viewW, viewH);

        // Lichtlöcher ausschneiden
        lctx.globalCompositeOperation = "destination-out";

        const px = player.x - camera.x;
        const py = player.y - 16 - camera.y;

        // Persönlicher Nahbereich (immer leicht sichtbar)
        const baseRadius = powerOn ? 230 : (hasNvg ? 420 : 92);
        const pg = lctx.createRadialGradient(px, py, 10, px, py, baseRadius);
        pg.addColorStop(0, "rgba(0,0,0,1)");
        pg.addColorStop(0.65, "rgba(0,0,0,0.65)");
        pg.addColorStop(1, "rgba(0,0,0,0)");
        lctx.fillStyle = pg;
        lctx.beginPath();
        lctx.arc(px, py, baseRadius, 0, Math.PI * 2);
        lctx.fill();

        // Taschenlampen-Kegel (mit echtem Raycasting gegen Wände!)
        if (player.flashlightOn) {
            const blockers = getVisionBlockers(map);
            const range = BALANCE.power.flashlightRange;
            const halfAngle = BALANCE.power.flashlightAngle / 2;
            const rays = 24;

            const ox = player.x;
            const oy = player.y - 16;

            const fg = lctx.createRadialGradient(px, py, 8, px, py, range);
            fg.addColorStop(0, "rgba(0,0,0,1)");
            fg.addColorStop(0.75, "rgba(0,0,0,0.88)");
            fg.addColorStop(1, "rgba(0,0,0,0)");
            lctx.fillStyle = fg;

            lctx.beginPath();
            lctx.moveTo(px, py);
            for (let i = 0; i <= rays; i++) {
                const a = player.aimAngle - halfAngle + (BALANCE.power.flashlightAngle * i) / rays;
                const hit = castRay(ox, oy, a, range, blockers);
                lctx.lineTo(hit.x - camera.x, hit.y - camera.y);
            }
            lctx.closePath();
            lctx.fill();
        }

        // Im Stromausfall: kleine Notleuchte über dem Rettungsboot & Pooldeck-Rand
        if (!powerOn) {
            const bx = map.lifeboat.x + map.lifeboat.w / 2 - camera.x;
            const by = map.lifeboat.y + map.lifeboat.h / 2 - camera.y;
            if (bx > -180 && bx < viewW + 180 && by > -180 && by < viewH + 180) {
                const bg = lctx.createRadialGradient(bx, by, 10, bx, by, 170);
                bg.addColorStop(0, "rgba(0,0,0,0.9)");
                bg.addColorStop(1, "rgba(0,0,0,0)");
                lctx.fillStyle = bg;
                lctx.beginPath();
                lctx.arc(bx, by, 170, 0, Math.PI * 2);
                lctx.fill();
            }

            // Frau Stöckers Taschenlampe schneidet leicht durch die Dunkelheit
            const tx = teacher.x - camera.x;
            const ty = teacher.y - 12 - camera.y;
            const tg = lctx.createRadialGradient(tx, ty, 6, tx, ty, 110);
            tg.addColorStop(0, "rgba(0,0,0,0.65)");
            tg.addColorStop(1, "rgba(0,0,0,0)");
            lctx.fillStyle = tg;
            lctx.beginPath();
            lctx.arc(tx, ty, 110, 0, Math.PI * 2);
            lctx.fill();
        }

        // Offscreen-Dunkelheit auf Haupt-Canvas legen
        mainCtx.save();
        mainCtx.drawImage(this.canvas, 0, 0);

        // Warmer Lichtschein der Taschenlampe
        if (player.flashlightOn && !hasNvg) {
            const beamGrad = mainCtx.createRadialGradient(px, py, 6, px, py, BALANCE.power.flashlightRange * 0.9);
            beamGrad.addColorStop(0, "rgba(255, 244, 196, 0.22)");
            beamGrad.addColorStop(1, "rgba(255, 244, 196, 0)");
            mainCtx.fillStyle = beamGrad;
            mainCtx.beginPath();
            mainCtx.moveTo(px, py);
            mainCtx.arc(
                px,
                py,
                BALANCE.power.flashlightRange * 0.9,
                player.aimAngle - BALANCE.power.flashlightAngle / 2,
                player.aimAngle + BALANCE.power.flashlightAngle / 2
            );
            mainCtx.closePath();
            mainCtx.fill();
        }

        // Nachtsichtgerät-Grünfilter + Scanlines
        if (hasNvg) {
            mainCtx.fillStyle = "rgba(34, 197, 94, 0.16)";
            mainCtx.fillRect(0, 0, viewW, viewH);
            mainCtx.fillStyle = "rgba(0, 0, 0, 0.12)";
            const offset = Math.floor(time * 24) % 4;
            for (let y = offset; y < viewH; y += 4) {
                mainCtx.fillRect(0, y, viewW, 1);
            }
            // NVG-Brillenrand
            const nv = mainCtx.createRadialGradient(
                viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.3,
                viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.65
            );
            nv.addColorStop(0, "rgba(0,0,0,0)");
            nv.addColorStop(1, "rgba(0,18,6,0.72)");
            mainCtx.fillStyle = nv;
            mainCtx.fillRect(0, 0, viewW, viewH);
        } else {
            // Subtile filmische Vignette (stärker bei Verfolgung!)
            const chaseBoost = teacher.state === "CHASE" ? 0.28 : 0;
            const vig = mainCtx.createRadialGradient(
                viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.28,
                viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.72
            );
            vig.addColorStop(0, "rgba(0,0,0,0)");
            vig.addColorStop(
                1,
                teacher.state === "CHASE"
                    ? `rgba(80, 0, 0, ${0.46 + chaseBoost * Math.abs(Math.sin(time * 5))})`
                    : "rgba(0, 6, 16, 0.42)"
            );
            mainCtx.fillStyle = vig;
            mainCtx.fillRect(0, 0, viewW, viewH);
        }

        mainCtx.restore();
    }
}
