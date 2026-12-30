"""AI provider hub — pick the brain behind J.A.R.V.I.S.

Supported providers: gemini (native voice session), openai, anthropic,
groq, ollama (local) and fully custom OpenAI-compatible endpoints.

Only `gemini` drives the real-time voice session. Every other provider
handles typed text commands through a plain HTTP chat-completion call, so
an API key + model is all it takes — no extra dependencies (requests only).
"""
from __future__ import annotations


GEMINI_DEFAULT_MODEL = "models/gemini-2.5-flash-native-audio-preview-12-2025"

PROVIDERS: dict[str, dict] = {
    "gemini": {
        "label": "Google Gemini (voice + text)",
        "models": [
            GEMINI_DEFAULT_MODEL,
            "models/gemini-2.0-flash-001",
            "models/gemini-1.5-pro-002",
        ],
        "needs_key": True,
        "key_field": "gemini_api_key",
    },
    "openai": {
        "label": "OpenAI",
        "endpoint": "https://api.openai.com/v1",
        "models": ["gpt-4o", "gpt-4o-mini", "o3-mini", "gpt-4.1-mini"],
        "needs_key": True,
        "key_field": "openai_api_key",
    },
    "anthropic": {
        "label": "Anthropic Claude",
        "endpoint": "https://api.anthropic.com/v1",
        "models": ["claude-sonnet-4-20250514", "claude-3-5-sonnet-20241022", "claude-3-5-haiku-20241022"],
        "needs_key": True,
        "key_field": "anthropic_api_key",
    },
    "grok": {
        "label": "Grok (xAI)",
        "endpoint": "https://api.x.ai/v1",
        "models": ["grok-2-latest", "grok-2-1212", "grok-beta"],
        "needs_key": True,
        "key_field": "grok_api_key",
    },
    "groq": {
        "label": "Groq (fast + free tier)",
        "endpoint": "https://api.groq.com/openai/v1",
        "models": ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"],
        "needs_key": True,
        "key_field": "groq_api_key",
    },
    "ollama": {
        "label": "Ollama (local, no key)",
        "endpoint": "http://localhost:11434/v1",
        "models": ["llama3.1", "qwen2.5", "mistral", "phi3"],
        "needs_key": False,
        "key_field": "",
    },
    "custom": {
        "label": "Custom (OpenAI-compatible)",
        "endpoint": "",
        "models": [],
        "needs_key": True,
        "key_field": "custom_ai_api_key",
    },
}


def provider_names() -> list[str]:
    return list(PROVIDERS)


def models_for(provider: str) -> list[str]:
    return list(PROVIDERS.get(provider, {}).get("models", []))


def active_config(config: dict) -> dict:
    """Resolve provider + model + endpoint + key from the app config."""
    provider = str(config.get("ai_provider", "gemini") or "gemini").strip().lower()
    if provider not in PROVIDERS:
        provider = "gemini"
    meta = PROVIDERS[provider]
    if provider == "gemini":
        return {
            "provider": provider,
            "model": str(config.get("ai_model") or GEMINI_DEFAULT_MODEL).strip(),
            "endpoint": "",
            "api_key": str(config.get("gemini_api_key", "") or "").strip(),
        }
    if provider == "custom":
        return {
            "provider": provider,
            "model": str(config.get("custom_ai_model", "") or "").strip(),
            "endpoint": str(config.get("custom_ai_base_url", "") or "").strip().rstrip("/"),
            "api_key": str(config.get("custom_ai_api_key", "") or "").strip(),
            "name": str(config.get("custom_provider_name", "") or "Custom").strip(),
        }
    key_field = meta.get("key_field", "")
    return {
        "provider": provider,
        "model": str(config.get("ai_model") or (meta["models"][0] if meta["models"] else "")).strip(),
        "endpoint": str(config.get(f"{provider}_base_url") or meta.get("endpoint", "")).strip().rstrip("/"),
        "api_key": str(config.get(key_field, "") or "").strip(),
    }


def _build_provider_system_prompt(config: dict | None = None) -> str:
    pref = str((config or {}).get("preferred_language", "bn") or "bn").strip().lower()
    if pref == "en":
        return (
            "You are JARVIS, a concise desktop AI assistant. "
            "Reply in the shortest accurate English answer (1 short sentence unless detail is requested)."
        )
    return (
        "আপনি JARVIS, একজন দক্ষ, শান্ত ও সংক্ষিপ্ত ব্যক্তিগত ডেস্কটপ AI সহকারী। "
        "বাধ্যতামূলক নিয়ম: ব্যবহারকারী বাংলা, বাংলিশ বা ইংরেজি মিশিয়ে যা-ই বলুন না কেন, "
        "সবসময় স্বাভাবিক, স্পষ্ট ও সংক্ষিপ্ত বাংলায় (বাংলা স্ক্রিপ্ট) উত্তর দিন। "
        "কখনোই বলবেন না যে আপনি বাংলা বলতে পারেন না। "
        "শুধুমাত্র ব্যবহারকারী স্পষ্টভাবে ইংরেজিতে উত্তর চাইলে ইংরেজি বলুন। "
        "উত্তর যতটা সম্ভব ছোট ও সরাসরি দিন (সাধারণত ১টি ছোট বাক্য), অপ্রয়োজনীয় ব্যাখ্যা বা ভূমিকা বাদ দিন। "
        "উদাহরণ: 'এখন কয়টা বাজে?' -> 'স্যার, এখন রাত ১০টা।' | 'নোটপ্যাড ওপেন করো।' -> 'ঠিক আছে, স্যার।'"
    )


def _post_with_retry(url: str, json_payload: dict, headers: dict, timeout: int = 35, max_retries: int = 2):
    """HTTP POST with bounded exponential backoff; never leaks API keys."""
    import time
    import requests

    last_exc = None
    for attempt in range(max_retries + 1):
        try:
            resp = requests.post(url, json=json_payload, headers=headers, timeout=(10, timeout))
            if resp.status_code in (429, 502, 503, 504) and attempt < max_retries:
                time.sleep(0.8 * (2 ** attempt))
                continue
            resp.raise_for_status()
            return resp
        except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as exc:
            last_exc = exc
            if attempt < max_retries:
                time.sleep(0.8 * (2 ** attempt))
                continue
            raise RuntimeError("নেটওয়ার্ক সংযোগে সমস্যা হচ্ছে। অনুগ্রহ করে ইন্টারনেট সংযোগ পরীক্ষা করুন।") from exc
        except requests.exceptions.HTTPError as exc:
            code = getattr(exc.response, "status_code", 0)
            if code in (401, 403):
                raise RuntimeError("API Key সঠিক নয় বা অনুমতি নেই। Settings থেকে যাচাই করুন।") from exc
            raise RuntimeError(f"AI সার্ভারে ত্রুটি হয়েছে (HTTP {code})।") from exc
        except Exception as exc:
            last_exc = exc
            raise RuntimeError("AI অনুরোধ ব্যর্থ হয়েছে। পরে আবার চেষ্টা করুন।") from exc
    raise RuntimeError("নেটওয়ার্ক সংযোগে সমস্যা হয়েছে।") from last_exc


def _openai_chat(endpoint: str, api_key: str, model: str, message: str, timeout: int = 45, config: dict | None = None) -> str:
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    resp = _post_with_retry(
        endpoint.rstrip("/") + "/chat/completions",
        {
            "model": model,
            "messages": [
                {"role": "system", "content": _build_provider_system_prompt(config)},
                {"role": "user", "content": message},
            ],
            "temperature": 0.4,
        },
        headers=headers,
        timeout=timeout,
    )
    data = resp.json()
    return str(data["choices"][0]["message"]["content"]).strip()


def _anthropic_chat(api_key: str, model: str, message: str, timeout: int = 45, config: dict | None = None) -> str:
    resp = _post_with_retry(
        "https://api.anthropic.com/v1/messages",
        {
            "model": model,
            "max_tokens": 512,
            "system": _build_provider_system_prompt(config),
            "messages": [{"role": "user", "content": message}],
        },
        headers={
            "Content-Type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
        },
        timeout=timeout,
    )
    data = resp.json()
    blocks = data.get("content", [])
    return "".join(b.get("text", "") for b in blocks if b.get("type") == "text").strip()


def chat(config: dict, message: str, timeout: int = 45) -> str:
    """One-shot text answer from the configured non-Gemini provider."""
    active = active_config(config)
    provider = active["provider"]
    if provider == "gemini":
        raise ValueError("Gemini uses the live voice session — no HTTP call needed.")
    model = active.get("model", "")
    if not model:
        raise ValueError(f"'{provider}' এর জন্য কোনো মডেল নির্বাচন করা হয়নি। Settings → AI থেকে নির্বাচন করুন।")
    if provider == "anthropic":
        if not active.get("api_key"):
            raise ValueError("Anthropic API key পাওয়া যায়নি — Settings → AI থেকে যোগ করুন।")
        return _anthropic_chat(active["api_key"], model, message, timeout, config=config)
    endpoint = active.get("endpoint", "")
    if not endpoint.startswith(("http://", "https://")):
        raise ValueError(f"'{provider}' এর Endpoint URL সঠিক নয় — Settings → AI থেকে ঠিক করুন।")
    meta = PROVIDERS.get(provider, {})
    if meta.get("needs_key") and not active.get("api_key"):
        raise ValueError(f"'{provider}' এর API key পাওয়া যায়নি — Settings → AI থেকে যোগ করুন।")
    return _openai_chat(endpoint, active.get("api_key", ""), model, message, timeout, config=config)


def test_connection(config: dict) -> str:
    """Send a tiny probe message; returns the provider's reply (raises on failure)."""
    active = active_config(config)
    if active["provider"] == "gemini":
        if not active.get("api_key"):
            raise ValueError("Gemini API key is missing.")
        return f"Gemini voice model ready: {active['model']}"
    return chat(config, "Reply with exactly: link OK", timeout=30)
