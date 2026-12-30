# JARVIS2-OS Upgrade Guide — Floating HUD, Bengali Voice & Gemini Integration

## What Was Inspected in `Chivaspro/JARVIS2-OS`
- **Main UI & Floating Panels (`ui.py`)**: `MainWindow` hosts the floating arc-reactor header, `_toggle_mute()`, `_open_full_settings()`, `_toggle_command_window()`, and `_apply_state()`.
- **Settings Dialog (`ui_settings.py`)**: `SettingsWindow` provides tabs for `GENERAL`, `VOICE`, `PERSONALITY`, `AUTOMATION`, `PERMISSIONS`, `AI`, `PLUGINS`, `DIAG`, `LAYOUT`, `WEB`, `MEMORY`, `3D`, `VIDEO`, `IMAGE`, `SYSTEM`.
- **Hardcoded English-Only Block (`main.py` lines 1947–1954)**: Explicitly forced `"Always speak English... no matter what language the user writes or speaks"`.
- **Secondary Provider Prompt (`app/ai_providers.py` lines 97 & 112)**: Hardcoded `"Always answer in English."` for OpenAI/Anthropic/Groq/Ollama.
- **Voice Providers (`voice/providers_config.py` & `voice/tts.py`)**: Supports `gemini`, `edgeTts`, `piperOnnx` (`config/voices/jarvis-high.onnx`, English-only), `kokoro`, `elevenLabs`, `fishAudio`, and `sapi`.

## Quick Installation (Windows)
1. Extract this upgrade package into a temporary folder next to your existing `JARVIS2-OS` folder.
2. Run the safe, idempotent patcher (creates `.bak` backups automatically):
   ```powershell
   python apply_upgrade.py "C:\path\to\JARVIS2-OS"
   ```
3. Launch JARVIS2-OS with the included startup script (automatically installs `edge-tts` if missing for Bengali fallback):
   ```powershell
   run_jarvis_upgraded.bat
   ```

## New & Modified Files
- **`ui_floating_hud.py`** *(new)*: Compact black macOS Dynamic Island-inspired PyQt6 floating capsule with real-time 5-bar equalizer, English/Bengali state labels, mic toggle button wired to `MainWindow._toggle_mute()`, settings gear wired to `MainWindow._open_full_settings()`, smooth drag-anywhere repositioning, persisted `hud_x` / `hud_y`, and right-click snap menu (center, top, bottom, all 4 corners).
- **`voice/bengali_multilingual.py`** *(new)*: Bengali / Banglish / English language detection, dynamic multilingual prompt builder, voice command settings parser (with confirmation guards for sensitive settings), and Gemini/EdgeTTS voice routing (`bn-BD-NabanitaNeural` female, `bn-BD-PradeepNeural` male).
- **`main.py`** *(surgically patched)*: Replaces hardcoded English-only `lang_ctx` and intercepts real voice settings commands inside `_on_text_command`.
- **`app/ai_providers.py`** *(surgically patched)*: Replaces `"Always answer in English."` with multilingual instructions.
- **`ui.py`** *(surgically patched)*: Attaches `DynamicIslandHUD` and forwards `_apply_state` + live microphone audio levels while preserving all existing panels and hotkeys.
- **`config/api_keys.json`** *(additive merge)*: Adds `preferred_language`, `auto_language_detect`, `voice_gender`, `custom_tts_voice`, `hud_size`, `hud_label_lang`, `hud_opacity`, `hud_x`, `hud_y`.

## New Optional Python Dependency
- `edge-tts` (installed automatically by `run_jarvis_upgraded.bat`) — provides free neural Bengali fallback voices (`bn-BD-NabanitaNeural` female & `bn-BD-PradeepNeural` male) when local Piper ONNX or Windows SAPI lacks Bengali pronunciation.

## Notes & Known Limitations
- **Local Piper ONNX (`jarvis-high.onnx`)**: The bundled ONNX model is trained on English only. When Bengali or Banglish text is routed while `piperOnnx` is active, `voice/bengali_multilingual.py` automatically falls back to Microsoft EdgeTTS (`bn-BD-NabanitaNeural` / `bn-BD-PradeepNeural`) so speech stays natural and intelligible.
- **Windows SAPI5**: Most Windows installs do not include a Bengali SAPI voice pack by default; EdgeTTS handles Bengali automatically if SAPI is selected.
- **Gemini Live API Voices**: Existing `JARVIS2-OS` uses Gemini Live prebuilt voices (`Charon`, `Puck`, `Kore`, `Fenrir`, `Aoede`); custom cloned voices require an external provider (ElevenLabs / Fish Audio).
- **Security Guard**: Voice commands that attempt to change API keys, permissions, or security settings are deliberately blocked from silent auto-update and request manual confirmation inside Settings.
