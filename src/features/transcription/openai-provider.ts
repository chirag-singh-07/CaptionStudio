import fs from "node:fs/promises";
import path from "node:path";
import type { TranscriptionLanguage } from "@/types/project";
import { getTranscriptionPrompt, normalizeTranscriptForLanguage } from "./language";
import type { RawSegment, RawTimedWord, RawTranscriptionResult, TranscriptionChunkInput, TranscriptionProvider } from "./types";

interface WhisperVerboseResponse {
  text?: string;
  language?: string;
  duration?: number;
  segments?: Array<{
    id?: number;
    start: number;
    end: number;
    text: string;
  }>;
  words?: Array<{
    word: string;
    start: number;
    end: number;
  }>;
}

interface SimpleTranscriptionResponse {
  text?: string;
}

export class OpenAITranscriptionProvider implements TranscriptionProvider {
  readonly name = "openai";

  private getApiKey(): string {
    const key = process.env.OPENAI_API_KEY?.trim();
    if (!key) {
      throw new Error(
        "OPENAI_API_KEY is not configured. Add OPENAI_API_KEY to your .env file to run AI transcription."
      );
    }
    return key;
  }

  private getPrimaryModel(): string {
    return process.env.OPENAI_TRANSCRIPTION_MODEL?.trim() || "gpt-4o-transcribe";
  }

  private getAlignmentModel(): string {
    return process.env.OPENAI_ALIGNMENT_MODEL?.trim() || "whisper-1";
  }

  private mapApiLanguageParam(language: TranscriptionLanguage): string | undefined {
    if (language === "en") return "en";
    if (language === "gu") return "gu";
    // For 'hinglish' and 'auto', let acoustic detection identify mixed speech without forcing strict Devanagari Hindi
    return undefined;
  }

  private async callOpenAiAudio(params: {
    audioPath: string;
    model: string;
    responseFormat: "json" | "verbose_json";
    language?: string;
    prompt?: string;
    timestampGranularities?: Array<"word" | "segment">;
    signal?: AbortSignal;
  }): Promise<WhisperVerboseResponse> {
    const apiKey = this.getApiKey();
    const bytes = await fs.readFile(params.audioPath);
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: "audio/mpeg" }), path.basename(params.audioPath));
    form.append("model", params.model);
    form.append("response_format", params.responseFormat);
    form.append("temperature", "0");

    if (params.language) {
      form.append("language", params.language);
    }
    if (params.prompt) {
      form.append("prompt", params.prompt);
    }
    if (params.timestampGranularities) {
      for (const gran of params.timestampGranularities) {
        form.append("timestamp_granularities[]", gran);
      }
    }

    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: params.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`OpenAI transcription failed (${res.status}): ${errText.slice(0, 400)}`);
    }

    return (await res.json()) as WhisperVerboseResponse;
  }

  async transcribeChunk(input: TranscriptionChunkInput): Promise<RawTranscriptionResult> {
    const primaryModel = this.getPrimaryModel();
    const alignmentModel = this.getAlignmentModel();
    const apiLang = this.mapApiLanguageParam(input.language);
    const prompt = getTranscriptionPrompt(input.language, input.promptContext);

    // Run acoustic alignment model (whisper-1) for native word + segment timestamps and language detection
    const alignmentRes = await this.callOpenAiAudio({
      audioPath: input.audioPath,
      model: alignmentModel,
      responseFormat: "verbose_json",
      language: apiLang,
      prompt,
      timestampGranularities: ["word", "segment"],
      signal: input.signal,
    });

    const detectedLanguage = alignmentRes.language;
    const rawWords: RawTimedWord[] = (alignmentRes.words ?? [])
      .filter((w) => w.word && Number.isFinite(w.start) && Number.isFinite(w.end))
      .map((w) => ({
        word: w.word.trim(),
        start: w.start,
        end: Math.max(w.start + 0.04, w.end),
      }));

    const rawSegments: RawSegment[] = (alignmentRes.segments ?? []).map((seg) => ({
      start: seg.start,
      end: Math.max(seg.start + 0.1, seg.end),
      text: seg.text.trim(),
    }));

    let finalText = alignmentRes.text ?? "";

    // If configured to use a newer primary transcription model (like gpt-4o-transcribe),
    // call it for higher accuracy in English, Hinglish code-switching, and Gujarati script!
    if (primaryModel !== alignmentModel) {
      try {
        const primaryRes: SimpleTranscriptionResponse = await this.callOpenAiAudio({
          audioPath: input.audioPath,
          model: primaryModel,
          responseFormat: "json",
          language: apiLang,
          prompt,
          signal: input.signal,
        });
        if (primaryRes.text?.trim()) {
          finalText = primaryRes.text.trim();
        }
      } catch (err) {
        // Fallback gracefully to alignment model transcript only if primary model is unavailable on account
        const message = err instanceof Error ? err.message : "";
        if (!message.includes("404") && !message.includes("model_not_found")) {
          throw err;
        }
      }
    }

    // Optional Hinglish/Gujarati script-cleaning step if Devanagari crept into Hinglish or mixed script needs polish
    if (input.language === "hinglish" && /[\u0900-\u097F]/.test(finalText)) {
      finalText = await this.polishHinglishRomanScript(finalText, input.signal);
    }

    const normalizedText = normalizeTranscriptForLanguage(finalText, input.language, detectedLanguage);

    return {
      text: normalizedText,
      detectedLanguage,
      segments: rawSegments,
      words: rawWords,
    };
  }

  private async polishHinglishRomanScript(text: string, signal?: AbortSignal): Promise<string> {
    const refinementModel = process.env.OPENAI_REFINEMENT_MODEL?.trim() || "gpt-4o-mini";
    const apiKey = this.getApiKey();

    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: refinementModel,
          temperature: 0,
          messages: [
            {
              role: "system",
              content:
                "Convert any Devanagari Hindi words in the transcript into natural conversational Roman Hindi while keeping all English words, technical terms, names, and punctuation intact. Do NOT translate Hindi into English. Output only the revised transcript text.",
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
