/**
 * Mathematik-, Kollisions- und Raycasting-Hilfsfunktionen.
 */
export function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
}

export function lerp(a, b, t) {
    return a + (b - a) * clamp(t, 0, 1);
}

export function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
}

export function normalizeAngle(a) {
    while (a < -Math.PI) a += Math.PI * 2;
    while (a > Math.PI) a -= Math.PI * 2;
    return a;
}

export function angleDiff(target, current) {
    return normalizeAngle(target - current);
}

export function rectsOverlap(a, b) {
    return (
        a.x < b.x + b.w &&
        a.x + a.w > b.x &&
        a.y < b.y + b.h &&
        a.y + a.h > b.y
    );
}

/**
 * Exakte Liang-Barsky / Slab Segment-vs-AABB Schnittprüfung.
 * Gibt Distanz-Faktor t in [0..1] zurück oder null falls kein Treffer.
 */
export function segmentIntersectRect(x1, y1, x2, y2, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    let tmin = 0;
    let tmax = 1;

    if (Math.abs(dx) < 1e-8) {
        if (x1 < r.x || x1 > r.x + r.w) return null;
    } else {
        const ood = 1 / dx;
        let t1 = (r.x - x1) * ood;
        let t2 = (r.x + r.w - x1) * ood;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
    }

    if (Math.abs(dy) < 1e-8) {
        if (y1 < r.y || y1 > r.y + r.h) return null;
    } else {
        const ood = 1 / dy;
        let t1 = (r.y - y1) * ood;
        let t2 = (r.y + r.h - y1) * ood;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
    }

    return tmin;
}

/**
 * Raycast gegen eine Liste von blockierenden Rechtecken (Wände + geschlossene Türen).
 * Gibt { x, y, dist, hit } zurück.
 */
export function castRay(ox, oy, angle, maxLen, blockers) {
    const ex = ox + Math.cos(angle) * maxLen;
    const ey = oy + Math.sin(angle) * maxLen;
    let bestT = 1.0;
    let hit = false;

    for (let i = 0; i < blockers.length; i++) {
        const b = blockers[i];
        const t = segmentIntersectRect(ox, oy, ex, ey, b);
        if (t !== null && t < bestT) {
            bestT = t;
            hit = true;
        }
    }

    return {
        x: ox + Math.cos(angle) * (maxLen * bestT),
        y: oy + Math.sin(angle) * (maxLen * bestT),
        dist: maxLen * bestT,
        hit,
    };
}

/**
 * Prüft freie Sichtlinie (Line of Sight) zwischen zwei Punkten.
 */
export function hasLineOfSight(x1, y1, x2, y2, blockers) {
    for (let i = 0; i < blockers.length; i++) {
        const t = segmentIntersectRect(x1, y1, x2, y2, blockers[i]);
        if (t !== null && t > 0.001 && t < 0.999) {
            return false;
        }
    }
    return true;
}

export function pointInRect(px, py, r) {
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
}
