"""Compact macOS Dynamic Island-inspired Floating HUD for JARVIS2-OS.

Preserves all existing JARVIS2-OS panels, backend logic, tools, voice pipelines,
and hotkeys. Connects directly to MainWindow's existing callbacks:
  - _toggle_mute()          -> single microphone backend (no duplicate listener)
  - _open_full_settings()   -> existing SettingsWindow (Control Center)
  - _toggle_command_window()-> existing RefinedCommandWindow / chat deck
  - set_audio_level(level)  -> real-time audio reactivity on the 5-bar equalizer
  - set_state(state)        -> VOICE OFF / VOICE ON / LISTENING / PROCESSING / SPEAKING / ERROR

Position is persisted in config/api_keys.json under ``hud_x`` and ``hud_y`` so
reopening JARVIS restores the user's preferred corner, edge, or center spot.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Callable, Optional

from PyQt6.QtCore import QPoint, QRectF, Qt, QTimer, pyqtSignal
from PyQt6.QtGui import (
    QColor,
    QFont,
    QLinearGradient,
    QPainter,
    QPainterPath,
    QPen,
)
from PyQt6.QtWidgets import (
    QApplication,
    QHBoxLayout,
    QLabel,
    QMenu,
    QPushButton,
    QWidget,
)

CONFIG_PATH = Path(__file__).resolve().parent / "config" / "api_keys.json"

STATE_LABELS_EN: dict[str, str] = {
    "MUTED": "VOICE OFF",
    "VOICE_OFF": "VOICE OFF",
    "OFF": "VOICE OFF",
    "IDLE": "VOICE ON",
    "VOICE_ON": "VOICE ON",
    "ONLINE": "VOICE ON",
    "READY": "VOICE ON",
    "LISTENING": "LISTENING",
    "THINKING": "PROCESSING",
    "PROCESSING": "PROCESSING",
    "SPEAKING": "SPEAKING",
    "ERROR": "ERROR",
}

STATE_LABELS_BN: dict[str, str] = {
    "MUTED": "ভয়েস বন্ধ",
    "VOICE_OFF": "ভয়েস বন্ধ",
    "OFF": "ভয়েস বন্ধ",
    "IDLE": "ভয়েস চালু",
    "VOICE_ON": "ভয়েস চালু",
    "ONLINE": "ভয়েস চালু",
    "READY": "ভয়েস চালু",
    "LISTENING": "শুনছি",
    "THINKING": "ভাবছি",
    "PROCESSING": "ভাবছি",
    "SPEAKING": "বলছি",
    "ERROR": "ত্রুটি",
}

STATE_COLORS: dict[str, str] = {
    "VOICE OFF": "#64748b",
    "VOICE ON": "#4fe6c6",
    "LISTENING": "#58d6f5",
    "PROCESSING": "#a78bfa",
    "SPEAKING": "#4ade80",
    "ERROR": "#f87171",
}


def _load_json(path: Path) -> dict:
    try:
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
    except Exception:
        pass
    return {}


def _save_hud_keys(updates: dict, path: Path = CONFIG_PATH) -> None:
    try:
        data = _load_json(path)
        data.update(updates)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


class _EqualizerBars(QWidget):
    """Compact 5-bar cyan-to-pink equalizer matching the Dynamic Island HUD."""

    BAR_COLORS = ("#4fe6c6", "#64d8f2", "#8ec5fc", "#c89cf2", "#f472b6")

    def __init__(self, parent: Optional[QWidget] = None):
        super().__init__(parent)
        self.setFixedSize(46, 28)
        self.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
        self._state = "VOICE ON"
        self._amp = 0.0
        self._live = 0.0
        self._phase = 0.0
        self._timer = QTimer(self)
        self._timer.setInterval(33)  # ~30 fps, lightweight CPU footprint
        self._timer.timeout.connect(self._tick)
        self._timer.start()

    def set_state(self, canonical_state: str) -> None:
        self._state = canonical_state

    def set_audio_level(self, level: float) -> None:
        try:
            lv = max(0.0, min(1.0, float(level)))
        except Exception:
            return
        if lv > self._live:
            self._live = lv

    def _tick(self) -> None:
        self._live *= 0.80
        self._amp += (self._live - self._amp) * 0.35
        speed = 0.24 if self._state in ("SPEAKING", "LISTENING") else 0.14 if self._state == "PROCESSING" else 0.06
        self._phase += speed
        self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        if not p.isActive():
            return
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        w, h = self.width(), self.height()
        count = 5
        bar_w = 4.2
        gap = 4.2
        total_w = count * bar_w + (count - 1) * gap
        start_x = (w - total_w) / 2.0

        for i in range(count):
            env = 1.0 - abs(i - 2.0) * 0.16
            if self._state == "VOICE OFF":
                bar_h = 5.0
                color = QColor("#475569")
            elif self._state == "ERROR":
                pulse = 0.5 + 0.5 * math.sin(self._phase * 2.0 + i * 0.6)
                bar_h = 7.0 + pulse * 10.0
                color = QColor("#f87171")
            elif self._state == "SPEAKING":
                wave = 0.45 + 0.55 * abs(math.sin(self._phase + i * 0.75))
                drive = max(0.35, min(1.0, self._amp * 0.8 + 0.42))
                bar_h = max(6.0, min(h - 4.0, (h - 4.0) * wave * env * drive + 4.0))
                color = QColor(self.BAR_COLORS[i])
            elif self._state == "LISTENING":
                wave = 0.35 + 0.65 * abs(math.sin(self._phase * 0.9 + i * 0.85))
                drive = max(0.28, min(1.0, self._amp * 1.15 + 0.22))
                bar_h = max(5.0, min(h - 5.0, (h - 6.0) * wave * env * drive + 3.0))
                color = QColor(self.BAR_COLORS[i])
            elif self._state == "PROCESSING":
                wave = 0.5 + 0.5 * math.sin(self._phase * 1.4 - i * 0.7)
                bar_h = 6.0 + wave * 12.0 * env
                color = QColor("#a78bfa" if i % 2 == 0 else "#64d8f2")
            else:
                idle = 0.5 + 0.5 * math.sin(self._phase + i * 0.65)
                bar_h = 6.0 + idle * 5.0 * env
                color = QColor(self.BAR_COLORS[i])
                color.setAlpha(185)

            x = start_x + i * (bar_w + gap)
            y = (h - bar_h) / 2.0
            path = QPainterPath()
            path.addRoundedRect(QRectF(x, y, bar_w, bar_h), bar_w / 2.0, bar_w / 2.0)
            p.fillPath(path, color)
        p.end()


class _MicGlyphButton(QPushButton):
    """Crisp circular microphone toggle button inside the HUD capsule."""

    def __init__(self, parent: Optional[QWidget] = None):
        super().__init__(parent)
        self.setFixedSize(30, 30)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setToolTip("Toggle microphone (VOICE ON / VOICE OFF)")
        self._active = True
        self.setStyleSheet("background: transparent; border: none;")

    def set_mic_active(self, active: bool) -> None:
        self._active = bool(active)
        self.setToolTip(
            "Microphone ON — click to mute (মাইক্রোফোন চালু — বন্ধ করতে ক্লিক করুন)"
            if self._active
            else "Microphone OFF — click to listen (মাইক্রোফোন বন্ধ — চালু করতে ক্লিক করুন)"
        )
        self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        if not p.isActive():
            return
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        cx, cy = self.width() / 2.0, self.height() / 2.0
        hovered = self.underMouse()

        bg = QColor("#1e293b") if hovered else QColor(255, 255, 255, 16)
        border = QColor("#4fe6c6") if self._active else QColor("#f87171")
        if not hovered:
            border.setAlpha(165 if self._active else 140)
        p.setBrush(bg)
        p.setPen(QPen(border, 1.25))
        p.drawEllipse(QRectF(2.0, 2.0, self.width() - 4.0, self.height() - 4.0))

        glyph = QColor("#4fe6c6" if self._active else "#f87171")
        p.setPen(QPen(glyph, 1.6, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        p.setBrush(Qt.BrushStyle.NoBrush)
        # Mic capsule
        p.drawRoundedRect(QRectF(cx - 3.0, cy - 6.8, 6.0, 9.0), 3.0, 3.0)
        # U cradle
        p.drawArc(QRectF(cx - 5.5, cy - 3.2, 11.0, 8.6), 0, -180 * 16)
        # Stem + base
        p.drawLine(int(cx), int(cy + 5.2), int(cx), int(cy + 7.4))
        p.drawLine(int(cx - 3.2), int(cy + 7.4), int(cx + 3.2), int(cy + 7.4))
        if not self._active:
            p.setPen(QPen(QColor("#f87171"), 1.8, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            p.drawLine(int(cx - 6.5), int(cy + 6.5), int(cx + 6.5), int(cy - 6.5))
        p.end()


class _GearButton(QPushButton):
    """Subtle circular settings gear button matching the reference capsule."""

    def __init__(self, parent: Optional[QWidget] = None):
        super().__init__(parent)
        self.setFixedSize(32, 32)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setToolTip("Open JARVIS Settings (সেটিংস খুলুন)")
        self.setStyleSheet("background: transparent; border: none;")

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        if not p.isActive():
            return
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        cx, cy = self.width() / 2.0, self.height() / 2.0
        hovered = self.underMouse()

        p.setBrush(QColor(255, 255, 255, 28 if hovered else 14))
        p.setPen(QPen(QColor(148, 163, 184, 115 if hovered else 68), 1.15))
        p.drawEllipse(QRectF(1.5, 1.5, self.width() - 3.0, self.height() - 3.0))

        grad = QLinearGradient(cx - 8, cy - 8, cx + 8, cy + 8)
        grad.setColorAt(0.0, QColor("#67e8f9"))
        grad.setColorAt(0.55, QColor("#93c5fd"))
        grad.setColorAt(1.0, QColor("#d8b4fe"))

        font = QFont("Segoe UI Symbol", 13)
        p.setFont(font)
        p.setPen(QPen(grad, 1.0))
        p.drawText(QRectF(0, -1, self.width(), self.height()), Qt.AlignmentFlag.AlignCenter, "⚙")
        p.end()


class DynamicIslandHUD(QWidget):
    """Compact, always-on-top, draggable black floating capsule for JARVIS2-OS."""

    mic_toggled = pyqtSignal()
    settings_requested = pyqtSignal()
    deck_requested = pyqtSignal()

    SIZE_PRESETS = {
        "compact": (268, 52),
        "default": (316, 58),
        "large": (368, 66),
    }

    def __init__(
        self,
        host=None,
        on_toggle_mic: Optional[Callable[[], None]] = None,
        on_open_settings: Optional[Callable[[], None]] = None,
        on_toggle_deck: Optional[Callable[[], None]] = None,
        config_path: Path = CONFIG_PATH,
    ):
        super().__init__(None)
        self._host = host
        self._on_toggle_mic = on_toggle_mic
        self._on_open_settings = on_open_settings
        self._on_toggle_deck = on_toggle_deck
        self._config_path = config_path

        self._drag_offset: Optional[QPoint] = None
        self._did_drag = False
        self._canonical_state = "VOICE ON"
        self._label_lang = "en"  # "en" | "bn" | "both"
        self._shimmer_pos = 0.0
        self._opacity_pct = 96

        self.setObjectName("JarvisDynamicIslandHUD")
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self.setWindowFlags(
            Qt.WindowType.Tool
            | Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowStaysOnTopHint
        )
        self.setProperty("_jarvis_floating_panel", True)
        self.setProperty("_jarvis_panel_kind", "dynamic_island_hud")

        cfg = _load_json(self._config_path)
        size_key = str(cfg.get("hud_size", "default") or "default").lower()
        self._label_lang = str(cfg.get("hud_label_lang", "en") or "en").lower()
        self._opacity_pct = max(45, min(100, int(cfg.get("hud_opacity", 96) or 96)))
        w, h = self.SIZE_PRESETS.get(size_key, self.SIZE_PRESETS["default"])
        self.setFixedSize(w, h)

        lay = QHBoxLayout(self)
        lay.setContentsMargins(14, 7, 11, 7)
        lay.setSpacing(10)

        self._eq = _EqualizerBars(self)
        lay.addWidget(self._eq)

        self._label = QLabel("VOICE ON", self)
        self._label.setAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)
        self._label.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
        self._apply_label_style()
        lay.addWidget(self._label, 1)

        self._mic_btn = _MicGlyphButton(self)
        self._mic_btn.clicked.connect(self._handle_mic_click)
        lay.addWidget(self._mic_btn)

        self._gear_btn = _GearButton(self)
        self._gear_btn.clicked.connect(self._handle_settings_click)
        lay.addWidget(self._gear_btn)

        # Subtle top gradient activity shimmer
        self._shimmer_timer = QTimer(self)
        self._shimmer_timer.setInterval(40)
        self._shimmer_timer.timeout.connect(self._tick_shimmer)
        self._shimmer_timer.start()

        self._restore_position(cfg)
        self.set_state("MUTED" if getattr(host, "_muted", False) else "VOICE ON")

    def _handle_mic_click(self) -> None:
        self.mic_toggled.emit()
        if callable(self._on_toggle_mic):
            self._on_toggle_mic()

    def _handle_settings_click(self) -> None:
        self.settings_requested.emit()
        if callable(self._on_open_settings):
            self._on_open_settings()

    def _tick_shimmer(self) -> None:
        if self._canonical_state in ("SPEAKING", "LISTENING", "PROCESSING"):
            self._shimmer_pos = (self._shimmer_pos + 0.018) % 1.0
            self.update()

    def _apply_label_style(self) -> None:
        color = STATE_COLORS.get(self._canonical_state, "#4fe6c6")
        font_family = "'Nirmala UI', 'Vrinda', 'Hind Siliguri', 'Segoe UI', sans-serif" if self._label_lang in ("bn", "both") else "'Segoe UI', 'Exo 2', sans-serif"
        size_pt = 9 if self._label_lang in ("bn", "both") else 10
        self._label.setStyleSheet(
            f"color: {color}; font-family: {font_family}; font-size: {size_pt}pt; "
            "font-weight: 700; letter-spacing: 0.9px; background: transparent;"
        )

    def _display_text(self, raw_key: str) -> str:
        en = STATE_LABELS_EN.get(raw_key, "VOICE ON")
        bn = STATE_LABELS_BN.get(raw_key, "ভয়েস চালু")
        if self._label_lang == "bn":
            return bn
        if self._label_lang == "both":
            return f"{en} · {bn}"
        return en

    def set_state(self, state: str) -> None:
        raw_key = str(state or "VOICE ON").strip().upper().replace(" ", "_")
        self._canonical_state = STATE_LABELS_EN.get(raw_key, "VOICE ON")
        self._label.setText(self._display_text(raw_key))
        self._eq.set_state(self._canonical_state)
        self._mic_btn.set_mic_active(self._canonical_state != "VOICE OFF")
        self._apply_label_style()
        self.update()

    def set_audio_level(self, level: float) -> None:
        self._eq.set_audio_level(level)

    def apply_hud_config(self, cfg: dict) -> None:
        size_key = str(cfg.get("hud_size", "default") or "default").lower()
        self._label_lang = str(cfg.get("hud_label_lang", "en") or "en").lower()
        self._opacity_pct = max(45, min(100, int(cfg.get("hud_opacity", 96) or 96)))
        w, h = self.SIZE_PRESETS.get(size_key, self.SIZE_PRESETS["default"])
        self.setFixedSize(w, h)
        self.set_state(self._canonical_state)
        self._clamp_to_screen()
        self.update()

    def _restore_position(self, cfg: dict) -> None:
        screen = QApplication.primaryScreen()
        if screen is None:
            return
        sg = screen.availableGeometry()
        default_x = sg.left() + (sg.width() - self.width()) // 2
        default_y = sg.top() + (sg.height() - self.height()) // 2
        x = cfg.get("hud_x")
        y = cfg.get("hud_y")
        if isinstance(x, (int, float)) and isinstance(y, (int, float)):
            self.move(int(x), int(y))
            self._clamp_to_screen()
        else:
            self.move(default_x, default_y)

    def _clamp_to_screen(self) -> None:
        vg = QApplication.primaryScreen().availableGeometry() if QApplication.primaryScreen() else None
        if vg is None:
            return
        # Support multi-monitor virtual geometry when available
        try:
            vg = QApplication.primaryScreen().virtualGeometry()
        except Exception:
            pass
        x = max(vg.left() + 4, min(self.x(), vg.right() - self.width() - 4))
        y = max(vg.top() + 4, min(self.y(), vg.bottom() - self.height() - 4))
        self.move(x, y)

    def snap_to(self, position: str) -> None:
        screen = QApplication.primaryScreen()
        if screen is None:
            return
        sg = screen.availableGeometry()
        m = 20
        positions = {
            "center": (sg.left() + (sg.width() - self.width()) // 2, sg.top() + (sg.height() - self.height()) // 2),
            "top": (sg.left() + (sg.width() - self.width()) // 2, sg.top() + m),
            "bottom": (sg.left() + (sg.width() - self.width()) // 2, sg.bottom() - self.height() - m),
            "top_left": (sg.left() + m, sg.top() + m),
            "top_right": (sg.right() - self.width() - m, sg.top() + m),
            "bottom_left": (sg.left() + m, sg.bottom() - self.height() - m),
            "bottom_right": (sg.right() - self.width() - m, sg.bottom() - self.height() - m),
        }
        x, y = positions.get(position, positions["center"])
        self.move(int(x), int(y))
        _save_hud_keys({"hud_x": int(self.x()), "hud_y": int(self.y())}, self._config_path)

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        if not p.isActive():
            return
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        rect = QRectF(1.0, 1.0, self.width() - 2.0, self.height() - 2.0)
        radius = rect.height() / 2.0

        # Capsule obsidian fill
        alpha = int(255 * (self._opacity_pct / 100.0))
        bg = QLinearGradient(0, 0, 0, self.height())
        bg.setColorAt(0.0, QColor(24, 27, 37, alpha))
        bg.setColorAt(1.0, QColor(12, 14, 20, alpha))
        path = QPainterPath()
        path.addRoundedRect(rect, radius, radius)
        p.fillPath(path, bg)

        # Subtle outer rim
        rim = QColor(148, 163, 184, 52)
        p.setPen(QPen(rim, 1.0))
        p.drawPath(path)

        # Subtle top rainbow/cyan-pink activity highlight (matches reference image)
        line_w = rect.width() * 0.50
        start_x = rect.left() + radius * 0.85 + (
            (rect.width() - radius * 1.7 - line_w) * self._shimmer_pos
            if self._canonical_state in ("SPEAKING", "LISTENING", "PROCESSING")
            else 0.0
        )
        top_grad = QLinearGradient(start_x, 0, start_x + line_w, 0)
        if self._canonical_state == "VOICE OFF":
            top_grad.setColorAt(0.0, QColor(100, 116, 139, 0))
            top_grad.setColorAt(0.5, QColor(100, 116, 139, 130))
            top_grad.setColorAt(1.0, QColor(100, 116, 139, 0))
        elif self._canonical_state == "ERROR":
            top_grad.setColorAt(0.0, QColor(248, 113, 113, 0))
            top_grad.setColorAt(0.5, QColor(248, 113, 113, 210))
            top_grad.setColorAt(1.0, QColor(248, 113, 113, 0))
        else:
            top_grad.setColorAt(0.0, QColor(79, 230, 198, 25))
            top_grad.setColorAt(0.45, QColor(142, 197, 252, 220))
            top_grad.setColorAt(1.0, QColor(244, 114, 182, 235))

        p.setPen(QPen(top_grad, 2.0, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        p.drawLine(int(start_x), int(rect.top() + 1), int(start_x + line_w), int(rect.top() + 1))
        p.end()

    # ── Smooth free dragging anywhere on the desktop ────────────────────────
    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self._drag_offset = event.globalPosition().toPoint() - self.frameGeometry().topLeft()
            self._did_drag = False
            event.accept()
            return
        super().mousePressEvent(event)

    def mouseMoveEvent(self, event) -> None:
        if self._drag_offset is not None and (event.buttons() & Qt.MouseButton.LeftButton):
            target = event.globalPosition().toPoint() - self._drag_offset
            if (target - self.pos()).manhattanLength() > 2:
                self._did_drag = True
            self.move(target)
            event.accept()
            return
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event) -> None:
        if self._drag_offset is not None:
            self._drag_offset = None
            if self._did_drag:
                self._clamp_to_screen()
                _save_hud_keys({"hud_x": int(self.x()), "hud_y": int(self.y())}, self._config_path)
            event.accept()
            return
        super().mouseReleaseEvent(event)

    def mouseDoubleClickEvent(self, event) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self.deck_requested.emit()
            if callable(self._on_toggle_deck):
                self._on_toggle_deck()
            event.accept()
            return
        super().mouseDoubleClickEvent(event)

    def contextMenuEvent(self, event) -> None:
        menu = QMenu(self)
        menu.setStyleSheet(
            "QMenu { background:#11141c; color:#e2e8f0; border:1px solid #2a3142; padding:4px; }"
            "QMenu::item { padding:6px 14px; border-radius:4px; }"
            "QMenu::item:selected { background:#1f2937; color:#4fe6c6; }"
        )
        menu.addAction("Open Command Deck (কমান্ড ডেক)", self._emit_deck)
        menu.addAction("Settings (সেটিংস)", self._handle_settings_click)
        menu.addSeparator()
        snap = menu.addMenu("Position (অবস্থান)")
        for label, key in (
            ("Center (মাঝখানে)", "center"),
            ("Top Center (উপরে)", "top"),
            ("Bottom Center (নিচে)", "bottom"),
            ("Top Left (উপরে বামে)", "top_left"),
            ("Top Right (উপরে ডানে)", "top_right"),
            ("Bottom Left (নিচে বামে)", "bottom_left"),
            ("Bottom Right (নিচে ডানে)", "bottom_right"),
        ):
            snap.addAction(label, lambda k=key: self.snap_to(k))
        menu.exec(event.globalPos())

    def _emit_deck(self) -> None:
        self.deck_requested.emit()
        if callable(self._on_toggle_deck):
            self._on_toggle_deck()
