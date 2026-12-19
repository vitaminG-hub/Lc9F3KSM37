/**
 * Web Audio API Synthesizer + optionale Slots für eigene .mp3 / .ogg Dateien.
 * Funktioniert komplett offline ohne externe Audiodateien!
 *
 * So ersetzt du einen Sound durch eine eigene Datei:
 * Lege z. B. "audio/sfx/poop_splat.mp3" ab und trage den Pfad unten in OPTIONAL_AUDIO_FILES ein.
 */
export const OPTIONAL_AUDIO_FILES = {
    // poopSplat: "audio/sfx/poop_splat.mp3",
    // batBonk: "audio/sfx/bat_bonk.mp3",
    // radioLoop: "audio/sfx/radio_loop.mp3",
    // alarm: "audio/sfx/alarm.mp3",
    // ambient: "audio/sfx/yacht_ambient.mp3",
};

export class AudioManager {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.ambientGain = null;
        this.ambientOscs = [];
        this.muted = false;
        this.unlocked = false;
        this.externalBuffers = new Map();
        this.radioTimer = 0;
    }

    setMuted(muted) {
        this.muted = Boolean(muted);
        if (this.master && this.ctx) {
            this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
        }
    }

    unlock() {
        if (this.unlocked) {
            if (this.ctx && this.ctx.state === "suspended") {
                this.ctx.resume().catch(() => {});
            }
            return;
        }
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            this.ctx = new AudioCtx();
            this.master = this.ctx.createGain();
            this.master.gain.value = this.muted ? 0 : 0.42;
            this.master.connect(this.ctx.destination);
            this.unlocked = true;
            this.startAmbience();
            this.preloadOptionalFiles();
        } catch {
            // Audio optional
        }
    }

    async preloadOptionalFiles() {
        for (const [key, url] of Object.entries(OPTIONAL_AUDIO_FILES)) {
            if (!url) continue;
            try {
                const res = await fetch(url);
                if (!res.ok) continue;
                const buf = await res.arrayBuffer();
                const audioBuf = await this.ctx.decodeAudioData(buf);
                this.externalBuffers.set(key, audioBuf);
            } catch {
                // Fallback bleibt Synthesizer
            }
        }
    }

    tryPlayExternal(key, volume = 0.7) {
        if (this.muted || !this.ctx || !this.externalBuffers.has(key)) return false;
        const src = this.ctx.createBufferSource();
        src.buffer = this.externalBuffers.get(key);
        const g = this.ctx.createGain();
        g.gain.value = volume;
        src.connect(g);
        g.connect(this.master);
        src.start();
        return true;
    }

    startAmbience() {
        if (!this.ctx || this.ambientOscs.length > 0) return;
        this.ambientGain = this.ctx.createGain();
        this.ambientGain.gain.value = 0.06;

        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 180;

        this.ambientGain.connect(filter);
        filter.connect(this.master);

        // Tiefes Yacht-Brummen (Diesel + Meer-Spannung)
        const osc1 = this.ctx.createOscillator();
        osc1.type = "sawtooth";
        osc1.frequency.value = 44;

        const osc2 = this.ctx.createOscillator();
        osc2.type = "triangle";
        osc2.frequency.value = 65.5;

        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 0.14;
        lfoGain.gain.value = 0.025;
        lfo.connect(lfoGain);
        lfoGain.connect(this.ambientGain.gain);

        osc1.connect(this.ambientGain);
        osc2.connect(this.ambientGain);
        osc1.start();
        osc2.start();
        lfo.start();
        this.ambientOscs.push(osc1, osc2, lfo);
    }

    setPowerOutMood(isOut) {
        if (!this.ambientGain || !this.ctx) return;
        this.ambientGain.gain.setTargetAtTime(isOut ? 0.11 : 0.055, this.ctx.currentTime, 0.25);
    }

    // Hilfsfunktion für kurzen Ton
    tone(freqStart, freqEnd, duration, type = "sine", vol = 0.2, delay = 0) {
        if (this.muted || !this.ctx) return;
        const t = this.ctx.currentTime + delay;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, freqStart), t);
        if (freqEnd !== freqStart) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
        }
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + duration + 0.02);
    }

    noise(duration, vol = 0.15, filterFreq = 800, filterType = "bandpass", delay = 0) {
        if (this.muted || !this.ctx) return;
        const t = this.ctx.currentTime + delay;
        const size = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
        const buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < size; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.setValueAtTime(filterFreq, t);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        src.start(t);
    }

    playStep(isTeacher = false, quiet = false) {
        if (quiet) return;
        if (isTeacher) {
            this.tone(115, 65, 0.08, "triangle", 0.12);
            this.noise(0.05, 0.06, 360, "lowpass");
        } else {
            this.tone(190, 110, 0.05, "sine", 0.045);
            this.noise(0.035, 0.03, 620, "bandpass");
        }
    }

    playJump() {
        this.tone(180, 390, 0.14, "sine", 0.14);
    }

    playDash() {
        this.noise(0.16, 0.18, 950, "bandpass");
        this.tone(360, 140, 0.14, "triangle", 0.1);
    }

    playPoopThrow() {
        this.tone(320, 160, 0.12, "triangle", 0.12);
        this.noise(0.08, 0.06, 700, "highpass");
    }

    playPoopSplat() {
        if (this.tryPlayExternal("poopSplat")) return;
        this.noise(0.22, 0.24, 420, "lowpass");
        this.tone(190, 68, 0.2, "sawtooth", 0.14);
    }

    playBananaSlip() {
        this.tone(520, 1100, 0.14, "sine", 0.2);
        this.tone(1100, 220, 0.22, "sawtooth", 0.14, 0.12);
        this.tone(120, 55, 0.18, "triangle", 0.24, 0.3);
    }

    playBatBonk() {
        if (this.tryPlayExternal("batBonk")) return;
        this.tone(280, 95, 0.14, "square", 0.22);
        this.noise(0.12, 0.22, 1200, "bandpass");
        this.tone(620, 420, 0.18, "triangle", 0.16, 0.04);
    }

    playKeyPickup() {
        this.tone(980, 1280, 0.08, "sine", 0.16, 0);
        this.tone(1320, 1760, 0.14, "sine", 0.18, 0.07);
    }

    playPickup() {
        this.tone(520, 760, 0.09, "triangle", 0.14);
    }

    playDoor(opening = true) {
        this.tone(opening ? 150 : 210, opening ? 240 : 120, 0.18, "triangle", 0.16);
        this.noise(0.12, 0.08, 400, "lowpass");
    }

    playCrowbar() {
        this.noise(0.45, 0.26, 1600, "bandpass");
        this.tone(420, 180, 0.28, "sawtooth", 0.18);
        this.tone(92, 48, 0.25, "square", 0.22, 0.22);
    }

    playWireCut() {
        this.noise(0.18, 0.25, 2200, "highpass");
        this.tone(680, 90, 0.32, "sawtooth", 0.2);
        this.tone(180, 38, 0.55, "sine", 0.28, 0.08);
    }

    playPowerRestore() {
        this.tone(120, 460, 0.35, "triangle", 0.2);
        this.tone(460, 620, 0.25, "sine", 0.14, 0.2);
    }

    playToggleClick() {
        this.tone(820, 620, 0.05, "square", 0.09);
    }

    playCameraAlert() {
        this.tone(980, 980, 0.09, "square", 0.16, 0);
        this.tone(1240, 1240, 0.12, "square", 0.18, 0.12);
    }

    playAlarm() {
        if (this.tryPlayExternal("alarm")) return;
        this.tone(540, 820, 0.18, "sawtooth", 0.2, 0);
        this.tone(820, 500, 0.22, "sawtooth", 0.2, 0.18);
    }

    playCapture() {
        this.tone(180, 72, 0.45, "sawtooth", 0.28);
        this.noise(0.32, 0.22, 520, "lowpass");
    }

    playNightComplete() {
        const notes = [392, 494, 587, 784];
        notes.forEach((n, i) => this.tone(n, n * 1.01, 0.35, "triangle", 0.2, i * 0.14));
    }

    playVictory() {
        const notes = [523, 659, 784, 1046, 784, 1046];
        notes.forEach((n, i) => this.tone(n, n, i === 5 ? 0.65 : 0.22, "triangle", 0.22, i * 0.13));
    }

    playRadioPulse() {
        const melody = [330, 392, 440, 392, 523, 440];
        const note = melody[Math.floor(Math.random() * melody.length)];
        this.tone(note, note * 0.99, 0.16, "square", 0.08, 0);
        this.tone(note * 1.25, note * 1.25, 0.12, "triangle", 0.06, 0.18);
    }
}
