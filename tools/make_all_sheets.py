#!/usr/bin/env python3
"""
Genera sprite sheets WebP de 2 frames (idle blink, coding manos/patas alternadas,
greeting mano/pata saludando) para todos los personajes de Kakera Pet.
Uso:
  python tools/make_all_sheets.py kakera aoi haru rin
  python tools/make_all_sheets.py toto lune kira hashi
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

from cutout_sprite import remove_chroma, verify_alpha
from generate_abacus import API_BASE, api_request, data_uri_for, extract_image_value, get_api_key, save_data_uri_or_url
from make_sora_pilot_sheets import align_like_base, composite_on_green

# side = en qué lado de la imagen (vista del espectador) está la mano/pata levantada en greeting.png
CHARS = {
    "kakera": {"kind": "human", "wave_side": "right"},
    "aoi": {"kind": "human", "wave_side": "right"},
    "haru": {"kind": "human", "wave_side": "left"},
    "rin": {"kind": "human", "wave_side": "left"},
    "toto": {"kind": "pet", "wave_side": "left"},
    "lune": {"kind": "pet", "wave_side": "left"},
    "kira": {"kind": "pet", "wave_side": "left"},
    "hashi": {"kind": "pet", "wave_side": "left"},
}


def build_prompt(cid: str, pose: str) -> str:
    meta = CHARS[cid]
    is_pet = meta["kind"] == "pet"
    side = meta["wave_side"]
    out_dir_hint = "outward to the right" if side == "right" else "outward to the left"

    if pose == "idle":
        if is_pet:
            return (
                "Edit this EXACT cute animal mascot sprite (keep its EXACT head position, body, ears, fur markings, "
                "collar/bandana/charm, tail, paws, colors, line art, and exact scale/placement inside the square canvas — "
                "do NOT move or resize the body even 1 pixel!).\n"
                "Change ONLY the eyes: close both eyes gently in a soft natural mid-blink (relaxed curved closed eyelids, "
                "same calm friendly mouth). Keep EVERYTHING else 100% identical.\n"
                "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
            )
        return (
            "Edit this EXACT chibi anime sprite (keep her EXACT head position, body, hair, accessories, headphones, "
            "outfit, legs, sneakers, proportions, colors, line art, and exact scale/placement inside the square canvas — "
            "do NOT move or resize her body even 1 pixel!).\n"
            "Change ONLY her eyes: close both eyes gently in a soft natural mid-blink (curved relaxed dark eyelashes, "
            "calm friendly smile). Keep EVERYTHING else 100% identical.\n"
            "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
        )

    if pose == "coding":
        if is_pet:
            return (
                "Edit this EXACT cute animal mascot sprite (keep its EXACT head, face, ears, fur markings, collar/bandana, "
                "tail, back legs, colors, line art, and exact scale/placement inside the square canvas — do NOT move or resize the body!).\n"
                "Change ONLY its two raised front paws slightly for an alternating typing animation frame: raise the front paw "
                "on the viewer's RIGHT slightly higher and lower the front paw on the viewer's LEFT slightly lower, as if tapping "
                "the next key on an invisible keyboard. Keep EXACTLY 2 front paws total, NO extra limbs, NO keyboard.\n"
                "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
            )
        return (
            "Edit this EXACT chibi anime sprite (keep her EXACT head, face, hair, accessories, headphones, outfit, "
            "legs, sneakers, proportions, colors, line art, and exact scale/placement inside the square canvas — do NOT move or resize her body!).\n"
            "Change ONLY her hands/forearms slightly for an alternating typing animation frame: raise her hand on the viewer's "
            "RIGHT slightly higher and lower her hand on the viewer's LEFT slightly lower, as if tapping the next key on an "
            "invisible floating keyboard. Keep her face, eyes, outfit, and EVERYTHING else 100% identical.\n"
            "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero keyboard, zero shadows, zero sparkles."
        )

    # greeting
    if is_pet:
        return (
            f"Edit this EXACT cute animal mascot sprite (keep its EXACT head, face, ears, fur markings, collar/bandana, "
            f"tail, body, colors, line art, and exact scale/placement inside the square canvas — do NOT move or resize the body!).\n"
            f"Change ONLY the raised waving front paw on the viewer's {side.upper()} side for a friendly waving animation frame: "
            f"tilt that raised waving paw noticeably {out_dir_hint} (~20 degrees). CRITICAL: keep EXACTLY 2 front legs total "
            f"(1 raised waving, 1 planted on the ground — do NOT add any extra paw!). Keep EVERYTHING else 100% identical.\n"
            f"Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero motion lines, zero shadows, zero text."
        )
    return (
        f"Edit this EXACT chibi anime sprite (keep her EXACT head, face, hair, accessories, headphones, outfit, "
        f"legs, sneakers, proportions, colors, line art, and exact scale/placement inside the square canvas — do NOT move or resize her body!).\n"
        f"Change ONLY the raised waving arm/hand on the viewer's {side.upper()} side for a friendly waving animation frame: "
        f"tilt that raised open hand noticeably {out_dir_hint} (~20 degrees) while keeping the elbow anchored naturally. "
        f"Keep her other arm, body, face, eyes, outfit, and EVERYTHING else 100% identical.\n"
        f"Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero motion lines, zero shadows, zero text."
    )


def generate_for_char(api_key: str, cid: str) -> None:
    poses_dir = ROOT / "media" / "characters" / cid / "poses"
    sheets_dir = ROOT / "media" / "characters" / cid / "sheets"
    raw_dir = ROOT / "raw_sprites" / f"{cid}_sheets"
    sheets_dir.mkdir(parents=True, exist_ok=True)
    raw_dir.mkdir(parents=True, exist_ok=True)

    for pose in ("idle", "coding", "greeting"):
        out_webp = sheets_dir / f"{pose}.webp"
        if out_webp.exists():
            print(f"SKIP {cid}/{pose}.webp (ya existe)")
            continue
        base_png = poses_dir / f"{pose}.png"
        base_rgba = Image.open(base_png).convert("RGBA")
        ref_green = composite_on_green(base_png, raw_dir / f"{pose}_f1_green.png")
        prompt = build_prompt(cid, pose)

        print(f"GEN  {cid}/{pose} frame 2 ...")
        payload = {
            "model": "gemini-nano-banana-3",
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": data_uri_for(ref_green)}},
                    ],
                }
            ],
            "modalities": ["image"],
            "image_config": {"aspect_ratio": "1:1", "resolution": "1K", "num_images": 1},
        }
        res = api_request("POST", f"{API_BASE}/chat/completions", api_key, payload=payload)
        img_val = extract_image_value(res)
        if not img_val:
            raise RuntimeError(f"Sin imagen para {cid}/{pose} frame 2")
        saved = save_data_uri_or_url(img_val, raw_dir / f"{pose}_f2_raw")

        cut = remove_chroma(Image.open(saved), "green")
        f2 = align_like_base(cut, base_rgba)
        f2.save(raw_dir / f"{pose}_f2_cut.png", "PNG")
        verify_alpha(f2, f"{cid}_{pose}_f2.png", "green")

        sheet = Image.new("RGBA", (1024, 512), (0, 0, 0, 0))
        sheet.alpha_composite(base_rgba, (0, 0))
        sheet.alpha_composite(f2, (512, 0))
        sheet.save(out_webp, "WEBP", quality=92, method=6)
        print(f"OK   {cid}/sheets/{pose}.webp ({out_webp.stat().st_size // 1024} KB)")


def main() -> None:
    targets = sys.argv[1:] if len(sys.argv) > 1 else list(CHARS.keys())
    invalid = [t for t in targets if t not in CHARS]
    if invalid:
        raise SystemExit(f"Personajes inválidos: {invalid}")
    api_key = get_api_key()
    for cid in targets:
        generate_for_char(api_key, cid)
    print(f"DONE_ALL: {targets}")


if __name__ == "__main__":
    main()
