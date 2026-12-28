#!/usr/bin/env python3
"""
Regenera ABSOLUTAMENTE TODAS las imágenes runtime de Sora (12 poses, 3 sprite sheets
animados y 6 cristales) con UN solo pipeline (Abacus gemini-nano-banana-3) y UN solo
formato de salida: WebP sin pérdida (lossless=True).

Fases:
  --phase idle    : genera primero raw_sprites/sora_v2/idle.* desde reference-sheet.png
  --phase poses   : genera las 11 poses restantes fijando el nuevo idle + reference-sheet
  --phase shards  : genera la hoja 16:9 de 3 cristales de Sora
  --phase sheets  : genera los 3 cuadros f2 (idle, coding, greeting) desde los nuevos raws 9:16
  --phase build   : recorta y arma 12 poses + 3 sheets + 6 shards TODO en WebP lossless,
                    borra shards/*.png antiguos y actualiza manifest.json
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

from cutout_sprite import (
    place_on_canvas,
    remove_chroma,
    split_horizontal_components,
    verify_alpha,
)
from generate_abacus import (
    API_BASE,
    api_request,
    data_uri_for,
    extract_image_value,
    get_api_key,
    save_data_uri_or_url,
)
from polish_sheets import best_shift, shift_rgba
from rebuild_sora_sheets_v2 import edge_grad, match_sharpness
from upgrade_sora_webp import align_like_base, build_idle_blink, clean_green_leak

MODEL = "gemini-nano-banana-3"
CANVAS = 768
SHARD_CANVAS = 192
RAW_DIR = ROOT / "raw_sprites/sora_v2"
OUT_DIR = ROOT / "media/characters/sora"
REF_SHEET = OUT_DIR / "reference-sheet.png"

SORA_LOCK = (
    "Generate ONE single full-body chibi anime sprite for the original Kakera Labs character 'Sora' "
    "matching the EXACT character design, outfit, face, colors, line weight, cel-shading style, and "
    "1:2 chibi proportions of the attached reference(s).\n"
    "Character design lock (do NOT change anything): bright orange-red long hair tied in high twin-tails "
    "with large red bows/ribbons, white/silver headphones with a red play-triangle emblem on each earcup, "
    "cropped red zip-up jacket with yellow drawstrings, black ribbed cuffs/hem, tiny white play-triangle "
    "arm patch detail, dark charcoal inner shirt, dark mini-skirt with black thigh strap, dark thigh-high "
    "socks, white/red high-top sneakers, bright sky-blue anime eyes. NO numbers on hair clips, NO sci-fi plugsuit."
)

BG = (
    "CRITICAL background & constraints: solid flat pure chroma-key GREEN (#00FF00), completely uniform, "
    "NO gradient, NO ground shadow, NO vignette, NO floating crystal shards, NO cat companion, NO text, "
    "NO labels, NO border. Vertical 9:16 composition with generous green margin around her entire silhouette "
    "(do not crop bows, twin-tails, hands, or feet)."
)

POSES = {
    "idle": (
        "Full body standing centered facing forward in a classic relaxed idle stance, bright sky-blue eyes "
        "looking at viewer, warm confident slight smile, light blush, arms relaxed comfortably at her sides "
        "with open hands slightly angled out, feet flat on the ground line."
    ),
    "thinking": (
        "Full body standing centered 3/4, curious thoughtful expression glancing slightly up/sideways, "
        "one hand raised with finger lightly touching her chin, other arm supporting her elbow, feet flat."
    ),
    "coding": (
        "Full body standing centered 3/4, bright determined blue eyes, confident small grin, both hands "
        "raised typing purposefully on an invisible floating keyboard in front of her chest (NO laptop, "
        "tablet, or keyboard), feet flat on the same ground line."
    ),
    "reading": (
        "Full body standing centered 3/4, attentive focused expression looking down slightly, both hands "
        "holding an open dark-red hardcover book at chest level (NO legible text on pages), feet flat."
    ),
    "terminal": (
        "Full body standing centered 3/4, commanding sharply focused expression, slight smirk, both hands "
        "raised tapping invisible controls at chest level (NO terminal window or screen), feet flat on the "
        "same ground line."
    ),
    "searching": (
        "Full body standing centered 3/4, curious sharp blue eyes scanning ahead, slightly raised brow, "
        "one hand raised near her forehead shading her eyes, other hand on her hip/waist, feet flat on the "
        "same ground line (NO magnifying glass or question marks)."
    ),
    "needs_you": (
        "Full body standing centered facing forward, expressive attention-getting face (wide bright blue "
        "eyes, cute open 'hey!' smile), one arm raised high waving energetically, other hand near her "
        "cheek/mouth beckoning, feet flat (NO exclamation marks or speech bubbles)."
    ),
    "error": (
        "Full body standing centered facing forward, dramatically flustered/panicked expression (wide "
        "startled blue eyes, knitted brows, wavy worried mouth, blush), both hands clutching her "
        "headphones/head, knees slightly inward, feet flat (NO floating anger marks or sweat drops)."
    ),
    "happy": (
        "Full body standing centered facing forward, warm happy closed-eye smile, rosy cheeks, hands "
        "clasped happily near her chest, relaxed upright stance, feet flat (NO floating hearts or sparkles)."
    ),
    "celebrate": (
        "Full body joyfully hopping slightly with both arms raised high in a double fist-pump victory "
        "cheer, big triumphant open-mouth grin, sparkling blue eyes, twin-tails flared slightly outward "
        "(NO confetti or floating sparkles)."
    ),
    "sleep": (
        "Full body standing peaceful sleepy/dozing pose matching the idle baseline, gently closed eyes, "
        "soft blush, tiny peaceful mouth, relaxed shoulders, hands loosely folded in front, feet flat "
        "(NO floating Zzz, pillow, or bed)."
    ),
    "greeting": (
        "Full body standing centered facing forward, cheerful welcoming smile, bright blue eyes, one hand "
        "raised waving hello (open palm facing viewer), other hand relaxed at her side, feet flat "
        "(NO motion lines or sparkles)."
    ),
}

SHARDS_PROMPT = (
    "Clean anime cel-shaded game icon style matching the attached Sora reference sheet with crisp dark "
    "ink outlines (#1F2330). Horizontal 16:9 sprite sheet containing EXACTLY 3 SEPARATE floating faceted "
    "crystal shards arranged left to right in a single row: crimson red (#E53935), deep ruby shadow (#7A0F18), "
    "and warm golden-yellow highlight (#FFC857). Left: LARGE elongated diamond prism. Center: MEDIUM angled "
    "shard. Right: SMALL compact fragment. Solid flat pure #00FF00 green background, WIDE empty green gaps "
    "between all 3 shards so they can be split cleanly, zero touching, zero glow bleed, no text, no shadow."
)

F2_PROMPTS = {
    "idle": (
        "Edit this EXACT chibi anime sprite (keep her EXACT head position, body, hair, bows, headphones, outfit, "
        "legs, sneakers, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY her eyes: close both eyes gently in a soft natural mid-blink (curved relaxed dark eyelashes, "
        "calm friendly closed smile). Keep EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
    ),
    "coding": (
        "Edit this EXACT chibi anime sprite (keep her EXACT head, face, hair, bows, headphones, jacket, skirt, "
        "legs, sneakers, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY her hands/forearms slightly for an alternating typing animation frame: raise her hand on the viewer's "
        "RIGHT slightly higher and lower her hand on the viewer's LEFT slightly lower, as if tapping the next key on an "
        "invisible floating keyboard. Keep her face, eyes, outfit, and EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero keyboard, zero shadows, zero sparkles."
    ),
    "greeting": (
        "Edit this EXACT chibi anime sprite (keep her EXACT head, face, happy smile, hair, bows, headphones, jacket, "
        "skirt, legs, sneakers, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY the raised waving arm/hand for a friendly waving animation frame: tilt that raised open hand "
        "noticeably outward (~20 degrees) while keeping her elbow anchored naturally. Keep her other arm, body, face, "
        "outfit, and EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero motion lines, zero shadows, zero text."
    ),
}


def find_raw(stem: str) -> Path | None:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = RAW_DIR / f"{stem}{ext}"
        if p.exists():
            return p
    return None


def call_abacus(api_key: str, prompt: str, refs: list[Path], aspect: str, stem: str, overwrite: bool) -> Path:
    existing = find_raw(stem)
    if existing and not overwrite:
        print(f"SKIP {stem}: already exists ({existing.name})")
        return existing

    content: list[dict] = [{"type": "text", "text": prompt}]
    for r in refs:
        content.append({"type": "image_url", "image_url": {"url": data_uri_for(r)}})

    payload = {
        "model": MODEL,
        "messages": [{"role": "user", "content": content}],
        "modalities": ["image"],
        "image_config": {"aspect_ratio": aspect, "resolution": "1K", "num_images": 1},
    }
    print(f"GEN  {stem} (aspect={aspect}, refs={[r.name for r in refs]}) ...")
    res = api_request("POST", f"{API_BASE}/chat/completions", api_key, payload=payload)
    img_val = extract_image_value(res)
    if not img_val:
        dbg = RAW_DIR / f"_error_{stem}.json"
        dbg.write_text(json.dumps(res, indent=2)[:8000], encoding="utf-8")
        raise RuntimeError(f"No image returned for {stem} (saved {dbg.name})")
    saved = save_data_uri_or_url(img_val, RAW_DIR / stem)
    # Normalizar a archivo sin confusión de extensión leyendo tamaño real
    sz = Image.open(saved).size
    print(f"OK   {stem} -> {saved.name} {sz} ({saved.stat().st_size // 1024} KB)")
    return saved


def build_shards_webp(raw_shards: Path, out_shards_dir: Path) -> None:
    out_shards_dir.mkdir(parents=True, exist_ok=True)
    cut = remove_chroma(Image.open(raw_shards), "green")
    parts = split_horizontal_components(cut, expected_count=3)
    base_names = ["shard-large.webp", "shard-medium.webp", "shard-small.webp"]
    for name, part in zip(base_names, parts):
        sq = clean_green_leak(place_on_canvas(part, SHARD_CANVAS, 0.80, 0.90))
        out_path = out_shards_dir / name
        sq.save(out_path, "WEBP", lossless=True, method=4)
        verify_alpha(sq, name, "green")

    # Generar variantes happy, alert, error desde shard-large.webp -> WebP lossless
    src = Image.open(out_shards_dir / "shard-large.webp").convert("RGBA")
    arr = np.array(src, dtype=np.float32)
    alpha = arr[:, :, 3]
    rgb = arr[:, :, :3]
    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]) / 255.0
    is_outline = lum < 0.38

    happy = arr.copy()
    happy[:, :, :3] = np.clip(rgb * 1.18 + 26, 0, 255)
    Image.fromarray(happy.astype(np.uint8), "RGBA").save(out_shards_dir / "shard-happy.webp", "WEBP", lossless=True, method=4)

    alert = arr.copy()
    alert[:, :, 0] = np.where(is_outline, rgb[:, :, 0], np.clip(165 + lum * 95, 0, 255))
    alert[:, :, 1] = np.where(is_outline, rgb[:, :, 1], np.clip(90 + lum * 135, 0, 255))
    alert[:, :, 2] = np.where(is_outline, rgb[:, :, 2], np.clip(15 + lum * 95, 0, 255))
    Image.fromarray(alert.astype(np.uint8), "RGBA").save(out_shards_dir / "shard-alert.webp", "WEBP", lossless=True, method=4)

    err = arr.copy()
    gray = lum[:, :, None]
    err[:, :, :3] = np.clip(rgb * 0.45 + gray * 115, 0, 255)
    err_img = Image.fromarray(err.astype(np.uint8), "RGBA")
    draw = ImageDraw.Draw(err_img)
    draw.line([(68, 48), (98, 86), (82, 108), (118, 146)], fill=(30, 24, 48, 255), width=4)
    draw.line([(98, 86), (128, 76)], fill=(30, 24, 48, 255), width=3)
    earr = np.array(err_img)
    earr[:, :, 3] = np.minimum(earr[:, :, 3], alpha.astype(np.uint8))
    Image.fromarray(earr, "RGBA").save(out_shards_dir / "shard-error.webp", "WEBP", lossless=True, method=4)

    # Eliminar shards/*.png antiguos para que NO quede mezcla de formatos
    for old_png in out_shards_dir.glob("*.png"):
        old_png.unlink()
        print(f"DEL  {old_png.relative_to(ROOT)}")


def build_all() -> None:
    poses_dir = OUT_DIR / "poses"
    sheets_dir = OUT_DIR / "sheets"
    shards_dir = OUT_DIR / "shards"
    poses_dir.mkdir(parents=True, exist_ok=True)
    sheets_dir.mkdir(parents=True, exist_ok=True)
    shards_dir.mkdir(parents=True, exist_ok=True)

    # Verificar que estén todos los raws
    for pose in POSES:
        assert find_raw(pose), f"Falta raw pose: {pose}"
    for pose in F2_PROMPTS:
        assert find_raw(f"{pose}_f2"), f"Falta raw f2: {pose}_f2"
    raw_shards = find_raw("shards")
    assert raw_shards, "Falta raw shards"

    print("=== 1. Building 12 poses (768x768 lossless WebP) ===")
    base_cache: dict[str, Image.Image] = {}
    for pose in POSES:
        raw_p = find_raw(pose)
        assert raw_p is not None
        cut = remove_chroma(Image.open(raw_p), "green")
        out = clean_green_leak(place_on_canvas(cut, CANVAS, 0.86, 0.94))
        base_cache[pose] = out
        out_path = poses_dir / f"{pose}.webp"
        out.save(out_path, "WEBP", lossless=True, method=4)
        verify_alpha(out, out_path.name, "green")

    # Eliminar cualquier .png residual en poses/ o sheets/
    for old_png in list(poses_dir.glob("*.png")) + list(sheets_dir.glob("*.png")):
        old_png.unlink()
        print(f"DEL  {old_png.relative_to(ROOT)}")

    print("=== 2. Building 3 animated sprite sheets (1536x768 lossless WebP) ===")
    for pose in ("idle", "coding", "greeting"):
        base_rgba = base_cache[pose]
        ref_e = edge_grad(base_rgba)
        f2_raw = find_raw(f"{pose}_f2")
        assert f2_raw is not None
        f2_cut = remove_chroma(Image.open(f2_raw), "green")
        f2_sized = align_like_base(f2_cut, base_rgba)
        dx, dy = best_shift(np.array(base_rgba), np.array(f2_sized), search=24)
        f2_shifted = Image.fromarray(shift_rgba(np.array(f2_sized), dx, dy), "RGBA")
        f2_before = edge_grad(f2_shifted)
        f2_final = match_sharpness(f2_shifted, ref_e)
        f2_after = edge_grad(f2_final)
        verify_alpha(f2_final, f"sora_{pose}_f2.webp", "green")

        sheet = Image.new("RGBA", (CANVAS * 2, CANVAS), (0, 0, 0, 0))
        sheet.alpha_composite(base_rgba, (0, 0))
        sheet.alpha_composite(f2_final, (CANVAS, 0))
        out_webp = sheets_dir / f"{pose}.webp"
        sheet.save(out_webp, "WEBP", lossless=True, method=4)
        print(
            f"SHEET {pose}: shift=({dx},{dy}) edge f0={ref_e:.2f} "
            f"f1_raw={f2_before:.2f} -> f1_final={f2_after:.2f} ({out_webp.stat().st_size // 1024} KB)"
        )

    print("=== 3. Building 6 shards (192x192 lossless WebP) ===")
    build_shards_webp(raw_shards, shards_dir)

    print("=== 4. Updating media/characters/sora/manifest.json ===")
    mpath = OUT_DIR / "manifest.json"
    data = json.loads(mpath.read_text(encoding="utf-8"))
    data["canvas"] = {"width": CANVAS, "height": CANVAS, "baselineY": round(CANVAS * 0.94)}
    for pose, pcfg in data["poses"].items():
        pcfg["image"] = f"poses/{pose}.webp"
        if "sheet" in pcfg:
            pcfg["sheet"] = f"sheets/{pose}.webp"
    data["shards"] = {
        "default": [
            "shards/shard-large.webp",
            "shards/shard-medium.webp",
            "shards/shard-small.webp",
        ],
        "variants": {
            "happy": "shards/shard-happy.webp",
            "error": "shards/shard-error.webp",
            "alert": "shards/shard-alert.webp",
        },
    }
    mpath.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("DONE_SORA_ALL_WEBP")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--phase", choices=["idle", "poses", "shards", "sheets", "build", "all"], required=True)
    parser.add_argument("--overwrite", action="store_true")
    parser.add_argument("--workers", type=int, default=3)
    args = parser.parse_args()

    RAW_DIR.mkdir(parents=True, exist_ok=True)

    if args.phase == "build":
        build_all()
        return

    api_key = get_api_key()

    if args.phase in ("idle", "all"):
        prompt = f"{SORA_LOCK}\n\nPose (idle): {POSES['idle']}\n\n{BG}"
        call_abacus(api_key, prompt, [REF_SHEET], "9:16", "idle", args.overwrite)

    if args.phase in ("poses", "all"):
        idle_raw = find_raw("idle")
        assert idle_raw, "Run --phase idle first"
        todo = [p for p in POSES if p != "idle"]
        refs = [idle_raw, REF_SHEET]

        def job(pose: str) -> Path:
            prompt = f"{SORA_LOCK}\n\nPose ({pose}): {POSES[pose]}\n\n{BG}"
            return call_abacus(api_key, prompt, refs, "9:16", pose, args.overwrite)

        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
            futs = {ex.submit(job, p): p for p in todo}
            for fut in concurrent.futures.as_completed(futs):
                fut.result()

    if args.phase in ("shards", "all"):
        call_abacus(api_key, SHARDS_PROMPT, [REF_SHEET], "16:9", "shards", args.overwrite)

    if args.phase in ("sheets", "all"):
        def f2_job(pose: str) -> Path:
            base_raw = find_raw(pose)
            assert base_raw, f"Missing base raw for {pose}"
            return call_abacus(api_key, F2_PROMPTS[pose], [base_raw], "9:16", f"{pose}_f2", args.overwrite)

        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
            futs = {ex.submit(f2_job, p): p for p in F2_PROMPTS}
            for fut in concurrent.futures.as_completed(futs):
                fut.result()

    if args.phase == "all":
        build_all()


if __name__ == "__main__":
    main()
