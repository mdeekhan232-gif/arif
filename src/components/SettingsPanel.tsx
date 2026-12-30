import { Play, RotateCcw, X } from "lucide-react";
import React from "react";
import {
  AiProvider,
  HudLabelLang,
  HudSize,
  JarvisSettings,
  PreferredLanguage,
  SnapPosition,
  VOICE_OPTIONS,
  VoiceGender,
} from "../types";

interface SettingsPanelProps {
  open: boolean;
  settings: JarvisSettings;
  onClose: () => void;
  onUpdate: (patch: Partial<JarvisSettings>) => void;
  onSnapHud: (pos: SnapPosition) => void;
  onPreviewVoice: () => void;
  onReset: () => void;
  previewing: boolean;
}

const FieldHeader: React.FC<{ title: string; bn: string }> = ({ title, bn }) => (
  <div className="mb-2.5">
    <div className="text-[14px] font-semibold text-slate-100 leading-snug">{title}</div>
    <p className="font-bn text-[12.5px] text-slate-400 leading-relaxed mt-0.5">{bn}</p>
  </div>
);

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  open,
  settings,
  onClose,
  onUpdate,
  onSnapHud,
  onPreviewVoice,
  onReset,
  previewing,
}) => {
  if (!open) return null;

  const snapButtons: Array<{ id: SnapPosition; label: string }> = [
    { id: "top_left", label: "Top Left" },
    { id: "top", label: "Top" },
    { id: "top_right", label: "Top Right" },
    { id: "center", label: "Center" },
    { id: "bottom_left", label: "Bottom Left" },
    { id: "bottom", label: "Bottom" },
    { id: "bottom_right", label: "Bottom Right" },
  ];

  const handleGenderChange = (gender: VoiceGender) => {
    const patch: Partial<JarvisSettings> = { voiceGender: gender };
    if (gender === "female" && !["Kore", "Zephyr"].includes(settings.ttsVoice)) {
      patch.ttsVoice = "Kore";
    } else if (gender === "male" && !["Charon", "Puck", "Fenrir"].includes(settings.ttsVoice)) {
      patch.ttsVoice = "Charon";
    } else if (gender === "default") {
      patch.ttsVoice = "Charon";
    }
    onUpdate(patch);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="JARVIS2-OS Settings"
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] h-full bg-[#0e1118] border-l border-slate-800/90 flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-800/90 flex items-center justify-between">
          <div>
            <h2 className="text-[17px] font-semibold text-slate-100">Settings</h2>
            <p className="font-bn text-[12.5px] text-slate-400 mt-0.5">
              JARVIS-এর ভাষা, কণ্ঠস্বর, AI মডেল ও HUD নিয়ন্ত্রণ করুন
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Bilingual Options */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
          {/* Language */}
          <section className="pb-6 border-b border-slate-800/70">
            <FieldHeader
              title="Language"
              bn="বাংলা বা ইংরেজিতে JARVIS-এর সঙ্গে কথা বলার ভাষা নির্বাচন করুন।"
            />
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#141824] rounded-lg">
              {(
                [
                  { id: "auto", label: "Auto" },
                  { id: "bn", label: "বাংলা" },
                  { id: "en", label: "English" },
                ] as Array<{ id: PreferredLanguage; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdate({
                      preferredLanguage: opt.id,
                      autoLanguageDetect: opt.id === "auto",
                    })
                  }
                  className={`py-2 px-3 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
                    opt.id === "bn" ? "font-bn" : ""
                  } ${
                    settings.preferredLanguage === opt.id
                      ? "bg-[#22283a] text-teal-200"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* Auto Language Detection */}
          <section className="pb-6 border-b border-slate-800/70 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-slate-100">Auto Language Detection</div>
              <p className="font-bn text-[12.5px] text-slate-400 leading-relaxed mt-0.5">
                তুমি যে ভাষায় কথা বলবে, JARVIS সেই ভাষা বুঝে উত্তর দেওয়ার চেষ্টা করবে।
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoLanguageDetect}
              onClick={() =>
                onUpdate({
                  autoLanguageDetect: !settings.autoLanguageDetect,
                  preferredLanguage: !settings.autoLanguageDetect ? "auto" : settings.preferredLanguage,
                })
              }
              className={`relative shrink-0 mt-1 h-6 w-11 rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300/60 ${
                settings.autoLanguageDetect ? "bg-teal-400" : "bg-slate-700"
              }`}
            >
              <span
                className={`block h-4.5 w-4.5 rounded-full bg-slate-950 transition-transform duration-150 ${
                  settings.autoLanguageDetect ? "translate-x-[22px]" : "translate-x-[3px]"
                }`}
              />
            </button>
          </section>

          {/* Voice Type */}
          <section className="pb-6 border-b border-slate-800/70">
            <FieldHeader
              title="Voice Type"
              bn="JARVIS পুরুষ বা নারী কণ্ঠে কথা বলবে, সেটি নির্বাচন করুন।"
            />
            <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#141824] rounded-lg mb-3">
              {(
                [
                  { id: "female", label: "Female" },
                  { id: "male", label: "Male" },
                  { id: "default", label: "Default" },
                  { id: "custom", label: "Custom" },
                ] as Array<{ id: VoiceGender; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleGenderChange(opt.id)}
                  className={`py-2 px-2 rounded-md text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    settings.voiceGender === opt.id
                      ? "bg-[#22283a] text-teal-200"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {settings.voiceGender === "custom" ? (
              <input
                type="text"
                value={settings.customVoiceName}
                onChange={(e) => onUpdate({ customVoiceName: e.target.value })}
                placeholder="e.g. bn-BD-NabanitaNeural or Kore"
                className="w-full rounded-lg bg-[#141824] border border-slate-700/80 px-3 py-2 text-[13px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-teal-400/70"
              />
            ) : (
              <select
                value={settings.ttsVoice}
                onChange={(e) => onUpdate({ ttsVoice: e.target.value })}
                aria-label="Select Gemini voice"
                className="w-full rounded-lg bg-[#141824] border border-slate-700/80 px-3 py-2 text-[13px] text-slate-100 focus:outline-none focus:border-teal-400/70"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} · Fallback: {v.edgeBnFallback}
                  </option>
                ))}
              </select>
            )}

            <div className="mt-3 flex items-center justify-between gap-3">
              <select
                value={settings.voiceEngine}
                onChange={(e) =>
                  onUpdate({
                    voiceEngine: e.target.value as JarvisSettings["voiceEngine"],
                  })
                }
                aria-label="Voice engine"
                className="flex-1 rounded-lg bg-[#141824] border border-slate-700/80 px-3 py-2 text-[12.5px] text-slate-200 focus:outline-none focus:border-teal-400/70"
              >
                <option value="gemini">Gemini 3.8 TTS (Default)</option>
                <option value="browser">Browser Speech Fallback</option>
                <option value="edgetts">EdgeTTS (Desktop bn-BD config)</option>
              </select>

              <button
                type="button"
                onClick={onPreviewVoice}
                disabled={previewing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-400/15 text-teal-200 border border-teal-300/35 px-3.5 py-2 text-[12.5px] font-medium hover:bg-teal-400/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {previewing ? "Playing..." : "Preview Voice"}
              </button>
            </div>
          </section>

          {/* Voice Speed */}
          <section className="pb-6 border-b border-slate-800/70">
            <div className="flex items-start justify-between gap-4">
              <FieldHeader
                title="Voice Speed"
                bn="JARVIS কত দ্রুত কথা বলবে তা নিয়ন্ত্রণ করুন।"
              />
              <span className="font-mono-tabular text-[13px] text-teal-300 shrink-0">
                {settings.voiceSpeed.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.05}
              value={settings.voiceSpeed}
              onChange={(e) => onUpdate({ voiceSpeed: parseFloat(e.target.value) })}
              className="w-full accent-teal-400 cursor-pointer"
            />
          </section>

          {/* Voice Volume */}
          <section className="pb-6 border-b border-slate-800/70">
            <div className="flex items-start justify-between gap-4">
              <FieldHeader
                title="Voice Volume"
                bn="JARVIS-এর কথার শব্দ কত জোরে হবে তা নিয়ন্ত্রণ করুন।"
              />
              <span className="font-mono-tabular text-[13px] text-teal-300 shrink-0">
                {Math.round(settings.voiceVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={settings.voiceVolume}
              onChange={(e) => onUpdate({ voiceVolume: parseFloat(e.target.value) })}
              className="w-full accent-teal-400 cursor-pointer"
            />
          </section>

          {/* Microphone */}
          <section className="pb-6 border-b border-slate-800/70 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-slate-100">Microphone</div>
              <p className="font-bn text-[12.5px] text-slate-400 leading-relaxed mt-0.5">
                JARVIS-এর ভয়েস কমান্ড শোনা চালু বা বন্ধ করুন।
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.micEnabled}
              onClick={() => onUpdate({ micEnabled: !settings.micEnabled })}
              className={`relative shrink-0 mt-1 h-6 w-11 rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300/60 ${
                settings.micEnabled ? "bg-teal-400" : "bg-slate-700"
              }`}
            >
              <span
                className={`block h-4.5 w-4.5 rounded-full bg-slate-950 transition-transform duration-150 ${
                  settings.micEnabled ? "translate-x-[22px]" : "translate-x-[3px]"
                }`}
              />
            </button>
          </section>

          {/* AI Provider */}
          <section className="pb-6 border-b border-slate-800/70">
            <FieldHeader
              title="AI Provider"
              bn="JARVIS কোন AI মডেল ব্যবহার করবে তা নির্বাচন করুন।"
            />
            <select
              value={settings.aiProvider}
              onChange={(e) => onUpdate({ aiProvider: e.target.value as AiProvider })}
              aria-label="AI Provider"
              className="w-full rounded-lg bg-[#141824] border border-slate-700/80 px-3 py-2 text-[13px] text-slate-100 focus:outline-none focus:border-teal-400/70"
            >
              <option value="gemini">Google Gemini (Live + Multilingual Voice)</option>
              <option value="openai">OpenAI (Desktop app/ai_providers.py)</option>
              <option value="anthropic">Anthropic Claude (Desktop provider)</option>
              <option value="groq">Groq (Fast cloud provider)</option>
              <option value="ollama">Ollama (Local offline provider)</option>
            </select>
          </section>

          {/* Floating HUD */}
          <section className="space-y-4">
            <FieldHeader
              title="Floating HUD"
              bn="ডেস্কটপের ভাসমান HUD-এর আকার ও অবস্থান পরিবর্তন করুন।"
            />

            <div>
              <div className="text-[12px] text-slate-400 mb-1.5">HUD Size</div>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#141824] rounded-lg">
                {(["compact", "default", "large"] as HudSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onUpdate({ hudSize: sz })}
                    className={`py-1.5 px-3 rounded-md text-[12.5px] font-medium capitalize transition-colors ${
                      settings.hudSize === sz
                        ? "bg-[#22283a] text-teal-200"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[12px] text-slate-400 mb-1.5">HUD Status Labels</div>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#141824] rounded-lg">
                {(
                  [
                    { id: "en", label: "English" },
                    { id: "bn", label: "বাংলা" },
                    { id: "both", label: "Bilingual" },
                  ] as Array<{ id: HudLabelLang; label: string }>
                ).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onUpdate({ hudLabelLang: l.id })}
                    className={`py-1.5 px-3 rounded-md text-[12.5px] font-medium transition-colors ${
                      l.id === "bn" ? "font-bn" : ""
                    } ${
                      settings.hudLabelLang === l.id
                        ? "bg-[#22283a] text-teal-200"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[12px] text-slate-400 mb-1">
                <span>HUD Opacity</span>
                <span className="font-mono-tabular text-slate-300">{settings.hudOpacity}%</span>
              </div>
              <input
                type="range"
                min={55}
                max={100}
                step={1}
                value={settings.hudOpacity}
                onChange={(e) => onUpdate({ hudOpacity: parseInt(e.target.value, 10) })}
                className="w-full accent-teal-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="text-[12px] text-slate-400 mb-1.5">Snap Position</div>
              <div className="flex flex-wrap gap-1.5">
                {snapButtons.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onSnapHud(b.id)}
                    className="px-2.5 py-1.5 rounded-md text-[12px] bg-[#141824] text-slate-300 border border-slate-800 hover:border-slate-600 hover:text-white transition-colors whitespace-nowrap"
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-800/90 flex items-center justify-between">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 text-[12.5px] text-slate-400 hover:text-slate-200 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-teal-400 text-slate-950 text-[13px] font-semibold hover:bg-teal-300 transition-colors"
          >
            Done
          </button>
        </div>
      </aside>
    </div>
  );
};
