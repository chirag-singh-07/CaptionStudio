import type { CaptionItem, WordTiming } from "@/types/caption";
import type { TranscriptionLanguage } from "@/types/project";

export interface RawTimedWord {
  word: string;
  start: number;
  end: number;
}

export interface RawSegment {
  start: number;
  end: number;
  text: string;
  words?: RawTimedWord[];
}

export interface RawTranscriptionResult {
  text: string;
  detectedLanguage?: string;
  segments: RawSegment[];
  words: RawTimedWord[];
}

export interface TranscriptionChunkInput {
  audioPath: string;
  language: TranscriptionLanguage;
  promptContext?: string;
  signal?: AbortSignal;
}

export interface TranscriptionProvider {
  readonly name: string;
  readonly preferredChunkFormat?: "mp3" | "wav";
  readonly preferredChunkSeconds?: number;
  readonly preferSpeechIslandSegmentation?: boolean;
  transcribeChunk(input: TranscriptionChunkInput): Promise<RawTranscriptionResult>;
}

export interface TranscriptionProgressEvent {
  stage:
    | "extracting_audio"
    | "preprocessing"
    | "detecting_language"
    | "transcribing"
    | "aligning_words"
    | "segmenting"
    | "formatting";
  progress: number;
  message: string;
}

export interface TranscriptionPipelineResult {
  captions: CaptionItem[];
  detectedLanguage: string;
  rawText: string;
  wordCount: number;
}

export interface AlignedSegmentInput {
  start: number;
  end: number;
  text: string;
  words: WordTiming[];
}
