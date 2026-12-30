"""Bengali, English & Banglish language engine + Voice Settings Controller.

Upgrades JARVIS2-OS without removing or replacing any existing provider,
tool, command, or automation:
  1. Detects Bengali (বাংলা script), Banglish (Romanized Bengali), or English.
  2. Builds dynamic multilingual system prompt instructions (replaces the
     hardcoded "Always speak English" block in main.py and app/ai_providers.py).
  3. Parses natural voice commands (English / Bengali / Banglish) to update
     real settings in config/api_keys.json with confirmation & safety checks.
  4. Maps Male / Female / Default / Custom voice preferences to supported
     Gemini Live voices and automatic Bengali EdgeTTS fallbacks when local
     engines (like English-only Piper ONNX) cannot pronounce Bengali.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

BENGALI_UNICODE_RE = re.compile(r"[\u0980-\u09FF]")

# High-signal Romanized Bengali (Banglish) vocabulary
BANGLISH_TOKENS = {
    "amar", "ami", "tumi", "tomar", "apni", "apnar", "koro", "korbo", "kore",
    "korun", "dao", "din", "bolo", "bolun", "bolcho", "kotha", "bangla",
    "banglay", "english", "ingreji", "chalu", "bondho", "kholo", "open",
    "komao", "komiye", "barao", "bariye", "ektu", "onek", "bhalo", "valo",
    "kemon", "acho", "achen", "ki", "kono", "keno", "kothay", "kokhon",
    "ekhon", "pore", "ajke", "kalke", "dorkar", "lagbe", "parbe", "parba",
    "shono", "shuncho", "dakho", "dekho", "korte", "chai", "chaitesi",
    "purush", "chele", "meye", "nari", "mohila", "kontho", "awaz", "voice",
    "speed", "volume", "shobdo", "asthe", "jore", "druto", "taratari",
    "mic", "microphone", "setting", "settings", "change", "bodlao",
}

BANGLISH_STRICT_TOKENS = {
    "amar", "ami", "tumi", "tomar", "apni", "apnar", "koro", "korbo", "kore",
    "korun", "dao", "din", "bolo", "bolun", "bolcho", "kotha", "bangla",
    "banglay", "ingreji", "chalu", "bondho", "kholo", "komao", "komiye",
    "barao", "bariye", "ektu", "onek", "bhalo", "valo", "kemon", "acho",
    "achen", "kono", "keno", "kothay", "kokhon", "ekhon", "ajke", "kalke",
    "dorkar", "lagbe", "parbe", "parba", "shono", "shuncho", "dakho", "dekho",
    "korte", "chai", "chaitesi", "purush", "chele", "meye", "nari", "mohila",
    "kontho", "awaz", "shobdo", "asthe", "jore", "druto", "taratari", "bodlao",
}

# Supported Gemini Live / TTS prebuilt voices (verified names only)
GEMINI_VOICE_MAP = {
    "male": "Charon",
    "female": "Kore",
    "default": "Charon",
}

# Microsoft EdgeTTS neural Bengali voices (free, no API key required)
EDGETTS_BENGALI_VOICES = {
    "female": "bn-BD-NabanitaNeural",
    "male": "bn-BD-PradeepNeural",
    "default": "bn-BD-NabanitaNeural",
}

EDGETTS_ENGLISH_VOICES = {
    "female": "en-GB-SoniaNeural",
    "male": "en-GB-RyanNeural",
    "default": "en-GB-RyanNeural",
}


def detect_language(text: str) -> str:
    """Return 'bn' (Bengali script), 'banglish' (Romanized Bengali), or 'en'."""
    s = str(text or "").strip()
    if not s:
        return "en"
    bn_chars = len(BENGALI_UNICODE_RE.findall(s))
    if bn_chars >= 2 or (len(s) <= 8 and bn_chars >= 1):
        return "bn"

    words = re.findall(r"[a-zA-Z]+", s.lower())
    if not words:
        return "en"
    strict_hits = sum(1 for w in words if w in BANGLISH_STRICT_TOKENS)
    if strict_hits >= 1 and (strict_hits >= 2 or len(words) <= 5):
        return "banglish"
    if strict_hits / max(1, len(words)) >= 0.25:
        return "banglish"
    return "en"


def build_multilingual_system_instruction(cfg: dict[str, Any]) -> str:
    """Build dynamic language block replacing the hardcoded English-only rule."""
    preferred = str(cfg.get("preferred_language", "auto") or "auto").strip().lower()
    auto_detect = bool(cfg.get("auto_language_detect", True))

    if preferred == "bn":
        rule = (
            "Respond naturally in clear, polite Bengali (বাংলা স্ক্রিপ্ট). "
            "Use natural everyday Bangladeshi/West Bengal Bengali phrasing. "
            "When referencing technical terms, app names, or commands (like Notepad, Chrome, PDF), "
            "you may keep them readable naturally inside Bengali sentences."
        )
    elif preferred == "en":
        rule = (
            "Respond in clear, composed, refined English unless the user explicitly "
            "asks you to switch to Bengali."
        )
    else:
        mode = "enabled" if auto_detect else "balanced"
        rule = (
            f"Auto Language Detection is {mode}. Match the user's language naturally:\n"
            "- If the user writes or speaks Bengali (বাংলা), reply naturally in Bengali (বাংলা).\n"
            "- If the user writes Banglish (Bengali written in English letters, e.g. 'amar computer e Notepad open koro'), "
            "understand the Bengali intent and reply naturally in Bengali (বাংলা).\n"
            "- If the user speaks or writes English, reply in concise refined English.\n"
            "- If the user mixes Bengali and English, reply naturally in Bengali with familiar technical terms kept intact.\n"
            "- Switch languages seamlessly whenever the user switches."
        )

    return (
        "[MULTILINGUAL LANGUAGE PROTOCOL — BENGALI / ENGLISH / BANGLISH]\n"
        f"{rule}\n"
        "For Bengali responses, keep sentences crisp and natural for spoken TTS pronunciation. "
        "Address the user respectfully without robotic filler.\n\n"
    )


def resolve_tts_voice(
    cfg: dict[str, Any],
    text: str,
) -> dict[str, str]:
    """Select the best compatible voice and engine for the target text language.

    If the user chose an engine that cannot pronounce Bengali (such as the
    local English-only Piper ``jarvis-high.onnx`` model), automatically fall
    back to EdgeTTS with a natural neural Bengali voice instead of speaking
    unintelligible output.
    """
    lang = detect_language(text)
    preferred = str(cfg.get("preferred_language", "auto") or "auto").lower()
    want_bn = lang in ("bn", "banglish") or preferred == "bn"

    gender = str(cfg.get("voice_gender", "default") or "default").lower()
    if gender not in ("male", "female", "default", "custom"):
        gender = "default"

    selected_engine = str(cfg.get("tts_engine", "gemini") or "gemini").lower()
    custom_voice = str(cfg.get("custom_tts_voice", "") or "").strip()

    if gender == "custom" and custom_voice:
        return {
            "engine": selected_engine,
            "voice": custom_voice,
            "language": "bn-BD" if want_bn else "en-GB",
            "fallback_used": "false",
        }

    # Local English-only engines cannot speak Bengali accurately -> auto fallback to EdgeTTS bn-BD
    if want_bn and selected_engine in ("onnx", "piper", "kokoro", "sapi", "sapi5"):
        bn_voice = EDGETTS_BENGALI_VOICES.get(gender, EDGETTS_BENGALI_VOICES["default"])
        return {
            "engine": "edgetts",
            "voice": bn_voice,
            "language": "bn-BD",
            "fallback_used": "true",
        }

    if selected_engine in ("edgetts", "edge"):
        table = EDGETTS_BENGALI_VOICES if want_bn else EDGETTS_ENGLISH_VOICES
        return {
            "engine": "edgetts",
            "voice": table.get(gender, table["default"]),
            "language": "bn-BD" if want_bn else "en-GB",
            "fallback_used": "false",
        }

    # Default: Gemini Live / Gemini TTS
    voice = GEMINI_VOICE_MAP.get(gender, GEMINI_VOICE_MAP["default"])
    return {
        "engine": "gemini",
        "voice": voice,
        "language": "bn-BD" if want_bn else "en-US",
        "fallback_used": "false",
    }


@dataclass
class SettingsCommandResult:
    matched: bool
    updates: dict[str, Any] = field(default_factory=dict)
    reply: str = ""
    requires_confirmation: bool = False
    ambiguous: bool = False
    mic_action: Optional[str] = None  # "on" | "off"


def parse_voice_settings_command(
    text: str,
    current_cfg: Optional[dict[str, Any]] = None,
) -> SettingsCommandResult:
    """Interpret natural English, Bengali, or Banglish voice commands that modify settings."""
    cfg = current_cfg or {}
    raw = str(text or "").strip()
    low = raw.lower()
    lang = detect_language(raw)
    bn_mode = lang in ("bn", "banglish") or str(cfg.get("preferred_language", "auto")) == "bn"

    # Security guard — refuse silent changes to sensitive/security settings
    if any(k in low for k in ("permission", "security", "api key", "password", "পারমিশন", "সিকিউরিটি", "পাসওয়ার্ড", "এপিআই কী")):
        return SettingsCommandResult(
            matched=True,
            requires_confirmation=True,
            reply=(
                "নিরাপত্তা-সংক্রান্ত সেটিংস পরিবর্তনের আগে আপনার নিশ্চিতকরণ প্রয়োজন। দয়া করে সেটিংস প্যানেল থেকে পরিবর্তন করুন।"
                if bn_mode
                else "Security-sensitive settings require manual confirmation. Please update them in Settings."
            ),
        )

    # Language switching
    if re.search(r"(switch|change|set|speak).*(bengali|bangla)|(বাংলায়|বাংলা তে|বাংলা).*(কথা|বল|সেট|কর)|(bangla|banglay).*(kotha|bolo|switch|set)", low):
        return SettingsCommandResult(
            matched=True,
            updates={"preferred_language": "bn", "auto_language_detect": False},
            reply="ঠিক আছে, এখন থেকে বাংলায় কথা বলবো।",
        )
    if re.search(r"(switch|change|set|speak).*(english)|(ইংরেজিতে|ইংরেজি).*(কথা|বল|সেট|কর)|(english|ingreji).*(kotha|bolo|switch|set)", low):
        return SettingsCommandResult(
            matched=True,
            updates={"preferred_language": "en", "auto_language_detect": False},
            reply="Understood. I will respond in English from now on.",
        )
    if re.search(r"(auto|automatic).*(language|detect)|(অটো|স্বয়ংক্রিয়).*(ভাষা|ডিটেক্ট)", low):
        return SettingsCommandResult(
            matched=True,
            updates={"preferred_language": "auto", "auto_language_detect": True},
            reply=(
                "ঠিক আছে, অটো ল্যাঙ্গুয়েজ ডিটেকশন চালু করা হয়েছে।"
                if bn_mode
                else "Auto language detection is now enabled."
            ),
        )

    # Voice gender selection
    if re.search(r"(female|woman|girl).*(voice)|(নারী|মহিলা|মেয়ে).*(কণ্ঠ|ভয়েস)|(meye|nari|mohila).*(voice|kontho|awaz)", low):
        return SettingsCommandResult(
            matched=True,
            updates={"voice_gender": "female", "tts_voice": "Kore", "voice_name": "Kore"},
            reply=(
                "ঠিক আছে, নারী কণ্ঠস্বর নির্বাচন করা হয়েছে।"
                if bn_mode
                else "Switched to the female voice."
            ),
        )
    if re.search(r"(male|man|boy).*(voice)|(পুরুষ|ছেলে).*(কণ্ঠ|ভয়েস)|(purush|chele).*(voice|kontho|awaz)", low):
        return SettingsCommandResult(
            matched=True,
            updates={"voice_gender": "male", "tts_voice": "Charon", "voice_name": "Charon"},
            reply=(
                "ঠিক আছে, পুরুষ কণ্ঠস্বর নির্বাচন করা হয়েছে।"
                if bn_mode
                else "Switched to the male voice."
            ),
        )
    if re.search(r"default.*voice|ডিফল্ট.*(কণ্ঠ|ভয়েস)", low):
        return SettingsCommandResult(
            matched=True,
            updates={"voice_gender": "default", "tts_voice": "Charon", "voice_name": "Charon"},
            reply=(
                "ঠিক আছে, ডিফল্ট কণ্ঠস্বর ফিরিয়ে আনা হয়েছে।"
                if bn_mode
                else "Restored the default voice."
            ),
        )

    # Microphone ON / OFF
    if re.search(r"(turn|switch|mute).*(mic|microphone).*(off)|(mute yourself)|(মাইক্রোফোন|মাইক).*(বন্ধ|মিউট)|(mic|microphone).*(bondho|off|mute)", low):
        return SettingsCommandResult(
            matched=True,
            mic_action="off",
            reply="মাইক্রোফোন বন্ধ করা হয়েছে।" if bn_mode else "Microphone turned off.",
        )
    if re.search(r"(turn|switch|unmute).*(mic|microphone).*(on)|(unmute)|(মাইক্রোফোন|মাইক).*(চালু|অন|আনমিউট)|(mic|microphone).*(chalu|on)", low):
        return SettingsCommandResult(
            matched=True,
            mic_action="on",
            reply="মাইক্রোফোন চালু করা হয়েছে।" if bn_mode else "Microphone turned on.",
        )

    # AI Provider switching
    if re.search(r"(change|switch|use|set).*(ai|provider|model).*(gemini)|(জেমিনি).*(ব্যবহার|সেট|কর)", low):
        return SettingsCommandResult(
            matched=True,
            updates={"ai_provider": "gemini"},
            reply="AI প্রোভাইডার হিসেবে Gemini নির্বাচন করা হয়েছে।" if bn_mode else "AI provider switched to Gemini.",
        )
    if re.search(r"(change|switch|use|set).*(ai|provider|model).*(openai|gpt)", low):
        return SettingsCommandResult(
            matched=True,
            updates={"ai_provider": "openai"},
            reply="AI প্রোভাইডার হিসেবে OpenAI নির্বাচন করা হয়েছে।" if bn_mode else "AI provider switched to OpenAI.",
        )
    if re.search(r"(change|switch|use|set).*(ai|provider|model).*(ollama|local)", low):
        return SettingsCommandResult(
            matched=True,
            updates={"ai_provider": "ollama"},
            reply="AI প্রোভাইডার হিসেবে Ollama নির্বাচন করা হয়েছে।" if bn_mode else "AI provider switched to Ollama.",
        )

    # Voice speed adjustments
    cur_speed = float(cfg.get("voice_speed", 1.0) or 1.0)
    if re.search(r"(slow|slower|decrease|lower|reduce).*(speed|voice)|(স্পিড|গতি).*(কমাও|ধীর|কম)|(speed|goti).*(komao|kom)", low):
        new_speed = round(max(0.6, cur_speed - 0.15), 2)
        return SettingsCommandResult(
            matched=True,
            updates={"voice_speed": new_speed},
            reply=(
                f"ভয়েস স্পিড কমিয়ে {new_speed}x করা হয়েছে।"
                if bn_mode
                else f"Voice speed reduced to {new_speed}x."
            ),
        )
    if re.search(r"(fast|faster|increase|raise).*(speed|voice)|(স্পিড|গতি).*(বাড়াও|দ্রুত|বেশি)|(speed|goti).*(barao|beshi)", low):
        new_speed = round(min(1.6, cur_speed + 0.15), 2)
        return SettingsCommandResult(
            matched=True,
            updates={"voice_speed": new_speed},
            reply=(
                f"ভয়েস স্পিড বাড়িয়ে {new_speed}x করা হয়েছে।"
                if bn_mode
                else f"Voice speed increased to {new_speed}x."
            ),
        )

    # Voice volume adjustments
    cur_vol = float(cfg.get("voice_volume", 1.0) or 1.0)
    if re.search(r"(lower|decrease|reduce|quieter).*(volume|voice)|(ভলিউম|শব্দ|আওয়াজ).*(কমাও|কম)|(volume|awaz).*(komao|kom)", low):
        new_vol = round(max(0.1, cur_vol - 0.15), 2)
        return SettingsCommandResult(
            matched=True,
            updates={"voice_volume": new_vol},
            reply=(
                f"ভয়েস ভলিউম কমিয়ে {int(new_vol * 100)}% করা হয়েছে।"
                if bn_mode
                else f"Voice volume lowered to {int(new_vol * 100)}%."
            ),
        )
    if re.search(r"(raise|increase|louder).*(volume|voice)|(ভলিউম|শব্দ|আওয়াজ).*(বাড়াও|বেশি|জোরে)|(volume|awaz).*(barao|jore)", low):
        new_vol = round(min(1.0, cur_vol + 0.15), 2)
        return SettingsCommandResult(
            matched=True,
            updates={"voice_volume": new_vol},
            reply=(
                f"ভয়েস ভলিউম বাড়িয়ে {int(new_vol * 100)}% করা হয়েছে।"
                if bn_mode
                else f"Voice volume raised to {int(new_vol * 100)}%."
            ),
        )

    # Ambiguous voice change request
    if re.fullmatch(r"(change|switch)\s+(the\s+)?voice\.?|ভয়েস\s+পরিবর্তন\s+করো।?", low):
        return SettingsCommandResult(
            matched=True,
            ambiguous=True,
            reply=(
                "আপনি কি পুরুষ নাকি নারী কণ্ঠস্বর চান? অথবা বাংলা/ইংরেজি ভাষা পরিবর্তন করতে চান?"
                if bn_mode
                else "Would you like a male or female voice, or a different language?"
            ),
        )

    return SettingsCommandResult(matched=False)


def apply_settings_to_config(
    updates: dict[str, Any],
    config_path: Path,
) -> dict[str, Any]:
    """Persist settings updates into config/api_keys.json without removing existing keys."""
    data: dict[str, Any] = {}
    try:
        if config_path.exists():
            parsed = json.loads(config_path.read_text(encoding="utf-8"))
            if isinstance(parsed, dict):
                data = parsed
    except Exception:
        data = {}

    data.update(updates)
    config_path.parent.mkdir(parents=True, exist_ok=True)
    config_path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    return data
