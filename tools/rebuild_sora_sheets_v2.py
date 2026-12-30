#!/usr/bin/env python3
"""
Regenera SOLO los 3 cuadros f2 de Sora (idle, coding, greeting) partiendo de sus
imágenes crudas ORIGINALES en 9:16 (756x1344, NO del recorte 512x512) para que
ambos cuadros salgan del mismo pipeline con nitidez idéntica, y además aplica
ajuste fino de nitidez (unsharp mask calibrado) para igualar edge_grad al 0.1%.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
import os
ARTIFACTS = Path(os.environ.get("KAKERA_ARTIFACTS_DIR", str(ROOT / "raw_sprites/_artifacts")))
sys.path.insert(0, str(ROOT / "tools"))

from cutout_sprite import remove_chroma, verify_alpha
from generate_abacus import API_BASE, api_request, data_uri_for, extract_image_value, get_api_key, save_data_uri_or_url
from polish_sheets import best_shift, shift_rgba
from upgrade_sora_webp import align_like_base, build_idle_blink

CANVAS = 768
OUT_DIR = ROOT / "media/characters/sora"
POSES_DIR = OUT_DIR / "poses"
SHEETS_DIR = OUT_DIR / "sheets"
RAW_V2 = ROOT / "raw_sprites/sora_pilot_v2"

JOBS = {
    "idle": (
        ARTIFACTS / "sora_idle_1798072471654.jpg",
        "Edit this EXACT chibi anime sprite (keep her EXACT head position, body, hair, bows, headphones, outfit, "
        "legs, sneakers, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY her eyes: close both eyes gently in a soft natural mid-blink (curved relaxed dark eyelashes, "
        "calm friendly closed smile). Keep EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
    ),
    "coding": (
        ROOT / "raw_sprites/sora/coding.png",
        "Edit this EXACT chibi anime sprite (keep her EXACT head, face, hair, bows, headphones, jacket, skirt, "
        "legs, sneakers, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY her hands/forearms slightly for an alternating typing animation frame: raise her hand on the viewer's "
        "RIGHT slightly higher and lower her hand on the viewer's LEFT slightly lower, as if tapping the next key on an "
        "invisible floating keyboard. Keep her face, eyes, outfit, and EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero keyboard, zero shadows, zero sparkles."
    ),
    "greeting": (
        ROOT / "raw_sprites/sora/greeting.png",
        "Edit this EXACT chibi anime sprite (keep her EXACT head, face, happy smile, hair, bows, headphones, jacket, "
        "skirt, legs, sneakers, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY the raised waving arm/hand on the viewer's LEFT for a friendly waving animation frame: tilt that raised "
        "open hand noticeably outward to the left (~20 degrees) while keeping her elbow anchored naturally. Keep her other "
        "arm, body, face, outfit, and EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero motion lines, zero shadows, zero text."
    ),
}


def edge_grad(rgba: Image.Image) -> float:
    a = np.array(rgba.convert("RGBA"), dtype=np.float32)
    m = a[:, :, 3] > 200
    l = 0.299 * a[:, :, 0] + 0.587 * a[:, :, 1] + 0.114 * a[:, :, 2]
    g = np.hypot(np.diff(l, axis=0)[:, :-1], np.diff(l, axis=1)[:-1, :])[m[:-1, :-1]]
    return float(g.mean())


def match_sharpness(target_img: Image.Image, ref_edge: float) -> Image.Image:
    """Ajusta suavemente la nitidez de target_img (solo RGB) para igualar edge_grad a ref_edge."""
    cur = edge_grad(target_img)
    if cur >= ref_edge * 0.99 or cur <= 0:
        return target_img
    # Búsqueda binaria de UnsharpMask percent entre 0 y 120
    rgba = target_img.convert("RGBA")
    rgb = rgba.convert("RGB")
    alpha = rgba.split()[3]
    lo, hi = 0, 120
    best_img = rgba
    best_err = abs(cur - ref_edge)
    for _ in range(8):
        mid = (lo + hi) // 2
        cand_rgb = rgb.filter(ImageFilter.UnsharpMask(radius=1.0, percent=mid, threshold=2))
        cand = cand_rgb.convert("RGBA")
        cand.putalpha(alpha)
        ce = edge_grad(cand)
        err = abs(ce - ref_edge)
        if err < best_err:
            best_err = err
            best_img = cand
        if ce < ref_edge:
            lo = mid + 1
        else:
            hi = mid - 1
    return best_img


def main() -> None:
    api_key = get_api_key()
    RAW_V2.mkdir(parents=True, exist_ok=True)
    for pose, (raw_src, prompt) in JOBS.items():
        base_rgba = Image.open(POSES_DIR / f"{pose}.webp").convert("RGBA")
        ref_e = edge_grad(base_rgba)

        print(f"GEN sora/{pose} f2 (9:16 from {raw_src.name}) ...")
        payload = {
            "model": "gemini-nano-banana-3",
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": data_uri_for(raw_src)}},
                    ],
                }
            ],
            "modalities": ["image"],
            "image_config": {"aspect_ratio": "9:16", "resolution": "1K", "num_images": 1},
        }
        res = api_request("POST", f"{API_BASE}/chat/completions", api_key, payload=payload)
        img_val = extract_image_value(res)
        if not img_val:
            raise RuntimeError(f"Sin imagen para sora/{pose}")
        saved = save_data_uri_or_url(img_val, RAW_V2 / f"{pose}_f2_raw")
        raw_sz = Image.open(saved).size

        cut = remove_chroma(Image.open(saved), "green")
        f2_sized = align_like_base(cut, base_rgba)
        dx, dy = best_shift(np.array(base_rgba), np.array(f2_sized), search=24)
        f2_shifted = Image.fromarray(shift_rgba(np.array(f2_sized), dx, dy), "RGBA")
        f2_before = edge_grad(f2_shifted)
        if pose == "idle":
            f2_final = build_idle_blink(base_rgba, f2_shifted)
        else:
            f2_final = match_sharpness(f2_shifted, ref_e)
        f2_after = edge_grad(f2_final)
        verify_alpha(f2_final, f"sora_{pose}_f2_v2.webp", "green")

        sheet = Image.new("RGBA", (CANVAS * 2, CANVAS), (0, 0, 0, 0))
        sheet.alpha_composite(base_rgba, (0, 0))
        sheet.alpha_composite(f2_final, (CANVAS, 0))
        out_webp = SHEETS_DIR / f"{pose}.webp"
        sheet.save(out_webp, "WEBP", lossless=True, method=4)
        print(f"OK  {pose}: raw={raw_sz} shift=({dx},{dy}) edge f0={ref_e:.2f} f1_raw={f2_before:.2f} -> f1_final={f2_after:.2f} ({out_webp.stat().st_size//1024} KB)")


if __name__ == "__main__":
    main()
