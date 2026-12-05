import type { TranscriptionLanguage } from "@/types/project";

export function getTranscriptionPrompt(
  language: TranscriptionLanguage,
  previousContext?: string
): string {
  const ctx = previousContext ? ` Previous context: ${previousContext.slice(-220)}` : "";

  switch (language) {
    case "en":
      return (
        "Transcribe the spoken English accurately with natural punctuation, capitalization, and sentence formatting. Preserve technical terms and exact wording." +
        ctx
      );
    case "hinglish":
      return (
        "Transcribe this code-mixed Hinglish (Hindi and English) speech strictly in Roman script (Latin alphabet). " +
        "Preserve all naturally spoken English words in standard English spelling (e.g., 'Guys', 'amazing project', 'work', 'video', 'setup'). " +
        "Write Hindi words in conversational Roman Hindi (e.g., 'aaj hum ek', 'banane wale hain', 'toh chalo dekhte hain ki ye kaise'). " +
        "Do NOT output Devanagari script and do NOT translate Hindi phrases into English." +
        ctx
      );
    case "gu":
      return (
        "Transcribe this Gujarati speech accurately in Gujarati Unicode script (ગુજરાતી) with natural punctuation. " +
        "If the speaker naturally mixes in English words or technical terms, preserve those English words accurately alongside Gujarati." +
        ctx
      );
    case "auto":
    default:
      return (
        "Transcribe the spoken audio accurately in its original spoken language with natural punctuation. " +
        "If Hindi and English are mixed (Hinglish), keep English words as spoken and write conversational Hindi in Roman script unless purely formal Hindi." +
        ctx
      );
  }
}

/**
 * Deterministic transliteration fallback if any Devanagari characters appear in Hinglish output.
 */
const DEVANAGARI_CONSONANTS: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
  "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
  "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
  "य": "y", "र": "r", "ल": "l", "व": "v",
  "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "क़": "q", "ख़": "kh", "ग़": "gh", "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f",
};

const DEVANAGARI_VOWELS: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
  "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऋ": "ri",
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri",
  "ं": "n", "ँ": "n", "ः": "h", "्": "",
};

export function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

export function containsGujarati(text: string): boolean {
  return /[\u0A80-\u0AFF]/.test(text);
}

export function transliterateDevanagariToRoman(input: string): string {
  if (!containsDevanagari(input)) return input;
  let out = "";
  const chars = Array.from(input);

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    // Handle nukta combos like ज़
    const combo = next === "\u093C" ? ch + next : null;
    if (combo && DEVANAGARI_CONSONANTS[combo]) {
      i++;
      const after = chars[i + 1];
      const hasMatra = after && after in DEVANAGARI_MATRAS;
      out += DEVANAGARI_CONSONANTS[combo] + (hasMatra ? "" : after && DEVANAGARI_CONSONANTS[after] ? "a" : "");
      continue;
    }

    if (DEVANAGARI_CONSONANTS[ch]) {
      const hasMatra = next && next in DEVANAGARI_MATRAS;
      const isEndOfWord = !next || /\s|[.,!?;:]/.test(next);
      out += DEVANAGARI_CONSONANTS[ch];
      if (!hasMatra && !isEndOfWord) {
        out += "a";
      }
      continue;
    }

    if (DEVANAGARI_VOWELS[ch]) {
      out += DEVANAGARI_VOWELS[ch];
      continue;
    }

    if (ch in DEVANAGARI_MATRAS) {
      out += DEVANAGARI_MATRAS[ch];
      continue;
    }

    if (ch === "।") {
      out += ".";
      continue;
    }

    out += ch;
  }

  return out;
}

export function normalizeTranscriptForLanguage(
  text: string,
  language: TranscriptionLanguage,
  detectedLanguage?: string
): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";

  if (language === "hinglish") {
    return transliterateDevanagariToRoman(cleaned);
  }

  if (language === "gu") {
    // Normalize Unicode NFC so Gujarati matras and conjuncts render cleanly
    return cleaned.normalize("NFC");
  }

  if (language === "auto" && detectedLanguage?.toLowerCase().includes("gujarati")) {
    return cleaned.normalize("NFC");
  }

  return cleaned;
}

export function mapLanguageLabel(raw?: string, requested?: TranscriptionLanguage): string {
  if (requested && requested !== "auto") {
    if (requested === "en") return "English";
    if (requested === "hinglish") return "Hinglish";
    if (requested === "gu") return "Gujarati";
  }
  const lower = (raw || "").toLowerCase();
  if (lower === "gu" || lower.includes("gujarati")) return "Gujarati";
  if (lower === "hi" || lower.includes("hindi")) return "Hinglish / Hindi";
  if (lower === "en" || lower.includes("english")) return "English";
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "Detected";
}
