#!/usr/bin/env python3
"""Genera shard-happy.png, shard-alert.png y shard-error.png a partir de shard-large.png."""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--shards-dir", required=True)
    args = parser.parse_args()
    d = Path(args.shards_dir)
    src = Image.open(d / "shard-large.png").convert("RGBA")
    arr = np.array(src, dtype=np.float32)
    alpha = arr[:, :, 3]
    rgb = arr[:, :, :3]
    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]) / 255.0
    is_outline = lum < 0.25

    happy = arr.copy()
    happy[:, :, :3] = np.clip(rgb * 1.18 + 26, 0, 255)
    Image.fromarray(happy.astype(np.uint8), "RGBA").save(d / "shard-happy.png")

    alert = arr.copy()
    alert[:, :, 0] = np.where(is_outline, rgb[:, :, 0], np.clip(165 + lum * 95, 0, 255))
    alert[:, :, 1] = np.where(is_outline, rgb[:, :, 1], np.clip(90 + lum * 135, 0, 255))
    alert[:, :, 2] = np.where(is_outline, rgb[:, :, 2], np.clip(15 + lum * 95, 0, 255))
    Image.fromarray(alert.astype(np.uint8), "RGBA").save(d / "shard-alert.png")

    err = arr.copy()
    gray = lum[:, :, None]
    err[:, :, :3] = np.clip(rgb * 0.45 + gray * 115, 0, 255)
    err_img = Image.fromarray(err.astype(np.uint8), "RGBA")
    draw = ImageDraw.Draw(err_img)
    draw.line([(68, 48), (98, 86), (82, 108), (118, 146)], fill=(30, 24, 48, 255), width=4)
    draw.line([(98, 86), (128, 76)], fill=(30, 24, 48, 255), width=3)
    earr = np.array(err_img)
    earr[:, :, 3] = np.minimum(earr[:, :, 3], alpha.astype(np.uint8))
    Image.fromarray(earr, "RGBA").save(d / "shard-error.png")
    print(f"VARIANTS_OK: {d}")

if __name__ == "__main__":
    main()
