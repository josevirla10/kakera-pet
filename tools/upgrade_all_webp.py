#!/usr/bin/env python3
"""
Actualiza un personaje a poses 768x768 WebP lossless desde sus fuentes originales
en alta resolución (verificando contra el PNG aprobado para elegir la versión exacta),
y regenera sus 3 cuadros f2 (idle, coding, greeting) en 9:16 nativo para lograr
nitidez y trazo idénticos entre cuadros.

Uso:
  python tools/upgrade_all_webp.py kakera
  python tools/upgrade_all_webp.py aoi haru rin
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
from generate_abacus import API_BASE, api_request, data_uri_for, extract_image_value, get_api_key, save_data_uri_or_url
from polish_sheets import best_shift, shift_rgba
from rebuild_sora_sheets_v2 import edge_grad, match_sharpness
from upgrade_sora_webp import align_like_base, clean_green_leak

CANVAS = 768
POSES = ["idle", "thinking", "coding", "reading", "terminal", "searching", "needs_you", "error", "happy", "celebrate", "sleep", "greeting"]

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


def find_best_raw(cid: str, pose: str, ref_png: Path) -> Path:
    """Encuentra el raw exacto que coincide con el poses/<pose>.png aprobado."""
    raw_dir = ROOT / "raw_sprites" / cid
    candidates: list[Path] = []
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        c = raw_dir / f"{pose}{ext}"
        if c.exists():
            candidates.append(c)

    if not candidates:
        prefixes = [f"kakera_dev_{pose}", f"kakera_{pose}_sprite", f"kakera_{pose}"] if cid == "kakera" else [f"{cid}_{pose}"]
        for af in sorted(ARTIFACTS.glob("*"), key=lambda p: p.stat().st_mtime, reverse=True):
            if af.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp") and any(af.name.startswith(pref) for pref in prefixes):
                candidates.append(af)
    elif cid == "rin" and pose == "idle":
        pass  # raw_sprites doesn't have rin/idle; handled above

    if not candidates:
        raise FileNotFoundError(f"Sin raw para {cid}/{pose}")
    if len(candidates) == 1:
        return candidates[0]

    # Comparar cada candidato recortado a 512x512 contra el PNG aprobado
    ref_arr = np.array(Image.open(ref_png).convert("RGBA"), dtype=np.float32)
    ref_a = ref_arr[:, :, 3] > 128
    best_p = candidates[0]
    best_err = float("inf")
    for c in candidates:
        try:
            cut = remove_chroma(Image.open(c), "green")
            placed = np.array(place_on_canvas(cut, 512, 0.86, 0.94), dtype=np.float32)
            err = float(np.abs(placed[:, :, :3] - ref_arr[:, :, :3]).mean() + np.abs(placed[:, :, 3] - ref_arr[:, :, 3]).mean() * 0.5)
            if err < best_err:
                best_err = err
                best_p = c
        except Exception:
            continue
    return best_p


def build_prompt(cid: str, pose: str) -> str:
    meta = CHARS[cid]
    is_pet = meta["kind"] == "pet"
    side = meta["wave_side"]
    out_dir_hint = "outward to the right" if side == "right" else "outward to the left"

    if pose == "idle":
        if is_pet:
            return (
                "Edit this EXACT cute animal mascot sprite (keep its EXACT head position, body, ears, fur markings, "
                "collar/bandana/charm, tail, paws, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
                "Change ONLY the eyes: close both eyes gently in a soft natural mid-blink (relaxed curved closed eyelids, "
                "same calm friendly mouth). Keep EVERYTHING else 100% identical. "
                "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
            )
        return (
            "Edit this EXACT chibi anime sprite (keep her EXACT head position, body, hair, accessories, headphones, "
            "outfit, legs, sneakers, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
            "Change ONLY her eyes: close both eyes gently in a soft natural mid-blink (curved relaxed dark eyelashes, "
            "calm friendly closed smile). Keep EVERYTHING else 100% identical. "
            "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
        )

    if pose == "coding":
        if is_pet:
            return (
                "Edit this EXACT cute animal mascot sprite (keep its EXACT head, face, ears, fur markings, collar/bandana, "
                "tail, back legs, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
                "Change ONLY its two raised front paws slightly for an alternating typing animation frame: raise the front paw "
                "on the viewer's RIGHT slightly higher and lower the front paw on the viewer's LEFT slightly lower, as if tapping "
                "the next key on an invisible keyboard. Keep EXACTLY 2 front paws total, NO extra limbs, NO keyboard. "
                "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
            )
        return (
            "Edit this EXACT chibi anime sprite (keep her EXACT head, face, hair, accessories, headphones, outfit, "
            "legs, sneakers, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
            "Change ONLY her hands/forearms slightly for an alternating typing animation frame: raise her hand on the viewer's "
            "RIGHT slightly higher and lower her hand on the viewer's LEFT slightly lower, as if tapping the next key on an "
            "invisible floating keyboard. Keep her face, eyes, outfit, and EVERYTHING else 100% identical. "
            "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero keyboard, zero shadows, zero sparkles."
        )

    if is_pet:
        return (
            f"Edit this EXACT cute animal mascot sprite (keep its EXACT head, face, ears, fur markings, collar/bandana, "
            f"tail, body, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
            f"Change ONLY the raised waving front paw on the viewer's {side.upper()} side for a friendly waving animation frame: "
            f"tilt that raised waving paw noticeably {out_dir_hint} (~20 degrees). CRITICAL: keep EXACTLY 2 front legs total "
            f"(1 raised waving, 1 planted on the ground — do NOT add any extra paw!). Keep EVERYTHING else 100% identical. "
            f"Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero motion lines, zero shadows, zero text."
        )
    return (
        f"Edit this EXACT chibi anime sprite (keep her EXACT head, face, hair, accessories, headphones, outfit, "
        f"legs, sneakers, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        f"Change ONLY the raised waving arm/hand on the viewer's {side.upper()} side for a friendly waving animation frame: "
        f"tilt that raised open hand noticeably {out_dir_hint} (~20 degrees) while keeping the elbow anchored naturally. "
        f"Keep her other arm, body, face, eyes, outfit, and EVERYTHING else 100% identical. "
        f"Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero motion lines, zero shadows, zero text."
    )


def build_idle_blink(cid: str, base_rgba: Image.Image, f1_aligned: Image.Image) -> Image.Image:
    f0 = np.array(base_rgba, dtype=np.uint8)
    f1 = np.array(f1_aligned, dtype=np.uint8)
    ys, xs = np.where(f0[:, :, 3] > 20)
    bx0, by0, bx1, by1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    bw, bh = bx1 - bx0, by1 - by0
    is_pet = CHARS[cid]["kind"] == "pet"
    if is_pet:
        rx0, ry0 = int(bx0 + bw * 0.16), int(by0 + bh * 0.22)
        rx1, ry1 = int(bx0 + bw * 0.84), int(by0 + bh * 0.56)
    else:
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


def upgrade_char(api_key: str, cid: str) -> None:
    out_dir = ROOT / "media/characters" / cid
    poses_dir = out_dir / "poses"
    sheets_dir = out_dir / "sheets"
    raw_v2 = ROOT / "raw_sprites" / f"{cid}_sheets_v2"
    sheets_dir.mkdir(parents=True, exist_ok=True)
    raw_v2.mkdir(parents=True, exist_ok=True)

    print(f"\n=== [{cid}] 1/3 Upgrading 12 poses to 768x768 WebP lossless ===")
    raw_map: dict[str, Path] = {}
    base_cache: dict[str, Image.Image] = {}
    for pose in POSES:
        ref_png = poses_dir / f"{pose}.png"
        if not ref_png.exists():
            # Already upgraded? Check webp
            ref_png = poses_dir / f"{pose}.webp"
        raw_src = find_best_raw(cid, pose, ref_png)
        raw_map[pose] = raw_src
        cut = remove_chroma(Image.open(raw_src), "green")
        out = clean_green_leak(place_on_canvas(cut, CANVAS, 0.86, 0.94))
        base_cache[pose] = out
        webp_path = poses_dir / f"{pose}.webp"
        out.save(webp_path, "WEBP", lossless=True, method=4)
        print(f"  {pose:10} <- {raw_src.name} -> {webp_path.stat().st_size // 1024} KB")

    print(f"=== [{cid}] 2/3 Regenerating 3 f2 frames (9:16 native) ===")
    for pose in ("idle", "coding", "greeting"):
        raw_src = raw_map[pose]
        base_rgba = base_cache[pose]
        ref_e = edge_grad(base_rgba)

        payload = {
            "model": "gemini-nano-banana-3",
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": build_prompt(cid, pose)},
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
            raise RuntimeError(f"Sin imagen para {cid}/{pose}")
        saved = save_data_uri_or_url(img_val, raw_v2 / f"{pose}_f2_raw")
        cut = remove_chroma(Image.open(saved), "green")
        f2_sized = align_like_base(cut, base_rgba)
        dx, dy = best_shift(np.array(base_rgba), np.array(f2_sized), search=24)
        f2_shifted = Image.fromarray(shift_rgba(np.array(f2_sized), dx, dy), "RGBA")
        f2_final = build_idle_blink(cid, base_rgba, f2_shifted) if pose == "idle" else match_sharpness(f2_shifted, ref_e)
        f2_after = edge_grad(f2_final)
        verify_alpha(f2_final, f"{cid}_{pose}_f2.webp", "green")

        sheet = Image.new("RGBA", (CANVAS * 2, CANVAS), (0, 0, 0, 0))
        sheet.alpha_composite(base_rgba, (0, 0))
        sheet.alpha_composite(f2_final, (CANVAS, 0))
        out_webp = sheets_dir / f"{pose}.webp"
        sheet.save(out_webp, "WEBP", lossless=True, method=4)
        print(f"  sheet {pose:8}: shift=({dx},{dy}) edge {ref_e:.2f}/{f2_after:.2f} ({out_webp.stat().st_size//1024} KB)")

    print(f"=== [{cid}] 3/3 Updating manifest.json and cleaning old PNGs ===")
    mpath = out_dir / "manifest.json"
    data = json.loads(mpath.read_text(encoding="utf-8"))
    data["canvas"] = {"width": CANVAS, "height": CANVAS, "baselineY": round(CANVAS * 0.94)}
    for pose, pcfg in data["poses"].items():
        pcfg["image"] = f"poses/{pose}.webp"
    mpath.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for old_png in poses_dir.glob("*.png"):
        old_png.unlink()
    print(f"DONE_CHAR: {cid}")


def main() -> None:
    targets = sys.argv[1:]
    if not targets:
        raise SystemExit("Uso: python tools/upgrade_all_webp.py <cid1> [<cid2> ...]")
    api_key = get_api_key()
    for cid in targets:
        upgrade_char(api_key, cid)


if __name__ == "__main__":
    main()
