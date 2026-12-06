/**
 * Minuteur de repos global.
 * Basé sur un timestamp de fin : il reste juste si l'onglet est en arrière-plan
 * ou si l'application est rechargée. L'état est conservé dans localStorage.
 */

import { formatTimer } from './format.js';

const STORAGE_KEY = 'workout.restTimer.v1';
const TICK_MS = 250;

class RestTimer {
  constructor() {
    this.listeners = new Set();
    this.interval = null;
    this.audioContext = null;
    this.preferences = { sound: true, vibration: true };
    this.state = {
      durationSec: 120,
      remainingSec: 120,
      running: false,
      endsAt: null,
      finished: false,
      exerciseId: null,
      exerciseName: '',
    };
    this.lastEmittedSecond = null;
    this.restore();
  }

  restore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      const durationSec = Math.max(1, Number(saved.durationSec) || 120);
      const running = Boolean(saved.running && saved.endsAt);
      const remainingSec = Number.isFinite(Number(saved.remainingSec))
        ? Math.max(0, Number(saved.remainingSec))
        : durationSec;
      this.state = {
        durationSec,
        remainingSec,
        running,
        endsAt: running ? Number(saved.endsAt) : null,
        finished: Boolean(saved.finished),
        exerciseId: saved.exerciseId || null,
        exerciseName: saved.exerciseName || '',
      };
      if (this.state.running) {
        if (this.state.endsAt <= Date.now()) {
          this.state.running = false;
          this.state.remainingSec = 0;
          this.state.finished = true;
        } else {
          this.ensureInterval();
        }
      }
    } catch {
      /* état local corrompu : on repart simplement à zéro */
    }
  }

  persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...this.state,
          savedAt: Date.now(),
        }),
      );
    } catch {
      /* stockage indisponible, le minuteur continue en mémoire */
    }
  }

  configure(preferences = {}) {
    this.preferences = {
      sound: preferences.sound !== false,
      vibration: preferences.vibration !== false,
    };
  }

  remaining() {
    if (!this.state.running || !this.state.endsAt) {
      return Math.max(0, this.state.remainingSec);
    }
    return Math.max(0, Math.ceil((this.state.endsAt - Date.now()) / 1000));
  }

  progress() {
    if (!this.state.durationSec) return 0;
    if (this.state.finished) return 1;
    const remaining = this.remaining();
    return Math.min(1, Math.max(0, 1 - remaining / this.state.durationSec));
  }

  snapshot() {
    const remaining = this.remaining();
    return {
      ...this.state,
      remainingSec: remaining,
      formatted: formatTimer(remaining),
      progress: this.progress(),
      isIdle: !this.state.running && !this.state.finished && remaining === this.state.durationSec,
      hasExercise: Boolean(this.state.exerciseId),
    };
  }

  emit() {
    const snapshot = this.snapshot();
    this.listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch (error) {
        console.error('rest timer listener', error);
      }
    });
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  ensureInterval() {
    if (this.interval) return;
    this.interval = window.setInterval(() => this.tick(), TICK_MS);
  }

  stopIntervalIfIdle() {
    if (!this.state.running && this.interval) {
      window.clearInterval(this.interval);
      this.interval = null;
    }
  }

  tick() {
    if (!this.state.running) {
      this.stopIntervalIfIdle();
      return;
    }
    const remaining = this.remaining();
    if (remaining <= 0) {
      this.state.running = false;
      this.state.remainingSec = 0;
      this.state.finished = true;
      this.state.endsAt = null;
      this.stopIntervalIfIdle();
      this.persist();
      this.emit();
      this.signalComplete();
      return;
    }
    if (remaining !== this.lastEmittedSecond) {
      this.lastEmittedSecond = remaining;
      this.emit();
    }
  }

  start({ durationSec, exerciseId = null, exerciseName = '' } = {}) {
    const duration =
      Number.isFinite(Number(durationSec)) && Number(durationSec) > 0
        ? Math.round(Number(durationSec))
        : this.state.durationSec || 120;
    this.unlockAudio();
    this.state = {
      durationSec: duration,
      remainingSec: duration,
      running: true,
      endsAt: Date.now() + duration * 1000,
      finished: false,
      exerciseId: exerciseId ?? this.state.exerciseId,
      exerciseName: exerciseName || this.state.exerciseName,
    };
    this.lastEmittedSecond = null;
    this.ensureInterval();
    this.persist();
    this.emit();
    return this.snapshot();
  }

  pause() {
    if (!this.state.running) return this.snapshot();
    this.state.remainingSec = this.remaining();
    this.state.running = false;
    this.state.endsAt = null;
    this.stopIntervalIfIdle();
    this.persist();
    this.emit();
    return this.snapshot();
  }

  resume() {
    if (this.state.running) return this.snapshot();
    const duration = this.state.finished
      ? this.state.durationSec
      : this.state.remainingSec || this.state.durationSec;
    return this.start({
      durationSec: duration,
      exerciseId: this.state.exerciseId,
      exerciseName: this.state.exerciseName,
    });
  }

  reset(durationSec = this.state.durationSec) {
    this.state.durationSec = Math.max(1, Math.round(Number(durationSec) || 1));
    this.state.remainingSec = this.state.durationSec;
    this.state.running = false;
    this.state.endsAt = null;
    this.state.finished = false;
    this.stopIntervalIfIdle();
    this.persist();
    this.emit();
    return this.snapshot();
  }

  /** Change la durée et redémarre le décompte complet. */
  applyDuration(durationSec, { exerciseId = null, exerciseName = '', autoStart = false } = {}) {
    const duration = Math.max(1, Math.round(Number(durationSec) || 1));
    this.state.durationSec = duration;
    this.state.remainingSec = duration;
    this.state.endsAt = null;
    this.state.running = false;
    this.state.finished = false;
    if (exerciseId) this.state.exerciseId = exerciseId;
    if (exerciseName) this.state.exerciseName = exerciseName;
    if (autoStart) {
      return this.start({ durationSec: duration, exerciseId, exerciseName });
    }
    this.persist();
    this.emit();
    return this.snapshot();
  }

  setExercise({ exerciseId, exerciseName }) {
    this.state.exerciseId = exerciseId || null;
    this.state.exerciseName = exerciseName || '';
    this.persist();
    this.emit();
  }

  /** Initialise l'affichage sans toucher à un décompte déjà en cours. */
  syncForExercise({ durationSec, exerciseId, exerciseName }) {
    if (this.state.running) {
      if (this.state.exerciseId !== exerciseId) {
        // Un repos est déjà lancé pour un autre exercice : on le laisse vivre.
        return this.snapshot();
      }
      return this.snapshot();
    }
    if (
      this.state.exerciseId === exerciseId &&
      !this.state.finished &&
      this.state.remainingSec > 0 &&
      this.state.remainingSec < this.state.durationSec
    ) {
      return this.snapshot();
    }
    return this.applyDuration(durationSec, { exerciseId, exerciseName, autoStart: false });
  }

  clear() {
    this.state = {
      durationSec: 120,
      remainingSec: 120,
      running: false,
      endsAt: null,
      finished: false,
      exerciseId: null,
      exerciseName: '',
    };
    this.stopIntervalIfIdle();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignoré */
    }
    this.emit();
  }

  unlockAudio() {
    if (!this.preferences.sound) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.audioContext) this.audioContext = new AudioCtx();
      if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => {});
    } catch {
      /* son non disponible */
    }
  }

  signalComplete() {
    if (this.preferences.sound) this.playSound();
    if (this.preferences.vibration && navigator.vibrate) {
      try {
        navigator.vibrate([180, 90, 180]);
      } catch {
        /* non supporté */
      }
    }
  }

  playSound() {
    try {
      this.unlockAudio();
      const ctx = this.audioContext;
      if (!ctx) return;
      const now = ctx.currentTime;
      [0, 0.2, 0.42].forEach((offset, index) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(index === 1 ? 660 : 880, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.17);
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start(now + offset);
        oscillator.stop(now + offset + 0.2);
      });
    } catch {
      /* signal sonore non disponible */
    }
  }
}

export const restTimer = new RestTimer();
