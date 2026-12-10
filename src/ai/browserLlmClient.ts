/**
 * Main-thread controller for ClearForm's Built-In In-Browser Local AI Worker.
 * Runs 100% on-device (WebGPU with automatic WASM CPU fallback) — zero install,
 * zero CORS, zero PowerShell, and zero personal data ever sent over the network.
 */

export interface BrowserLlmModelOption {
  id: string;
  label: string;
  sizeHint: string;
  description: string;
}

export const BUILTIN_BROWSER_MODELS: BrowserLlmModelOption[] = [
  {
    id: 'onnx-community/Qwen2.5-0.5B-Instruct',
    label: 'Qwen 2.5 0.5B — Fast & Lightweight (Recommended)',
    sizeHint: '~380 MB one-time download',
    description: 'Fastest download, runs smoothly even on older laptops without a dedicated GPU.',
  },
  {
    id: 'onnx-community/Qwen2.5-1.5B-Instruct',
    label: 'Qwen 2.5 1.5B — Higher Quality',
    sizeHint: '~950 MB one-time download',
    description: 'Richer plain-language explanations and multilingual translations for laptops with 8 GB+ RAM.',
  },
];

export interface BrowserLlmProgress {
  state: 'idle' | 'loading' | 'ready' | 'generating' | 'error';
  modelId: string;
  backend?: 'webgpu' | 'wasm';
  status: string;
  file?: string;
  progress: number; // 0..1
}

type ProgressListener = (p: BrowserLlmProgress) => void;

class BrowserLlmClient {
  private worker: Worker | null = null;
  private listeners = new Set<ProgressListener>();
  private pending = new Map<
    string,
    { resolve: (val: unknown) => void; reject: (err: Error) => void }
  >();
  private currentProgress: BrowserLlmProgress = {
    state: 'idle',
    modelId: BUILTIN_BROWSER_MODELS[0].id,
    status: 'Not loaded yet (loads automatically on first AI request)',
    progress: 0,
  };

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') {
      throw new Error('Web Workers are not available in this environment.');
    }
    const worker = new Worker(new URL('./browserLlm.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as Record<string, unknown>;
      if (msg.type === 'progress') {
        const progressVal =
          typeof msg.progress === 'number' ? msg.progress : this.currentProgress.progress;
        this.emitProgress({
          state: progressVal >= 1 ? 'ready' : 'loading',
          modelId: String(msg.modelId ?? this.currentProgress.modelId),
          backend: (msg.backend as 'webgpu' | 'wasm' | undefined) ?? this.currentProgress.backend,
          status: String(msg.status ?? 'Loading built-in AI…'),
          file: typeof msg.file === 'string' ? msg.file : undefined,
          progress: progressVal,
        });
        return;
      }

      const reqId = String(msg.id ?? '');
      const entry = this.pending.get(reqId);
      if (!entry) return;
      this.pending.delete(reqId);

      if (msg.type === 'error') {
        const errMsg = String(msg.error ?? 'Built-in AI worker failed');
        this.emitProgress({
          ...this.currentProgress,
          state: 'error',
          status: errMsg,
        });
        entry.reject(new Error(errMsg));
        return;
      }

      if (msg.type === 'loaded') {
        this.emitProgress({
          state: 'ready',
          modelId: String(msg.modelId ?? this.currentProgress.modelId),
          backend: msg.backend as 'webgpu' | 'wasm',
          status: `Ready (${String(msg.backend ?? 'wasm').toUpperCase()} — 100% on-device)`,
          progress: 1,
        });
      } else if (msg.type === 'generated') {
        this.emitProgress({
          ...this.currentProgress,
          state: 'ready',
          backend: msg.backend as 'webgpu' | 'wasm',
          status: `Ready (${String(msg.backend ?? 'wasm').toUpperCase()} — 100% on-device)`,
          progress: 1,
        });
      } else if (msg.type === 'unloaded') {
        this.emitProgress({
          state: 'idle',
          modelId: this.currentProgress.modelId,
          status: 'Model unloaded from memory',
          progress: 0,
        });
      }

      entry.resolve(msg);
    };

    worker.onerror = (err) => {
      const errMsg = err.message || 'Built-in AI worker crashed';
      this.emitProgress({ ...this.currentProgress, state: 'error', status: errMsg });
      for (const [, p] of this.pending) {
        p.reject(new Error(errMsg));
      }
      this.pending.clear();
    };

    this.worker = worker;
    return worker;
  }

  private emitProgress(next: BrowserLlmProgress) {
    this.currentProgress = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  getProgress(): BrowserLlmProgress {
    return this.currentProgress;
  }

  subscribe(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    listener(this.currentProgress);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async preload(modelId: string): Promise<{ modelId: string; backend: 'webgpu' | 'wasm' }> {
    const worker = this.ensureWorker();
    const id = `load_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.emitProgress({
      state: 'loading',
      modelId,
      status: 'Starting built-in local AI download…',
      progress: 0.02,
    });
    const res = (await new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ type: 'load', id, modelId });
    })) as { modelId: string; backend: 'webgpu' | 'wasm' };
    return res;
  }

  async chatCompletion(params: {
    modelId: string;
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    maxTokens?: number;
    temperature?: number;
  }): Promise<{ content: string; model: string; isLocal: true }> {
    const worker = this.ensureWorker();
    const id = `gen_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.emitProgress({
      ...this.currentProgress,
      state: this.currentProgress.state === 'ready' ? 'generating' : 'loading',
      modelId: params.modelId,
      status:
        this.currentProgress.state === 'ready'
          ? 'Thinking locally on your device…'
          : 'Downloading built-in AI (cached locally for offline use)…',
    });

    const res = (await new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({
        type: 'generate',
        id,
        modelId: params.modelId,
        messages: params.messages,
        maxNewTokens: params.maxTokens ?? 420,
        temperature: params.temperature ?? 0.2,
      });
    })) as { content: string; model: string };

    return {
      content: res.content,
      model: res.model || params.modelId,
      isLocal: true,
    };
  }

  async unload(): Promise<void> {
    if (!this.worker) return;
    const id = `unload_${Date.now()}`;
    await new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type: 'unload', id });
    });
    this.worker.terminate();
    this.worker = null;
  }
}

export const browserLlm = new BrowserLlmClient();
