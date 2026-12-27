#!/usr/bin/env python3
"""
Genera hojas de referencia (16:9) para Lune, Kira y Hashi usando
Abacus.AI RouteLLM API (gemini-nano-banana-3) y las guarda en
media/characters/<id>/reference-sheet.png.
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

from generate_abacus import API_BASE, api_request, data_uri_for, extract_image_value, get_api_key, save_data_uri_or_url

TOTO_REF = ROOT / "media/characters/toto/reference-sheet.png"

SHEETS = {
    "lune": (
        "Generate ONE clean 16:9 character reference sheet in the exact same cute anime/cartoon cel-shaded "
        "game-mascot style as the attached Toto reference sheet (same crisp line weight, expressive eyes, fluffy fur). "
        "Character: 'Lune' — a sleek yet fluffy **BLACK female cat** mascot for Kakera Labs. "
        "Design: silky jet-black/midnight-charcoal fluffy fur (#1E1E2B with cool indigo-slate highlights #3F4766), "
        "tiny white tuft inside ears, large luminous pale silver-blue/cyan-lavender eyes (#9BD8FF), cute dark-pink nose, "
        "wearing a thin indigo velvet collar with a small glowing silver-gold **crescent moon charm**. "
        "Layout on a clean soft off-white/lavender-tinted studio background: "
        "- Left: large hero portrait sitting gracefully upright facing forward. "
        "- Top-right: turnaround views (front, 3/4, side profile, back) with a sleek fluffy black tail curled gracefully. "
        "- Middle-right: 6 facial expression heads (happy, serious/calm, surprised, sleepy, curious, annoyed). "
        "- Bottom: clean color palette swatches (#1E1E2B, #3F4766, #9BD8FF, #FDE68A, #F3A6C8) and her crescent moon collar charm. "
        "No logos of third parties, no Japanese franchise references, NO neon green anywhere on her body (so green chroma-key works cleanly later). "
        "Minimal clean English/Spanish title 'Lune' at top left."
    ),
    "kira": (
        "Generate ONE clean 16:9 character reference sheet in the exact same cute anime/cartoon cel-shaded "
        "game-mascot style as the attached Toto reference sheet (same crisp line weight, expressive eyes, fluffy fur). "
        "Character: 'Kira' — an adorable **golden-and-cream Shiba Inu / Corgi female puppy** mascot for Kakera Labs. "
        "Design: warm golden-apricot fur (#E09A48) with fluffy cream-white cheeks, muzzle, chest ruff, belly, eyebrows, and paws (#FFF4E4), "
        "big expressive pointy ears with soft coral-pink insides, big sparkling warm brown-amber eyes (#6B4226), cute little black nose, "
        "short fluffy curled tail, wearing a neat **coral-red bandana collar** (#F26A63) with a small golden **star tag**. "
        "Layout on a clean soft off-white/peach-tinted studio background: "
        "- Left: large hero portrait sitting cheerfully upright with a bright friendly puppy smile and tongue slightly peeking out. "
        "- Top-right: turnaround views (front, 3/4, side profile, back) showing her cute fluffy curled tail and short legs. "
        "- Middle-right: 6 facial expression heads (happy, excited, surprised, sleepy, thinking/head-tilt, grumpy/flustered). "
        "- Bottom: clean color palette swatches (#E09A48, #FFF4E4, #F26A63, #FFD166, #5A3A28) and her bandana/star tag. "
        "No logos of third parties, NO neon green anywhere on her body (so green chroma-key works cleanly later). "
        "Minimal clean title 'Kira' at top left."
    ),
    "hashi": (
        "Generate ONE clean 16:9 character reference sheet in the exact same cute anime/cartoon cel-shaded "
        "game-mascot style as the attached Toto reference sheet (same crisp line weight, expressive eyes, fluffy fur). "
        "Character: 'Hashi' — a loyal, calm, slightly goofy **blue-grey and white Siberian Husky / Akita male dog** mascot for Kakera Labs. "
        "Design: slate blue-grey fluffy back, ears, mask markings, and fluffy plumed tail (#5B6F8A / #364156) with fluffy pure snow-white face, chest ruff, belly, brows, and paws (#F5F7FA), "
        "expressive cute eyebrows, bright sky-blue/ice-blue eyes (#6EC6FF), cute dark charcoal nose, "
        "wearing a cozy **cobalt-blue / indigo scarf-bandana** (#3B62C4) with a tiny silver diamond/crystal clasp (NO green!). "
        "Layout on a clean soft off-white/sky-tinted studio background: "
        "- Left: large hero portrait sitting calmly and loyally upright facing forward with a relaxed gentle grin. "
        "- Top-right: turnaround views (front, 3/4, side profile, back) showing his fluffy curled tail. "
        "- Middle-right: 6 facial expression heads (happy, calm/serious, surprised, sleepy, confused/thinking, dramatic panicked error). "
        "- Bottom: clean color palette swatches (#364156, #5B6F8A, #F5F7FA, #6EC6FF, #3B62C4) and his indigo bandana/silver clasp. "
        "No logos of third parties, NO neon green anywhere on his body (so green chroma-key works cleanly later). "
        "Minimal clean title 'Hashi' at top left."
    ),
}


def main() -> None:
    api_key = get_api_key()
    targets = sys.argv[1:] if len(sys.argv) > 1 else ["lune", "kira", "hashi"]
    ref_uri = data_uri_for(TOTO_REF)

    for cid in targets:
        prompt = SHEETS[cid]
        out_dir = ROOT / "media" / "characters" / cid
        out_dir.mkdir(parents=True, exist_ok=True)
        out_stem = out_dir / "reference-sheet"
        print(f"GEN ref sheet: {cid} ...")
        payload = {
            "model": "gemini-nano-banana-3",
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": ref_uri}},
                    ],
                }
            ],
            "modalities": ["image"],
            "image_config": {
                "aspect_ratio": "16:9",
                "resolution": "1K",
                "num_images": 1,
            },
        }
        res = api_request("POST", f"{API_BASE}/chat/completions", api_key, payload=payload)
        img_val = extract_image_value(res)
        if not img_val:
            raise RuntimeError(f"Sin imagen para {cid}")
        saved = save_data_uri_or_url(img_val, out_stem)
        # Normalizar a reference-sheet.png real con Pillow
        from PIL import Image
        png_path = out_dir / "reference-sheet.png"
        if saved != png_path:
            Image.open(saved).convert("RGBA").save(png_path, "PNG")
            saved.unlink()
        print(f"OK  {cid} -> {png_path.relative_to(ROOT)} ({png_path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
