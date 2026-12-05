import type { TranscriptionProvider } from "./types";
import { NvidiaTranscriptionProvider } from "./nvidia-provider";
import { OpenAITranscriptionProvider } from "./openai-provider";

export type TranscriptionBackendKind = "nvidia" | "openai";

export interface ResolvedTranscriptionBackend {
  configured: boolean;
  provider: TranscriptionBackendKind | null;
  apiKey: string | null;
}

export function resolveTranscriptionBackend(): ResolvedTranscriptionBackend {
  const forced = process.env.TRANSCRIPTION_PROVIDER?.trim().toLowerCase();
  const nvidiaKey = process.env.NVIDIA_API_KEY?.trim() || "";
  const openaiKey = process.env.OPENAI_API_KEY?.trim() || "";

  if (forced === "nvidia") {
    const key = nvidiaKey || (openaiKey.startsWith("nvapi-") ? openaiKey : "");
    return {
      configured: Boolean(key),
      provider: key ? "nvidia" : null,
      apiKey: key || null,
    };
  }

  if (forced === "openai") {
    return {
      configured: Boolean(openaiKey),
      provider: openaiKey ? "openai" : null,
      apiKey: openaiKey || null,
    };
  }

  // Auto-detect based on key prefix / configured env vars
  if (nvidiaKey) {
    return { configured: true, provider: "nvidia", apiKey: nvidiaKey };
  }
  if (openaiKey.startsWith("nvapi-")) {
    return { configured: true, provider: "nvidia", apiKey: openaiKey };
  }
  if (openaiKey) {
    return { configured: true, provider: "openai", apiKey: openaiKey };
  }

  return { configured: false, provider: null, apiKey: null };
}

export function createTranscriptionProvider(): TranscriptionProvider {
  const backend = resolveTranscriptionBackend();
  if (backend.provider === "nvidia") {
    return new NvidiaTranscriptionProvider();
  }
  return new OpenAITranscriptionProvider();
}
