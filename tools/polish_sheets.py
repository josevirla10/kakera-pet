#!/usr/bin/env python3
"""
Alinea Frame 1 contra Frame 0 (búsqueda dx, dy óptima) y fusiona únicamente
la región realmente animada (ojos en idle, manos/patas en coding, brazo en greeting)
con máscara suavizada para que el resto del personaje quede 100% idéntico bit-a-bit
entre cuadros (cero cambio de nitidez, brillo o vibración al animar).
"""

from __future__ import annotations

from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent

CHARS = {
    "kakera": {"kind": "human", "wave_side": "right"},
    "aoi": {"kind": "human", "wave_side": "right"},
    "haru": {"kind": "human", "wave_side": "left"},
    "sora": {"kind": "human", "wave_side": "left"},
    "rin": {"kind": "human", "wave_side": "left"},
    "toto": {"kind": "pet", "wave_side": "left"},
    "lune": {"kind": "pet", "wave_side": "left"},
    "kira": {"kind": "pet", "wave_side": "left"},
    "hashi": {"kind": "pet", "wave_side": "left"},
}


def best_shift(f0: np.ndarray, f1: np.ndarray, search: int = 24) -> tuple[int, int]:
    """Encuentra el desplazamiento entero (dx, dy) que mejor alinea f1 sobre f0."""
    # Usamos canal alfa + luminancia para alinear contorno y rasgos principales
    a0 = f0[:, :, 3].astype(np.float32) / 255.0
    a1 = f1[:, :, 3].astype(np.float32) / 255.0
    l0 = (0.299 * f0[:, :, 0] + 0.587 * f0[:, :, 1] + 0.114 * f0[:, :, 2]).astype(np.float32) * a0
    l1 = (0.299 * f1[:, :, 0] + 0.587 * f1[:, :, 1] + 0.114 * f1[:, :, 2]).astype(np.float32) * a1

    # Submuestreo 2x para velocidad y robustez
    s0 = l0[::2, ::2]
    s1 = l1[::2, ::2]
    sa0 = a0[::2, ::2]
    sa1 = a1[::2, ::2]
    h, w = s0.shape
    pad = search // 2
    best_score = float("inf")
    best = (0, 0)
    for dy in range(-pad, pad + 1):
        for dx in range(-pad, pad + 1):
            y0s, y1s = max(0, dy), min(h, h + dy)
            x0s, x1s = max(0, dx), min(w, w + dx)
            y0t, y1t = y0s - dy, y1s - dy
            x0t, x1t = x0s - dx, x1s - dx
            d_lum = np.abs(s0[y0s:y1s, x0s:x1s] - s1[y0t:y1t, x0t:x1t]).mean()
            d_alp = np.abs(sa0[y0s:y1s, x0s:x1s] - sa1[y0t:y1t, x0t:x1t]).mean() * 80.0
            score = d_lum + d_alp
            if score < best_score:
                best_score = score
                best = (dx * 2, dy * 2)
    # Refinamiento ±1 px a resolución completa
    fx, fy = best
    best_score = float("inf")
    best_fine = (fx, fy)
    h, w = l0.shape
    for dy in range(fy - 1, fy + 2):
        for dx in range(fx - 1, fx + 2):
            y0s, y1s = max(0, dy), min(h, h + dy)
            x0s, x1s = max(0, dx), min(w, w + dx)
            y0t, y1t = y0s - dy, y1s - dy
            x0t, x1t = x0s - dx, x1s - dx
            d_lum = np.abs(l0[y0s:y1s, x0s:x1s] - l1[y0t:y1t, x0t:x1t]).mean()
            d_alp = np.abs(a0[y0s:y1s, x0s:x1s] - a1[y0t:y1t, x0t:x1t]).mean() * 80.0
            score = d_lum + d_alp
            if score < best_score:
                best_score = score
                best_fine = (dx, dy)
    return best_fine


def shift_rgba(arr: np.ndarray, dx: int, dy: int) -> np.ndarray:
    h, w, c = arr.shape
    out = np.zeros_like(arr)
    y0s, y1s = max(0, dy), min(h, h + dy)
    x0s, x1s = max(0, dx), min(w, w + dx)
    y0t, y1t = y0s - dy, y1s - dy
    x0t, x1t = x0s - dx, x1s - dx
    out[y0s:y1s, x0s:x1s] = arr[y0t:y1t, x0t:x1t]
    return out


def roi_for_pose(cid: str, pose: str, bbox: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    """Caja normalizada (x0, y0, x1, y1) sobre el personaje donde ocurre la animación."""
    bx0, by0, bx1, by1 = bbox
    bw, bh = bx1 - bx0, by1 - by0
    meta = CHARS[cid]
    is_pet = meta["kind"] == "pet"

    if pose == "idle":
        # Solo los ojos (y un poquito de cejas/pestañas)
        if is_pet:
            return (
                int(bx0 + bw * 0.16),
                int(by0 + bh * 0.22),
                int(bx0 + bw * 0.84),
                int(by0 + bh * 0.56),
            )
        return (
            int(bx0 + bw * 0.20),
            int(by0 + bh * 0.26),
            int(bx0 + bw * 0.80),
            int(by0 + bh * 0.55),
        )

    if pose == "coding":
        # Solo zona de manos/brazos/patas delanteras (sin tocar cabeza ni ojos)
        if is_pet:
            return (
                int(bx0 + bw * 0.08),
                int(by0 + bh * 0.45),
                int(bx0 + bw * 0.92),
                int(by0 + bh * 0.95),
            )
        return (
            int(bx0 + bw * 0.14),
            int(by0 + bh * 0.52),
            int(bx0 + bw * 0.86),
            int(by0 + bh * 0.78),
        )

    # greeting: solo el lado del brazo/pata que saluda (margen amplio hacia afuera)
    side = meta["wave_side"]
    if side == "left":
        return (
            max(0, bx0 - 24),
            int(by0 + bh * 0.22),
            int(bx0 + bw * (0.44 if is_pet else 0.40)),
            int(by0 + bh * (0.78 if is_pet else 0.72)),
        )
    return (
        int(bx0 + bw * (0.56 if is_pet else 0.60)),
        int(by0 + bh * 0.22),
        min(512, bx1 + 24),
        int(by0 + bh * (0.78 if is_pet else 0.72)),
    )


def blend_frame1(cid: str, pose: str, base_rgba: Image.Image, f2_rgba: Image.Image) -> tuple[Image.Image, tuple[int, int]]:
    f0 = np.array(base_rgba, dtype=np.uint8)
    f1_raw = np.array(f2_rgba, dtype=np.uint8)
    dx, dy = best_shift(f0, f1_raw)
    f1 = shift_rgba(f1_raw, dx, dy)

    if pose != "idle":
        # En coding/greeting usamos el f1 completo alineado (dx, dy) contra f0:
        # cero salto de cabeza/cuerpo y cero borde fantasma de dedos/mangas.
        return Image.fromarray(f1, mode="RGBA"), (dx, dy)

    ys, xs = np.where(f0[:, :, 3] > 20)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    rx0, ry0, rx1, ry1 = roi_for_pose(cid, pose, bbox)

    rgb_diff = np.abs(f0[:, :, :3].astype(np.float32) - f1[:, :, :3].astype(np.float32)).mean(axis=2)
    alpha_diff = np.abs(f0[:, :, 3].astype(np.float32) - f1[:, :, 3].astype(np.float32))
    changed = (rgb_diff > 14) | (alpha_diff > 24)

    roi_mask = np.zeros((512, 512), dtype=np.uint8)
    sh, sw = ry1 - ry0, rx1 - rx0
    fade = np.ones((sh, sw), dtype=np.float32)
    edge = 10
    for i in range(min(edge, sh // 2)):
        w = (i + 1) / edge
        fade[i, :] = np.minimum(fade[i, :], w)
        fade[sh - 1 - i, :] = np.minimum(fade[sh - 1 - i, :], w)
    for j in range(min(edge, sw // 2)):
        w = (j + 1) / edge
        fade[:, j] = np.minimum(fade[:, j], w)
        fade[:, sw - 1 - j] = np.minimum(fade[:, sw - 1 - j], w)

    # En idle (parpadeo), solo cambian los ojos dentro de la cara -> máscara guiada por diff
    sub = (changed[ry0:ry1, rx0:rx1].astype(np.uint8)) * 255
    sub_img = Image.fromarray(sub, mode="L").filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(radius=4.5))
    arr_sub = np.clip(np.array(sub_img, dtype=np.float32) * 1.45, 0, 255) * fade
    roi_mask[ry0:ry1, rx0:rx1] = arr_sub.astype(np.uint8)

    m_pil = Image.fromarray(roi_mask, mode="L")
    blended = Image.composite(Image.fromarray(f1, mode="RGBA"), base_rgba, m_pil)
    return blended, (dx, dy)


def main() -> None:
    print("CHAR     POSE     | shift   | diff_before -> diff_after | edge_ratio")
    for cid in CHARS:
        poses_dir = ROOT / "media" / "characters" / cid / "poses"
        sheets_dir = ROOT / "media" / "characters" / cid / "sheets"
        raw_dir = ROOT / "raw_sprites" / ("sora_pilot" if cid == "sora" else f"{cid}_sheets")
        for pose in ("idle", "coding", "greeting"):
            base_rgba = Image.open(poses_dir / f"{pose}.png").convert("RGBA")
            f2_path = raw_dir / f"{pose}_f2_cut.png"
            if not f2_path.exists():
                raise FileNotFoundError(f"Falta {f2_path}")
            f2_rgba = Image.open(f2_path).convert("RGBA")

            # Medida antes
            a0 = np.array(base_rgba, dtype=np.float32)
            a1 = np.array(f2_rgba, dtype=np.float32)
            mb = (a0[:, :, 3] > 200) & (a1[:, :, 3] > 200)
            diff_before = np.abs(a0[:, :, :3] - a1[:, :, :3]).mean(axis=2)[mb].mean()

            blended, shift = blend_frame1(cid, pose, base_rgba, f2_rgba)

            # Medida después
            ab = np.array(blended, dtype=np.float32)
            ma = (a0[:, :, 3] > 200) & (ab[:, :, 3] > 200)
            diff_after = np.abs(a0[:, :, :3] - ab[:, :, :3]).mean(axis=2)[ma].mean()

            l0 = 0.299 * a0[:, :, 0] + 0.587 * a0[:, :, 1] + 0.114 * a0[:, :, 2]
            l1 = 0.299 * ab[:, :, 0] + 0.587 * ab[:, :, 1] + 0.114 * ab[:, :, 2]
            g0 = np.hypot(np.diff(l0, axis=0)[:, :-1], np.diff(l0, axis=1)[:-1, :])[ma[:-1, :-1]].mean()
            g1 = np.hypot(np.diff(l1, axis=0)[:, :-1], np.diff(l1, axis=1)[:-1, :])[ma[:-1, :-1]].mean()

            sheet = Image.new("RGBA", (1024, 512), (0, 0, 0, 0))
            sheet.alpha_composite(base_rgba, (0, 0))
            sheet.alpha_composite(blended, (512, 0))
            out_webp = sheets_dir / f"{pose}.webp"
            sheet.save(out_webp, "WEBP", lossless=True, method=4)
            print(f"{cid:8} {pose:8} | {str(shift):7} | {diff_before:6.2f} -> {diff_after:5.2f}           | {g1/g0:5.3f} ({out_webp.stat().st_size//1024}KB)")


if __name__ == "__main__":
    main()
