import { GoogleGenAI } from "@google/genai";
import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const app = express();
app.use(express.json({ limit: "25mb" }));

// Server-side Gemini clients (shared module scope)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

// Speech transcription and Gemini TTS require v1beta
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const BENGALI_CHAR_RE = /[\u0980-\u09FF]/g;
const BANGLISH_STRICT = new Set([
  "amar", "ami", "tumi", "tomar", "apni", "apnar", "koro", "korbo", "kore",
  "korun", "dao", "din", "bolo", "bolun", "bolcho", "kotha", "bangla",
  "banglay", "ingreji", "chalu", "bondho", "kholo", "komao", "komiye",
  "barao", "bariye", "ektu", "onek", "bhalo", "valo", "kemon", "acho",
  "achen", "kono", "keno", "kothay", "kokhon", "ekhon", "ajke", "kalke",
  "dorkar", "lagbe", "parbe", "parba", "shono", "shuncho", "dakho", "dekho",
  "korte", "chai", "chaitesi", "purush", "chele", "meye", "nari", "mohila",
  "kontho", "awaz", "shobdo", "asthe", "jore", "druto", "taratari", "bodlao",
]);

function detectLanguage(text: string): "bn" | "banglish" | "en" {
  const s = String(text || "").trim();
  if (!s) return "en";
  const bnMatches = s.match(BENGALI_CHAR_RE) || [];
  if (bnMatches.length >= 2 || (s.length <= 8 && bnMatches.length >= 1)) return "bn";
  const words = s.toLowerCase().match(/[a-z]+/g) || [];
  if (!words.length) return "en";
  const hits = words.filter((w) => BANGLISH_STRICT.has(w)).length;
  if (hits >= 1 && (hits >= 2 || words.length <= 5)) return "banglish";
  if (hits / words.length >= 0.25) return "banglish";
  return "en";
}

interface SettingUpdates {
  preferredLanguage?: "auto" | "bn" | "en";
  autoLanguageDetect?: boolean;
  voiceGender?: "female" | "male" | "default" | "custom";
  ttsVoice?: string;
  voiceSpeed?: number;
  voiceVolume?: number;
  aiProvider?: "gemini" | "openai" | "anthropic" | "groq" | "ollama";
  hudLabelLang?: "en" | "bn" | "both";
  hudSize?: "compact" | "default" | "large";
}

interface SettingsCmdResult {
  matched: boolean;
  updates: SettingUpdates;
  micAction: "on" | "off" | null;
  requiresConfirmation: boolean;
  ambiguous: boolean;
  reply: string;
}

function parseVoiceSettingsCommand(
  text: string,
  settings: Record<string, any>
): SettingsCmdResult {
  const raw = String(text || "").trim();
  const low = raw.toLowerCase();
  const lang = detectLanguage(raw);
  const bn = lang !== "en" || settings.preferredLanguage === "bn";

  if (/(permission|security|api key|password|পারমিশন|সিকিউরিটি|পাসওয়ার্ড|এপিআই কী)/i.test(low)) {
    return {
      matched: true,
      updates: {},
      micAction: null,
      requiresConfirmation: true,
      ambiguous: false,
      reply: bn
        ? "নিরাপত্তা-সংক্রান্ত সেটিংস পরিবর্তনের আগে আপনার নিশ্চিতকরণ প্রয়োজন। দয়া করে সেটিংস প্যানেল থেকে পরিবর্তন করুন।"
        : "Security-sensitive settings require manual confirmation. Please update them in Settings.",
    };
  }

  if (/(switch|change|set|speak).*(bengali|bangla)|(বাংলায়|বাংলা তে|বাংলা).*(কথা|বল|সেট|কর)|(bangla|banglay).*(kotha|bolo|switch|set)/i.test(low)) {
    return {
      matched: true,
      updates: { preferredLanguage: "bn", autoLanguageDetect: false },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: "ঠিক আছে, এখন থেকে বাংলায় কথা বলবো।",
    };
  }

  if (/(switch|change|set|speak).*(english)|(ইংরেজিতে|ইংরেজি).*(কথা|বল|সেট|কর)|(english|ingreji).*(kotha|bolo|switch|set)/i.test(low)) {
    return {
      matched: true,
      updates: { preferredLanguage: "en", autoLanguageDetect: false },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: "Understood. I will respond in English from now on.",
    };
  }

  if (/(auto|automatic).*(language|detect)|(অটো|স্বয়ংক্রিয়).*(ভাষা|ডিটেক্ট)/i.test(low)) {
    return {
      matched: true,
      updates: { preferredLanguage: "auto", autoLanguageDetect: true },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? "ঠিক আছে, অটো ল্যাঙ্গুয়েজ ডিটেকশন চালু করা হয়েছে।"
        : "Auto language detection is now enabled.",
    };
  }

  if (/(female|woman|girl).*(voice)|(নারী|মহিলা|মেয়ে).*(কণ্ঠ|ভয়েস)|(meye|nari|mohila).*(voice|kontho|awaz)/i.test(low)) {
    return {
      matched: true,
      updates: { voiceGender: "female", ttsVoice: "Kore" },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? "ঠিক আছে, নারী কণ্ঠস্বর (Kore) নির্বাচন করা হয়েছে।"
        : "Switched to the female voice (Kore).",
    };
  }

  if (/(male|man|boy).*(voice)|(পুরুষ|ছেলে).*(কণ্ঠ|ভয়েস)|(purush|chele).*(voice|kontho|awaz)/i.test(low)) {
    return {
      matched: true,
      updates: { voiceGender: "male", ttsVoice: "Charon" },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? "ঠিক আছে, পুরুষ কণ্ঠস্বর (Charon) নির্বাচন করা হয়েছে।"
        : "Switched to the male voice (Charon).",
    };
  }

  if (/default.*voice|ডিফল্ট.*(কণ্ঠ|ভয়েস)/i.test(low)) {
    return {
      matched: true,
      updates: { voiceGender: "default", ttsVoice: "Charon" },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? "ঠিক আছে, ডিফল্ট কণ্ঠস্বর ফিরিয়ে আনা হয়েছে।"
        : "Restored the default voice.",
    };
  }

  if (/(turn|switch|mute).*(mic|microphone).*(off)|(mute yourself)|(মাইক্রোফোন|মাইক).*(বন্ধ|মিউট)|(mic|microphone).*(bondho|off|mute)/i.test(low)) {
    return {
      matched: true,
      updates: {},
      micAction: "off",
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn ? "মাইক্রোফোন বন্ধ করা হয়েছে।" : "Microphone turned off.",
    };
  }

  if (/(turn|switch|unmute).*(mic|microphone).*(on)|(unmute)|(মাইক্রোফোন|মাইক).*(চালু|অন|আনমিউট)|(mic|microphone).*(chalu|on)/i.test(low)) {
    return {
      matched: true,
      updates: {},
      micAction: "on",
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn ? "মাইক্রোফোন চালু করা হয়েছে।" : "Microphone turned on.",
    };
  }

  if (/(change|switch|use|set).*(ai|provider|model).*(gemini)|(জেমিনি).*(ব্যবহার|সেট|কর)/i.test(low)) {
    return {
      matched: true,
      updates: { aiProvider: "gemini" },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? "AI প্রোভাইডার হিসেবে Gemini নির্বাচন করা হয়েছে।"
        : "AI provider switched to Gemini.",
    };
  }

  if (/(change|switch|use|set).*(ai|provider|model).*(openai|gpt)/i.test(low)) {
    return {
      matched: true,
      updates: { aiProvider: "openai" },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? "AI প্রোভাইডার হিসেবে OpenAI (JARVIS2-OS ডেস্কটপ কনফিগ) নির্বাচন করা হয়েছে।"
        : "AI provider set to OpenAI.",
    };
  }

  if (/(change|switch|use|set).*(ai|provider|model).*(ollama|local)/i.test(low)) {
    return {
      matched: true,
      updates: { aiProvider: "ollama" },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? "AI প্রোভাইডার হিসেবে Ollama (লোকাল) নির্বাচন করা হয়েছে।"
        : "AI provider set to Ollama.",
    };
  }

  const curSpeed = Number(settings.voiceSpeed ?? 1.0);
  if (/(slow|slower|decrease|lower|reduce).*(speed|voice)|(স্পিড|গতি).*(কমাও|ধীর|কম)|(speed|goti).*(komao|kom)/i.test(low)) {
    const next = Math.round(Math.max(0.6, curSpeed - 0.15) * 100) / 100;
    return {
      matched: true,
      updates: { voiceSpeed: next },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? `ভয়েস স্পিড কমিয়ে ${next}x করা হয়েছে।`
        : `Voice speed reduced to ${next}x.`,
    };
  }

  if (/(fast|faster|increase|raise).*(speed|voice)|(স্পিড|গতি).*(বাড়াও|দ্রুত|বেশি)|(speed|goti).*(barao|beshi)/i.test(low)) {
    const next = Math.round(Math.min(1.6, curSpeed + 0.15) * 100) / 100;
    return {
      matched: true,
      updates: { voiceSpeed: next },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? `ভয়েস স্পিড বাড়িয়ে ${next}x করা হয়েছে।`
        : `Voice speed increased to ${next}x.`,
    };
  }

  const curVol = Number(settings.voiceVolume ?? 1.0);
  if (/(lower|decrease|reduce|quieter).*(volume|voice)|(ভলিউম|শব্দ|আওয়াজ).*(কমাও|কম)|(volume|awaz).*(komao|kom)/i.test(low)) {
    const next = Math.round(Math.max(0.1, curVol - 0.15) * 100) / 100;
    return {
      matched: true,
      updates: { voiceVolume: next },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? `ভয়েস ভলিউম কমিয়ে ${Math.round(next * 100)}% করা হয়েছে।`
        : `Voice volume lowered to ${Math.round(next * 100)}%.`,
    };
  }

  if (/(raise|increase|louder).*(volume|voice)|(ভলিউম|শব্দ|আওয়াজ).*(বাড়াও|বেশি|জোরে)|(volume|awaz).*(barao|jore)/i.test(low)) {
    const next = Math.round(Math.min(1.0, curVol + 0.15) * 100) / 100;
    return {
      matched: true,
      updates: { voiceVolume: next },
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
      reply: bn
        ? `ভয়েস ভলিউম বাড়িয়ে ${Math.round(next * 100)}% করা হয়েছে।`
        : `Voice volume raised to ${Math.round(next * 100)}%.`,
    };
  }

  if (/^(change|switch)\s+(the\s+)?voice\.?$|^ভয়েস\s+পরিবর্তন\s+করো।?$/i.test(low)) {
    return {
      matched: true,
      updates: {},
      micAction: null,
      requiresConfirmation: false,
      ambiguous: true,
      reply: bn
        ? "আপনি কি পুরুষ নাকি নারী কণ্ঠস্বর চান? অথবা বাংলা/ইংরেজি ভাষা পরিবর্তন করতে চান?"
        : "Would you like a male or female voice, or a different language?",
    };
  }

  return {
    matched: false,
    updates: {},
    micAction: null,
    requiresConfirmation: false,
    ambiguous: false,
    reply: "",
  };
}

// POST /api/jarvis/chat — Multilingual AI & voice settings command handler
app.post("/api/jarvis/chat", async (req, res) => {
  try {
    const { message, settings = {}, history = [] } = req.body || {};
    const userText = String(message || "").trim();
    if (!userText) {
      return res.status(400).json({ error: "Message is required." });
    }

    const detected = detectLanguage(userText);

    // 1. Check real voice/text settings commands first (zero latency, deterministic)
    const cmd = parseVoiceSettingsCommand(userText, settings);
    if (cmd.matched) {
      return res.json({
        detectedLanguage: detected,
        reply: cmd.reply,
        intent: cmd.requiresConfirmation
          ? "security_guard"
          : cmd.ambiguous
          ? "clarification"
          : "settings_update",
        settingUpdates: cmd.updates,
        micAction: cmd.micAction,
        requiresConfirmation: cmd.requiresConfirmation,
        ambiguous: cmd.ambiguous,
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: "Gemini API key is not configured on the server. Check Settings > Secrets.",
      });
    }

    const preferred = String(settings.preferredLanguage || "auto");
    const autoDetect = Boolean(settings.autoLanguageDetect ?? true);

    let langInstruction = "";
    if (preferred === "bn") {
      langInstruction =
        "Always reply naturally in clear Bengali (বাংলা স্ক্রিপ্ট). Keep technical app names like Notepad or Chrome readable.";
    } else if (preferred === "en") {
      langInstruction =
        "Always reply in concise, composed English unless the user explicitly asks to switch to Bengali.";
    } else {
      langInstruction =
        `Auto Language Detection is ${autoDetect ? "ON" : "balanced"}. ` +
        "If the user writes Bengali (বাংলা), reply naturally in Bengali (বাংলা). " +
        "If the user writes Banglish (Bengali in English letters like 'amar computer e Notepad open koro'), " +
        "understand the Bengali meaning and reply naturally in Bengali (বাংলা). " +
        "If the user writes English, reply in concise composed English. " +
        "For mixed Bengali-English commands, reply naturally in Bengali.";
    }

    const systemInstruction =
      "You are JARVIS, a calm, composed personal desktop AI assistant for JARVIS2-OS. " +
      "Keep replies concise (1-2 crisp sentences suitable for spoken TTS playback). " +
      "If the user asks to launch a desktop app or perform a local OS action (like opening Notepad, Chrome, or checking CPU), " +
      "confirm the action naturally in their language — noting subtly only if needed that desktop automation executes inside the local JARVIS2-OS Windows client. " +
      "Never pretend to be a chatbot; stay helpful, direct, and natural.\n\n" +
      langInstruction;

    const historyLines = Array.isArray(history)
      ? history
          .slice(-6)
          .map((h: any) => `${h.role === "user" ? "User" : "JARVIS"}: ${String(h.text || "")}`)
          .join("\n")
      : "";

    const promptInput = historyLines
      ? `${historyLines}\nUser: ${userText}\nJARVIS:`
      : userText;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: promptInput,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: "low" },
      store: false,
    });

    const reply = (interaction.output_text || "").trim();
    if (!reply) {
      return res.status(502).json({ error: "Gemini returned an empty response." });
    }

    return res.json({
      detectedLanguage: detected,
      reply,
      intent: "assistant_reply",
      settingUpdates: {},
      micAction: null,
      requiresConfirmation: false,
      ambiguous: false,
    });
  } catch (err: any) {
    console.error("Error in /api/jarvis/chat:", err);
    return res.status(500).json({
      error: err?.message || "Failed to generate JARVIS response.",
    });
  }
});

// POST /api/jarvis/transcribe — Transcribe recorded mic audio (Bengali/English/Banglish)
app.post("/api/jarvis/transcribe", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: "Gemini API key is not configured on the server. Check Settings > Secrets.",
      });
    }
    const { audioBase64, mimeType = "audio/webm" } = req.body || {};
    if (!audioBase64 || typeof audioBase64 !== "string") {
      return res.status(400).json({ error: "Audio payload is required." });
    }

    const interaction = await audioAi.interactions.create({
      model: "gemini-3.5-transcribe",
      input: [
        {
          type: "audio",
          data: audioBase64,
          mime_type: String(mimeType).split(";")[0] || "audio/webm",
        },
        {
          type: "text",
          text: "Transcribe this spoken command accurately. Preserve Bengali script if spoken in Bengali, or English if spoken in English. Return only the transcript.",
        },
      ],
      store: false,
    });

    const transcript = (interaction.output_text || "").trim();
    return res.json({
      transcript,
      detectedLanguage: detectLanguage(transcript),
    });
  } catch (err: any) {
    console.error("Error in /api/jarvis/transcribe:", err);
    return res.status(500).json({
      error: err?.message || "Audio transcription failed.",
    });
  }
});

// POST /api/jarvis/tts — Real Gemini 3.8 TTS returning WAV audio
const SUPPORTED_VOICES = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);

app.post("/api/jarvis/tts", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: "Gemini API key is not configured. Using browser voice fallback.",
        fallback: true,
      });
    }

    const { text, voice = "Charon", gender = "default", language } = req.body || {};
    const spoken = String(text || "").trim();
    if (!spoken) {
      return res.status(400).json({ error: "Text is required for speech synthesis." });
    }

    let selectedVoice = String(voice || "").trim();
    if (!SUPPORTED_VOICES.has(selectedVoice)) {
      selectedVoice = gender === "female" ? "Kore" : "Charon";
    }

    const detected = detectLanguage(spoken);
    const bcpLang =
      language || (detected === "bn" || detected === "banglish" ? "bn-BD" : "en-US");

    const interaction = await audioAi.interactions.create({
      model: "gemini-3.8-flash-lite-tts",
      input: [
        {
          type: "text",
          text: spoken,
          annotations: [
            {
              type: "speech_metadata",
              style:
                bcpLang.startsWith("bn")
                  ? "Clear, natural, warm Bengali assistant pronunciation"
                  : "Calm, crisp, composed executive assistant",
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [
          {
            language: bcpLang,
            voice: selectedVoice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      return res.status(502).json({
        error: "TTS returned no audio data.",
        fallback: true,
      });
    }

    return res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
      voice: selectedVoice,
      language: bcpLang,
      engine: "gemini-3.8-flash-lite-tts",
    });
  } catch (err: any) {
    console.error("Error in /api/jarvis/tts:", err);
    return res.status(500).json({
      error: err?.message || "Gemini TTS synthesis failed.",
      fallback: true,
    });
  }
});

// GET /api/upgrade/files — Serve complete upgraded JARVIS2-OS repo tree + key modified source files
app.get("/api/upgrade/files", (_req, res) => {
  try {
    const repoRoot = path.resolve(__dirname, "JARVIS2-OS");
    if (!fs.existsSync(repoRoot)) {
      return res.status(404).json({ error: "JARVIS2-OS repository folder not found." });
    }

    const keyRelPaths = [
      "ALL_INSTALLATION_REQUIREMENTS.bat",
      "run_jarvis.bat",
      "requirements.txt",
      "config/settings.py",
      "app/ai_providers.py",
      "config/api_keys.json",
    ];

    const files: Array<{ path: string; size: number; content: string; language: string }> = [];
    for (const rel of keyRelPaths) {
      const full = path.join(repoRoot, rel);
      if (!fs.existsSync(full)) continue;
      const ext = path.extname(rel).toLowerCase();
      const language =
        ext === ".py"
          ? "python"
          : ext === ".json"
          ? "json"
          : ext === ".bat"
          ? "batch"
          : ext === ".md"
          ? "markdown"
          : "text";
      let content = fs.readFileSync(full, "utf-8");
      if (rel === "config/api_keys.json") {
        // Mask any key fields safely before displaying
        try {
          const parsed = JSON.parse(content);
          for (const k of Object.keys(parsed)) {
            if (/key|token|secret/i.test(k) && parsed[k]) parsed[k] = "***";
          }
          content = JSON.stringify(parsed, null, 2);
        } catch {
          // keep raw
        }
      }
      files.push({
        path: rel,
        size: fs.statSync(full).size,
        content,
        language,
      });
    }

    const tree: string[] = [];
    const walkTree = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "__pycache__" || entry.name.endsWith(".pyc")) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkTree(full);
        } else if (entry.isFile()) {
          tree.push(path.relative(repoRoot, full).replace(/\\/g, "/"));
        }
      }
    };
    walkTree(repoRoot);
    tree.sort();

    const zipPath = path.resolve(__dirname, "public/downloads/JARVIS2-OS.zip");
    const zipSize = fs.existsSync(zipPath) ? fs.statSync(zipPath).size : 0;

    return res.json({
      files,
      tree,
      totalFiles: tree.length,
      zipSize,
      downloadUrl: "/api/upgrade/download",
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to read JARVIS2-OS repository." });
  }
});

// GET /api/upgrade/download — Download complete GitHub-style JARVIS2-OS.zip
app.get("/api/upgrade/download", (_req, res) => {
  const zipPath = path.resolve(__dirname, "public/downloads/JARVIS2-OS.zip");
  if (!fs.existsSync(zipPath)) {
    return res.status(404).json({ error: "JARVIS2-OS.zip archive not found." });
  }
  return res.download(zipPath, "JARVIS2-OS.zip");
});

// Vite middleware in development, static dist/ in production
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`JARVIS2-OS Floating HUD server listening on http://localhost:${PORT}`);
  });
}

startServer();
