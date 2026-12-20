/**
 * Eingabe-Manager mit UI-Klickschutz.
 * Klicks auf Buttons, Menüs, Inventar oder Debug-Panel lösen KEINEN Wurf / LKS-Einsatz aus!
 */
export class InputManager {
    constructor(canvas) {
        this.canvas = canvas;
        this.keys = new Set();
        this.justPressed = new Set();
        this.mouseX = 0;
        this.mouseY = 0;
        this.mouseDown = false;
        this.leftClickQueued = false;
        this.wheelDelta = 0;

        this.onKeyDown = this.handleKeyDown.bind(this);
        this.onKeyUp = this.handleKeyUp.bind(this);
        this.onMouseMove = this.handleMouseMove.bind(this);
        this.onMouseDown = this.handleMouseDown.bind(this);
        this.onMouseUp = this.handleMouseUp.bind(this);
        this.onWheel = this.handleWheel.bind(this);
        this.onBlur = () => {
            this.keys.clear();
            this.mouseDown = false;
        };

        window.addEventListener("keydown", this.onKeyDown);
        window.addEventListener("keyup", this.onKeyUp);
        window.addEventListener("mousemove", this.onMouseMove);
        window.addEventListener("mousedown", this.onMouseDown);
        window.addEventListener("mouseup", this.onMouseUp);
        window.addEventListener("wheel", this.onWheel, { passive: true });
        window.addEventListener("blur", this.onBlur);
    }

    isBlockedByUI(target) {
        if (!target || typeof target.closest !== "function") return false;
        return Boolean(
            target.closest(
                "button, a, input, select, textarea, label, .ui-block, .modal, .overlay, .hotbar, .debug-panel, .hud-card, .skin-card"
            )
        );
    }

    handleKeyDown(e) {
        const code = e.code;
        if (
            ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code) &&
            !this.isBlockedByUI(document.activeElement)
        ) {
            e.preventDefault();
        }
        if (!this.keys.has(code)) {
            this.justPressed.add(code);
        }
        this.keys.add(code);
        
        const key = (e.key || "").toLowerCase();
        const hasCtrl = e.ctrlKey || e.metaKey; // metaKey — на случай Cmd на macOS
        const hasShift = e.shiftKey;

        const isBlockedCombo =
            (hasCtrl && ["KeyF", "KeyV", "KeyG", "KeyS", "KeyP"].includes(code)) ||
            (hasShift && ["KeyF", "KeyV"].includes(code)) ||
            (hasCtrl && hasShift && ["KeyF", "KeyI", "KeyJ"].includes(code));

        if (
            (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code) || isBlockedCombo) &&
            !this.isBlockedByUI(document.activeElement)
        ) {
            e.preventDefault();
        }

        // Если не хочешь, чтобы при Ctrl+V/Ctrl+F игра ещё и регистрировала нажатие самой клавиши:
        if (hasCtrl && ["KeyF", "KeyV"].includes(code)) {
            return;
        }

        if (!this.keys.has(code)) {
            this.justPressed.add(code);
        }
        this.keys.add(code);
    }

    handleKeyUp(e) {
        this.keys.delete(e.code);
    }

    handleMouseMove(e) {
        const rect = this.canvas.getBoundingClientRect();
        this.mouseX = e.clientX - rect.left;
        this.mouseY = e.clientY - rect.top;
    }

    handleMouseDown(e) {
        if (e.button !== 0) return;
        // Strikter Schutz gegen versehentliche Würfe beim Klick auf UI-Elemente
        if (this.isBlockedByUI(e.target)) return;
        if (e.target !== this.canvas) return;
        this.mouseDown = true;
        this.leftClickQueued = true;
    }

    handleMouseUp(e) {
        if (e.button === 0) this.mouseDown = false;
    }

    handleWheel(e) {
        if (this.isBlockedByUI(e.target)) return;
        if (Math.abs(e.deltaY) > 0) {
            this.wheelDelta += e.deltaY > 0 ? 1 : -1;
        }
    }

    isDown(...codes) {
        for (const c of codes) {
            if (this.keys.has(c)) return true;
        }
        return false;
    }

    wasPressed(...codes) {
        for (const c of codes) {
            if (this.justPressed.has(c)) return true;
        }
        return false;
    }

    consumeLeftClick() {
        const q = this.leftClickQueued;
        this.leftClickQueued = false;
        return q;
    }

    consumeWheel() {
        const d = this.wheelDelta;
        this.wheelDelta = 0;
        return d;
    }

    endFrame() {
        this.justPressed.clear();
        this.leftClickQueued = false;
        this.wheelDelta = 0;
    }

    destroy() {
        window.removeEventListener("keydown", this.onKeyDown);
        window.removeEventListener("keyup", this.onKeyUp);
        window.removeEventListener("mousemove", this.onMouseMove);
        window.removeEventListener("mousedown", this.onMouseDown);
        window.removeEventListener("mouseup", this.onMouseUp);
        window.removeEventListener("wheel", this.onWheel);
        window.removeEventListener("blur", this.onBlur);
    }
}
