import { SKINS } from "../config/skins.js";

/**
 * Sicherer Asset-Loader mit stilisierten Canvas-Fallbacks.
 * Fehlende oder defekte Bilder bringen die Spielschleife niemals zum Absturz.
 */
export class AssetManager {
    constructor() {
        this.images = new Map(); // src -> { img, loaded, failed }
        this.baseSources = {
            poop: "images/kaka.png",
        };
    }

    preloadAll() {
        const list = [this.baseSources.poop];
        for (const role of ["player", "teacher"]) {
            for (const skin of SKINS[role]) {
                if (skin.src) list.push(skin.src);
            }
        }
        return Promise.all(list.map(src => this.loadImage(src)));
    }

    loadImage(src) {
        if (this.images.has(src)) {
            return Promise.resolve(this.images.get(src));
        }

        const record = { img: new Image(), loaded: false, failed: false, src };
        this.images.set(src, record);

        return new Promise(resolve => {
            record.img.onload = () => {
                record.loaded = true;
                resolve(record);
            };
            record.img.onerror = () => {
                record.failed = true;
                resolve(record);
            };
            record.img.src = src;
        });
    }

    get(src) {
        const rec = this.images.get(src);
        if (!rec) return null;
        return rec.loaded && !rec.failed && rec.img.naturalWidth > 0 ? rec.img : null;
    }

    getPoop() {
        return this.get(this.baseSources.poop);
    }

    /**
     * Zeichnet einen Charakter-Sprite seitenverhältnisgetreu oder einen stilisierten Platzhalter.
     * Ursprung (x, y) ist der Fußpunkt (Bodenmitte).
     */
    drawCharacter(ctx, skin, x, y, targetHeight, flipX = false, squashX = 1, squashY = 1) {
        const img = skin && skin.src ? this.get(skin.src) : null;

        ctx.save();
        ctx.translate(x, y);
        ctx.scale((flipX ? -1 : 1) * squashX, squashY);

        if (img) {
            const cropTop = Math.floor(img.naturalHeight * (skin.cropTopRatio || 0));
            const srcH = Math.max(1, img.naturalHeight - cropTop);
            const srcW = img.naturalWidth;
            const aspect = srcW / srcH;
            const drawH = targetHeight;
            const drawW = drawH * aspect;
            ctx.drawImage(img, 0, cropTop, srcW, srcH, -drawW / 2, -drawH, drawW, drawH);
        } else {
            this.drawFallbackCharacter(ctx, skin, targetHeight);
        }

        ctx.restore();
    }

    drawFallbackCharacter(ctx, skin, h) {
        const accent = (skin && skin.accentColor) || "#38bdf8";
        const w = h * 0.62;

        // Körper (Among-Us-artiger Umriss)
        ctx.fillStyle = accent;
        ctx.strokeStyle = "#0b1220";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h * 0.9, w, h * 0.78, w * 0.42);
        ctx.fill();
        ctx.stroke();

        // Beine
        ctx.fillStyle = accent;
        ctx.fillRect(-w * 0.36, -h * 0.22, w * 0.28, h * 0.22);
        ctx.strokeRect(-w * 0.36, -h * 0.22, w * 0.28, h * 0.22);
        ctx.fillRect(w * 0.08, -h * 0.22, w * 0.28, h * 0.22);
        ctx.strokeRect(w * 0.08, -h * 0.22, w * 0.28, h * 0.22);

        // Visier / Kopfbadge
        ctx.fillStyle = "#bae6fd";
        ctx.beginPath();
        ctx.ellipse(w * 0.14, -h * 0.64, w * 0.3, h * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (skin && skin.badgeText) {
            ctx.fillStyle = "#0f172a";
            ctx.font = `bold ${Math.max(9, Math.round(h * 0.16))}px Arial`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(skin.badgeText, 0, -h * 0.36);
        }
    }

    /**
     * Zeichnet das Kaka-Projektil/Splat (mit Fallback falls PNG fehlt).
     */
    drawPoop(ctx, x, y, w, h, rotation = 0, alpha = 1) {
        const img = this.getPoop();
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rotation);
        ctx.globalAlpha = alpha;
        if (img) {
            ctx.drawImage(img, -w / 2, -h / 2, w, h);
        } else {
            // Stilisierter Fallback
            ctx.fillStyle = "#6e3f1d";
            ctx.strokeStyle = "#2b1608";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(0, h * 0.18, w * 0.44, h * 0.28, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(0, -h * 0.05, w * 0.32, h * 0.22, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(0, -h * 0.25, w * 0.18, h * 0.16, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#fff";
            ctx.beginPath();
            ctx.arc(-w * 0.12, 0, w * 0.1, 0, Math.PI * 2);
            ctx.arc(w * 0.12, 0, w * 0.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#111";
            ctx.beginPath();
            ctx.arc(-w * 0.12, 0, w * 0.045, 0, Math.PI * 2);
            ctx.arc(w * 0.12, 0, w * 0.045, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
}
