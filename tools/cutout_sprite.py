#!/usr/bin/env python3
"""
Quita el fondo croma sólido (verde #00FF00 para kakera-dev o magenta #FF00FF para kakera),
suprime contaminación de color en los bordes (despill), alinea la base de los pies
sobre un lienzo cuadrado consistente y verifica canal alfa real.
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image


def is_bg_mask(rgb: np.ndarray, chroma: str) -> np.ndarray:
    r = rgb[:, :, 0].astype(np.float32)
    g = rgb[:, :, 1].astype(np.float32)
    b = rgb[:, :, 2].astype(np.float32)
    if chroma == "green":
        max_rb = np.maximum(r, b)
        strong = (g > 110) & ((g - max_rb) > 45)
        pure = (g > 170) & (r < 120) & (b < 120)
        return strong | pure
    # magenta (#FF00FF): R y B altos mientras G es claramente bajo
    min_rb = np.minimum(r, b)
    strong = (min_rb > 110) & ((min_rb - g) > 55) & (np.abs(r - b) < 95)
    pure = (r > 170) & (b > 170) & (g < 105)
    return strong | pure


def is_pure_interior_bg(rgb: np.ndarray, chroma: str) -> np.ndarray:
    r = rgb[:, :, 0]
    g = rgb[:, :, 1]
    b = rgb[:, :, 2]
    if chroma == "green":
        return (g > 185) & (r < 95) & (b < 95)
    return (r > 185) & (b > 185) & (g < 85)


def remove_chroma(img: Image.Image, chroma: str) -> Image.Image:
    rgba = np.array(img.convert("RGBA"), dtype=np.uint8)
    rgb = rgba[:, :, :3].astype(np.float32)
    h, w, _ = rgb.shape

    bg_candidate = is_bg_mask(rgba[:, :, :3], chroma)

    visited = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()

    for x in range(w):
        if bg_candidate[0, x]:
            visited[0, x] = True
            queue.append((0, x))
        if bg_candidate[h - 1, x]:
            visited[h - 1, x] = True
            queue.append((h - 1, x))
    for y in range(h):
        if bg_candidate[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            queue.append((y, 0))
        if bg_candidate[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            queue.append((y, w - 1))

    exterior = visited.copy()

    while queue:
        y, x = queue.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and not exterior[ny, nx] and bg_candidate[ny, nx]:
                exterior[ny, nx] = True
                queue.append((ny, nx))

    pure_interior = is_pure_interior_bg(rgb, chroma)
    ys, xs = np.where(pure_interior & ~exterior)
    for y, x in zip(ys, xs):
        if not exterior[y, x]:
            exterior[y, x] = True
            q2: deque[tuple[int, int]] = deque([(int(y), int(x))])
            while q2:
                cy, cx = q2.popleft()
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and not exterior[ny, nx] and bg_candidate[ny, nx]:
                        exterior[ny, nx] = True
                        q2.append((ny, nx))

    alpha = np.where(exterior, 0.0, 255.0).astype(np.float32)

    padded = np.pad(exterior, 1, mode="constant", constant_values=True)
    near_ext_1 = (
        padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:]
        | padded[:-2, :-2] | padded[:-2, 2:] | padded[2:, :-2] | padded[2:, 2:]
    ) & ~exterior

    padded2 = np.pad(near_ext_1 | exterior, 1, mode="constant", constant_values=True)
    near_ext_2 = (
        padded2[:-2, 1:-1] | padded2[2:, 1:-1] | padded2[1:-1, :-2] | padded2[1:-1, 2:]
    ) & ~exterior

    r = rgb[:, :, 0]
    g = rgb[:, :, 1]
    b = rgb[:, :, 2]

    if chroma == "green":
        max_rb = np.maximum(r, b)
        excess = g - max_rb
        soft_edge = near_ext_1 & (excess > 12)
        alpha[soft_edge] = np.clip(255.0 * (1.0 - (excess[soft_edge] - 12.0) / 95.0), 0.0, 255.0)
        spill_mask = near_ext_2 & (excess > 0)
        rgb[:, :, 1][spill_mask] = max_rb[spill_mask]
        semi = (alpha > 0) & (alpha < 250)
        rgb[:, :, 1][semi] = np.minimum(rgb[:, :, 1][semi], np.maximum(rgb[:, :, 0][semi], rgb[:, :, 2][semi]))
    else:
        min_rb = np.minimum(r, b)
        excess = min_rb - g
        soft_edge = near_ext_1 & (excess > 14)
        alpha[soft_edge] = np.clip(255.0 * (1.0 - (excess[soft_edge] - 14.0) / 95.0), 0.0, 255.0)
        spill_mask = near_ext_2 & (excess > 10)
        # Quitar el tinte magenta pegado al contorno sin tocar tonos piel/turquesa
        target = g[spill_mask] + 10.0
        rgb[:, :, 0][spill_mask] = np.minimum(rgb[:, :, 0][spill_mask], np.maximum(target, rgb[:, :, 0][spill_mask] - excess[spill_mask] * 0.7))
        rgb[:, :, 2][spill_mask] = np.minimum(rgb[:, :, 2][spill_mask], np.maximum(target, rgb[:, :, 2][spill_mask] - excess[spill_mask] * 0.7))
        semi = (alpha > 0) & (alpha < 250)
        semi_exc = np.maximum(0.0, np.minimum(rgb[:, :, 0][semi], rgb[:, :, 2][semi]) - rgb[:, :, 1][semi])
        rgb[:, :, 0][semi] = np.clip(rgb[:, :, 0][semi] - semi_exc * 0.75, 0, 255)
        rgb[:, :, 2][semi] = np.clip(rgb[:, :, 2][semi] - semi_exc * 0.75, 0, 255)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def place_on_canvas(
    rgba: Image.Image,
    canvas_size: int,
    target_height_ratio: float,
    baseline_ratio: float,
) -> Image.Image:
    arr = np.array(rgba)
    alpha = arr[:, :, 3]
    ys, xs = np.where(alpha > 16)
    if len(xs) == 0 or len(ys) == 0:
        raise ValueError("La imagen recortada quedó vacía (sin píxeles opacos).")

    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    cropped = rgba.crop((x0, y0, x1, y1))

    cw, ch = cropped.size
    max_h = int(round(canvas_size * target_height_ratio))
    max_w = int(round(canvas_size * 0.90))
    scale = min(max_h / ch, max_w / cw)
    new_w = max(1, int(round(cw * scale)))
    new_h = max(1, int(round(ch * scale)))

    resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    paste_x = (canvas_size - new_w) // 2
    baseline_y = int(round(canvas_size * baseline_ratio))
    paste_y = baseline_y - new_h
    if paste_y < 4:
        paste_y = 4
    canvas.alpha_composite(resized, (paste_x, paste_y))
    return canvas


def split_horizontal_components(rgba: Image.Image, expected_count: int = 3) -> list[Image.Image]:
    arr = np.array(rgba)
    alpha = arr[:, :, 3]
    col_has_px = np.any(alpha > 20, axis=0)

    segments: list[tuple[int, int]] = []
    in_seg = False
    start = 0
    for x, val in enumerate(col_has_px):
        if val and not in_seg:
            in_seg = True
            start = x
        elif not val and in_seg:
            in_seg = False
            if x - start > 15:
                segments.append((start, x))
    if in_seg and len(col_has_px) - start > 15:
        segments.append((start, len(col_has_px)))

    if len(segments) != expected_count:
        raise ValueError(f"Se esperaban {expected_count} fragmentos separados, se encontraron {len(segments)}: {segments}")

    crops: list[Image.Image] = []
    for sx0, sx1 in segments:
        sub = alpha[:, sx0:sx1]
        ys, _ = np.where(sub > 20)
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        pad = 6
        crop = rgba.crop((max(0, sx0 - pad), max(0, y0 - pad), min(rgba.width, sx1 + pad), min(rgba.height, y1 + pad)))
        crops.append(crop)
    return crops


def verify_alpha(img: Image.Image, label: str, chroma: str) -> None:
    arr = np.array(img)
    corners = [int(arr[0, 0, 3]), int(arr[0, -1, 3]), int(arr[-1, 0, 3]), int(arr[-1, -1, 3])]
    opaque = int(np.sum(arr[:, :, 3] > 200))
    total = arr.shape[0] * arr.shape[1]
    vis = arr[:, :, 3] > 80
    r = arr[:, :, 0][vis].astype(np.int32)
    g = arr[:, :, 1][vis].astype(np.int32)
    b = arr[:, :, 2][vis].astype(np.int32)
    if chroma == "green":
        leak = int(np.sum((g - np.maximum(r, b)) > 45))
        leak_name = "green_leak"
    else:
        leak = int(np.sum((np.minimum(r, b) - g) > 55))
        leak_name = "magenta_leak"
    print(f"OK {label}: {img.size}, corners_alpha={corners}, opaque={opaque}/{total} ({opaque*100/total:.1f}%), {leak_name}={leak}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["pose", "shards"], required=True)
    parser.add_argument("--chroma", choices=["green", "magenta"], default="green")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--canvas", type=int, default=512)
    parser.add_argument("--height-ratio", type=float, default=0.86)
    parser.add_argument("--baseline-ratio", type=float, default=0.94)
    args = parser.parse_args()

    src = Image.open(args.input)
    cut = remove_chroma(src, args.chroma)

    if args.mode == "pose":
        out = place_on_canvas(cut, args.canvas, args.height_ratio, args.baseline_ratio)
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out.save(out_path, format="PNG")
        verify_alpha(out, out_path.name, args.chroma)
    else:
        out_dir = Path(args.output)
        out_dir.mkdir(parents=True, exist_ok=True)
        names = ["shard-large.png", "shard-medium.png", "shard-small.png"]
        parts = split_horizontal_components(cut, expected_count=3)
        for name, part in zip(names, parts):
            sq = place_on_canvas(part, 192, 0.80, 0.90)
            p = out_dir / name
            sq.save(p, format="PNG")
            verify_alpha(sq, name, args.chroma)


if __name__ == "__main__":
    main()
