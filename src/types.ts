export type HudState =
  | "VOICE_OFF"
  | "VOICE_ON"
  | "LISTENING"
  | "PROCESSING"
  | "SPEAKING"
  | "ERROR";

export type PreferredLanguage = "auto" | "bn" | "en";
export type VoiceGender = "female" | "male" | "default" | "custom";
export type AiProvider = "gemini" | "openai" | "anthropic" | "groq" | "ollama";
export type HudSize = "compact" | "default" | "large";
export type HudLabelLang = "en" | "bn" | "both";
export type SnapPosition =
  | "center"
  | "top"
  | "bottom"
  | "top_left"
  | "top_right"
  | "bottom_left"
  | "bottom_right";

export interface JarvisSettings {
  preferredLanguage: PreferredLanguage;
  autoLanguageDetect: boolean;
  voiceGender: VoiceGender;
  ttsVoice: string;
  customVoiceName: string;
  voiceEngine: "gemini" | "edgetts" | "browser";
  voiceSpeed: number;
  voiceVolume: number;
  micEnabled: boolean;
  aiProvider: AiProvider;
  hudSize: HudSize;
  hudLabelLang: HudLabelLang;
  hudOpacity: number;
  hudX: number | null;
  hudY: number | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "jarvis";
  text: string;
  detectedLanguage?: "bn" | "banglish" | "en";
  intent?: string;
  voiceUsed?: string;
  timestamp: string;
  isError?: boolean;
}

export interface UpgradeFile {
  path: string;
  size: number;
  content: string;
  language: string;
}

export const DEFAULT_SETTINGS: JarvisSettings = {
  preferredLanguage: "auto",
  autoLanguageDetect: true,
  voiceGender: "female",
  ttsVoice: "Kore",
  customVoiceName: "",
  voiceEngine: "gemini",
  voiceSpeed: 1.0,
  voiceVolume: 0.9,
  micEnabled: true,
  aiProvider: "gemini",
  hudSize: "default",
  hudLabelLang: "en",
  hudOpacity: 96,
  hudX: null,
  hudY: null,
};

export const HUD_STATE_LABELS: Record<HudState, { en: string; bn: string; color: string }> = {
  VOICE_OFF: { en: "VOICE OFF", bn: "ভয়েস বন্ধ", color: "#94a3b8" },
  VOICE_ON: { en: "VOICE ON", bn: "ভয়েস চালু", color: "#4fe6c6" },
  LISTENING: { en: "LISTENING", bn: "শুনছি", color: "#58d6f5" },
  PROCESSING: { en: "PROCESSING", bn: "ভাবছি", color: "#c4b5fd" },
  SPEAKING: { en: "SPEAKING", bn: "বলছি", color: "#4ade80" },
  ERROR: { en: "ERROR", bn: "ত্রুটি", color: "#f87171" },
};

export const VOICE_OPTIONS: Array<{
  id: string;
  label: string;
  gender: "male" | "female";
  edgeBnFallback: string;
}> = [
  { id: "Kore", label: "Kore (Gemini Female)", gender: "female", edgeBnFallback: "bn-BD-NabanitaNeural" },
  { id: "Zephyr", label: "Zephyr (Gemini Female)", gender: "female", edgeBnFallback: "bn-BD-NabanitaNeural" },
  { id: "Charon", label: "Charon (Gemini Male)", gender: "male", edgeBnFallback: "bn-BD-PradeepNeural" },
  { id: "Puck", label: "Puck (Gemini Male)", gender: "male", edgeBnFallback: "bn-BD-PradeepNeural" },
  { id: "Fenrir", label: "Fenrir (Gemini Male)", gender: "male", edgeBnFallback: "bn-BD-PradeepNeural" },
];

export const SAMPLE_COMMANDS = [
  {
    text: "জার্ভিস, আমার কম্পিউটারে নোটপ্যাড ওপেন করো।",
    label: "Bengali Command",
  },
  {
    text: "Jarvis, amar computer e Notepad open koro.",
    label: "Banglish Command",
  },
  {
    text: "Open Notepad.",
    label: "English Command",
  },
  {
    text: "জার্ভিস, বাংলায় কথা বলো।",
    label: "Switch to Bengali",
  },
  {
    text: "Jarvis, use female voice.",
    label: "Female Voice",
  },
  {
    text: "জার্ভিস, পুরুষ কণ্ঠে কথা বলো।",
    label: "Male Voice (BN)",
  },
  {
    text: "জার্ভিস, ভয়েস স্পিড একটু কমাও।",
    label: "Lower Speed (BN)",
  },
  {
    text: "Jarvis, turn microphone off.",
    label: "Mute Mic",
  },
];
