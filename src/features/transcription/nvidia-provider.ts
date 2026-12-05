import fs from "node:fs/promises";
import path from "node:path";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import type { TranscriptionLanguage } from "@/types/project";
import { resolveTranscriptionBackend } from "./config";
import { containsDevanagari, normalizeTranscriptForLanguage } from "./language";
import type {
  RawSegment,
  RawTimedWord,
  RawTranscriptionResult,
  TranscriptionChunkInput,
  TranscriptionProvider,
} from "./types";

interface RivaWordInfo {
  start_time?: number;
  end_time?: number;
  word?: string;
  confidence?: number;
  language_code?: string;
}

interface RivaAlternative {
  transcript?: string;
  confidence?: number;
  words?: RivaWordInfo[];
  language_code?: string[];
}

interface RivaResult {
  alternatives?: RivaAlternative[];
  audio_processed?: number;
}

interface RivaRecognizeResponse {
  results?: RivaResult[];
}

type RivaClient = grpc.Client & {
  Recognize: (
    request: Record<string, unknown>,
    metadata: grpc.Metadata,
    options: grpc.CallOptions,
    callback: (err: grpc.ServiceError | null, response?: RivaRecognizeResponse) => void
  ) => grpc.ClientUnaryCall;
};

let cachedClientCtor: grpc.ServiceClientConstructor | null = null;

function getRivaClientConstructor(): grpc.ServiceClientConstructor {
  if (cachedClientCtor) return cachedClientCtor;

  const protoRoot = path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    "src/features/transcription/proto"
  );
  const asrProtoPath = path.join(protoRoot, "riva/proto/riva_asr.proto");

  const packageDef = protoLoader.loadSync(asrProtoPath, {
    keepCase: true,
    longs: Number,
    enums: String,
    defaults: true,
    oneofs: true,
    includeDirs: [protoRoot],
  });

  const loaded = grpc.loadPackageDefinition(packageDef) as unknown as {
    nvidia: { riva: { asr: { RivaSpeechRecognition: grpc.ServiceClientConstructor } } };
  };

  cachedClientCtor = loaded.nvidia.riva.asr.RivaSpeechRecognition;
  return cachedClientCtor;
}

export class NvidiaTranscriptionProvider implements TranscriptionProvider {
  readonly name = "nvidia";
  readonly preferredChunkFormat = "wav" as const;
  readonly preferredChunkSeconds = 25;
  readonly preferSpeechIslandSegmentation = true;

  private getApiKey(): string {
    const backend = resolveTranscriptionBackend();
    if (!backend.apiKey) {
      throw new Error(
        "NVIDIA API key is not configured. Add NVIDIA_API_KEY (or nvapi-... in OPENAI_API_KEY) to .env."
      );
    }
    return backend.apiKey;
  }

  private getServerAddress(): string {
    return process.env.NVIDIA_RIVA_SERVER?.trim() || "grpc.nvcf.nvidia.com:443";
  }

  private getFunctionId(): string {
    return (
      process.env.NVIDIA_ASR_FUNCTION_ID?.trim() || "b702f636-f60c-4a3d-a6f4-f3568c13bd7d"
    );
  }

  private mapLanguageCode(language: TranscriptionLanguage): string {
    switch (language) {
      case "en":
        return "en";
      case "gu":
        return "gu";
      case "hinglish":
        return "hi";
      case "auto":
      default:
        return "multi";
    }
  }

  async transcribeChunk(input: TranscriptionChunkInput): Promise<RawTranscriptionResult> {
    const apiKey = this.getApiKey();
    const audioBytes = await fs.readFile(input.audioPath);

    const ClientCtor = getRivaClientConstructor();
    const client = new ClientCtor(
      this.getServerAddress(),
      grpc.credentials.createSsl()
    ) as unknown as RivaClient;

    const metadata = new grpc.Metadata();
    metadata.set("function-id", this.getFunctionId());
    metadata.set("authorization", `Bearer ${apiKey}`);

    const request = {
      config: {
        encoding: "LINEAR_PCM",
        sample_rate_hertz: 16000,
        audio_channel_count: 1,
        language_code: this.mapLanguageCode(input.language),
        max_alternatives: 1,
        enable_automatic_punctuation: true,
        enable_word_time_offsets: true,
        verbatim_transcripts: false,
      },
      audio: audioBytes,
    };

    const response = await new Promise<RivaRecognizeResponse>((resolve, reject) => {
      const deadline = Date.now() + 90_000;
      const call = client.Recognize(request, metadata, { deadline }, (err, res) => {
        if (err) {
          reject(
            new Error(
              `NVIDIA Whisper NIM error (${err.code ?? "gRPC"}): ${err.details || err.message}`
            )
          );
        } else {
          resolve(res ?? {});
        }
      });

      if (input.signal) {
        const onAbort = () => call.cancel();
        if (input.signal.aborted) {
          call.cancel();
        } else {
          input.signal.addEventListener("abort", onAbort, { once: true });
        }
      }
    }).finally(() => {
      client.close();
    });

    const results = response.results ?? [];
    const transcriptParts: string[] = [];
    const words: RawTimedWord[] = [];
    const segments: RawSegment[] = [];
    let detectedLanguage: string | undefined;
    let prevSegEnd = 0;

    for (const res of results) {
      const alt = res.alternatives?.[0];
      const text = alt?.transcript?.trim();
      if (!text) continue;

      transcriptParts.push(text);
      if (!detectedLanguage && alt?.language_code?.length) {
        detectedLanguage = alt.language_code[0];
      }

      const segWords: RawTimedWord[] = [];
      for (const w of alt?.words ?? []) {
        if (!w.word?.trim()) continue;
        const wStart = Math.max(0, (w.start_time ?? 0) / 1000);
        const wEnd = Math.max(wStart + 0.04, (w.end_time ?? 0) / 1000);
        const item = { word: w.word.trim(), start: wStart, end: wEnd };
        words.push(item);
        segWords.push(item);
      }

      const segStart = segWords.length ? segWords[0].start : prevSegEnd;
      const segEnd = segWords.length
        ? segWords[segWords.length - 1].end
        : Math.max(segStart + 0.2, res.audio_processed ?? segStart + 2);

      segments.push({
        start: segStart,
        end: segEnd,
        text,
        words: segWords.length ? segWords : undefined,
      });
      prevSegEnd = segEnd;
    }

    let fullText = transcriptParts.join(" ").trim();

    if (input.language === "hinglish" && containsDevanagari(fullText)) {
      fullText = await this.polishHinglishViaNvidiaChat(fullText, apiKey, input.signal);
    }

    const normalized = normalizeTranscriptForLanguage(fullText, input.language, detectedLanguage);

    return {
      text: normalized,
      detectedLanguage,
      segments,
      words,
    };
  }

  private async polishHinglishViaNvidiaChat(
    text: string,
    apiKey: string,
    signal?: AbortSignal
  ): Promise<string> {
    const model = process.env.NVIDIA_REFINEMENT_MODEL?.trim() || "meta/llama-3.1-8b-instruct";
    try {
      const res = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 512,
          messages: [
            {
              role: "system",
              content:
                "Convert Devanagari Hindi words in this transcript into natural conversational Roman Hindi (Hinglish) while keeping all spoken English words, technical terms, and punctuation intact. Do NOT translate Hindi into English. Output only the converted transcript text.",
            },
            {
              role: "user",
              content: text,
            },
          ],
        }),
        signal,
      });
      if (!res.ok) return text;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content?.trim() || text;
    } catch {
      return text;
    }
  }
}
