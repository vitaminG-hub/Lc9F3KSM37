import { rectsOverlap } from "../engine/math.js";

/**
 * Begehbarkeits-Gitter + A*-Pathfinding (mit Diagonal-Schutz gegen Ecken-Hängenbleiben).
 * Synchronisiert sich automatisch mit geöffneten/geschlossenen Sektions-Türen.
 */
export class Pathfinder {
    constructor(map) {
        this.map = map;
        this.tileSize = map.tileSize;
        this.cols = Math.ceil(map.width / this.tileSize);
        this.rows = Math.ceil(map.height / this.tileSize);
        this.grid = new Uint8Array(this.cols * this.rows); // 0 = frei, 1 = blockiert
        this.rebuild();
    }

    idx(cx, cy) {
        return cy * this.cols + cx;
    }

    inBounds(cx, cy) {
        return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows;
    }

    /**
     * Erzeugt das Navigations-Grid neu.
     * - Normale unverschlossene Türen gelten für Frau Stöcker als passierbar (sie öffnet sie!).
     * - Verschlossene Sektions-Türen blockieren, bis der Spieler sie entriegelt.
     */
    rebuild() {
        this.grid.fill(0);
        const pad = 4; // leichter Sicherheitsabstand zu Möbeln/Wänden
        const ts = this.tileSize;

        const blockers = [];
        for (const w of this.map.walls) blockers.push(w);
        blockers.push(this.map.pool);
        for (const p of this.map.props) {
            if (p.solid) blockers.push(p);
        }
        for (const d of this.map.doors) {
            if (d.locked && !d.open) blockers.push(d);
        }

        for (let cy = 0; cy < this.rows; cy++) {
            for (let cx = 0; cx < this.cols; cx++) {
                const cell = {
                    x: cx * ts + pad,
                    y: cy * ts + pad,
                    w: ts - pad * 2,
                    h: ts - pad * 2,
                };
                for (let i = 0; i < blockers.length; i++) {
                    if (rectsOverlap(cell, blockers[i])) {
                        this.grid[this.idx(cx, cy)] = 1;
                        break;
                    }
                }
            }
        }
    }

    worldToTile(x, y) {
        return {
            cx: Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.tileSize))),
            cy: Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.tileSize))),
        };
    }

    tileToWorld(cx, cy) {
        return {
            x: cx * this.tileSize + this.tileSize / 2,
            y: cy * this.tileSize + this.tileSize / 2,
        };
    }

    isWalkable(cx, cy) {
        if (!this.inBounds(cx, cy)) return false;
        return this.grid[this.idx(cx, cy)] === 0;
    }

    /**
     * Findet das nächstgelegene begehbare Tile (falls Ziel leicht in einer Wand liegt).
     */
    findNearestWalkable(cx, cy, maxRadius = 4) {
        if (this.isWalkable(cx, cy)) return { cx, cy };
        for (let r = 1; r <= maxRadius; r++) {
            for (let dy = -r; dy <= r; dy++) {
                for (let dx = -r; dx <= r; dx++) {
                    if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                    const nx = cx + dx;
                    const ny = cy + dy;
                    if (this.isWalkable(nx, ny)) return { cx: nx, cy: ny };
                }
            }
        }
        return null;
    }

    /**
     * Berechnet einen A*-Pfad in Weltkoordinaten.
     * Gibt ein Array von { x, y } Wegpunkten zurück (leer falls nicht erreichbar).
     */
    findPath(startX, startY, goalX, goalY, maxIterations = 2400) {
        let s = this.worldToTile(startX, startY);
        let g = this.worldToTile(goalX, goalY);

        s = this.findNearestWalkable(s.cx, s.cy);
        g = this.findNearestWalkable(g.cx, g.cy);
        if (!s || !g) return [];
        if (s.cx === g.cx && s.cy === g.cy) return [this.tileToWorld(g.cx, g.cy)];

        const total = this.cols * this.rows;
        const gScore = new Float32Array(total);
        gScore.fill(Infinity);
        const fScore = new Float32Array(total);
        fScore.fill(Infinity);
        const cameFrom = new Int32Array(total);
        cameFrom.fill(-1);
        const closed = new Uint8Array(total);
        const inOpen = new Uint8Array(total);

        const startIdx = this.idx(s.cx, s.cy);
        const goalIdx = this.idx(g.cx, g.cy);

        const open = [startIdx];
        inOpen[startIdx] = 1;
        gScore[startIdx] = 0;
        fScore[startIdx] = Math.hypot(g.cx - s.cx, g.cy - s.cy);

        // 8 Richtungen (Diagonal nur erlaubt, wenn beide Nachbarkarten frei sind!)
        const dirs = [
            [1, 0, 1],
            [-1, 0, 1],
            [0, 1, 1],
            [0, -1, 1],
            [1, 1, 1.414],
            [-1, 1, 1.414],
            [1, -1, 1.414],
            [-1, -1, 1.414],
        ];

        let iter = 0;
        while (open.length > 0 && iter++ < maxIterations) {
            // Günstigstes Element in open-Liste wählen
            let bestPos = 0;
            let current = open[0];
            let bestF = fScore[current];
            for (let i = 1; i < open.length; i++) {
                const candidate = open[i];
                if (fScore[candidate] < bestF) {
                    bestF = fScore[candidate];
                    current = candidate;
                    bestPos = i;
                }
            }

            if (current === goalIdx) {
                const path = [];
                let curr = current;
                while (curr !== -1 && curr !== startIdx) {
                    const cx = curr % this.cols;
                    const cy = Math.floor(curr / this.cols);
                    path.push(this.tileToWorld(cx, cy));
                    curr = cameFrom[curr];
                }
                path.reverse();
                return path;
            }

            open.splice(bestPos, 1);
            inOpen[current] = 0;
            closed[current] = 1;

            const cx = current % this.cols;
            const cy = Math.floor(current / this.cols);

            for (let d = 0; d < dirs.length; d++) {
                const [dx, dy, cost] = dirs[d];
                const nx = cx + dx;
                const ny = cy + dy;
                if (!this.isWalkable(nx, ny)) continue;

                // Corner-Cutting verhindern: Diagonal nur wenn beide Achsen frei
                if (dx !== 0 && dy !== 0) {
                    if (!this.isWalkable(cx + dx, cy) || !this.isWalkable(cx, cy + dy)) {
                        continue;
                    }
                }

                const nIdx = this.idx(nx, ny);
                if (closed[nIdx]) continue;

                const tentative = gScore[current] + cost;
                if (tentative < gScore[nIdx]) {
                    cameFrom[nIdx] = current;
                    gScore[nIdx] = tentative;
                    fScore[nIdx] = tentative + Math.hypot(g.cx - nx, g.cy - ny);
                    if (!inOpen[nIdx]) {
                        open.push(nIdx);
                        inOpen[nIdx] = 1;
                    }
                }
            }
        }

        return [];
    }
}
