import { Download, Mic, MicOff, Send, Settings2, Volume2, VolumeX } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { FloatingHud } from "./components/FloatingHud";
import { SettingsPanel } from "./components/SettingsPanel";
import { UpgradeExplorer } from "./components/UpgradeExplorer";
import {
  ChatMessage,
  DEFAULT_SETTINGS,
  HudState,
  JarvisSettings,
  SAMPLE_COMMANDS,
  SnapPosition,
} from "./types";
import { speakText, stopSpeaking } from "./utils/audio";

const STORAGE_KEY = "jarvis2_hud_settings_v1";

type ViewTab = "hud" | "package" | "guide";

function loadSettings(): JarvisSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [tab, setTab] = useState<ViewTab>("hud");
  const [settings, setSettings] = useState<JarvisSettings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hudState, setHudState] = useState<HudState>(() =>
    loadSettings().micEnabled ? "VOICE_ON" : "VOICE_OFF"
  );
  const [audioLevel, setAudioLevel] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [toast, setToast] = useState<string>("");

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  // Persist settings to localStorage whenever changed
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  // Keep HUD synced with mic toggle when idle
  useEffect(() => {
    if (!isRecording && !isSending && !previewing) {
      setHudState((prev) => {
        if (prev === "SPEAKING" || prev === "PROCESSING") return prev;
        return settings.micEnabled ? "VOICE_ON" : "VOICE_OFF";
      });
    }
  }, [settings.micEnabled, isRecording, isSending, previewing]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const showNotice = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? "" : cur));
    }, 3400);
  };

  const updateSettings = (patch: Partial<JarvisSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const snapHud = (pos: SnapPosition) => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const hudW = settings.hudSize === "compact" ? 274 : settings.hudSize === "large" ? 382 : 326;
    const hudH = settings.hudSize === "compact" ? 50 : settings.hudSize === "large" ? 66 : 58;
    const m = 24;
    const topSafe = 84;
    const coords: Record<SnapPosition, { x: number; y: number }> = {
      center: { x: Math.round((w - hudW) / 2), y: Math.round((h - hudH) / 2) },
      top: { x: Math.round((w - hudW) / 2), y: topSafe },
      bottom: { x: Math.round((w - hudW) / 2), y: h - hudH - m },
      top_left: { x: m, y: topSafe },
      top_right: { x: w - hudW - m, y: topSafe },
      bottom_left: { x: m, y: h - hudH - m },
      bottom_right: { x: w - hudW - m, y: h - hudH - m },
    };
    const next = coords[pos];
    updateSettings({ hudX: next.x, hudY: next.y });
  };

  const cleanupRecording = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    recorderRef.current = null;
    setIsRecording(false);
    setAudioLevel(0);
  };

  const runJarvisReply = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed) return;

    const userMsg: ChatMessage = {
      id: `${Date.now()}-u`,
      role: "user",
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsSending(true);
    setHudState("PROCESSING");

    try {
      const res = await fetch("/api/jarvis/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          settings,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Server error (${res.status})`);
      }

      // Apply REAL settings updates requested by voice/text command
      let nextSettings = settings;
      if (data.settingUpdates && Object.keys(data.settingUpdates).length > 0) {
        nextSettings = { ...settings, ...data.settingUpdates };
        setSettings(nextSettings);
        showNotice(`Updated: ${Object.keys(data.settingUpdates).join(", ")}`);
      }
      if (data.micAction === "off") {
        nextSettings = { ...nextSettings, micEnabled: false };
        setSettings(nextSettings);
        showNotice("Microphone turned OFF");
      } else if (data.micAction === "on") {
        nextSettings = { ...nextSettings, micEnabled: true };
        setSettings(nextSettings);
        showNotice("Microphone turned ON");
      }

      const replyText = String(data.reply || "");
      const botId = `${Date.now()}-j`;
      const botMsg: ChatMessage = {
        id: botId,
        role: "jarvis",
        text: replyText,
        detectedLanguage: data.detectedLanguage,
        intent: data.intent,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setMessages((prev) =>
        prev.map((m) => (m.id === userMsg.id ? { ...m, detectedLanguage: data.detectedLanguage } : m)).concat(botMsg)
      );

      setIsSending(false);

      if (autoSpeak && replyText) {
        setHudState("SPEAKING");
        const engineUsed = await speakText({
          text: replyText,
          settings: nextSettings,
          onStart: (label) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === botId ? { ...m, voiceUsed: label } : m))
            );
          },
          onLevel: (lvl) => setAudioLevel(lvl),
          onEnd: () => {
            setAudioLevel(0);
            setHudState(nextSettings.micEnabled ? "VOICE_ON" : "VOICE_OFF");
          },
        });
        if (engineUsed) {
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, voiceUsed: engineUsed } : m))
          );
        }
      } else {
        setHudState(nextSettings.micEnabled ? "VOICE_ON" : "VOICE_OFF");
      }
    } catch (err: any) {
      setIsSending(false);
      setHudState("ERROR");
      const msg = err?.message || "Failed to reach JARVIS backend.";
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-err`,
          role: "jarvis",
          text: msg,
          isError: true,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
      window.setTimeout(() => {
        setHudState(settings.micEnabled ? "VOICE_ON" : "VOICE_OFF");
      }, 3200);
    }
  };

  const stopAndTranscribe = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      cleanupRecording();
      setHudState(settings.micEnabled ? "VOICE_ON" : "VOICE_OFF");
    }
  };

  const startVoiceCapture = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setHudState("ERROR");
      showNotice("Microphone capture is unavailable in this browser.");
      return;
    }

    stopSpeaking();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      const dataArr = new Uint8Array(analyser.frequencyBinCount);
      const pumpLevel = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteTimeDomainData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) {
          const v = (dataArr[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / dataArr.length);
        setAudioLevel(Math.min(1, rms * 4.5));
        rafRef.current = requestAnimationFrame(pumpLevel);
      };
      pumpLevel();

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        cleanupRecording();
        if (blob.size < 400) {
          setHudState(settings.micEnabled ? "VOICE_ON" : "VOICE_OFF");
          return;
        }
        setHudState("PROCESSING");
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const res = String(reader.result || "");
              const idx = res.indexOf(",");
              resolve(idx >= 0 ? res.slice(idx + 1) : res);
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });

          const tr = await fetch("/api/jarvis/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audioBase64: base64, mimeType }),
          });
          const data = await tr.json();
          if (!tr.ok) throw new Error(data?.error || "Transcription failed.");
          const transcript = String(data.transcript || "").trim();
          if (transcript) {
            await runJarvisReply(transcript);
          } else {
            showNotice("No speech detected. Try again.");
            setHudState(settings.micEnabled ? "VOICE_ON" : "VOICE_OFF");
          }
        } catch (err: any) {
          setHudState("ERROR");
          showNotice(err?.message || "Could not transcribe audio.");
          window.setTimeout(() => {
            setHudState(settings.micEnabled ? "VOICE_ON" : "VOICE_OFF");
          }, 2600);
        }
      };

      recorder.start();
      setIsRecording(true);
      updateSettings({ micEnabled: true });
      setHudState("LISTENING");
    } catch {
      cleanupRecording();
      setHudState("ERROR");
      showNotice("Microphone permission denied. Allow mic access or type a command below.");
      window.setTimeout(() => {
        setHudState(settings.micEnabled ? "VOICE_ON" : "VOICE_OFF");
      }, 3000);
    }
  };

  // Single HUD microphone toggle: starts listening when idle, stops & transcribes when listening
  const handleHudMicClick = () => {
    if (hudState === "SPEAKING") {
      stopSpeaking();
      setAudioLevel(0);
      setHudState("VOICE_ON");
      return;
    }
    if (isRecording) {
      stopAndTranscribe();
      return;
    }
    if (!settings.micEnabled) {
      updateSettings({ micEnabled: true });
      setHudState("VOICE_ON");
      showNotice("Microphone ON — click again to speak");
      return;
    }
    startVoiceCapture();
  };

  const handlePreviewVoice = async () => {
    setPreviewing(true);
    setHudState("SPEAKING");
    const sample =
      settings.preferredLanguage === "en"
        ? "Hello. This is your selected JARVIS voice preview."
        : "নমস্কার, আমি জার্ভিস। আপনার নির্বাচিত কণ্ঠস্বর ও বাংলা উচ্চারণ এখন চালু আছে।";
    await speakText({
      text: sample,
      settings,
      onLevel: (l) => setAudioLevel(l),
      onEnd: () => {
        setPreviewing(false);
        setAudioLevel(0);
        setHudState(settings.micEnabled ? "VOICE_ON" : "VOICE_OFF");
      },
    });
  };

  const langTag = (code?: "bn" | "banglish" | "en") => {
    if (code === "bn") return "বাংলা";
    if (code === "banglish") return "Banglish";
    if (code === "en") return "English";
    return "";
  };

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100 flex flex-col relative overflow-x-hidden">
      {/* Subtle dark ambient vignette matching a calm desktop canvas */}
      <div
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 45% at 50% 24%, rgba(79,230,198,0.06), transparent 65%), radial-gradient(ellipse 45% 40% at 85% 15%, rgba(167,139,250,0.05), transparent 60%)",
        }}
      />

      {/* Top Bar Contract: [Brand title] — [3 concise nav links] — [1 primary action] */}
      <header className="relative z-30 border-b border-slate-800/80 bg-[#090b10]/85 backdrop-blur-md">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#hud"
            onClick={(e) => {
              e.preventDefault();
              setTab("hud");
            }}
            className="text-[17px] font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            JARVIS2-OS
          </a>

          <nav className="hidden sm:flex items-center gap-7 text-[13.5px] font-medium text-slate-400">
            <button
              type="button"
              onClick={() => setTab("hud")}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b ${
                tab === "hud"
                  ? "text-slate-100 border-teal-300"
                  : "border-transparent hover:text-slate-200"
              }`}
            >
              Live HUD
            </button>
            <button
              type="button"
              onClick={() => setTab("package")}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b ${
                tab === "package"
                  ? "text-slate-100 border-teal-300"
                  : "border-transparent hover:text-slate-200"
              }`}
            >
              Full Repo Files
            </button>
            <button
              type="button"
              onClick={() => setTab("guide")}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b ${
                tab === "guide"
                  ? "text-slate-100 border-teal-300"
                  : "border-transparent hover:text-slate-200"
              }`}
            >
              Setup Guide
            </button>
          </nav>

          <a
            href="/api/upgrade/download"
            className="inline-flex items-center gap-2 rounded-lg bg-slate-100 text-slate-950 px-3.5 py-2 text-[12.5px] font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download JARVIS2-OS.zip
          </a>
        </div>
      </header>

      {/* Mobile tab strip */}
      <div className="sm:hidden relative z-30 flex items-center gap-4 px-6 py-2.5 border-b border-slate-800/80 text-[13px] font-medium">
        {(
          [
            { id: "hud", label: "Live HUD" },
            { id: "package", label: "Package" },
            { id: "guide", label: "Guide" },
          ] as Array<{ id: ViewTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`whitespace-nowrap ${
              tab === item.id ? "text-teal-300" : "text-slate-400"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main className="relative z-10 flex-1">
        {tab === "hud" && (
          <div className="max-w-[960px] mx-auto px-6 pt-10 pb-14 flex flex-col items-center">
            {/* Calm introductory desktop area where the Dynamic Island HUD floats */}
            <div className="text-center max-w-xl mb-28 sm:mb-32">
              <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-slate-100 text-balance">
                Floating voice HUD with Bengali &amp; Gemini control
              </h1>
              <p className="text-[14.5px] text-slate-400 mt-2.5 leading-relaxed">
                Drag the black capsule anywhere on screen. Click its microphone to speak in
                Bengali, Banglish, or English, or click its gear icon to open bilingual settings.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12.5px] text-slate-500">
                <span>Voice: {settings.voiceGender} ({settings.ttsVoice})</span>
                <span aria-hidden="true">·</span>
                <span>Language: {settings.preferredLanguage.toUpperCase()}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Speed: {settings.voiceSpeed.toFixed(2)}x</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Volume: {Math.round(settings.voiceVolume * 100)}%</span>
              </div>
            </div>

            {/* Interactive Voice & Text Command Workbench */}
            <section className="w-full max-w-[780px] rounded-xl bg-[#0e1118]/95 border border-slate-800/90 overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
              <div className="px-5 py-3 border-b border-slate-800/80 flex items-center justify-between gap-3">
                <div className="text-[13px] font-medium text-slate-200">
                  Command Console
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !autoSpeak;
                      setAutoSpeak(next);
                      if (!next) stopSpeaking();
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] transition-colors whitespace-nowrap ${
                      autoSpeak
                        ? "text-teal-300 bg-teal-400/10"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                    title="Toggle spoken TTS replies"
                  >
                    {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    {autoSpeak ? "Voice Output On" : "Muted"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] text-slate-300 hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    Settings
                  </button>
                </div>
              </div>

              {/* Conversation transcript */}
              <div className="px-5 py-5 min-h-[190px] max-h-[300px] overflow-y-auto space-y-4">
                {messages.length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-[13.5px] text-slate-400">
                      Try a Bengali, Banglish, or English command below, or tap the HUD microphone.
                    </p>
                    <p className="font-bn text-[13px] text-slate-500 mt-1">
                      উদাহরণ: &ldquo;জার্ভিস, বাংলায় কথা বলো&rdquo; অথবা &ldquo;জার্ভিস, পুরুষ কণ্ঠে কথা বলো&rdquo;
                    </p>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl px-4 py-2.5 text-[14px] leading-relaxed font-bn ${
                          m.role === "user"
                            ? "bg-[#1b2232] text-slate-100"
                            : m.isError
                            ? "bg-rose-500/10 border border-rose-400/25 text-rose-200"
                            : "bg-white/[0.03] border border-slate-800 text-slate-100"
                        }`}
                      >
                        {m.text}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 px-1">
                        <span>{m.role === "user" ? "You" : "JARVIS"}</span>
                        {m.detectedLanguage && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{langTag(m.detectedLanguage)}</span>
                          </>
                        )}
                        {m.intent === "settings_update" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-teal-400">Settings updated</span>
                          </>
                        )}
                        {m.voiceUsed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{m.voiceUsed}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{m.timestamp}</span>
                      </div>
                    </div>
                  ))
                )}
                <div ref={feedEndRef} />
              </div>

              {/* Sample command buttons */}
              <div className="px-5 pb-3 flex flex-wrap gap-1.5">
                {SAMPLE_COMMANDS.map((cmd) => (
                  <button
                    key={cmd.text}
                    type="button"
                    disabled={isSending}
                    onClick={() => runJarvisReply(cmd.text)}
                    className="px-2.5 py-1 rounded-md text-[12px] bg-[#141824] text-slate-300 border border-slate-800/80 hover:border-slate-600 hover:text-white transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {cmd.label}
                  </button>
                ))}
              </div>

              {/* Input bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runJarvisReply(input);
                }}
                className="px-4 py-3 border-t border-slate-800/80 bg-[#0b0e14] flex items-center gap-2.5"
              >
                <button
                  type="button"
                  onClick={handleHudMicClick}
                  aria-label={isRecording ? "Stop listening" : "Start listening"}
                  className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    isRecording
                      ? "bg-teal-400/20 text-teal-200 border border-teal-300/60"
                      : settings.micEnabled
                      ? "bg-[#151a26] text-slate-300 hover:text-teal-200 border border-slate-800"
                      : "bg-rose-500/15 text-rose-300 border border-rose-400/30"
                  }`}
                >
                  {settings.micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Speak or type in বাংলা, Banglish, or English..."
                  className="flex-1 bg-transparent text-[14px] font-bn text-slate-100 placeholder:text-slate-500 focus:outline-none py-2"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || isSending}
                  aria-label="Send command"
                  className="h-10 px-4 rounded-lg bg-teal-400 text-slate-950 text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-teal-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </section>
          </div>
        )}

        {tab === "package" && <UpgradeExplorer />}

        {tab === "guide" && (
          <div className="max-w-[820px] mx-auto px-6 pt-10 pb-20 space-y-10">
            <div>
              <h1 className="text-[28px] font-semibold text-slate-100 tracking-tight">
                Installation &amp; Upgrade Guide
              </h1>
              <p className="text-[14.5px] text-slate-400 mt-2 leading-relaxed">
                Apply the verified upgrade directly to your existing Windows{" "}
                <span className="font-mono text-slate-200">JARVIS2-OS</span> folder without losing any
                features, keys, plugins, or memory.
              </p>
            </div>

            {/* Visual reference card */}
            <div className="rounded-xl bg-[#0f121a] border border-slate-800/80 p-5 flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="rounded-lg bg-[#090b10] p-4 flex items-center justify-center shrink-0">
                <img
                  src="/assets/aistudio/image_135415f2.png"
                  alt="Attached floating HUD design reference"
                  referrerPolicy="no-referrer"
                  className="h-12 w-auto object-contain"
                />
              </div>
              <div>
                <div className="text-[14px] font-semibold text-slate-100">
                  Design Reference Applied
                </div>
                <p className="text-[13.5px] text-slate-400 mt-1 leading-relaxed">
                  The new PyQt6 <span className="font-mono text-slate-200">DynamicIslandHUD</span> and the live
                  capsule above match the dark pill silhouette, cyan-to-pink 5-bar equalizer, top shimmer line,
                  and circular gear button — adding a crisp microphone control and bilingual state labels.
                </p>
              </div>
            </div>

            <ol className="space-y-6 text-[14px] text-slate-300 leading-relaxed">
              <li className="pb-6 border-b border-slate-800/70">
                <div className="font-semibold text-slate-100 mb-1.5">1. Download Complete JARVIS2-OS.zip</div>
                <p className="text-slate-400">
                  Click <span className="text-slate-200 font-medium">Download JARVIS2-OS.zip</span> in the top bar.
                  It keeps the exact original GitHub repository structure (208 files) with all fixes applied
                  directly inside existing source files (<span className="font-mono text-slate-300">ui.py</span>,{" "}
                  <span className="font-mono text-slate-300">main.py</span>,{" "}
                  <span className="font-mono text-slate-300">ui_settings.py</span>,{" "}
                  <span className="font-mono text-slate-300">config/settings.py</span>,{" "}
                  <span className="font-mono text-slate-300">app/ai_providers.py</span>,{" "}
                  <span className="font-mono text-slate-300">voice/tts.py</span>) plus{" "}
                  <span className="font-mono text-slate-300">ALL_INSTALLATION_REQUIREMENTS.bat</span>.
                </p>
              </li>
              <li className="pb-6 border-b border-slate-800/70">
                <div className="font-semibold text-slate-100 mb-1.5">2. Run ALL_INSTALLATION_REQUIREMENTS.bat Once</div>
                <pre className="mt-2 rounded-lg bg-[#0f121a] border border-slate-800 px-4 py-3 font-mono text-[12.5px] text-teal-200 overflow-x-auto">
                  ALL_INSTALLATION_REQUIREMENTS.bat
                </pre>
                <p className="text-slate-400 mt-2">
                  Detects Python, verifies pip, installs dependencies from <span className="font-mono text-slate-300">requirements.txt</span>{" "}
                  plus <span className="font-mono text-slate-300">edge-tts</span> (Bengali neural voices), probes microphone
                  input devices, checks optional <span className="font-mono text-slate-300">ffmpeg</span>, and saves a full
                  log to <span className="font-mono text-slate-300">installation_log.txt</span>.
                </p>
              </li>
              <li>
                <div className="font-semibold text-slate-100 mb-1.5">3. Launch with run_jarvis.bat</div>
                <pre className="mt-2 rounded-lg bg-[#0f121a] border border-slate-800 px-4 py-3 font-mono text-[12.5px] text-teal-200 overflow-x-auto">
                  run_jarvis.bat
                </pre>
                <p className="text-slate-400 mt-2">
                  Starts with only the black top-center Notch HUD visible (original main menu &amp; top JARVIS label
                  hidden cleanly in the background). Use <span className="text-slate-200 font-medium">Show Menu / Hide</span>{" "}
                  on the HUD anytime, test your mic &amp; Bengali voice in Settings, and save Gemini/Grok/Custom API keys
                  persistently to <span className="font-mono text-slate-300">%APPDATA%\JARVIS2-OS\config.json</span> (DPAPI-protected).
                </p>
              </li>
            </ol>
          </div>
        )}
      </main>

      {/* Always-on-top live draggable Floating HUD */}
      <FloatingHud
        hudState={hudState}
        audioLevel={audioLevel}
        settings={settings}
        onToggleMic={handleHudMicClick}
        onOpenSettings={() => setSettingsOpen(true)}
        onPositionChange={(x, y) => updateSettings({ hudX: x, hudY: y })}
        onDoubleClick={() => setTab("hud")}
      />

      {/* Bilingual Settings Drawer */}
      <SettingsPanel
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onUpdate={updateSettings}
        onSnapHud={snapHud}
        onPreviewVoice={handlePreviewVoice}
        onReset={() => {
          setSettings(DEFAULT_SETTINGS);
          showNotice("Defaults restored");
        }}
        previewing={previewing}
      />

      {/* Subtle transient notice */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#171c28] border border-slate-700/80 text-[12.5px] text-slate-100 shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
