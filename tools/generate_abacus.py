#!/usr/bin/env python3
"""
Genera sprites crudos en raw_sprites/<personaje>/<pose>.<ext> usando
Abacus.AI RouteLLM API (Nano Banana / compatible con /v1/chat/completions).

Uso:
  $env:ABACUS_API_KEY = "tu-clave"   # NO pegar la clave en el chat ni guardarla en el repo
  python tools/generate_abacus.py --list-models
  python tools/generate_abacus.py --character sora --poses coding --model nano-banana-pro
  python tools/generate_abacus.py --character sora --model nano-banana-pro
  python tools/generate_abacus.py --character toto --model nano-banana-pro
"""

from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ARTIFACT_DIR = Path(r"C:\Users\Chipidev\.gemini\antigravity\brain\e2aed3e7-5da5-4b4b-ae8b-5b02906fe59e")
API_BASE = "https://routellm.abacus.ai/v1"

CHARACTERS: dict[str, dict] = {
    "sora": {
        "refs": [
            ARTIFACT_DIR / "sora_idle_1798072471654.jpg",
            ROOT / "media/characters/sora/reference-sheet.png",
        ],
        "lock": (
            "Generate ONE single full-body chibi anime sprite for the character 'Sora' matching the EXACT "
            "character design, outfit, face, colors, line weight, cel-shading style, and 1:2 chibi proportions "
            "of the attached idle sprite.\n"
            "Character design lock (do NOT change anything): bright orange-red long hair tied in high twin-tails "
            "with large red bows/ribbons, white/silver headphones with red triangle play emblem on each earcup, "
            "cropped red zip-up jacket with yellow drawstrings, black ribbed cuffs/hem, tiny white arm patch detail "
            "matching the idle sprite, dark charcoal inner shirt, dark mini-skirt with black thigh strap, dark "
            "thigh-high socks, white/red high-top sneakers, bright sky-blue anime eyes."
        ),
        "bg": (
            "CRITICAL background & constraints: solid flat pure chroma-key GREEN (#00FF00), completely uniform, "
            "NO gradient, NO ground shadow, NO vignette, NO floating crystal shards, NO cat companion, NO text, "
            "NO labels, NO border. Vertical 9:16 composition with generous green margin around her entire silhouette "
            "(do not crop bows, twin-tails, hands, or feet)."
        ),
        "poses": {
            "coding": "Full body standing centered 3/4, bright determined blue eyes, confident small grin, both hands raised typing purposefully on an invisible floating keyboard in front of her chest (NO laptop, tablet, or keyboard), feet flat on the same ground line.",
            "terminal": "Full body standing centered 3/4, commanding sharply focused expression, slight smirk, both hands raised tapping invisible controls at chest level (NO terminal window or screen), feet flat on the same ground line.",
            "searching": "Full body standing centered 3/4, curious sharp blue eyes scanning ahead, slightly raised brow, one hand raised near her forehead shading her eyes, other hand on her hip/waist, feet flat on the same ground line (NO magnifying glass or question marks).",
            "needs_you": "Full body standing centered facing forward, expressive attention-getting face (wide bright blue eyes, cute open 'hey!' smile), one arm raised high waving energetically, other hand near her cheek/mouth beckoning, feet flat (NO exclamation marks or speech bubbles).",
            "error": "Full body standing centered facing forward, dramatically flustered/panicked expression (wide startled blue eyes, knitted brows, wavy worried mouth, blush), both hands clutching her headphones/head, knees slightly inward, feet flat (NO floating anger marks or sweat drops).",
            "happy": "Full body standing centered facing forward, warm happy closed-eye smile, rosy cheeks, hands clasped happily near her chest, relaxed upright stance, feet flat (NO floating hearts or sparkles).",
            "celebrate": "Full body joyfully hopping slightly with both arms raised high in a double fist-pump victory cheer, big triumphant open-mouth grin, sparkling blue eyes, twin-tails flared slightly outward (NO confetti or floating sparkles).",
            "sleep": "Full body standing peaceful sleepy/dozing pose matching the idle baseline, gently closed eyes, soft blush, tiny peaceful mouth, relaxed shoulders, hands loosely folded in front, feet flat (NO floating Zzz, pillow, or bed).",
            "greeting": "Full body standing centered facing forward, cheerful welcoming smile, bright blue eyes, one hand raised waving hello (open palm facing viewer), other hand relaxed at her side, feet flat (NO motion lines or sparkles).",
        },
        "shards": None,  # Sora ya tiene 6/6 cristales
    },
    "toto": {
        "refs": [
            ROOT / "media/characters/toto/reference-sheet.png",
        ],
        "lock": (
            "Generate ONE single full-body cute anime/cartoon game sprite for the cat mascot 'Toto' matching "
            "the EXACT design, fur markings, colors, line weight, and cel-shading style of the attached reference.\n"
            "Character design lock (do NOT change anything): fluffy orange-and-white tabby domestic cat "
            "(orange striped back, forehead 'M' stripes, head, ears, and tail tip; fluffy white chest ruff, "
            "muzzle, belly, and paws), warm amber-gold eyes (#D4A14E), cute pink nose and inner ears, clean "
            "dark brown anime outlines (#5B3A2E). Do NOT include the mate gourd unless asked."
        ),
        "bg": (
            "CRITICAL background & constraints: solid flat pure chroma-key GREEN (#00FF00), completely uniform, "
            "NO gradient, NO ground shadow, NO vignette, NO floating crystal shards, NO text, NO labels, NO Zzz, "
            "NO speech bubbles, NO exclamation marks, NO border. Vertical 9:16 composition with generous green "
            "margin around the entire cat (do not crop ears, tail, paws, or whiskers)."
        ),
        "poses": {
            "idle": "Classic upright sitting cat pose facing forward, dignified calm slightly serious expression, NO mate and NO props, full fluffy white chest visible, both front legs resting straight down with white front paws neatly side by side on the ground, fluffy tail curled nicely to one side.",
            "thinking": "Sitting upright (no mate), skeptical side-eye expression, one ear slightly tilted, head cocked curiously, fluffy tail curled.",
            "coding": "Sitting upright facing slightly forward (no mate), focused determined expression, both front paws raised gently typing in mid-air as if on an invisible keyboard (NO keyboard or laptop).",
            "reading": "Lying sphinx-style looking attentively down at a simple open brown-and-cream book resting in front of his paws (NO legible text on pages).",
            "terminal": "Sitting upright in technician mode wearing a small dark blue cap, confident focused expression, both front paws raised tapping invisible controls in front of him (NO screen or terminal window).",
            "searching": "Crouching slightly leaning forward, wide curious amber eyes tracking ahead, ears perked up, whiskers alert (NO magnifying glass or question marks).",
            "needs_you": "Sitting upright facing forward, expressive open mouth meowing for attention, one front paw raised high waving to get attention (NO exclamation marks).",
            "error": "Puffed-up startled grumpy fur, slightly arched back, flattened ears, wide annoyed amber eyes, grumpy tiny mouth, bristled tail.",
            "happy": "Sitting upright purring happily, gently closed curved smiling eyes (^ ^), warm content smile, soft rosy cheeks.",
            "celebrate": "Joyfully standing/hopping on hind legs with both front paws raised high cheering, big open happy mouth, sparkling amber eyes (NO confetti).",
            "sleep": "Curled up tightly in a cozy sleeping ball facing slightly sideways, eyes peacefully closed, fluffy tail wrapped around his body (NO floating Zzz).",
            "greeting": "Sitting upright facing forward with a friendly gentle expression, one front paw raised waving hello showing the cute pink paw pad.",
        },
        "shards": (
            "Same anime cel-shaded style with clean dark brown outlines (#5B3A2E). Horizontal 16:9 sprite sheet "
            "containing EXACTLY 3 SEPARATE floating faceted amber-gold (#D4A14E) and warm cream (#F7E9DC) crystal "
            "shards arranged left to right in a single row: 1) left LARGE elongated diamond prism, 2) center MEDIUM "
            "angled shard, 3) right SMALL compact fragment. Solid flat pure #00FF00 green background, WIDE empty "
            "green gaps between all 3 shards so they can be split cleanly, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "rin": {
        "refs": [
            ARTIFACT_DIR / "rin_idle_sprite_1798072466503.jpg",
            ROOT / "media/characters/rin/reference-sheet.png",
        ],
        "lock": (
            "Generate ONE single full-body chibi anime sprite for the character 'Rin' matching the EXACT "
            "character design, outfit, face, colors, line weight, cel-shading style, and 1:2 chibi proportions "
            "of the attached idle sprite.\n"
            "Character design lock (do NOT change anything): dark purple-violet long wavy hair fading to lilac "
            "tips with two high round hair buns tied with lilac ribbons, small violet X hairpin on her left bangs "
            "(viewer's right), white headphones with violet triangle play emblem, dark charcoal/violet off-shoulder "
            "zip jacket with lilac striped sleeves, dark inner shirt, dark shorts, dark thigh-high socks with white "
            "top stripes, dark/white sneakers, bright purple anime eyes."
        ),
        "bg": (
            "CRITICAL background & constraints: solid flat pure chroma-key GREEN (#00FF00), completely uniform, "
            "NO gradient, NO ground shadow, NO vignette, NO floating crystal shards, NO cat companion, NO text, "
            "NO labels, NO border. Vertical 9:16 composition with generous green margin around her entire silhouette "
            "(do not crop buns, hair, hands, or feet)."
        ),
        "poses": {
            "thinking": "Full body standing centered 3/4, curious methodical expression, eyes glancing slightly upward/sideways, one finger resting thoughtfully on her chin, other arm supporting her elbow, feet flat.",
            "coding": "Full body standing centered 3/4, calm intensely focused expression, both hands raised typing purposefully on an invisible floating keyboard in front of her chest (NO laptop, tablet, or keyboard), feet flat.",
            "reading": "Full body standing centered 3/4, attentive curious expression, both hands holding an open dark-violet hardcover book at chest height (NO legible text), feet flat.",
            "terminal": "Full body standing centered 3/4, calm analytical focused expression, both hands raised tapping invisible controls at chest level (NO screen or terminal window), feet flat.",
            "searching": "Full body standing centered 3/4, curious investigative expression, one hand raised near forehead shading her eyes as she scans ahead, other hand at waist, feet flat (NO magnifying glass).",
            "needs_you": "Full body standing centered facing forward, slightly shy yet urgent attention-getting expression, one hand raised waving gently to call the viewer, other hand near her chest, feet flat (NO exclamation mark).",
            "error": "Full body standing centered facing forward, startled flustered expression (wide purple eyes, knitted brows, worried wavy mouth, slight blush), both hands clutching her headphones/head, knees slightly inward, feet flat.",
            "happy": "Full body standing centered facing forward, softly pleased satisfied smile (gently closed happy eyes, light rosy blush), hands clasped gently in front of her chest, feet flat.",
            "celebrate": "Full body standing/hopping gently with both arms raised in a happy proud victory cheer, bright smiling open mouth, sparkling purple eyes, wavy hair slightly flared.",
            "sleep": "Full body standing peaceful sleepy/dozing pose matching the idle baseline, gently closed eyes, soft blush, tiny peaceful mouth, hands loosely folded in front, feet flat (NO floating Zzz).",
            "greeting": "Full body standing centered facing forward, gentle welcoming subtle smile, bright purple eyes, one hand raised waving hello (open palm), other hand relaxed at her side, feet flat.",
        },
        "shards": (
            "Same anime cel-shaded style with crisp dark-violet outlines (#2A1D3F). Horizontal 16:9 sprite sheet "
            "containing EXACTLY 3 SEPARATE floating faceted deep-violet (#6A3FC9) and glowing lilac (#B388FF / #E9D8FF) "
            "crystal shards arranged left to right in a single row: 1) left LARGE elongated diamond prism, 2) center "
            "MEDIUM angled shard, 3) right SMALL compact fragment. Solid flat pure #00FF00 green background, WIDE empty "
            "green gaps between all 3 shards so they can be split cleanly, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "lune": {
        "refs": [
            ROOT / "media/characters/lune/reference-sheet.png",
        ],
        "lock": (
            "Generate ONE single full-body cute anime/cartoon game sprite for the black female cat mascot 'Lune' matching "
            "the EXACT design, fur shape, colors, line weight, and cel-shading style of the attached reference.\n"
            "Character design lock (do NOT change anything): sleek yet fluffy jet-black/midnight-charcoal domestic cat "
            "(#1E1E2B with cool indigo-slate highlights #3F4766), tiny soft inner-ear tufts, large luminous pale silver-blue "
            "eyes (#9BD8FF), cute pink nose, thin indigo velvet collar with a small silver-gold crescent moon charm, fluffy black tail. "
            "Clean crisp dark outlines. Zero neon green anywhere on her."
        ),
        "bg": (
            "CRITICAL background & constraints: solid flat pure chroma-key GREEN (#00FF00), completely uniform, "
            "NO gradient, NO ground shadow, NO vignette, NO floating crystal shards, NO text, NO labels, NO Zzz, "
            "NO speech bubbles, NO exclamation marks, NO border. Vertical 9:16 composition with generous green "
            "margin around the entire cat (do not crop ears, tail, paws, or whiskers)."
        ),
        "poses": {
            "idle": "Graceful upright sitting cat pose facing forward, calm serene elegant gentle smile, front paws neatly side by side, fluffy black tail curled nicely to one side.",
            "thinking": "Sitting upright facing forward, curious tilted head, one fluffy black paw resting thoughtfully under her chin, luminous eyes glancing slightly upward/sideways.",
            "coding": "Sitting upright facing slightly forward, calmly focused expression, both front paws raised gently typing in mid-air as if on an invisible keyboard (NO keyboard or laptop).",
            "reading": "Lying sphinx-style looking attentively down at a simple open indigo-violet hardcover book resting in front of her paws (NO legible text on pages).",
            "terminal": "Sitting upright wearing a tiny dark-indigo headset/beret or neat focused pose, confident serene gaze, both front paws raised tapping invisible controls in front of her (NO screen or terminal window).",
            "searching": "Sitting/leaning slightly forward facing front-right, wide curious luminous silver-blue eyes scanning ahead, ears perked up, alert whiskers (NO magnifying glass or question marks).",
            "needs_you": "Sitting upright facing forward, expressive open mouth meowing softly for attention, one front paw raised high waving (showing cute pink paw pads, NO exclamation marks).",
            "error": "Puffed-up startled flustered black cat fur, slightly arched posture, wide annoyed/surprised eyes, flattened ears, tiny open startled hiss/mew mouth, bristled tail.",
            "happy": "Sitting upright purring contentedly, gently closed curved smiling eyes (^ ^), soft serene smile, light rosy blush.",
            "celebrate": "Joyfully standing/hopping on hind legs with both front paws raised high cheering, sparkling bright silver-blue eyes, big happy open smile (NO confetti).",
            "sleep": "Curled up tightly in a cozy black sleeping loaf ball facing slightly sideways, eyes peacefully closed, fluffy tail wrapped around her body (NO floating Zzz).",
            "greeting": "Sitting upright facing forward with a warm graceful welcome expression. ANATOMY CRITICAL: EXACTLY 2 front legs total — her RIGHT front paw (viewer's left) is raised waving hello showing cute pink paw pads, while ONLY her LEFT front leg (viewer's right) stands straight down touching the ground. There MUST be NO front leg directly under the raised waving shoulder (viewer's left side of chest is completely smooth fur with her curled tail and tucked hind paw behind it). Total paws on the ground: 1 front paw + tucked hind paws only.",
        },
        "shards": (
            "Same anime cel-shaded style with clean dark-indigo outlines (#1E1E2B). Horizontal 16:9 sprite sheet "
            "containing EXACTLY 3 SEPARATE floating faceted moonlight silver-blue (#9BD8FF), indigo (#3F4766), and soft gold-glint (#FDE68A) "
            "crystal shards arranged left to right in a single row: 1) left LARGE elongated diamond prism, 2) center MEDIUM "
            "angled shard, 3) right SMALL compact fragment. Solid flat pure #00FF00 green background, WIDE empty green gaps "
            "between all 3 shards so they can be split cleanly, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "kira": {
        "refs": [
            ROOT / "media/characters/kira/reference-sheet.png",
        ],
        "lock": (
            "Generate ONE single full-body cute anime/cartoon game sprite for the female Shiba Inu / Corgi puppy mascot 'Kira' matching "
            "the EXACT design, fur markings, colors, line weight, and cel-shading style of the attached reference.\n"
            "Character design lock (do NOT change anything): adorable golden-apricot puppy (#E09A48) with fluffy cream-white cheeks, "
            "muzzle, chest ruff, belly, eyebrows, and paws (#FFF4E4), big pointy ears with soft pink insides, warm sparkling dark-brown "
            "eyes (#6B4226), cute black nose, fluffy curled tail, neat coral-red bandana collar (#F26A63) with a small golden star tag. "
            "Clean dark brown anime outlines (#5A3A28). Zero neon green anywhere on her."
        ),
        "bg": (
            "CRITICAL background & constraints: solid flat pure chroma-key GREEN (#00FF00), completely uniform, "
            "NO gradient, NO ground shadow, NO vignette, NO floating crystal shards, NO text, NO labels, NO Zzz, "
            "NO speech bubbles, NO exclamation marks, NO border. Vertical 9:16 composition with generous green "
            "margin around the entire puppy (do not crop ears, curled tail, or paws)."
        ),
        "poses": {
            "idle": "Cheerful upright sitting puppy pose facing forward, bright happy open smile with tiny pink tongue peeking out, front paws neatly side by side, fluffy curled tail visible.",
            "thinking": "Sitting upright facing forward, adorable confused head tilt, one ear flopped slightly, curious wide eyes looking slightly up, one front paw raised thoughtfully near her chin.",
            "coding": "Sitting upright facing slightly forward, bright enthusiastic focused grin, both front paws raised energetically typing in mid-air as if on an invisible keyboard (NO keyboard or laptop).",
            "reading": "Lying happily sphinx-style looking attentively down at a simple open coral-and-cream hardcover book resting in front of her paws (NO legible text on pages).",
            "terminal": "Sitting upright facing slightly forward, excited determined puppy expression, both front paws raised tapping invisible controls in front of her (NO screen or terminal window).",
            "searching": "Sitting/leaning alertly forward facing front-right, bright wide curious eyes scanning ahead, pointy ears perked high, excited tail perked (NO magnifying glass or question marks).",
            "needs_you": "Sitting upright facing forward, excited happy bark/woof mouth wide open calling attention, one front paw raised high waving (showing cute pink paw pads, NO exclamation marks).",
            "error": "Flustered surprised grumpy puppy pose, ears pinned back slightly, wide startled brown eyes, knitted brows, tiny wavy worried frown, front paws slightly lifted in comical surprise.",
            "happy": "Sitting upright wagging cheerfully, gently closed curved smiling eyes (^ ^), big delighted open smile, rosy cheeks.",
            "celebrate": "Joyfully hopping up on hind legs with both front paws raised high cheering, huge sparkling happy eyes, delighted open grin, coral bandana fluttering slightly (NO confetti).",
            "sleep": "Curled up tightly in a cozy golden sleeping ball facing slightly sideways, eyes peacefully closed, paws tucked under chin, fluffy tail curled close (NO floating Zzz).",
            "greeting": "Sitting upright facing forward with her bright adorable puppy grin, one front paw raised waving hello showing cute pink paw pads.",
        },
        "shards": (
            "Same anime cel-shaded style with clean dark-brown outlines (#5A3A28). Horizontal 16:9 sprite sheet "
            "containing EXACTLY 3 SEPARATE floating faceted coral-red (#F26A63), warm golden-yellow (#FFD166), and soft cream (#FFF4E4) "
            "crystal shards arranged left to right in a single row: 1) left LARGE elongated diamond prism, 2) center MEDIUM "
            "angled shard, 3) right SMALL compact fragment. Solid flat pure #00FF00 green background, WIDE empty green gaps "
            "between all 3 shards so they can be split cleanly, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "hashi": {
        "refs": [
            ROOT / "media/characters/hashi/reference-sheet.png",
        ],
        "lock": (
            "Generate ONE single full-body cute anime/cartoon game sprite for the male Siberian Husky / Akita dog mascot 'Hashi' matching "
            "the EXACT design, fur markings, colors, line weight, and cel-shading style of the attached reference.\n"
            "Character design lock (do NOT change anything): loyal fluffy blue-grey and white Husky/Akita dog — slate blue-grey back, "
            "ears, mask markings, and fluffy curled plumed tail (#5B6F8A / #364156); fluffy snow-white face, chest ruff, belly, brows, "
            "and paws (#F5F7FA); bright sky-blue/ice-blue eyes (#6EC6FF); dark charcoal nose; cozy cobalt-blue bandana scarf (#3B62C4) "
            "with a tiny silver diamond/crystal clasp. Clean dark slate outlines (#252F3F). Zero neon green anywhere on him."
        ),
        "bg": (
            "CRITICAL background & constraints: solid flat pure chroma-key GREEN (#00FF00), completely uniform, "
            "NO gradient, NO ground shadow, NO vignette, NO floating crystal shards, NO text, NO labels, NO Zzz, "
            "NO speech bubbles, NO exclamation marks, NO border. Vertical 9:16 composition with generous green "
            "margin around the entire dog (do not crop ears, curled tail, or paws)."
        ),
        "poses": {
            "idle": "Calm loyal upright sitting dog pose facing forward, gentle relaxed friendly smile, front paws neatly side by side, fluffy plumed tail curled nicely behind him.",
            "thinking": "Sitting upright facing forward, expressive quizzical eyebrow tilt, head cocked curiously to one side, one front paw resting thoughtfully near his muzzle.",
            "coding": "Sitting upright facing slightly forward, calm determined focused expression, both front paws raised steadily typing in mid-air as if on an invisible keyboard (NO keyboard or laptop).",
            "reading": "Lying calmly sphinx-style looking attentively down at a simple open cobalt-blue hardcover book resting in front of his paws (NO legible text on pages).",
            "terminal": "Sitting upright facing slightly forward, cool serious technician expression, both front paws raised tapping invisible controls in front of him (NO screen or terminal window).",
            "searching": "Sitting/leaning alertly forward facing front-right, bright focused sky-blue eyes scanning ahead, ears perked upright (NO magnifying glass or question marks).",
            "needs_you": "Sitting upright facing forward, earnest loyal open-mouth woof calling for attention, one front paw raised high waving (showing cute paw pads, NO exclamation marks).",
            "error": "Hilariously dramatic panicked Husky pose, wide startled ice-blue eyes, furrowed worried eyebrows, jaw dropped in shocked comical dismay, front paws lifted slightly near his cheeks/head.",
            "happy": "Sitting upright happily panting/smiling, gently closed curved smiling eyes (^ ^), warm goofy grin, soft blush.",
            "celebrate": "Joyfully standing/hopping on hind legs with both front paws raised high cheering, big excited happy grin, sparkling sky-blue eyes, bandana fluttering slightly (NO confetti).",
            "sleep": "Curled up peacefully in a cozy fluffy grey-and-white sleeping ball facing slightly sideways, eyes closed, paws tucked in, fluffy plumed tail wrapped around (NO floating Zzz).",
            "greeting": "Sitting upright facing forward with a loyal warm welcoming grin, one front paw raised waving hello showing cute paw pads.",
        },
        "shards": (
            "Same anime cel-shaded style with clean dark-slate outlines (#252F3F). Horizontal 16:9 sprite sheet "
            "containing EXACTLY 3 SEPARATE floating faceted cobalt-blue (#3B62C4), ice-sky blue (#6EC6FF), and pale frost-white (#CBEAFF) "
            "crystal shards arranged left to right in a single row: 1) left LARGE elongated diamond prism, 2) center MEDIUM "
            "angled shard, 3) right SMALL compact fragment. Solid flat pure #00FF00 green background, WIDE empty green gaps "
            "between all 3 shards so they can be split cleanly, zero touching, zero glow bleed, no text/shadow."
        ),
    },
}


def get_api_key() -> str:
    key = os.environ.get("ABACUS_API_KEY", "").strip()
    if not key:
        env_file = ROOT / ".env.local"
        if env_file.exists():
            for line in env_file.read_text(encoding="utf-8-sig").splitlines():
                stripped = line.strip()
                if stripped.startswith("ABACUS_API_KEY="):
                    key = stripped.split("=", 1)[1].strip().strip('"').strip("'")
                    break
    if not key:
        print(
            "ERROR: Falta ABACUS_API_KEY (ni en variable de entorno ni en .env.local).\n"
            "Configurala en PowerShell (sin pegarla en el chat):\n"
            '  $env:ABACUS_API_KEY = "tu-clave-de-abacus"',
            file=sys.stderr,
        )
        sys.exit(2)
    return key


def data_uri_for(path: Path) -> str:
    mime, _ = mimetypes.guess_type(str(path))
    if not mime:
        mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    b64 = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{b64}"


def api_request(method: str, url: str, api_key: str, payload: dict | None = None, timeout: int = 180) -> dict:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code}: {body[:1200]}") from e


def list_models(api_key: str) -> None:
    res = api_request("GET", f"{API_BASE}/models", api_key, timeout=60)
    ids = sorted(m.get("id", "") for m in res.get("data", []) if isinstance(m, dict))
    interesting = [i for i in ids if re.search(r"banana|image|gemini|flux|gpt.*image|nano", i, re.I)]
    print(f"Total modelos: {len(ids)}")
    print("Modelos relevantes para imagen / Nano Banana:")
    for i in interesting:
        print(f"  - {i}")
    if not interesting:
        print("Primeros 40 modelos disponibles:")
        for i in ids[:40]:
            print(f"  - {i}")


def save_data_uri_or_url(val: str, out_stem: Path) -> Path:
    if val.startswith("data:image/"):
        header, b64 = val.split(",", 1)
        ext = ".png"
        if "jpeg" in header or "jpg" in header:
            ext = ".jpg"
        elif "webp" in header:
            ext = ".webp"
        out = out_stem.with_suffix(ext)
        out.write_bytes(base64.b64decode(b64))
        return out
    if val.startswith(("http://", "https://")):
        req = urllib.request.Request(val, headers={"User-Agent": "kakera-pet-generator/1.0"})
        with urllib.request.urlopen(req, timeout=90) as resp:
            ct = resp.headers.get("Content-Type", "")
            raw = resp.read()
        ext = ".jpg" if "jpeg" in ct or val.lower().endswith((".jpg", ".jpeg")) else ".webp" if "webp" in ct else ".png"
        out = out_stem.with_suffix(ext)
        out.write_bytes(raw)
        return out
    raise ValueError(f"Formato de imagen no reconocido: {val[:80]}")


def extract_image_value(res: dict) -> str | None:
    # 1) Standard OpenAI Images format (por si se usa /images/generations)
    data_list = res.get("data")
    if isinstance(data_list, list):
        for item in data_list:
            if isinstance(item, dict):
                if item.get("b64_json"):
                    return f"data:image/png;base64,{item['b64_json']}"
                if item.get("url"):
                    return item["url"]

    choices = res.get("choices")
    if isinstance(choices, list) and choices:
        msg = choices[0].get("message", {}) if isinstance(choices[0], dict) else {}
        # 2) message.images (OpenRouter / RouteLLM multimodal style)
        images = msg.get("images")
        if isinstance(images, list):
            for img in images:
                if isinstance(img, str):
                    return img
                if isinstance(img, dict):
                    iu = img.get("image_url")
                    if isinstance(iu, dict) and iu.get("url"):
                        return iu["url"]
                    if isinstance(iu, str):
                        return iu
                    if img.get("url"):
                        return img["url"]
                    if img.get("b64_json"):
                        return f"data:image/png;base64,{img['b64_json']}"
        # 3) message.content (list of parts or string/markdown)
        content = msg.get("content")
        if isinstance(content, list):
            for part in content:
                if isinstance(part, dict):
                    iu = part.get("image_url")
                    if isinstance(iu, dict) and iu.get("url"):
                        return iu["url"]
                    if isinstance(iu, str):
                        return iu
                    if part.get("url") and part.get("type") in ("image", "image_url"):
                        return part["url"]
        if isinstance(content, str):
            m = re.search(r"(data:image/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+)", content)
            if m:
                return m.group(1)
            m = re.search(r"!\[[^\]]*\]\((https?://[^)\s]+)\)", content)
            if m:
                return m.group(1)
            m = re.search(r"(https?://\S+\.(?:png|jpg|jpeg|webp)(?:\?\S*)?)", content, re.I)
            if m:
                return m.group(1)
    return None


def find_existing_raw(out_dir: Path, pose: str) -> Path | None:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = out_dir / f"{pose}{ext}"
        if p.exists():
            return p
    return None


def build_refs(char_id: str, pose: str) -> list[Path]:
    refs = [p for p in CHARACTERS[char_id]["refs"] if p.exists()]
    if char_id in ("toto", "lune", "kira", "hashi") and pose != "idle":
        raw_idle = find_existing_raw(ROOT / "raw_sprites" / char_id, "idle")
        if raw_idle:
            # Usar el idle aprobado de la mascota como referencia principal para consistencia total
            refs = [raw_idle, *refs]
    return refs


def generate_one(api_key: str, model: str, char_id: str, pose: str, aspect: str, resolution: str, prompt: str, refs: list[Path], out_dir: Path, overwrite: bool, debug: bool) -> bool:
    existing = find_existing_raw(out_dir, pose)
    if existing and not overwrite:
        print(f"SKIP {char_id}/{pose}: ya existe {existing.name} (usá --overwrite para regenerar)")
        return True

    content: list[dict] = [{"type": "text", "text": prompt}]
    for r in refs:
        content.append({"type": "image_url", "image_url": {"url": data_uri_for(r)}})

    payload = {
        "model": model,
        "messages": [{"role": "user", "content": content}],
        "modalities": ["image"],
        "image_config": {
            "aspect_ratio": aspect,
            "resolution": resolution,
            "num_images": 1,
        },
    }

    print(f"GEN  {char_id}/{pose} -> model={model}, aspect={aspect}, refs={len(refs)} ...")
    res = api_request("POST", f"{API_BASE}/chat/completions", api_key, payload=payload)

    if debug:
        dbg_path = out_dir / f"_debug_{pose}.json"
        dbg_path.write_text(json.dumps(res, indent=2)[:8000], encoding="utf-8")

    img_val = extract_image_value(res)
    if not img_val:
        dbg_path = out_dir / f"_error_{pose}.json"
        dbg_path.write_text(json.dumps(res, indent=2)[:12000], encoding="utf-8")
        print(f"FAIL {char_id}/{pose}: no se encontró imagen en la respuesta (guardado {dbg_path.name})", file=sys.stderr)
        return False

    saved = save_data_uri_or_url(img_val, out_dir / pose)
    print(f"OK   {char_id}/{pose} -> {saved.relative_to(ROOT)} ({saved.stat().st_size // 1024} KB)")
    return True


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--list-models", action="store_true", help="Lista los modelos disponibles en RouteLLM")
    parser.add_argument("--character", choices=sorted(CHARACTERS.keys()), help="Personaje a generar")
    parser.add_argument("--poses", help="Lista separada por comas (ej: coding,terminal o shards). Omitir = todas las faltantes")
    parser.add_argument("--model", default="nano-banana-pro", help="ID del modelo en RouteLLM (ver --list-models)")
    parser.add_argument("--resolution", default="1K", help="Resolución (ej: 1K, 2K)")
    parser.add_argument("--overwrite", action="store_true", help="Sobrescribe archivos ya existentes en raw_sprites/")
    parser.add_argument("--dry-run", action="store_true", help="Muestra qué generaría sin llamar a la API")
    parser.add_argument("--debug", action="store_true", help="Guarda el JSON truncado de la respuesta en raw_sprites/")
    args = parser.parse_args()

    if args.list_models:
        list_models(get_api_key())
        return

    if not args.character:
        parser.error("Indicá --character sora|toto|rin o --list-models")

    cfg = CHARACTERS[args.character]
    out_dir = ROOT / "raw_sprites" / args.character
    out_dir.mkdir(parents=True, exist_ok=True)

    available = list(cfg["poses"].keys())
    if cfg["shards"]:
        available.append("shards")

    if args.poses:
        selected = [p.strip() for p in args.poses.split(",") if p.strip()]
        invalid = [p for p in selected if p not in available]
        if invalid:
            parser.error(f"Poses inválidas para {args.character}: {invalid}. Opciones: {available}")
    else:
        selected = available

    if args.dry_run:
        print(f"DRY-RUN {args.character} (model={args.model}, res={args.resolution}): {selected}")
        for pose in selected:
            refs = build_refs(args.character, pose)
            aspect = "16:9" if pose == "shards" else "9:16"
            print(f"  - {pose}: aspect={aspect}, refs={[r.name for r in refs]}")
        return

    api_key = get_api_key()
    ok_count = 0
    for pose in selected:
        if pose == "shards":
            prompt = cfg["shards"]
            aspect = "16:9"
            refs = build_refs(args.character, pose) if args.character not in ("toto", "lune", "kira", "hashi") else [cfg["refs"][0]]
        else:
            prompt = f"{cfg['lock']}\n\nPose ({pose}): {cfg['poses'][pose]}\n\n{cfg['bg']}"
            aspect = "9:16"
            refs = build_refs(args.character, pose)
        if generate_one(api_key, args.model, args.character, pose, aspect, args.resolution, prompt, refs, out_dir, args.overwrite, args.debug):
            ok_count += 1
        else:
            print("Freno para que podamos revisar el formato de respuesta antes de seguir.", file=sys.stderr)
            sys.exit(1)

    print(f"\nLISTO: {ok_count}/{len(selected)} imágenes de {args.character} en {out_dir.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
