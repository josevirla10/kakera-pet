#!/usr/bin/env python3
"""
Re-recorta las 12 poses de Sora directamente desde sus fuentes originales en alta resolución
a lienzo cuadrado 768x768 en WebP sin pérdida (lossless=True), y arma sus 3 sprite sheets
(idle, coding, greeting) a 1536x768 WebP sin pérdida usando también los frame 2 crudos (1024x1024)
alineados y con parpadeo bloqueado a los ojos.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
import os
ARTIFACTS = Path(os.environ.get("KAKERA_ARTIFACTS_DIR", str(ROOT / "raw_sprites/_artifacts")))
sys.path.insert(0, str(ROOT / "tools"))

from cutout_sprite import place_on_canvas, remove_chroma, verify_alpha
from polish_sheets import best_shift, shift_rgba

CANVAS = 768
RAW_MAP = {
    "idle": ARTIFACTS / "sora_idle_1798072471654.jpg",
    "thinking": ARTIFACTS / "sora_thinking_1798142069517.jpg",
    "reading": ARTIFACTS / "sora_reading_1798142156377.jpg",
    "coding": ROOT / "raw_sprites/sora/coding.png",
    "terminal": ROOT / "raw_sprites/sora/terminal.png",
    "searching": ROOT / "raw_sprites/sora/searching.png",
    "needs_you": ROOT / "raw_sprites/sora/needs_you.png",
    "error": ROOT / "raw_sprites/sora/error.png",
    "happy": ROOT / "raw_sprites/sora/happy.png",
    "celebrate": ROOT / "raw_sprites/sora/celebrate.png",
    "sleep": ROOT / "raw_sprites/sora/sleep.png",
    "greeting": ROOT / "raw_sprites/sora/greeting.png",
}

OUT_DIR = ROOT / "media/characters/sora"
POSES_DIR = OUT_DIR / "poses"
SHEETS_DIR = OUT_DIR / "sheets"
RAW_PILOT = ROOT / "raw_sprites/sora_pilot"


def clean_green_leak(img: Image.Image) -> Image.Image:
    arr = np.array(img.convert("RGBA"))
    vis = arr[:, :, 3] > 80
    r, g, b = arr[:, :, 0].astype(int), arr[:, :, 1].astype(int), arr[:, :, 2].astype(int)
    leak = vis & ((g - np.maximum(r, b)) > 45)
    if leak.any():
        arr[:, :, 3][leak] = 0
        return Image.fromarray(arr, "RGBA")
    return img


def align_like_base(cut: Image.Image, base_rgba: Image.Image) -> Image.Image:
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
    canvas.alpha_composite(
        resized,
        (max(0, min(canvas.width - new_w, px)), max(0, min(canvas.height - new_h, py))),
    )
    return clean_green_leak(canvas)


def build_idle_blink(base_rgba: Image.Image, f1_aligned: Image.Image) -> Image.Image:
    f0 = np.array(base_rgba, dtype=np.uint8)
    f1 = np.array(f1_aligned, dtype=np.uint8)
    ys, xs = np.where(f0[:, :, 3] > 20)
    bx0, by0, bx1, by1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    bw, bh = bx1 - bx0, by1 - by0
    rx0, ry0 = int(bx0 + bw * 0.20), int(by0 + bh * 0.26)
    rx1, ry1 = int(bx0 + bw * 0.80), int(by0 + bh * 0.55)

    rgb_diff = np.abs(f0[:, :, :3].astype(np.float32) - f1[:, :, :3].astype(np.float32)).mean(axis=2)
    alpha_diff = np.abs(f0[:, :, 3].astype(np.float32) - f1[:, :, 3].astype(np.float32))
    changed = (rgb_diff > 14) | (alpha_diff > 24)

    roi_mask = np.zeros((CANVAS, CANVAS), dtype=np.uint8)
    sh, sw = ry1 - ry0, rx1 - rx0
    fade = np.ones((sh, sw), dtype=np.float32)
    edge = 14
    for i in range(min(edge, sh // 2)):
        w = (i + 1) / edge
        fade[i, :] = np.minimum(fade[i, :], w)
        fade[sh - 1 - i, :] = np.minimum(fade[sh - 1 - i, :], w)
    for j in range(min(edge, sw // 2)):
        w = (j + 1) / edge
        fade[:, j] = np.minimum(fade[:, j], w)
        fade[:, sw - 1 - j] = np.minimum(fade[:, sw - 1 - j], w)

    sub = (changed[ry0:ry1, rx0:rx1].astype(np.uint8)) * 255
    sub_img = Image.fromarray(sub, mode="L").filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(radius=6.0))
    arr_sub = np.clip(np.array(sub_img, dtype=np.float32) * 1.45, 0, 255) * fade
    roi_mask[ry0:ry1, rx0:rx1] = arr_sub.astype(np.uint8)
    return Image.composite(f1_aligned, base_rgba, Image.fromarray(roi_mask, mode="L"))


def main() -> None:
    base_cache: dict[str, Image.Image] = {}
    print("=== 1. Poses 768x768 WebP lossless ===")
    for pose, raw_path in RAW_MAP.items():
        assert raw_path.exists(), f"Falta raw: {raw_path}"
        cut = remove_chroma(Image.open(raw_path), "green")
        out = clean_green_leak(place_on_canvas(cut, CANVAS, 0.86, 0.94))
        base_cache[pose] = out
        webp_path = POSES_DIR / f"{pose}.webp"
        out.save(webp_path, "WEBP", lossless=True, method=4)
        verify_alpha(out, webp_path.name, "green")
        print(f"   saved {webp_path.relative_to(ROOT)} ({webp_path.stat().st_size // 1024} KB)")

    print("=== 2. Sprite sheets 1536x768 WebP lossless ===")
    for pose in ("idle", "coding", "greeting"):
        base_rgba = base_cache[pose]
        f2_raw = RAW_PILOT / f"{pose}_f2_raw.png"
        assert f2_raw.exists(), f"Falta f2 raw: {f2_raw}"
        f2_cut = remove_chroma(Image.open(f2_raw), "green")
        f2_sized = align_like_base(f2_cut, base_rgba)
        dx, dy = best_shift(np.array(base_rgba), np.array(f2_sized), search=24)
        f2_shifted = Image.fromarray(shift_rgba(np.array(f2_sized), dx, dy), "RGBA")
        f2_final = build_idle_blink(base_rgba, f2_shifted) if pose == "idle" else f2_shifted

        sheet = Image.new("RGBA", (CANVAS * 2, CANVAS), (0, 0, 0, 0))
        sheet.alpha_composite(base_rgba, (0, 0))
        sheet.alpha_composite(f2_final, (CANVAS, 0))
        out_webp = SHEETS_DIR / f"{pose}.webp"
        sheet.save(out_webp, "WEBP", lossless=True, method=4)
        print(f"   sheet {out_webp.relative_to(ROOT)} shift=({dx},{dy}) ({out_webp.stat().st_size // 1024} KB)")

    print("=== 3. Actualizando manifest.json de Sora ===")
    mpath = OUT_DIR / "manifest.json"
    data = json.loads(mpath.read_text(encoding="utf-8"))
    data["canvas"] = {"width": CANVAS, "height": CANVAS, "baselineY": round(CANVAS * 0.94)}
    for pose, pcfg in data["poses"].items():
        pcfg["image"] = f"poses/{pose}.webp"
    mpath.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("DONE_SORA_WEBP_768")


if __name__ == "__main__":
    main()
