/**
 * Prozeduraler Off-Frame Textur- & Decal-Cache.
 * Alle Muster werden einmalig beim Start deterministisch erzeugt (keine Allokations-Spitzen pro Frame!).
 */

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
}

export class TextureCache {
    constructor() {
        this.canvases = new Map();
        this.patterns = new Map();
        this.grainCanvas = null;
        this.initialized = false;
    }

    init(targetCtx) {
        if (this.initialized) return;
        this.initialized = true;

        this.canvases.set("hall", this.buildWoodPlanks("#2b313c", "#1e232c", "#3a4250", 101, 128, 128, 4, true));
        this.canvases.set("carpet", this.buildCarpet("#4c2431", "#3a1924", "#663142", 202, true));
        this.canvases.set("galley", this.buildCheckerTile("#ced6e0", "#95a3b5", "#768496", 303, 96));
        this.canvases.set("tile", this.buildMosaicTile("#607285", "#4a5a6c", "#8ea3b8", 404, 96));
        this.canvases.set("wood", this.buildWoodPlanks("#5e4028", "#3e2817", "#795436", 505, 128, 128, 4, false));
        this.canvases.set("metal", this.buildMetalGrate("#334155", "#243040", "#4d6078", 606, 96));
        this.canvases.set("vip", this.buildCarpet("#1b2848", "#131e38", "#b48a3e", 707, true));
        this.canvases.set("deck", this.buildTeakDeck("#7b5636", "#5f4025", "#2a1b10", 808, 128));
        this.canvases.set("outdoor", this.buildTeakDeck("#8a6643", "#6b4d31", "#241910", 909, 128, true));

        this.canvases.set("wallTop", this.buildBulkhead("#4e6173", "#3e4f5f", 1101, false));
        this.canvases.set("wallFront", this.buildBulkhead("#2e3c49", "#1d2730", 1202, true));
        this.canvases.set("wallHull", this.buildHullPlate("#314456", "#202e3b", 1303));
        this.canvases.set("woodCrate", this.buildWoodPlanks("#8a4f1b", "#5c320d", "#ab6a2c", 1404, 64, 64, 3, false));
        this.canvases.set("ocean", this.buildOceanTexture(1505));
        this.grainCanvas = this.buildGrainCanvas(1606, 128);

        if (targetCtx) {
            for (const [k, c] of this.canvases.entries()) {
                this.patterns.set(k, targetCtx.createPattern(c, "repeat"));
            }
            this.patterns.set("grain", targetCtx.createPattern(this.grainCanvas, "repeat"));
        }
    }

    getPattern(ctx, key) {
        if (!this.initialized) this.init(ctx);
        if (!this.patterns.has(key) && this.canvases.has(key)) {
            this.patterns.set(key, ctx.createPattern(this.canvases.get(key), "repeat"));
        }
        return this.patterns.get(key) || null;
    }

    getGrainPattern(ctx) {
        if (!this.initialized) this.init(ctx);
        if (!this.patterns.has("grain") && this.grainCanvas) {
            this.patterns.set("grain", ctx.createPattern(this.grainCanvas, "repeat"));
        }
        return this.patterns.get("grain") || null;
    }

    addNoiseSpecks(ctx, w, h, rand, count, darkAlpha, lightAlpha) {
        for (let i = 0; i < count; i++) {
            const x = Math.floor(rand() * w);
            const y = Math.floor(rand() * h);
            const sz = rand() < 0.85 ? 1 : 2;
            ctx.fillStyle = rand() < 0.55
                ? `rgba(0,0,0,${rand() * darkAlpha})`
                : `rgba(255,255,255,${rand() * lightAlpha})`;
            ctx.fillRect(x, y, sz, sz);
        }
    }

    buildWoodPlanks(base, seam, highlight, seed, w, h, rows, subtleScuffs) {
        const c = makeCanvas(w, h);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);
        const rh = h / rows;

        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);

        for (let r = 0; r < rows; r++) {
            const y = r * rh;
            // Leichte Brett-Helligkeitsvariation
            ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${rand() * 0.045})` : `rgba(0,0,0,${rand() * 0.06})`;
            ctx.fillRect(0, y, w, rh);

            // Organische Maserung
            for (let g = 0; g < 10; g++) {
                const gy = y + 2 + rand() * (rh - 4);
                ctx.strokeStyle = rand() > 0.4 ? `rgba(0,0,0,${0.08 + rand() * 0.09})` : `rgba(255,240,210,${0.03 + rand() * 0.04})`;
                ctx.lineWidth = 0.8 + rand() * 0.9;
                ctx.beginPath();
                ctx.moveTo(0, gy);
                const wave = (rand() - 0.5) * 3.5;
                ctx.bezierCurveTo(w * 0.33, gy + wave, w * 0.66, gy - wave, w, gy);
                ctx.stroke();
            }

            // Stoßfuge versetzt
            const jointX = Math.floor(((r % 2) * 0.45 + 0.15 + rand() * 0.25) * w);
            ctx.fillStyle = seam;
            ctx.fillRect(jointX, y, 2, rh);
            // Dezente Nagelpunkte
            ctx.fillStyle = "rgba(15,23,42,0.45)";
            ctx.fillRect((jointX + 5) % w, y + 5, 2, 2);
            ctx.fillRect((jointX + 5) % w, y + rh - 7, 2, 2);

            // Fugen & Fase
            ctx.fillStyle = seam;
            ctx.fillRect(0, y, w, 2);
            ctx.fillStyle = highlight;
            ctx.globalAlpha = 0.14;
            ctx.fillRect(0, y + 2, w, 1);
            ctx.globalAlpha = 1;
        }

        if (subtleScuffs) {
            for (let i = 0; i < 6; i++) {
                ctx.strokeStyle = `rgba(255,255,255,${0.02 + rand() * 0.03})`;
                ctx.lineWidth = 1;
                const sx = rand() * w;
                const sy = rand() * h;
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.lineTo(sx + (rand() - 0.5) * 26, sy + (rand() - 0.5) * 8);
                ctx.stroke();
            }
        }

        this.addNoiseSpecks(ctx, w, h, rand, 320, 0.08, 0.05);
        return c;
    }

    buildTeakDeck(base, dark, caulk, seed, size, wetSheen = false) {
        const c = makeCanvas(size, size);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);
        const plankH = 16;

        ctx.fillStyle = base;
        ctx.fillRect(0, 0, size, size);

        for (let y = 0; y < size; y += plankH) {
            ctx.fillStyle = rand() > 0.5 ? `rgba(255,230,190,${rand() * 0.05})` : `rgba(0,0,0,${rand() * 0.07})`;
            ctx.fillRect(0, y, size, plankH);

            // Feine Teak-Maserung
            for (let i = 0; i < 4; i++) {
                ctx.fillStyle = `rgba(40,22,10,${0.08 + rand() * 0.08})`;
                ctx.fillRect(0, y + 2 + rand() * (plankH - 4), size, 1);
            }

            // Schwarze Kalfater-Fuge
            ctx.fillStyle = caulk;
            ctx.fillRect(0, y, size, 2);
            const jx = Math.floor(((y / plankH) % 3) * (size / 3) + 12) % size;
            ctx.fillRect(jx, y, 2, plankH);

            // Holzpflock-Punkte
            ctx.fillStyle = dark;
            ctx.fillRect((jx + 5) % size, y + 4, 2, 2);
            ctx.fillRect((jx + 5) % size, y + plankH - 6, 2, 2);
        }

        if (wetSheen) {
            const g = ctx.createLinearGradient(0, 0, size, size);
            g.addColorStop(0, "rgba(186,230,253,0.06)");
            g.addColorStop(0.5, "rgba(186,230,253,0)");
            g.addColorStop(1, "rgba(125,211,252,0.05)");
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, size, size);
        }

        this.addNoiseSpecks(ctx, size, size, rand, 360, 0.09, 0.05);
        return c;
    }

    buildCarpet(base, dark, accent, seed, damask = true) {
        const size = 96;
        const c = makeCanvas(size, size);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);

        ctx.fillStyle = base;
        ctx.fillRect(0, 0, size, size);

        // Gewebe-Struktur
        for (let y = 0; y < size; y += 3) {
            ctx.fillStyle = y % 6 === 0 ? "rgba(255,255,255,0.028)" : "rgba(0,0,0,0.06)";
            ctx.fillRect(0, y, size, 1);
        }
        for (let x = 0; x < size; x += 4) {
            ctx.fillStyle = "rgba(0,0,0,0.04)";
            ctx.fillRect(x, 0, 1, size);
        }

        if (damask) {
            ctx.strokeStyle = accent;
            ctx.globalAlpha = 0.2;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(size / 2, 6);
            ctx.lineTo(size - 6, size / 2);
            ctx.lineTo(size / 2, size - 6);
            ctx.lineTo(6, size / 2);
            ctx.closePath();
            ctx.stroke();

            ctx.fillStyle = accent;
            ctx.globalAlpha = 0.16;
            ctx.beginPath();
            ctx.arc(size / 2, size / 2, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }

        // Dezente Abnutzung
        ctx.fillStyle = dark;
        ctx.globalAlpha = 0.12;
        ctx.fillRect(0, 0, 2, size);
        ctx.fillRect(0, 0, size, 2);
        ctx.globalAlpha = 1;

        this.addNoiseSpecks(ctx, size, size, rand, 450, 0.1, 0.05);
        return c;
    }

    buildCheckerTile(light, dark, grout, seed, size) {
        const c = makeCanvas(size, size);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);
        const half = size / 2;

        for (let ty = 0; ty < 2; ty++) {
            for (let tx = 0; tx < 2; tx++) {
                const x = tx * half;
                const y = ty * half;
                ctx.fillStyle = (tx + ty) % 2 === 0 ? light : dark;
                ctx.fillRect(x, y, half, half);

                // Glanz-Diagonalverlauf
                const grad = ctx.createLinearGradient(x, y, x + half, y + half);
                grad.addColorStop(0, "rgba(255,255,255,0.12)");
                grad.addColorStop(1, "rgba(0,0,0,0.08)");
                ctx.fillStyle = grad;
                ctx.fillRect(x, y, half, half);

                // Fuge
                ctx.strokeStyle = grout;
                ctx.lineWidth = 2;
                ctx.strokeRect(x + 1, y + 1, half - 2, half - 2);
            }
        }

        // Mikrokratzer
        for (let i = 0; i < 8; i++) {
            ctx.strokeStyle = `rgba(255,255,255,${0.06 + rand() * 0.08})`;
            ctx.lineWidth = 0.8;
            const sx = rand() * size;
            const sy = rand() * size;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + (rand() - 0.5) * 18, sy + (rand() - 0.5) * 18);
            ctx.stroke();
        }

        this.addNoiseSpecks(ctx, size, size, rand, 280, 0.07, 0.06);
        return c;
    }

    buildMosaicTile(a, b, spec, seed, size) {
        const c = makeCanvas(size, size);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);
        const step = 24;

        for (let y = 0; y < size; y += step) {
            for (let x = 0; x < size; x += step) {
                ctx.fillStyle = ((x / step + y / step) & 1) === 0 ? a : b;
                ctx.fillRect(x, y, step, step);
                ctx.fillStyle = `rgba(255,255,255,${rand() * 0.08})`;
                ctx.fillRect(x + 2, y + 2, step - 4, 3);
                ctx.strokeStyle = "rgba(15,23,42,0.38)";
                ctx.lineWidth = 1.5;
                ctx.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
            }
        }

        // Leichte Wasser-/Glanzflecken
        ctx.fillStyle = spec;
        ctx.globalAlpha = 0.07;
        ctx.beginPath();
        ctx.ellipse(size * 0.35, size * 0.65, 18, 12, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        this.addNoiseSpecks(ctx, size, size, rand, 240, 0.06, 0.06);
        return c;
    }

    buildMetalGrate(base, dark, light, seed, size) {
        const c = makeCanvas(size, size);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);

        ctx.fillStyle = base;
        ctx.fillRect(0, 0, size, size);

        // Gebürstete Metallstreifen
        for (let i = 0; i < 42; i++) {
            const y = rand() * size;
            ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${rand() * 0.04})` : `rgba(0,0,0,${rand() * 0.06})`;
            ctx.fillRect(0, y, size, 1);
        }

        // Riffelblech-Muster (Diamond Plate)
        ctx.strokeStyle = light;
        ctx.lineWidth = 2;
        for (let y = 12; y < size; y += 24) {
            for (let x = 12; x < size; x += 24) {
                const diag = ((x + y) / 24) % 2 === 0;
                ctx.globalAlpha = 0.22;
                ctx.beginPath();
                if (diag) {
                    ctx.moveTo(x - 4, y - 4);
                    ctx.lineTo(x + 4, y + 4);
                } else {
                    ctx.moveTo(x + 4, y - 4);
                    ctx.lineTo(x - 4, y + 4);
                }
                ctx.stroke();
            }
        }
        ctx.globalAlpha = 1;

        // Platten-Kanten + Nieten
        ctx.strokeStyle = dark;
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, size - 2, size - 2);
        const rivets = [
            [6, 6], [size - 6, 6], [6, size - 6], [size - 6, size - 6],
        ];
        for (const [rx, ry] of rivets) {
            ctx.fillStyle = dark;
            ctx.beginPath();
            ctx.arc(rx + 1, ry + 1, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = light;
            ctx.beginPath();
            ctx.arc(rx, ry, 2, 0, Math.PI * 2);
            ctx.fill();
        }

        // Leichte Rost-/Öl-Patina
        ctx.fillStyle = "rgba(120, 53, 15, 0.09)";
        ctx.beginPath();
        ctx.ellipse(size * 0.72, size * 0.28, 16, 10, 0.4, 0, Math.PI * 2);
        ctx.fill();

        this.addNoiseSpecks(ctx, size, size, rand, 280, 0.09, 0.05);
        return c;
    }

    buildBulkhead(base, dark, seed, verticalStreaks) {
        const size = 96;
        const c = makeCanvas(size, size);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);

        ctx.fillStyle = base;
        ctx.fillRect(0, 0, size, size);

        if (verticalStreaks) {
            for (let x = 0; x < size; x += 24) {
                ctx.fillStyle = "rgba(0,0,0,0.18)";
                ctx.fillRect(x, 0, 2, size);
                ctx.fillStyle = "rgba(255,255,255,0.06)";
                ctx.fillRect(x + 2, 0, 1, size);
            }
            // Feine vertikale Gebrauchsspuren
            for (let i = 0; i < 16; i++) {
                const x = rand() * size;
                const h = 18 + rand() * 55;
                ctx.fillStyle = `rgba(10,14,20,${0.05 + rand() * 0.09})`;
                ctx.fillRect(x, size - h, 2 + rand() * 3, h);
            }
        } else {
            ctx.strokeStyle = dark;
            ctx.globalAlpha = 0.22;
            ctx.strokeRect(1, 1, size - 2, size - 2);
            ctx.globalAlpha = 1;
        }

        this.addNoiseSpecks(ctx, size, size, rand, 260, 0.08, 0.05);
        return c;
    }

    buildHullPlate(base, dark, seed) {
        const size = 128;
        const c = makeCanvas(size, size);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);

        ctx.fillStyle = base;
        ctx.fillRect(0, 0, size, size);

        ctx.strokeStyle = dark;
        ctx.lineWidth = 2;
        ctx.strokeRect(0, 0, size, size / 2);
        ctx.strokeRect(0, size / 2, size / 2, size / 2);
        ctx.strokeRect(size / 2, size / 2, size / 2, size / 2);

        for (let y = 6; y < size; y += 64) {
            for (let x = 8; x < size; x += 24) {
                ctx.fillStyle = "rgba(255,255,255,0.16)";
                ctx.fillRect(x, y, 2, 2);
                ctx.fillStyle = "rgba(0,0,0,0.35)";
                ctx.fillRect(x + 1, y + 1, 2, 2);
            }
        }

        this.addNoiseSpecks(ctx, size, size, rand, 300, 0.09, 0.05);
        return c;
    }

    buildOceanTexture(seed) {
        const size = 256;
        const c = makeCanvas(size, size);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);

        ctx.fillStyle = "#04121e";
        ctx.fillRect(0, 0, size, size);

        for (let i = 0; i < 40; i++) {
            const x = rand() * size;
            const y = rand() * size;
            const rx = 24 + rand() * 55;
            const ry = 8 + rand() * 16;
            const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
            g.addColorStop(0, "rgba(14, 116, 144, 0.16)");
            g.addColorStop(1, "rgba(4, 18, 30, 0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        return c;
    }

    buildGrainCanvas(seed, size) {
        const c = makeCanvas(size, size);
        const ctx = c.getContext("2d");
        const rand = mulberry32(seed);
        const img = ctx.createImageData(size, size);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
            const v = Math.floor(rand() * 255);
            d[i] = v;
            d[i + 1] = v;
            d[i + 2] = v;
            d[i + 3] = Math.floor(rand() * 24);
        }
        ctx.putImageData(img, 0, 0);
        return c;
    }
}

/**
 * Gepooltes Decal-System für Abriebspuren, Wasserflecken, Brandmale & Trümmer (mit Lebensdauer & Limit).
 */
export class DecalPool {
    constructor(maxSize = 96) {
        this.maxSize = maxSize;
        this.items = [];
    }

    setMax(n) {
        this.maxSize = n;
        while (this.items.length > this.maxSize) {
            this.items.shift();
        }
    }

    clear() {
        this.items.length = 0;
    }

    push(decal) {
        if (this.maxSize <= 0) return;
        if (this.items.length >= this.maxSize) {
            this.items.shift();
        }
        this.items.push({
            type: decal.type || "scuff", // 'scuff' | 'scorch' | 'splatter' | 'crack' | 'water'
            x: decal.x,
            y: decal.y,
            rot: decal.rot || 0,
            radius: decal.radius || 14,
            color: decal.color || "rgba(15,23,42,0.28)",
            life: decal.life || 18,
            maxLife: decal.life || 18,
        });
    }

    update(dt) {
        for (let i = this.items.length - 1; i >= 0; i--) {
            this.items[i].life -= dt;
            if (this.items[i].life <= 0) {
                this.items.splice(i, 1);
            }
        }
    }

    draw(ctx) {
        for (let i = 0; i < this.items.length; i++) {
            const d = this.items[i];
            const alpha = Math.min(1, d.life / Math.min(4, d.maxLife));
            ctx.save();
            ctx.translate(d.x, d.y);
            ctx.rotate(d.rot);
            ctx.globalAlpha = alpha;

            if (d.type === "scorch") {
                const g = ctx.createRadialGradient(0, 0, 2, 0, 0, d.radius);
                g.addColorStop(0, "rgba(8,8,10,0.68)");
                g.addColorStop(0.55, "rgba(28,16,8,0.34)");
                g.addColorStop(1, "rgba(0,0,0,0)");
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
                ctx.fill();
            } else if (d.type === "scuff") {
                ctx.fillStyle = d.color;
                ctx.beginPath();
                ctx.ellipse(0, 0, d.radius, d.radius * 0.36, 0, 0, Math.PI * 2);
                ctx.fill();
            } else if (d.type === "water") {
                ctx.fillStyle = "rgba(125,211,252,0.14)";
                ctx.strokeStyle = "rgba(186,230,253,0.18)";
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.ellipse(0, 0, d.radius, d.radius * 0.62, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            } else if (d.type === "crack") {
                ctx.strokeStyle = "rgba(15,23,42,0.5)";
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(-d.radius * 0.6, -d.radius * 0.2);
                ctx.lineTo(0, 0);
                ctx.lineTo(d.radius * 0.7, d.radius * 0.15);
                ctx.moveTo(0, 0);
                ctx.lineTo(d.radius * 0.2, -d.radius * 0.6);
                ctx.stroke();
            } else {
                ctx.fillStyle = d.color;
                ctx.beginPath();
                ctx.ellipse(0, 0, d.radius * 0.9, d.radius * 0.52, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
    }
}
