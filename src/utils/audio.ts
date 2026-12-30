import { JarvisSettings } from "../types";

export interface SpeakOptions {
  text: string;
  settings: JarvisSettings;
  onStart?: (engineLabel: string) => void;
  onLevel?: (level: number) => void;
  onEnd?: () => void;
}

let activeAudio: HTMLAudioElement | null = null;
let levelTimer: number | null = null;

export function stopSpeaking(): void {
  if (levelTimer !== null) {
    window.clearInterval(levelTimer);
    levelTimer = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = "";
    activeAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function resolveSelectedVoice(settings: JarvisSettings): string {
  if (settings.voiceGender === "custom" && settings.customVoiceName.trim()) {
    return settings.customVoiceName.trim();
  }
  if (settings.voiceGender === "female") {
    return settings.ttsVoice === "Zephyr" ? "Zephyr" : "Kore";
  }
  if (settings.voiceGender === "male") {
    return ["Puck", "Fenrir", "Charon"].includes(settings.ttsVoice)
      ? settings.ttsVoice
      : "Charon";
  }
  return settings.ttsVoice || "Charon";
}

function detectIsBengali(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

function speakWithBrowserFallback(
  text: string,
  settings: JarvisSettings,
  onStart?: (label: string) => void,
  onLevel?: (level: number) => void,
  onEnd?: () => void
): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }
  const utter = new SpeechSynthesisUtterance(text);
  const isBn = detectIsBengali(text);
  utter.lang = isBn ? "bn-BD" : "en-US";
  utter.rate = Math.max(0.6, Math.min(1.6, settings.voiceSpeed));
  utter.volume = Math.max(0.1, Math.min(1, settings.voiceVolume));

  const voices = window.speechSynthesis.getVoices();
  const preferredGender = settings.voiceGender === "female" ? "female" : "male";
  const matchingLang = voices.filter((v) =>
    isBn ? v.lang.toLowerCase().startsWith("bn") : v.lang.toLowerCase().startsWith("en")
  );
  if (matchingLang.length > 0) {
    const gendered = matchingLang.find((v) =>
      preferredGender === "female"
        ? /female|nabanita|tanishaa|zira|samantha|sonia|aria/i.test(v.name)
        : /male|pradeep|bashkar|david|ryan|guy|daniel/i.test(v.name)
    );
    utter.voice = gendered || matchingLang[0];
  }

  let tick = 0;
  utter.onstart = () => {
    onStart?.(isBn ? "Browser TTS (bn-BD fallback)" : "Browser TTS (en-US fallback)");
    levelTimer = window.setInterval(() => {
      tick += 1;
      onLevel?.(0.35 + Math.abs(Math.sin(tick * 0.45)) * 0.55);
    }, 80);
  };
  utter.onend = () => {
    if (levelTimer !== null) {
      window.clearInterval(levelTimer);
      levelTimer = null;
    }
    onLevel?.(0);
    onEnd?.();
  };
  utter.onerror = () => {
    if (levelTimer !== null) {
      window.clearInterval(levelTimer);
      levelTimer = null;
    }
    onLevel?.(0);
    onEnd?.();
  };
  window.speechSynthesis.speak(utter);
}

export async function speakText({
  text,
  settings,
  onStart,
  onLevel,
  onEnd,
}: SpeakOptions): Promise<string> {
  stopSpeaking();
  const trimmed = text.trim();
  if (!trimmed) {
    onEnd?.();
    return "";
  }

  if (settings.voiceEngine === "browser") {
    speakWithBrowserFallback(trimmed, settings, onStart, onLevel, onEnd);
    return "Browser SpeechSynthesis";
  }

  const chosenVoice = resolveSelectedVoice(settings);
  const isBn = detectIsBengali(trimmed) || settings.preferredLanguage === "bn";

  try {
    const res = await fetch("/api/jarvis/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: trimmed,
        voice: chosenVoice,
        gender: settings.voiceGender,
        language: isBn ? "bn-BD" : "en-US",
      }),
    });

    if (!res.ok) {
      speakWithBrowserFallback(trimmed, settings, onStart, onLevel, onEnd);
      return "Browser TTS fallback";
    }

    const data = await res.json();
    if (!data?.audioBase64) {
      speakWithBrowserFallback(trimmed, settings, onStart, onLevel, onEnd);
      return "Browser TTS fallback";
    }

    const audio = new Audio(`data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`);
    audio.volume = Math.max(0.1, Math.min(1, settings.voiceVolume));
    audio.playbackRate = Math.max(0.6, Math.min(1.6, settings.voiceSpeed));
    activeAudio = audio;

    let tick = 0;
    onStart?.(`Gemini TTS · ${data.voice || chosenVoice}`);
    levelTimer = window.setInterval(() => {
      tick += 1;
      onLevel?.(0.38 + Math.abs(Math.sin(tick * 0.52)) * 0.58);
    }, 65);

    audio.onended = () => {
      if (levelTimer !== null) {
        window.clearInterval(levelTimer);
        levelTimer = null;
      }
      activeAudio = null;
      onLevel?.(0);
      onEnd?.();
    };
    audio.onerror = () => {
      if (levelTimer !== null) {
        window.clearInterval(levelTimer);
        levelTimer = null;
      }
      activeAudio = null;
      speakWithBrowserFallback(trimmed, settings, onStart, onLevel, onEnd);
    };

    await audio.play();
    return `Gemini TTS · ${data.voice || chosenVoice}`;
  } catch {
    speakWithBrowserFallback(trimmed, settings, onStart, onLevel, onEnd);
    return "Browser TTS fallback";
  }
}
