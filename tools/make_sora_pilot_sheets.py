#!/usr/bin/env python3
"""
Piloto de sprite sheets animados para Sora (idle blink, coding manos alternadas, greeting mano saludando).
Parte de las poses aprobadas en media/characters/sora/poses/*.png compuestas sobre #00FF00
para mantener escala, encuadre, vestuario y línea de pies idénticos entre cuadros.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

from cutout_sprite import remove_chroma, verify_alpha
from generate_abacus import API_BASE, api_request, data_uri_for, extract_image_value, get_api_key, save_data_uri_or_url

SORA_POSES = ROOT / "media" / "characters" / "sora" / "poses"
SORA_SHEETS = ROOT / "media" / "characters" / "sora" / "sheets"
RAW_PILOT = ROOT / "raw_sprites" / "sora_pilot"

FRAMES = {
    "idle": (
        "Edit this EXACT chibi anime sprite (keep her EXACT head position, body, hair, bows, headphones, outfit, "
        "legs, sneakers, proportions, colors, line art, and exact scale/placement inside the square canvas — do NOT "
        "move or resize her body even 1 pixel!).\n"
        "Change ONLY her eyes: close both eyes gently in a soft natural mid-blink (curved relaxed dark eyelashes, "
        "calm friendly closed smile). Keep EVERYTHING else 100% identical.\n"
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
    ),
    "coding": (
        "Edit this EXACT chibi anime sprite (keep her EXACT head, face, hair, bows, headphones, jacket, skirt, "
        "legs, sneakers, proportions, colors, line art, and exact scale/placement inside the square canvas — do NOT "
        "move or resize her body!).\n"
        "Change ONLY her hands/forearms slightly for an alternating typing animation frame: raise her LEFT hand "
        "(viewer's right) slightly higher and lower her RIGHT hand (viewer's left) slightly lower, as if tapping the "
        "next key on an invisible floating keyboard. Keep her face, eyes, outfit, and EVERYTHING else 100% identical.\n"
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero keyboard, zero shadows, zero sparkles."
    ),
    "greeting": (
        "Edit this EXACT chibi anime sprite (keep her EXACT head, face, happy smile, hair, bows, headphones, jacket, "
        "skirt, legs, sneakers, proportions, colors, line art, and exact scale/placement inside the square canvas — "
        "do NOT move or resize her body!).\n"
        "Change ONLY the raised waving arm/hand (viewer's left) for a friendly waving animation frame: tilt that raised "
        "open hand noticeably outward to the left (~20 degrees) while keeping her elbow anchored naturally. Keep her "
        "other arm, body, face, outfit, and EVERYTHING else 100% identical.\n"
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero motion lines, zero shadows, zero text."
    ),
}


def composite_on_green(png_path: Path, out_path: Path) -> Path:
    im = Image.open(png_path).convert("RGBA")
    bg = Image.new("RGBA", im.size, (0, 255, 0, 255))
    bg.alpha_composite(im)
    bg.convert("RGB").save(out_path, "PNG")
    return out_path


def align_like_base(cut: Image.Image, base_rgba: Image.Image) -> Image.Image:
    """Escala y alinea el frame 2 usando el mismo alto y baseline que el frame 1 aprobado."""
    base_arr = np.array(base_rgba)
    bys, bxs = np.where(base_arr[:, :, 3] > 16)
    base_h = int(bys.max()) + 1 - int(bys.min())
    base_bottom = int(bys.max()) + 1
    base_cx = (int(bxs.min()) + int(bxs.max()) + 1) / 2.0

    arr = np.array(cut)
    ys, xs = np.where(arr[:, :, 3] > 16)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    crop = cut.crop((x0, y0, x1, y1))

    scale = base_h / (y1 - y0)
    new_w = max(1, int(round(crop.width * scale)))
    new_h = max(1, int(round(crop.height * scale)))
    resized = crop.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", base_rgba.size, (0, 0, 0, 0))
    px = int(round(base_cx - new_w / 2.0))
    py = base_bottom - new_h
    canvas.alpha_composite(resized, (max(0, min(canvas.width - new_w, px)), max(0, min(canvas.height - new_h, py))))

    # Limpieza de cualquier píxel residual verde
    carr = np.array(canvas)
    vis = carr[:, :, 3] > 80
    r, g, b = carr[:, :, 0].astype(int), carr[:, :, 1].astype(int), carr[:, :, 2].astype(int)
    leak = vis & ((g - np.maximum(r, b)) > 45)
    if leak.any():
        carr[:, :, 3][leak] = 0
        canvas = Image.fromarray(carr, "RGBA")
    return canvas


def main() -> None:
    api_key = get_api_key()
    RAW_PILOT.mkdir(parents=True, exist_ok=True)
    SORA_SHEETS.mkdir(parents=True, exist_ok=True)

    for pose, prompt in FRAMES.items():
        base_png = SORA_POSES / f"{pose}.png"
        base_rgba = Image.open(base_png).convert("RGBA")
        ref_green = composite_on_green(base_png, RAW_PILOT / f"{pose}_f1_green.png")

        print(f"GEN pilot frame 2: sora/{pose} ...")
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
            raise RuntimeError(f"Sin imagen para sora/{pose} frame 2")
        saved = save_data_uri_or_url(img_val, RAW_PILOT / f"{pose}_f2_raw")

        cut = remove_chroma(Image.open(saved), "green")
        f2 = align_like_base(cut, base_rgba)
        f2_path = RAW_PILOT / f"{pose}_f2_cut.png"
        f2.save(f2_path, "PNG")
        verify_alpha(f2, f"sora_{pose}_f2.png", "green")

        # Armar strip horizontal 1024x512 en WebP con canal alfa real
        sheet = Image.new("RGBA", (1024, 512), (0, 0, 0, 0))
        sheet.alpha_composite(base_rgba, (0, 0))
        sheet.alpha_composite(f2, (512, 0))
        out_webp = SORA_SHEETS / f"{pose}.webp"
        sheet.save(out_webp, "WEBP", quality=92, method=6)
        print(f"OK  sheet -> {out_webp.relative_to(ROOT)} ({out_webp.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
