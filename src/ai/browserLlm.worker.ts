/// <reference lib="webworker" />
/**
 * Dedicated Web Worker running 100% local in-browser LLM inference via
 * @huggingface/transformers (ONNX Runtime Web).
 *
 * - Automatically selects WebGPU when a compatible GPU adapter is available
 * - Seamlessly falls back to WASM CPU on older laptops or non-WebGPU browsers
 * - Caches public open-source weights in the browser Cache API for offline reuse
 * - Document contents NEVER leave the user's device
 */
import { env, pipeline } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true;

interface LoadRequest {
  type: 'load';
  id: string;
  modelId: string;
}

interface GenerateRequest {
  type: 'generate';
  id: string;
  modelId: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  maxNewTokens?: number;
  temperature?: number;
}

interface UnloadRequest {
  type: 'unload';
  id: string;
}

type WorkerRequest = LoadRequest | GenerateRequest | UnloadRequest;

type TextGenPipeline = ((
  messages: Array<{ role: string; content: string }>,
  options: Record<string, unknown>
) => Promise<unknown>) & { dispose?: () => Promise<void> };

let activeModelId: string | null = null;
let activeBackend: 'webgpu' | 'wasm' = 'wasm';
let generator: TextGenPipeline | null = null;

async function hasWebGpuAdapter(): Promise<boolean> {
  try {
    const nav = self.navigator as unknown as {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (!nav?.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function ensureModelLoaded(modelId: string): Promise<'webgpu' | 'wasm'> {
  if (generator && activeModelId === modelId) {
    return activeBackend;
  }

  if (generator) {
    try {
      await generator.dispose?.();
    } catch {
      // Ignore disposal errors
    }
    generator = null;
    activeModelId = null;
  }

  const preferGpu = await hasWebGpuAdapter();
  const attempts: Array<{ device: 'webgpu' | 'wasm'; dtype: 'q4f16' | 'q4' }> = preferGpu
    ? [
        { device: 'webgpu', dtype: 'q4f16' },
        { device: 'wasm', dtype: 'q4' },
      ]
    : [{ device: 'wasm', dtype: 'q4' }];

  let lastErr: unknown = null;

  for (const attempt of attempts) {
    try {
      self.postMessage({
        type: 'progress',
        modelId,
        backend: attempt.device,
        status: `Loading built-in local AI (${attempt.device.toUpperCase()})…`,
        progress: 0.02,
      });

      const created = await pipeline('text-generation', modelId, {
        device: attempt.device,
        dtype: attempt.dtype,
        progress_callback: (ev: {
          status?: string;
          file?: string;
          progress?: number;
          loaded?: number;
          total?: number;
        }) => {
          const pct =
            typeof ev.progress === 'number'
              ? Math.max(0, Math.min(1, ev.progress / 100))
              : undefined;
          self.postMessage({
            type: 'progress',
            modelId,
            backend: attempt.device,
            status: ev.status || 'Downloading open-source model weights…',
            file: ev.file || '',
            progress: pct,
            loaded: ev.loaded,
            total: ev.total,
          });
        },
      });

      generator = created as unknown as TextGenPipeline;
      activeModelId = modelId;
      activeBackend = attempt.device;

      self.postMessage({
        type: 'progress',
        modelId,
        backend: attempt.device,
        status: 'Ready (100% on-device)',
        progress: 1,
      });
      return attempt.device;
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Unable to initialize built-in local AI model in this browser.');
}

function extractAssistantText(output: unknown): string {
  if (!Array.isArray(output) || output.length === 0) return '';
  const first = output[0] as { generated_text?: unknown };
  const gen = first?.generated_text;
  if (typeof gen === 'string') return gen.trim();
  if (Array.isArray(gen) && gen.length > 0) {
    const last = gen[gen.length - 1] as { content?: string };
    return String(last?.content ?? '').trim();
  }
  return '';
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  try {
    if (msg.type === 'unload') {
      if (generator) {
        await generator.dispose?.();
      }
      generator = null;
      activeModelId = null;
      self.postMessage({ type: 'unloaded', id: msg.id });
      return;
    }

    if (msg.type === 'load') {
      const backend = await ensureModelLoaded(msg.modelId);
      self.postMessage({ type: 'loaded', id: msg.id, modelId: msg.modelId, backend });
      return;
    }

    if (msg.type === 'generate') {
      const backend = await ensureModelLoaded(msg.modelId);
      self.postMessage({
        type: 'progress',
        modelId: msg.modelId,
        backend,
        status: 'Generating plain-language response locally…',
        progress: 1,
      });

      const temperature = msg.temperature ?? 0.2;
      const output = await generator!(msg.messages, {
        max_new_tokens: Math.min(msg.maxNewTokens ?? 420, 512),
        do_sample: temperature > 0.05,
        temperature: temperature > 0.05 ? temperature : undefined,
        return_full_text: false,
      });

      const content = extractAssistantText(output);
      self.postMessage({
        type: 'generated',
        id: msg.id,
        content,
        model: msg.modelId,
        backend,
      });
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      id: msg.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
