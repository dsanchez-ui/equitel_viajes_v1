import { useEffect } from 'react';

/**
 * #A138 — Medición del uso: tiempo activo en la app por tarea y solicitud.
 *
 * - Cuenta solo con la pestaña a la vista y con actividad (mouse, teclado, toque o desplazamiento) en el
 *   último minuto. Nadie aprieta «iniciar» ni «parar»: cada pantalla dice qué tarea es (`useWorkTask`).
 * - Si hay varias abiertas (el detalle y encima una ventana), el tiempo es de la de encima.
 * - Nunca guarda qué se escribe ni qué se ve: solo la tarea, la solicitud, los segundos y cuántas veces.
 * - Envía lo acumulado cada `flushSeconds` (5 min), al ocultar la pestaña y al salir. Si el envío falla,
 *   lo guarda para el siguiente; si el servidor no mide (servidor anterior, aviso sin aceptar), se apaga.
 * - No mide nada hasta que la app lo activa (después del «Entendido» del aviso de medición).
 */

export interface WorkEntry {
  task: string;
  requestId?: string;
  seconds: number;
  times: number;
}

/** 'ok' = guardado; 'retry' = falló, se reintenta con el siguiente envío; 'stop' = el servidor no mide. */
export type WorkSendResult = 'ok' | 'retry' | 'stop';
export type WorkSender = (entries: WorkEntry[]) => Promise<WorkSendResult>;

export const WORK_TICK_MS = 5000;
export const WORK_IDLE_MS = 60000;
const MAX_KEY_SECONDS = 1800;
const MAX_SEND_ENTRIES = 20;
const MAX_BUFFER_KEYS = 60;

interface Frame { id: number; task: string; requestId: string }

export class WorkTracker {
  private enabled = false;
  private sender: WorkSender | null = null;
  private flushMs = 300000;
  private stack: Frame[] = [];
  private nextId = 1;
  private buffer = new Map<string, WorkEntry>();
  private lastActivity = 0;
  private lastTick = 0;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private flushing = false;
  private listening = false;

  constructor(private readonly clock: () => number = () => Date.now(),
              private readonly isVisible: () => boolean = () => typeof document === 'undefined' || document.visibilityState === 'visible') {}

  /** Lo activa la app con lo que dice el servidor; `enabled: false` lo apaga y descarta lo pendiente. */
  configure(opts: { enabled: boolean; flushSeconds?: number; sender?: WorkSender | null }): void {
    if (opts.sender !== undefined) this.sender = opts.sender;
    if (opts.flushSeconds && opts.flushSeconds >= 30) this.flushMs = opts.flushSeconds * 1000;
    if (opts.enabled && this.sender) {
      if (!this.enabled) {
        this.enabled = true;
        this.lastActivity = this.clock();
        this.lastTick = this.clock();
        this.startTimers();
      }
    } else {
      this.disable();
    }
  }

  isEnabled(): boolean { return this.enabled; }

  /** Una pantalla empezó (queda encima). Devuelve el id para `stop`. Funciona aunque esté apagado. */
  start(task: string, requestId?: string): number {
    this.tick();
    const id = this.nextId++;
    this.stack.push({ id, task, requestId: String(requestId || '') });
    return id;
  }

  stop(id: number): void {
    this.tick();
    this.stack = this.stack.filter((f) => f.id !== id);
  }

  /** Algo que pasó n veces (una descarga, un dato que el formulario no dejó pasar). */
  count(task: string, requestId?: string, n = 1): void {
    if (!this.enabled) return;
    this.entry(task, String(requestId || '')).times += n;
  }

  /** Hubo actividad de la persona. */
  touch(): void { this.lastActivity = this.clock(); }

  /** Suma el tiempo desde el último tick a la pantalla de encima, si la pestaña está a la vista y hubo actividad. */
  tick(): void {
    const now = this.clock();
    const dt = Math.min(now - this.lastTick, WORK_TICK_MS * 2); // un tick atrasado (equipo dormido) no suma de más
    this.lastTick = now;
    if (!this.enabled || dt <= 0 || !this.stack.length) return;
    if (!this.isVisible() || now - this.lastActivity > WORK_IDLE_MS) return;
    const top = this.stack[this.stack.length - 1];
    const e = this.entry(top.task, top.requestId);
    e.seconds = Math.min(MAX_KEY_SECONDS, e.seconds + dt / 1000);
  }

  /** Lo acumulado, listo para enviar (sin lo de menos de un segundo). Solo para pruebas y para `flush`. */
  pending(): WorkEntry[] {
    const out: WorkEntry[] = [];
    this.buffer.forEach((e) => {
      const seconds = Math.round(e.seconds);
      if (seconds >= 1 || e.times > 0) out.push({ task: e.task, requestId: e.requestId || undefined, seconds, times: e.times });
    });
    return out;
  }

  /** Envía lo acumulado. La llamada al servidor sale antes del primer `await` (así alcanza a salir al cerrar sesión). */
  flush(): Promise<void> {
    this.tick();
    if (!this.enabled || this.flushing || !this.sender) return Promise.resolve();
    const batch = this.pending().slice(0, MAX_SEND_ENTRIES);
    if (!batch.length) return Promise.resolve();
    batch.forEach((e) => this.buffer.delete(this.key(e.task, e.requestId || '')));
    this.flushing = true;
    let p: Promise<WorkSendResult>;
    try { p = this.sender(batch); } catch { p = Promise.resolve('retry' as WorkSendResult); }
    return p.then((res) => {
      if (res === 'retry') this.putBack(batch);
      else if (res === 'stop') this.disable();
    }, () => { this.putBack(batch); }).finally(() => { this.flushing = false; });
  }

  /** Apaga y descarta lo pendiente (cerrar sesión ya envió lo suyo antes). */
  disable(): void {
    this.enabled = false;
    this.buffer.clear();
    this.stopTimers();
  }

  private putBack(batch: WorkEntry[]): void {
    if (!this.enabled) return;
    batch.forEach((b) => {
      const e = this.entry(b.task, b.requestId || '');
      e.seconds = Math.min(MAX_KEY_SECONDS, e.seconds + b.seconds);
      e.times += b.times;
    });
  }

  private key(task: string, requestId: string): string { return task + '|' + requestId; }

  private entry(task: string, requestId: string): WorkEntry {
    const k = this.key(task, requestId);
    let e = this.buffer.get(k);
    if (!e) {
      if (this.buffer.size >= MAX_BUFFER_KEYS) { // nunca crece sin límite: sin red por horas, se pierde lo más viejo
        const first = this.buffer.keys().next().value;
        if (first !== undefined) this.buffer.delete(first);
      }
      e = { task, requestId, seconds: 0, times: 0 };
      this.buffer.set(k, e);
    }
    return e;
  }

  private onActivity = (): void => { this.lastActivity = this.clock(); };
  private onVisibility = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') void this.flush();
    else { this.lastTick = this.clock(); }
  };
  private onPageHide = (): void => { void this.flush(); };

  private startTimers(): void {
    if (typeof window === 'undefined') return;
    if (!this.tickTimer) this.tickTimer = setInterval(() => this.tick(), WORK_TICK_MS);
    if (!this.flushTimer) this.flushTimer = setInterval(() => { void this.flush(); }, this.flushMs);
    if (!this.listening) {
      ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach((ev) => window.addEventListener(ev, this.onActivity, { passive: true }));
      window.addEventListener('scroll', this.onActivity, { passive: true, capture: true });
      document.addEventListener('visibilitychange', this.onVisibility);
      window.addEventListener('pagehide', this.onPageHide);
      this.listening = true;
    }
  }

  private stopTimers(): void {
    if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
    if (this.flushTimer) { clearInterval(this.flushTimer); this.flushTimer = null; }
    if (this.listening && typeof window !== 'undefined') {
      ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach((ev) => window.removeEventListener(ev, this.onActivity));
      window.removeEventListener('scroll', this.onActivity, { capture: true });
      document.removeEventListener('visibilitychange', this.onVisibility);
      window.removeEventListener('pagehide', this.onPageHide);
      this.listening = false;
    }
  }
}

export const workTracker = new WorkTracker();

/** La pantalla que la usa es `task` (null = no medir) mientras esté abierta. */
export function useWorkTask(task: string | null, requestId?: string): void {
  useEffect(() => {
    if (!task) return undefined;
    const id = workTracker.start(task, requestId);
    return () => workTracker.stop(id);
  }, [task, requestId]);
}

/** Un dato que el formulario no dejó pasar (error evitado). Solo cuenta; nunca guarda el dato. */
export function noteStopped(kind: 'ciudad' | 'fechas' | 'ot' | 'ot_falta' | 'nacimiento' | 'celular' | 'pasaporte' | 'otra_unidad' | 'costo', requestId?: string): void {
  workTracker.count('detenido_' + kind, requestId);
}
