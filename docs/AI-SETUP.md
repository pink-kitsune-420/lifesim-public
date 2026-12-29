# AI & Art Setup Guide

LifeSim runs **100% offline out of the box** using deterministic writing and built-in original procedural SVG art. Connecting an AI text or image model is completely optional — when enabled, models help draft characters, author interactive scenes and places, power neighborhood newspapers/websites, and voice NPCs.

Everything runs **browser-to-localhost** or **browser-to-your-own-API**. Your prompts, character cards, and API keys stay on your own machine.

---

## Quick Auto-Detect

1. Start your local server (examples below).
2. Open **Title -> AI & Art Setup** (or **Settings -> AI & Mods** in game).
3. The wizard automatically scans localhost ports and fills the detected server + model for you.

---

## Text / Chat Models (Local & Private)

Any OpenAI-compatible `/v1/chat/completions` endpoint works:

| Tool | Default URL | Quick Launch / CORS Command |
| :--- | :--- | :--- |
| **Ollama** | `http://127.0.0.1:11434/v1` | `OLLAMA_ORIGINS="*" ollama serve` |
| **LM Studio** | `http://127.0.0.1:1234/v1` | Server tab -> enable **Serve on Local Network / CORS** |
| **llama.cpp (`llama-server`)** | `http://127.0.0.1:8080/v1` | `llama-server -m model.gguf --host 127.0.0.1 --port 8080` |
| **KoboldCpp** | `http://127.0.0.1:5001/v1` | Built-in CORS enabled by default |

Recommended lightweight models:
- **7B–14B Q4/Q5** (e.g., Qwen 2.5/3, Gemma 3, Llama 3.x, Mistral) give snappy dialogue and clean JSON structured drafting for the Character Wizard and AI Place Studio.
- If your endpoint does not support JSON Schema structured output cleanly, toggle **Structured JSON** off in the wizard so LifeSim falls back smoothly to text parsing + deterministic safety guards.

---

## Cloud Text APIs (BYO Key)

In **AI & Art Setup -> 2. Text AI**, select **OpenRouter**, **OpenAI**, **Groq**, or **Together**, paste your API key (saved locally in `localStorage`), and click **Test connection & list models**.

---

## Local Image Models (Optional)

LifeSim generates place backdrops, room views, character portraits, item thumbnails, and website banners on demand when connected to an image backend:

| Tool | Default URL | CORS Flag |
| :--- | :--- | :--- |
| **ComfyUI** | `http://127.0.0.1:8188` | `--enable-cors-header` |
| **SD WebUI / Forge** | `http://127.0.0.1:7860` | `--api --cors-allow-origins="*"` |
| **OpenAI-compatible `/images/generations`** | Custom URL | Works with LocalAI, LiteLLM, OpenAI, Together |

In **3. Image Models**, you can filter **Recommended MIT / Apache-2.0 Safe Models** by VRAM tier (**4–6 GB**, **8 GB**, **12 GB+**) including `Sana-Sprint 1.6B`, `Z-Image Turbo`, `FLUX.1-schnell` and `AuraFlow v0.3`.

Licences as their publishers state them (looked up on 2026-12-29; check again before you sell anything made with one):

| Model | Licence | Note |
| :--- | :--- | :--- |
| FLUX.1-schnell | Apache-2.0 | The card names commercial use. |
| Z-Image-Turbo | Apache-2.0 | |
| AuraFlow v0.3 | Apache-2.0 | Stated on the model card; there is no separate licence file. |
| Sana-Sprint 1.6B | Apache-2.0 | Loads Gemma 2 as well, which comes under Google's Gemma terms. |

Not on the list: SDXL-Turbo and FLUX.1-dev (non-commercial), PixArt-Σ and SDXL (OpenRAIL++, which allows commercial use but sets conditions).

### Drawings on walls and signs

Off until you switch it on: tick **Think up drawings for walls and signs** in step 3 of the setup, or the setting of the Drawing mod. The drawing board then has a line where you say what it should be. Your picture server makes a picture, which is turned into strokes with the colours and brushes you have on you. You can add to it, take lines away or ask again, and then your character draws it. Only the strokes are saved; the picture itself is not kept.

---

## Exporting Custom Packs & Bundles

- Generated assets are stored locally in IndexedDB and can be exported anytime via **Settings -> Pictures -> Export Asset Pack**.
- Custom storylets, calendar events, medical rules, lore, and AI-designed places export cleanly via **Settings -> Story Director -> Export Full World Bundle** (`.lifesim-world.json`).
