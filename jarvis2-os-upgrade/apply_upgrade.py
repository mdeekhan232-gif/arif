"""Safe, idempotent upgrade installer for an existing JARVIS2-OS installation.

Usage:
    python apply_upgrade.py "C:\\path\\to\\JARVIS2-OS"

What it preserves:
  - Keeps ALL original JARVIS2-OS backend logic, tools, commands, APIs,
    integrations, memory, vision, computer automation, and hotkeys.
  - Saves a timestamped .bak copy of every file it edits before patching.
  - Copies ui_floating_hud.py and voice/bengali_multilingual.py into the repo.
  - Applies exact surgical patches to:
      1. main.py            (replaces hardcoded English-only lang_ctx + hooks voice settings commands)
      2. app/ai_providers.py(replaces hardcoded "Always answer in English." system prompt)
      3. ui.py              (attaches DynamicIslandHUD to MainWindow while preserving all existing panels)
      4. config/api_keys.json (merges additive defaults without overwriting user keys)
"""
from __future__ import annotations

import json
import shutil
import sys
from datetime import datetime
from pathlib import Path

UPGRADE_DIR = Path(__file__).resolve().parent


def backup_file(path: Path, backup_dir: Path) -> None:
    backup_dir.mkdir(parents=True, exist_ok=True)
    rel = path.name
    dst = backup_dir / f"{rel}.bak"
    if path.exists() and not dst.exists():
        shutil.copy2(path, dst)


def patch_main_py(target: Path, backup_dir: Path) -> bool:
    p = target / "main.py"
    if not p.exists():
        print(f"[SKIP] {p} not found")
        return False
    text = p.read_text(encoding="utf-8", errors="replace")
    if "build_multilingual_system_instruction" in text:
        print("[OK]   main.py already patched")
        return True

    old_lang = (
        '        lang_ctx = (\n'
        '            "[LANGUAGE — HIGHEST PRIORITY]\\n"\n'
        '            "Always speak English. Every reply is in clear refined English, "\n'
        '            "no matter what language the user writes or speaks, what memory "\n'
        '            "says, or what language a tool result is in. Never switch "\n'
        '            "languages mid-conversation. This overrides any other language "\n'
        '            "instruction.\\n\\n"\n'
        '        )'
    )
    new_lang = (
        '        try:\n'
        '            from voice.bengali_multilingual import build_multilingual_system_instruction\n'
        '            lang_ctx = build_multilingual_system_instruction(_cfg)\n'
        '        except Exception:\n'
        '            lang_ctx = (\n'
        '                "[LANGUAGE]\\n"\n'
        '                "Reply naturally in Bengali, Banglish (understood as Bengali), or English "\n'
        '                "matching the user\'s language.\\n\\n"\n'
        '            )'
    )

    old_cmd = '    def _on_text_command(self, text: str):\n'
    new_cmd = (
        '    def _on_text_command(self, text: str):\n'
        '        # Voice/text settings controller (Bengali, Banglish, English)\n'
        '        try:\n'
        '            from voice.bengali_multilingual import parse_voice_settings_command, apply_settings_to_config\n'
        '            _sc_cfg = _read_cached_json(API_CONFIG_PATH) or {}\n'
        '            _sc = parse_voice_settings_command(str(text), _sc_cfg)\n'
        '            if _sc.matched:\n'
        '                if _sc.mic_action == "off" and not self.ui.muted:\n'
        '                    self.ui.muted = True\n'
        '                elif _sc.mic_action == "on" and self.ui.muted:\n'
        '                    self.ui.muted = False\n'
        '                if _sc.updates and not _sc.requires_confirmation:\n'
        '                    apply_settings_to_config(_sc.updates, Path(API_CONFIG_PATH))\n'
        '                    if "voice_gender" in _sc.updates or "tts_voice" in _sc.updates or "preferred_language" in _sc.updates:\n'
        '                        self.request_reconnect(keep_context=False, reason="voice/language setting")\n'
        '                self.ui.write_log(f"JARVIS: {_sc.reply}")\n'
        '                return\n'
        '        except Exception:\n'
        '            pass\n'
    )

    changed = False
    if old_lang in text:
        text = text.replace(old_lang, new_lang, 1)
        changed = True
    else:
        print("[WARN] main.py lang_ctx marker not matched verbatim — inspect manually.")

    if old_cmd in text and "parse_voice_settings_command" not in text:
        text = text.replace(old_cmd, new_cmd, 1)
        changed = True

    if changed:
        backup_file(p, backup_dir)
        p.write_text(text, encoding="utf-8")
        print("[DONE] Patched main.py (multilingual Bengali/Banglish/English + voice settings commands)")
    return changed


def patch_ai_providers(target: Path, backup_dir: Path) -> bool:
    p = target / "app" / "ai_providers.py"
    if not p.exists():
        print(f"[SKIP] {p} not found")
        return False
    text = p.read_text(encoding="utf-8", errors="replace")
    if "MULTILINGUAL_SYSTEM_PROMPT" in text:
        print("[OK]   app/ai_providers.py already patched")
        return True

    old = "You are JARVIS, a concise refined British executive assistant. Always answer in English."
    new = (
        "You are JARVIS, a concise composed personal AI assistant. "
        "Detect the user's language automatically: reply naturally in Bengali (বাংলা) "
        "for Bengali or Banglish input, and in clear refined English for English input."
    )
    if old not in text:
        print("[WARN] app/ai_providers.py English-only prompt not found verbatim.")
        return False

    backup_file(p, backup_dir)
    text = "# MULTILINGUAL_SYSTEM_PROMPT enabled\n" + text.replace(old, new)
    p.write_text(text, encoding="utf-8")
    print("[DONE] Patched app/ai_providers.py (multilingual system prompt)")
    return True


def patch_ui_py(target: Path, backup_dir: Path) -> bool:
    p = target / "ui.py"
    if not p.exists():
        print(f"[SKIP] {p} not found")
        return False
    text = p.read_text(encoding="utf-8", errors="replace")
    if "DynamicIslandHUD" in text:
        print("[OK]   ui.py already patched")
        return True

    # 1. Forward _apply_state to floating capsule
    old_state = "        self.hud.state=state; self.hud.speaking=(state_u=='SPEAKING'); self.hud.update(); self._statusbar.setText"
    new_state = (
        "        self.hud.state=state; self.hud.speaking=(state_u=='SPEAKING'); self.hud.update()\n"
        "        try:\n"
        "            if getattr(self, '_floating_hud', None) is not None:\n"
        "                self._floating_hud.set_state('MUTED' if self._muted else state_u)\n"
        "        except Exception:\n"
        "            pass\n"
        "        self._statusbar.setText"
    )
    # 2. Forward audio levels to floating capsule equalizer
    old_lvl = "        self._audio_level_sig.emit(lv)"
    new_lvl = (
        "        self._audio_level_sig.emit(lv)\n"
        "        try:\n"
        "            if getattr(self, '_floating_hud', None) is not None:\n"
        "                self._floating_hud.set_audio_level(lv)\n"
        "        except Exception:\n"
        "            pass"
    )
    # 3. Instantiate floating capsule in JarvisUI.__init__
    old_init = "        self._win=MainWindow(face_path); self._win.show(); self.root=_RootShim(self._app)"
    new_init = (
        "        self._win=MainWindow(face_path); self._win.show(); self.root=_RootShim(self._app)\n"
        "        try:\n"
        "            from ui_floating_hud import DynamicIslandHUD\n"
        "            self._win._floating_hud = DynamicIslandHUD(\n"
        "                host=self._win,\n"
        "                on_toggle_mic=self._win._toggle_mute,\n"
        "                on_open_settings=self._win._open_full_settings,\n"
        "                on_toggle_deck=self._win._toggle_command_window,\n"
        "            )\n"
        "            self._win._floating_hud.show()\n"
        "        except Exception as _hud_exc:\n"
        "            print(f'[JARVIS] Floating HUD fallback: {_hud_exc}')"
    )

    changed = False
    for old, new in ((old_state, new_state), (old_lvl, new_lvl), (old_init, new_init)):
        if old in text:
            text = text.replace(old, new, 1)
            changed = True

    if changed:
        backup_file(p, backup_dir)
        p.write_text(text, encoding="utf-8")
        print("[DONE] Patched ui.py (DynamicIslandHUD wired to _toggle_mute, _open_full_settings, _toggle_command_window)")
    return changed


def merge_config_defaults(target: Path, backup_dir: Path) -> None:
    cfg_path = target / "config" / "api_keys.json"
    defaults = json.loads((UPGRADE_DIR / "config" / "api_keys.upgrade_defaults.json").read_text(encoding="utf-8"))
    current = {}
    if cfg_path.exists():
        backup_file(cfg_path, backup_dir)
        current = json.loads(cfg_path.read_text(encoding="utf-8"))
    added = []
    for k, v in defaults.items():
        if k not in current:
            current[k] = v
            added.append(k)
    cfg_path.parent.mkdir(parents=True, exist_ok=True)
    cfg_path.write_text(json.dumps(current, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[DONE] Merged config/api_keys.json (added keys: {added or 'none'})")


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python apply_upgrade.py <path-to-JARVIS2-OS>")
        return 1
    target = Path(sys.argv[1]).expanduser().resolve()
    if not (target / "main.py").exists() or not (target / "ui.py").exists():
        print(f"Error: {target} does not look like a JARVIS2-OS folder.")
        return 1

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_dir = target / "_upgrade_backups" / stamp

    # Copy new additive modules
    shutil.copy2(UPGRADE_DIR / "ui_floating_hud.py", target / "ui_floating_hud.py")
    (target / "voice").mkdir(parents=True, exist_ok=True)
    shutil.copy2(UPGRADE_DIR / "voice" / "bengali_multilingual.py", target / "voice" / "bengali_multilingual.py")
    shutil.copy2(UPGRADE_DIR / "run_jarvis_upgraded.bat", target / "run_jarvis_upgraded.bat")
    print("[DONE] Installed ui_floating_hud.py, voice/bengali_multilingual.py, run_jarvis_upgraded.bat")

    patch_main_py(target, backup_dir)
    patch_ai_providers(target, backup_dir)
    patch_ui_py(target, backup_dir)
    merge_config_defaults(target, backup_dir)

    print(f"\nUpgrade complete! Original backups saved in: {backup_dir}")
    print("Start JARVIS with: run_jarvis_upgraded.bat")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
