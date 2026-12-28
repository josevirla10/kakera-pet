#!/usr/bin/env python3
"""
Regenera ABSOLUTAMENTE TODAS las imágenes runtime (12 poses, 3 sprite sheets animados
y 6 cristales) de los 8 personajes restantes con el mismo pipeline unificado que Sora
(Abacus gemini-nano-banana-3 -> 100% WebP sin pérdida VP8L, 0 PNGs en poses/sheets/shards).

Uso:
  python tools/regen_all_chars_webp.py --chars kakera,aoi,haru,rin,toto,lune,kira,hashi --phase idle
  python tools/regen_all_chars_webp.py --chars kakera,aoi,haru,rin --phase rest --workers 4
  python tools/regen_all_chars_webp.py --chars toto,lune,kira,hashi --phase rest --workers 4
  python tools/regen_all_chars_webp.py --chars kakera,aoi,haru,rin,toto,lune,kira,hashi --phase build
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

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
from upgrade_sora_webp import align_like_base, clean_green_leak

MODEL = "gemini-nano-banana-3"
CANVAS = 768
SHARD_CANVAS = 192
SCRATCH = Path(r"C:\Users\Chipidev\.gemini\antigravity\brain\e2aed3e7-5da5-4b4b-ae8b-5b02906fe59e\scratch")

HUMAN_BG = (
    "CRITICAL background & constraints: solid flat pure chroma-key GREEN (#00FF00), completely uniform, "
    "NO gradient, NO ground shadow, NO vignette, NO floating crystal shards, NO cat or pet companion, "
    "NO text, NO labels, NO Zzz, NO speech bubbles, NO exclamation marks, NO border. Vertical 9:16 "
    "composition with generous green margin around her entire silhouette (do not crop hair, ears, bows, hands, or feet)."
)

PET_BG = (
    "CRITICAL background & constraints: solid flat pure chroma-key GREEN (#00FF00), completely uniform, "
    "NO gradient, NO ground shadow, NO vignette, NO floating crystal shards, NO text, NO labels, NO Zzz, "
    "NO speech bubbles, NO exclamation marks, NO border. Vertical 9:16 composition with generous green "
    "margin around the entire animal (do not crop ears, curled tail, paws, or whiskers)."
)

HUMAN_POSES = {
    "idle": (
        "Full body standing centered facing forward in a classic relaxed idle stance, bright expressive eyes "
        "looking at viewer, warm friendly slight smile, light blush, arms relaxed comfortably at her sides "
        "with open hands slightly angled out, feet flat on the ground line."
    ),
    "thinking": (
        "Full body standing centered 3/4, curious thoughtful expression glancing slightly up/sideways, "
        "one hand raised with finger lightly touching her chin, other arm supporting her elbow, feet flat."
    ),
    "coding": (
        "Full body standing centered 3/4, focused determined expression, small confident smile, both hands "
        "raised typing purposefully on an invisible floating keyboard in front of her chest (NO laptop, "
        "tablet, or keyboard), feet flat on the same ground line."
    ),
    "reading": (
        "Full body standing centered 3/4, attentive focused expression looking down slightly, both hands "
        "holding an open hardcover book matching her palette at chest level (NO legible text on pages), feet flat."
    ),
    "terminal": (
        "Full body standing centered 3/4, sharply focused technician expression, slight confident smirk, "
        "both hands raised tapping invisible controls at chest level (NO terminal window or screen), feet flat."
    ),
    "searching": (
        "Full body standing centered 3/4, curious alert eyes scanning ahead, slightly raised brow, one hand "
        "raised near her forehead shading her eyes, other hand on her hip/waist, feet flat (NO magnifying glass or question marks)."
    ),
    "needs_you": (
        "Full body standing centered facing forward, expressive attention-getting face (wide bright eyes, "
        "cute open 'hey!' smile), one arm raised high waving energetically, other hand near her cheek/chest "
        "beckoning, feet flat (NO exclamation marks or speech bubbles)."
    ),
    "error": (
        "Full body standing centered facing forward, dramatically flustered/panicked expression (wide startled "
        "eyes, knitted brows, wavy worried mouth, blush), both hands clutching her headphones/head, knees "
        "slightly inward, feet flat (NO floating anger marks or sweat drops)."
    ),
    "happy": (
        "Full body standing centered facing forward, warm happy closed-eye smile (^ ^), rosy cheeks, hands "
        "clasped happily near her chest, relaxed upright stance, feet flat (NO floating hearts or sparkles)."
    ),
    "celebrate": (
        "Full body joyfully hopping slightly with both arms raised high in a double fist-pump victory cheer, "
        "big triumphant open-mouth grin, sparkling eyes, hair flared slightly outward (NO confetti or floating sparkles)."
    ),
    "sleep": (
        "Full body standing peaceful sleepy/dozing pose matching the idle baseline, gently closed eyes, "
        "soft blush, tiny peaceful mouth, relaxed shoulders, hands loosely folded in front, feet flat (NO floating Zzz, pillow, or bed)."
    ),
    "greeting": (
        "Full body standing centered facing forward, cheerful welcoming smile, bright eyes, one hand raised "
        "waving hello (open palm facing viewer), other hand relaxed at her side, feet flat (NO motion lines or sparkles)."
    ),
}

HUMAN_F2 = {
    "idle": (
        "Edit this EXACT chibi anime sprite (keep her EXACT head position, body, hair, accessories, headphones, outfit, "
        "legs, shoes, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY her eyes: close both eyes gently in a soft natural closed-eye blink (relaxed curved dark eyelashes, "
        "calm friendly closed smile). Keep EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
    ),
    "coding": (
        "Edit this EXACT chibi anime sprite (keep her EXACT head, face, hair, accessories, headphones, outfit, legs, "
        "shoes, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY her hands/forearms slightly for an alternating typing animation frame: raise her hand on the viewer's "
        "RIGHT slightly higher and lower her hand on the viewer's LEFT slightly lower, tapping the next key on an invisible "
        "floating keyboard. Keep her face, eyes, outfit, and EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero keyboard, zero shadows, zero sparkles."
    ),
    "greeting": (
        "Edit this EXACT chibi anime sprite (keep her EXACT head, face, happy smile, hair, accessories, headphones, outfit, "
        "legs, shoes, proportions, colors, crisp line art weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY the raised waving arm/hand for a friendly waving animation frame: tilt that raised open hand noticeably "
        "outward (~20 degrees) while keeping her elbow anchored naturally. Keep her other arm, body, face, outfit, and "
        "EVERYTHING else 100% identical. Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero motion lines."
    ),
}

PET_F2 = {
    "idle": (
        "Edit this EXACT cute anime/cartoon animal mascot sprite (keep its EXACT head position, body, fur markings, ears, "
        "collar/bandana/charms, tail, paws, proportions, colors, crisp outline weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY its eyes: close both eyes gently in a soft natural peaceful blink (relaxed curved dark eyelids). "
        "Keep EVERYTHING else 100% identical. NO extra paws, NO props. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero shadows, zero sparkles, zero text."
    ),
    "coding": (
        "Edit this EXACT cute anime/cartoon animal mascot sprite (keep its EXACT head, face, ears, fur markings, collar/bandana, "
        "tail, hind legs, proportions, colors, crisp outline weight, and exact scale/placement inside the 9:16 canvas). "
        "Change ONLY the two raised front paws slightly for an alternating typing animation frame: lift the front paw on the viewer's "
        "RIGHT slightly higher and dip the front paw on the viewer's LEFT slightly lower. Keep EXACTLY 2 front paws total, face, "
        "eyes, body, and EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero keyboard, zero shadows, zero sparkles."
    ),
    "greeting": (
        "Edit this EXACT cute anime/cartoon animal mascot sprite (keep its EXACT head, face, ears, fur markings, collar/bandana, "
        "tail, hind legs, proportions, colors, crisp outline weight, and exact scale/placement inside the 9:16 canvas). "
        "ANATOMY CRITICAL: keep the EXACT same number of legs (EXACTLY 2 front legs total: 1 raised waving, 1 planted on the ground — "
        "do NOT add an extra leg under the waving shoulder). Tilt ONLY the raised waving front paw noticeably outward (~20 degrees) "
        "for a cheerful waving animation frame. Keep face, body, and EVERYTHING else 100% identical. "
        "Background: exact same solid flat pure chroma-key GREEN (#00FF00), zero motion lines, zero shadows."
    ),
}

CHARS: dict[str, dict] = {
    "kakera": {
        "kind": "human",
        "lock": (
            "Generate ONE single full-body chibi anime sprite for the original Kakera Labs mascot 'Kakera' matching "
            "the EXACT character design, outfit, face, colors, line weight, cel-shading style, and 1:2 chibi proportions "
            "of the attached reference(s).\n"
            "Character design lock (do NOT change anything): dark indigo-violet bob/medium hair fading to electric blue (#4DA3FF) "
            "and violet (#B86CFF) crystal tips, glowing blue triangle hair clip on her bangs, white/silver headphones with violet "
            "play-triangle emblems on both earcups, oversized white/lavender zip hoodie with violet stripes and small '</>' emblem "
            "on front (plus violet triangle on back), dark shorts, dark thigh-high socks, white/violet chunky sneakers, bright violet anime eyes."
        ),
        "shards": (
            "Clean anime cel-shaded game icon style matching Kakera's reference sheet with crisp dark-indigo outlines (#2A2240). "
            "Horizontal 16:9 sprite sheet containing EXACTLY 3 SEPARATE floating faceted crystal shards arranged left to right "
            "in a single row: bright violet (#B86CFF), indigo shadow (#7F77DD), and electric blue/pale lilac highlight (#4DA3FF / #E6D9FF). "
            "Left: LARGE elongated diamond prism. Center: MEDIUM angled shard. Right: SMALL compact fragment. "
            "Solid flat pure #00FF00 green background, WIDE empty green gaps between all 3 shards, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "aoi": {
        "kind": "human",
        "lock": (
            "Generate ONE single full-body chibi anime sprite for the original Kakera Labs character 'Aoi' matching "
            "the EXACT character design, outfit, face, colors, line weight, cel-shading style, and 1:2 chibi proportions "
            "of the attached reference(s).\n"
            "Character design lock (do NOT change anything): pale silver-lavender long hair fading to cyan/light-blue tips "
            "with a soft ahoge, small cyan 'X' hairclip on her bangs, dark navy-blue hoodie with cute cat-ear hood lined in cyan, "
            "dark headphones with cyan '</>' emblem, sleek dark techwear shorts with cyan thigh strap, dark thigh-high socks, "
            "dark/cyan sneakers, vivid violet-blue anime eyes. NO robot cat companion."
        ),
        "shards": (
            "Clean anime cel-shaded game icon style matching Aoi's reference sheet with crisp dark-navy outlines (#0F172A). "
            "Horizontal 16:9 sprite sheet containing EXACTLY 3 SEPARATE floating faceted crystal shards arranged left to right "
            "in a single row: bright cyan (#06B6D4), deep cobalt blue (#3B82F6), and icy pale cyan highlight (#CFFAFE). "
            "Left: LARGE elongated diamond prism. Center: MEDIUM angled shard. Right: SMALL compact fragment. "
            "Solid flat pure #00FF00 green background, WIDE empty green gaps between all 3 shards, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "haru": {
        "kind": "human",
        "lock": (
            "Generate ONE single full-body chibi anime sprite for the original Kakera Labs character 'Haru' matching "
            "the EXACT character design, outfit, face, colors, line weight, cel-shading style, and 1:2 chibi proportions "
            "of the attached reference(s).\n"
            "Character design lock (do NOT change anything): pastel pink long wavy hair with two high round hair buns, "
            "cute yellow star hairclip on her bangs, white/violet headphones with golden yellow star emblems on both earcups, "
            "oversized white/lavender hoodie with violet sleeves/trim and small paintbrush/star motif, dark shorts, white socks "
            "with violet stripes, violet/white sneakers, bright pink-violet anime eyes. NO small cat companion."
        ),
        "shards": (
            "Clean anime cel-shaded game icon style matching Haru's reference sheet with crisp dark-plum outlines (#2A2240). "
            "Horizontal 16:9 sprite sheet containing EXACTLY 3 SEPARATE floating faceted crystal shards arranged left to right "
            "in a single row: golden star yellow (#FBBF24), vivid magenta-pink (#EC4899), and warm pastel lemon highlight (#FDE68A). "
            "Left: LARGE elongated diamond prism. Center: MEDIUM angled shard. Right: SMALL compact fragment. "
            "Solid flat pure #00FF00 green background, WIDE empty green gaps between all 3 shards, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "rin": {
        "kind": "human",
        "lock": (
            "Generate ONE single full-body chibi anime sprite for the original Kakera Labs character 'Rin' matching "
            "the EXACT character design, outfit, face, colors, line weight, cel-shading style, and 1:2 chibi proportions "
            "of the attached reference(s).\n"
            "Character design lock (do NOT change anything): dark purple-violet long wavy hair fading to lilac tips with two "
            "high round hair buns tied with lilac ribbons, small violet X hairpin on her left bangs (viewer's right), white headphones "
            "with violet triangle play emblem, dark charcoal/violet off-shoulder zip jacket with lilac striped sleeves, dark inner shirt, "
            "dark shorts, dark thigh-high socks with white top stripes, dark/white sneakers, bright purple anime eyes."
        ),
        "shards": (
            "Clean anime cel-shaded game icon style matching Rin's reference sheet with crisp dark-violet outlines (#2A1D3F). "
            "Horizontal 16:9 sprite sheet containing EXACTLY 3 SEPARATE floating faceted crystal shards arranged left to right "
            "in a single row: glowing lilac (#B388FF), deep royal violet (#6A3FC9), and pale lavender highlight (#E9D8FF). "
            "Left: LARGE elongated diamond prism. Center: MEDIUM angled shard. Right: SMALL compact fragment. "
            "Solid flat pure #00FF00 green background, WIDE empty green gaps between all 3 shards, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "toto": {
        "kind": "pet",
        "lock": (
            "Generate ONE single full-body cute anime/cartoon game sprite for the male orange-and-white tabby cat mascot 'Toto' "
            "matching the EXACT design, fur markings, colors, line weight, and cel-shading style of the attached reference(s).\n"
            "Character design lock (do NOT change anything): fluffy orange-and-white tabby domestic cat (orange striped back, "
            "forehead 'M' stripes, head, ears, and tail tip; fluffy white chest ruff, muzzle, belly, and paws), warm amber-gold "
            "eyes (#D4A14E), cute pink nose and inner ears, clean dark brown anime outlines (#5B3A2E). "
            "ABSOLUTELY NO mate gourd, NO bombilla, NO food, NO drinks."
        ),
        "poses": {
            "idle": "Classic upright sitting cat pose facing forward, dignified calm slightly serious expression, NO mate and NO props, full fluffy white chest visible, both front legs resting straight down with white front paws neatly side by side on the ground, fluffy tail curled nicely to one side.",
            "thinking": "Sitting upright (no mate), skeptical side-eye expression, one ear slightly tilted, head cocked curiously, fluffy tail curled.",
            "coding": "Sitting upright facing slightly forward (no mate), focused determined expression, both front paws raised gently typing in mid-air as if on an invisible keyboard (NO keyboard or laptop).",
            "reading": "Lying sphinx-style looking attentively down at a simple open brown-and-cream book resting in front of his paws (NO legible text on pages).",
            "terminal": "Sitting upright in technician mode wearing a small dark blue cap, confident focused expression, both front paws raised tapping invisible controls in front of him (NO screen or terminal window).",
            "searching": "Crouching slightly leaning forward facing front-LEFT (tail on viewer's right, head on viewer's left), wide curious amber eyes tracking left, ears perked up, whiskers alert (NO magnifying glass or question marks).",
            "needs_you": "Sitting upright facing forward, expressive open mouth meowing for attention, ONE front paw raised high waving (EXACTLY 2 front legs total: 1 raised, 1 planted on ground; NO exclamation marks).",
            "error": "Puffed-up startled grumpy fur, slightly arched back, flattened ears, wide annoyed amber eyes, grumpy tiny mouth, bristled tail.",
            "happy": "Sitting upright purring happily, gently closed curved smiling eyes (^ ^), warm content smile, soft rosy cheeks.",
            "celebrate": "Joyfully standing/hopping on hind legs with both front paws raised high cheering, big open happy mouth, sparkling amber eyes (NO confetti).",
            "sleep": "Curled up tightly in a cozy sleeping ball facing slightly sideways, eyes peacefully closed, fluffy tail wrapped around his body (NO floating Zzz).",
            "greeting": "Sitting upright facing forward with a friendly gentle smile. ANATOMY CRITICAL: EXACTLY 2 front legs total — his RIGHT front paw (viewer's left) raised waving hello showing cute pink paw pad, ONLY his LEFT front leg (viewer's right) planted on the ground. Smooth fluffy chest directly under the waving shoulder, NO extra leg.",
        },
        "shards": (
            "Clean anime cel-shaded game icon style matching Toto's reference sheet with clean dark-brown outlines (#5B3A2E). "
            "Horizontal 16:9 sprite sheet containing EXACTLY 3 SEPARATE floating faceted crystal shards arranged left to right "
            "in a single row: warm amber-gold (#D4A14E), toasted caramel shadow (#8B5A2B), and soft cream highlight (#F7E9DC). "
            "Left: LARGE elongated diamond prism. Center: MEDIUM angled shard. Right: SMALL compact fragment. "
            "Solid flat pure #00FF00 green background, WIDE empty green gaps between all 3 shards, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "lune": {
        "kind": "pet",
        "lock": (
            "Generate ONE single full-body cute anime/cartoon game sprite for the female black cat mascot 'Lune' matching "
            "the EXACT design, fur shape, colors, line weight, and cel-shading style of the attached reference(s).\n"
            "Character design lock (do NOT change anything): sleek yet fluffy jet-black/midnight-charcoal domestic cat "
            "(#1E1E2B with cool indigo-slate highlights #3F4766), tiny soft inner-ear tufts, large luminous pale silver-blue "
            "eyes (#9BD8FF), cute pink nose, thin indigo velvet collar with a small silver-gold crescent moon charm, fluffy black tail. "
            "Clean crisp dark outlines. Zero neon green anywhere on her."
        ),
        "poses": {
            "idle": "Graceful upright sitting cat pose facing forward, calm serene elegant gentle smile, front paws neatly side by side, fluffy black tail curled nicely to one side.",
            "thinking": "Sitting upright facing forward, curious tilted head, one fluffy black paw resting thoughtfully under her chin, luminous eyes glancing slightly upward/sideways.",
            "coding": "Sitting upright facing slightly forward, calmly focused expression, both front paws raised gently typing in mid-air as if on an invisible keyboard (NO keyboard or laptop).",
            "reading": "Lying sphinx-style looking attentively down at a simple open indigo-violet hardcover book resting in front of her paws (NO legible text on pages).",
            "terminal": "Sitting upright confident serene gaze, both front paws raised tapping invisible controls in front of her (NO screen or terminal window).",
            "searching": "Sitting/leaning slightly forward facing front-right, wide curious luminous silver-blue eyes scanning ahead, ears perked up, alert whiskers (NO magnifying glass or question marks).",
            "needs_you": "Sitting upright facing forward, expressive open mouth meowing softly for attention, ONE front paw raised high waving (EXACTLY 2 front legs total: 1 raised, 1 planted on ground; NO exclamation marks).",
            "error": "Puffed-up startled flustered black cat fur, slightly arched posture, wide annoyed/surprised eyes, flattened ears, tiny open startled hiss/mew mouth, bristled tail.",
            "happy": "Sitting upright purring contentedly, gently closed curved smiling eyes (^ ^), soft serene smile, light rosy blush.",
            "celebrate": "Joyfully standing/hopping on hind legs with both front paws raised high cheering, sparkling bright silver-blue eyes, big happy open smile (NO confetti).",
            "sleep": "Curled up tightly in a cozy black sleeping loaf ball facing slightly sideways, eyes peacefully closed, fluffy tail wrapped around her body (NO floating Zzz).",
            "greeting": "Sitting upright facing forward with a warm graceful welcome smile. ANATOMY CRITICAL: EXACTLY 2 front legs total — her RIGHT front paw (viewer's left) raised waving hello showing cute pink paw pads, ONLY her LEFT front leg (viewer's right) planted on the ground. Smooth black fur on the chest under the raised waving shoulder, NO extra leg.",
        },
        "shards": (
            "Clean anime cel-shaded game icon style matching Lune's reference sheet with clean dark-indigo outlines (#1E1E2B). "
            "Horizontal 16:9 sprite sheet containing EXACTLY 3 SEPARATE floating faceted crystal shards arranged left to right "
            "in a single row: moonlight silver-blue (#9BD8FF), deep indigo (#3F4766), and pale ice-blue/soft gold glint (#E6F4FF / #FDE68A). "
            "Left: LARGE elongated diamond prism. Center: MEDIUM angled shard. Right: SMALL compact fragment. "
            "Solid flat pure #00FF00 green background, WIDE empty green gaps between all 3 shards, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "kira": {
        "kind": "pet",
        "lock": (
            "Generate ONE single full-body cute anime/cartoon game sprite for the female Shiba Inu / Corgi puppy mascot 'Kira' "
            "matching the EXACT design, fur markings, colors, line weight, and cel-shading style of the attached reference(s).\n"
            "Character design lock (do NOT change anything): adorable golden-apricot puppy (#E09A48) with fluffy cream-white cheeks, "
            "muzzle, chest ruff, belly, eyebrows, and paws (#FFF4E4), big pointy ears with soft pink insides, warm sparkling dark-brown "
            "eyes (#6B4226), cute black nose, fluffy curled tail, neat coral-red bandana collar (#F26A63) with a small golden star tag. "
            "Clean dark brown anime outlines (#5A3A28). Zero neon green anywhere on her."
        ),
        "poses": {
            "idle": "Cheerful upright sitting puppy pose facing forward, bright happy open smile with tiny pink tongue peeking out, front paws neatly side by side, fluffy curled tail visible.",
            "thinking": "Sitting upright facing forward, adorable confused head tilt, one ear flopped slightly, curious wide eyes looking slightly up, one front paw raised thoughtfully near her chin.",
            "coding": "Sitting upright facing slightly forward, bright enthusiastic focused grin, both front paws raised energetically typing in mid-air as if on an invisible keyboard (NO keyboard or laptop).",
            "reading": "Lying happily sphinx-style looking attentively down at a simple open coral-and-cream hardcover book resting in front of her paws (NO legible text on pages).",
            "terminal": "Sitting upright facing slightly forward, excited determined puppy expression, both front paws raised tapping invisible controls in front of her (NO screen or terminal window).",
            "searching": "Sitting/leaning alertly forward facing front-right, bright wide curious eyes scanning ahead, pointy ears perked high, excited tail perked (NO magnifying glass or question marks).",
            "needs_you": "Sitting upright facing forward, excited happy bark/woof mouth wide open calling attention, ONE front paw raised high waving (EXACTLY 2 front legs total: 1 raised, 1 planted; NO exclamation marks).",
            "error": "Flustered surprised grumpy puppy pose, ears pinned back slightly, wide startled brown eyes, knitted brows, tiny wavy worried frown, front paws slightly lifted in comical surprise.",
            "happy": "Sitting upright wagging cheerfully, gently closed curved smiling eyes (^ ^), big delighted open smile, rosy cheeks.",
            "celebrate": "Joyfully hopping up on hind legs with both front paws raised high cheering, huge sparkling happy eyes, delighted open grin, coral bandana fluttering slightly (NO confetti).",
            "sleep": "Curled up tightly in a cozy golden sleeping ball facing slightly sideways, eyes peacefully closed, paws tucked under chin, fluffy tail curled close (NO floating Zzz).",
            "greeting": "Sitting upright facing forward with her bright adorable puppy grin. ANATOMY CRITICAL: EXACTLY 2 front legs total — her RIGHT front paw (viewer's left) raised waving hello showing cute pink paw pads, ONLY her LEFT front leg (viewer's right) planted on the ground. Smooth cream chest fur under the waving shoulder, NO extra leg.",
        },
        "shards": (
            "Clean anime cel-shaded game icon style matching Kira's reference sheet with clean dark-brown outlines (#5A3A28). "
            "Horizontal 16:9 sprite sheet containing EXACTLY 3 SEPARATE floating faceted crystal shards arranged left to right "
            "in a single row: coral-red (#F26A63), warm golden-yellow (#FFD166), and soft cream highlight (#FFE4B5). "
            "Left: LARGE elongated diamond prism. Center: MEDIUM angled shard. Right: SMALL compact fragment. "
            "Solid flat pure #00FF00 green background, WIDE empty green gaps between all 3 shards, zero touching, zero glow bleed, no text/shadow."
        ),
    },
    "hashi": {
        "kind": "pet",
        "lock": (
            "Generate ONE single full-body cute anime/cartoon game sprite for the male Siberian Husky / Akita dog mascot 'Hashi' "
            "matching the EXACT design, fur markings, colors, line weight, and cel-shading style of the attached reference(s).\n"
            "Character design lock (do NOT change anything): loyal fluffy blue-grey and white Husky/Akita dog — slate blue-grey back, "
            "ears, mask markings, and fluffy curled plumed tail (#5B6F8A / #364156); fluffy snow-white face, chest ruff, belly, brows, "
            "and paws (#F5F7FA); bright sky-blue/ice-blue eyes (#6EC6FF); dark charcoal nose; cozy cobalt-blue bandana scarf (#3B62C4) "
            "with a tiny silver diamond/crystal clasp. Clean dark slate outlines (#252F3F). Zero neon green anywhere on him."
        ),
        "poses": {
            "idle": "Calm loyal upright sitting dog pose facing forward, gentle relaxed friendly smile, front paws neatly side by side, fluffy plumed tail curled nicely behind him.",
            "thinking": "Sitting upright facing forward, expressive quizzical eyebrow tilt, head cocked curiously to one side, one front paw resting thoughtfully near his muzzle.",
            "coding": "Sitting upright facing slightly forward, calm determined focused expression, both front paws raised steadily typing in mid-air as if on an invisible keyboard (NO keyboard or laptop).",
            "reading": "Lying calmly sphinx-style looking attentively down at a simple open cobalt-blue hardcover book resting in front of his paws (NO legible text on pages).",
            "terminal": "Sitting upright facing slightly forward, cool serious technician expression, both front paws raised tapping invisible controls in front of him (NO screen or terminal window).",
            "searching": "Sitting/leaning alertly forward facing front-right, bright focused sky-blue eyes scanning ahead, ears perked upright (NO magnifying glass or question marks).",
            "needs_you": "Sitting upright facing forward, earnest loyal open-mouth woof calling for attention, ONE front paw raised high waving (EXACTLY 2 front legs total: 1 raised, 1 planted; NO exclamation marks).",
            "error": "Hilariously dramatic panicked Husky pose, wide startled ice-blue eyes, furrowed worried eyebrows, jaw dropped in shocked comical dismay, front paws lifted slightly near his cheeks/head.",
            "happy": "Sitting upright happily panting/smiling, gently closed curved smiling eyes (^ ^), warm goofy grin, soft blush.",
            "celebrate": "Joyfully standing/hopping on hind legs with both front paws raised high cheering, big excited happy grin, sparkling sky-blue eyes, bandana fluttering slightly (NO confetti).",
            "sleep": "Curled up peacefully in a cozy fluffy grey-and-white sleeping ball facing slightly sideways, eyes closed, paws tucked in, fluffy plumed tail wrapped around (NO floating Zzz).",
            "greeting": "Sitting upright facing forward with a loyal warm welcoming grin. ANATOMY CRITICAL: EXACTLY 2 front legs total — his RIGHT front paw (viewer's left) raised waving hello showing cute paw pads, ONLY his LEFT front leg (viewer's right) planted on the ground. Smooth white chest fur under the waving shoulder, NO extra leg.",
        },
        "shards": (
            "Clean anime cel-shaded game icon style matching Hashi's reference sheet with clean dark-slate outlines (#252F3F). "
            "Horizontal 16:9 sprite sheet containing EXACTLY 3 SEPARATE floating faceted crystal shards arranged left to right "
            "in a single row: cobalt-blue (#3B62C4), ice-sky blue (#6EC6FF), and pale frost-white highlight (#CBEAFF). "
            "Left: LARGE elongated diamond prism. Center: MEDIUM angled shard. Right: SMALL compact fragment. "
            "Solid flat pure #00FF00 green background, WIDE empty green gaps between all 3 shards, zero touching, zero glow bleed, no text/shadow."
        ),
    },
}


def raw_dir_for(cid: str) -> Path:
    return ROOT / "raw_sprites" / f"{cid}_v2"


def find_raw(cid: str, stem: str) -> Path | None:
    d = raw_dir_for(cid)
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = d / f"{stem}{ext}"
        if p.exists():
            return p
    return None


def call_abacus_retry(api_key: str, prompt: str, refs: list[Path], aspect: str, cid: str, stem: str, overwrite: bool) -> Path:
    d = raw_dir_for(cid)
    d.mkdir(parents=True, exist_ok=True)
    existing = find_raw(cid, stem)
    if existing and not overwrite:
        print(f"SKIP {cid}/{stem}: {existing.name}")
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

    last_err: Exception | None = None
    for attempt in range(1, 4):
        try:
            print(f"GEN  {cid}/{stem} (try {attempt}) ...")
            res = api_request("POST", f"{API_BASE}/chat/completions", api_key, payload=payload)
            img_val = extract_image_value(res)
            if not img_val:
                dbg = d / f"_error_{stem}.json"
                dbg.write_text(json.dumps(res, indent=2)[:8000], encoding="utf-8")
                raise RuntimeError(f"No image returned for {cid}/{stem}")
            saved = save_data_uri_or_url(img_val, d / stem)
            sz = Image.open(saved).size
            print(f"OK   {cid}/{stem} -> {saved.name} {sz} ({saved.stat().st_size // 1024} KB)")
            return saved
        except Exception as exc:
            last_err = exc
            print(f"WARN {cid}/{stem} try {attempt} failed: {exc}", file=sys.stderr)
            time.sleep(2.5 * attempt)
    raise RuntimeError(f"Failed {cid}/{stem} after 3 tries: {last_err}")


def build_shards_webp(raw_shards: Path, out_shards_dir: Path, cid: str) -> None:
    out_shards_dir.mkdir(parents=True, exist_ok=True)
    cut = remove_chroma(Image.open(raw_shards), "green")
    try:
        parts = split_horizontal_components(cut, expected_count=3)
    except ValueError as e:
        raise RuntimeError(f"{cid} shards split failed: {e}") from e
    base_names = ["shard-large.webp", "shard-medium.webp", "shard-small.webp"]
    for name, part in zip(base_names, parts):
        sq = clean_green_leak(place_on_canvas(part, SHARD_CANVAS, 0.80, 0.90))
        out_path = out_shards_dir / name
        sq.save(out_path, "WEBP", lossless=True, method=4)
        verify_alpha(sq, f"{cid}/{name}", "green")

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

    for old_png in out_shards_dir.glob("*.png"):
        old_png.unlink()


def make_contact_sheet(cid: str) -> Path:
    out_dir = ROOT / "media/characters" / cid
    SCRATCH.mkdir(parents=True, exist_ok=True)
    poses = list(HUMAN_POSES.keys())
    tw, th = 192, 212
    sheet = Image.new("RGB", (tw * 6, th * 2 + 120), (30, 32, 40))
    d = ImageDraw.Draw(sheet)
    for i, p in enumerate(poses):
        im = Image.open(out_dir / "poses" / f"{p}.webp").convert("RGBA").resize((180, 180), Image.Resampling.LANCZOS)
        tile = Image.new("RGBA", (180, 180), (42, 45, 56, 255))
        tile.alpha_composite(im)
        x, y = (i % 6) * tw + 6, (i // 6) * th + 24
        sheet.paste(tile.convert("RGB"), (x, y))
        d.text((x + 2, y - 16), p, fill=(235, 240, 250))

    # Row 3: idle_f1, coding_f1, greeting_f1, + 3 base shards
    row_y = th * 2 + 18
    for i, sp in enumerate(("idle", "coding", "greeting")):
        sh = Image.open(out_dir / "sheets" / f"{sp}.webp").convert("RGBA").crop((CANVAS, 0, CANVAS * 2, CANVAS))
        sh = sh.resize((92, 92), Image.Resampling.LANCZOS)
        tile = Image.new("RGBA", (92, 92), (42, 45, 56, 255))
        tile.alpha_composite(sh)
        x = 12 + i * 116
        sheet.paste(tile.convert("RGB"), (x, row_y))
        d.text((x, row_y - 14), f"{sp}_f2", fill=(180, 225, 255))
    for i, sn in enumerate(("shard-large", "shard-medium", "shard-small", "shard-happy", "shard-alert", "shard-error")):
        sh = Image.open(out_dir / "shards" / f"{sn}.webp").convert("RGBA").resize((84, 84), Image.Resampling.LANCZOS)
        tile = Image.new("RGBA", (84, 84), (42, 45, 56, 255))
        tile.alpha_composite(sh)
        x = 390 + i * 124
        sheet.paste(tile.convert("RGB"), (x, row_y))
        d.text((x, row_y - 14), sn.replace("shard-", ""), fill=(255, 220, 160))

    out_p = SCRATCH / f"{cid}_v2_audit.png"
    sheet.save(out_p)
    return out_p


def build_char(cid: str) -> None:
    out_dir = ROOT / "media/characters" / cid
    poses_dir = out_dir / "poses"
    sheets_dir = out_dir / "sheets"
    shards_dir = out_dir / "shards"
    poses_dir.mkdir(parents=True, exist_ok=True)
    sheets_dir.mkdir(parents=True, exist_ok=True)
    shards_dir.mkdir(parents=True, exist_ok=True)

    for p in HUMAN_POSES:
        assert find_raw(cid, p), f"Missing {cid}/{p}"
    for p in ("idle", "coding", "greeting"):
        assert find_raw(cid, f"{p}_f2"), f"Missing {cid}/{p}_f2"
    raw_shards = find_raw(cid, "shards")
    assert raw_shards, f"Missing {cid}/shards"

    base_cache: dict[str, Image.Image] = {}
    for p in HUMAN_POSES:
        rp = find_raw(cid, p)
        assert rp is not None
        cut = remove_chroma(Image.open(rp), "green")
        out = clean_green_leak(place_on_canvas(cut, CANVAS, 0.86, 0.94))
        base_cache[p] = out
        out.save(poses_dir / f"{p}.webp", "WEBP", lossless=True, method=4)
        verify_alpha(out, f"{cid}/{p}.webp", "green")

    for old_png in list(poses_dir.glob("*.png")) + list(sheets_dir.glob("*.png")):
        old_png.unlink()

    for p in ("idle", "coding", "greeting"):
        base_rgba = base_cache[p]
        ref_e = edge_grad(base_rgba)
        f2_raw = find_raw(cid, f"{p}_f2")
        assert f2_raw is not None
        f2_cut = remove_chroma(Image.open(f2_raw), "green")
        f2_sized = align_like_base(f2_cut, base_rgba)
        dx, dy = best_shift(np.array(base_rgba), np.array(f2_sized), search=24)
        f2_shifted = Image.fromarray(shift_rgba(np.array(f2_sized), dx, dy), "RGBA")
        f2_final = match_sharpness(f2_shifted, ref_e)
        sheet = Image.new("RGBA", (CANVAS * 2, CANVAS), (0, 0, 0, 0))
        sheet.alpha_composite(base_rgba, (0, 0))
        sheet.alpha_composite(f2_final, (CANVAS, 0))
        out_webp = sheets_dir / f"{p}.webp"
        sheet.save(out_webp, "WEBP", lossless=True, method=4)
        print(f"SHEET {cid}/{p}: shift=({dx},{dy}) edge f0={ref_e:.2f} f1={edge_grad(f2_final):.2f} ({out_webp.stat().st_size // 1024} KB)")

    build_shards_webp(raw_shards, shards_dir, cid)

    mpath = out_dir / "manifest.json"
    data = json.loads(mpath.read_text(encoding="utf-8"))
    data["canvas"] = {"width": CANVAS, "height": CANVAS, "baselineY": round(CANVAS * 0.94)}
    for p, pcfg in data["poses"].items():
        pcfg["image"] = f"poses/{p}.webp"
        if "sheet" in pcfg:
            pcfg["sheet"] = f"sheets/{p}.webp"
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
    audit = make_contact_sheet(cid)
    print(f"DONE_CHAR: {cid} -> audit={audit.name}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chars", required=True)
    parser.add_argument("--phase", choices=["idle", "rest", "build", "all"], required=True)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args()

    char_ids = [c.strip() for c in args.chars.split(",") if c.strip()]
    for c in char_ids:
        if c not in CHARS:
            parser.error(f"Unknown char: {c}")

    if args.phase == "build":
        for c in char_ids:
            build_char(c)
        return

    api_key = get_api_key()

    if args.phase in ("idle", "all"):
        def idle_job(cid: str) -> Path:
            cfg = CHARS[cid]
            bg = PET_BG if cfg["kind"] == "pet" else HUMAN_BG
            pose_desc = cfg["poses"]["idle"] if cfg["kind"] == "pet" else HUMAN_POSES["idle"]
            ref = ROOT / "media/characters" / cid / "reference-sheet.png"
            prompt = f"{cfg['lock']}\n\nPose (idle): {pose_desc}\n\n{bg}"
            return call_abacus_retry(api_key, prompt, [ref], "9:16", cid, "idle", args.overwrite)

        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
            futs = [ex.submit(idle_job, c) for c in char_ids]
            for f in concurrent.futures.as_completed(futs):
                f.result()

    if args.phase in ("rest", "all"):
        jobs = []
        for cid in char_ids:
            cfg = CHARS[cid]
            bg = PET_BG if cfg["kind"] == "pet" else HUMAN_BG
            poses_dict = cfg["poses"] if cfg["kind"] == "pet" else HUMAN_POSES
            idle_raw = find_raw(cid, "idle")
            assert idle_raw, f"Run --phase idle for {cid} first"
            ref = ROOT / "media/characters" / cid / "reference-sheet.png"
            for pose in poses_dict:
                if pose == "idle":
                    continue
                prompt = f"{cfg['lock']}\n\nPose ({pose}): {poses_dict[pose]}\n\n{bg}"
                jobs.append((cid, pose, prompt, [idle_raw, ref], "9:16"))
            jobs.append((cid, "shards", cfg["shards"], [ref], "16:9"))

        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
            futs = [ex.submit(call_abacus_retry, api_key, pr, rf, asp, cid, stem, args.overwrite) for cid, stem, pr, rf, asp in jobs]
            for f in concurrent.futures.as_completed(futs):
                f.result()

        # Ahora f2 desde los raws nuevos 9:16
        f2_jobs = []
        for cid in char_ids:
            cfg = CHARS[cid]
            f2_map = PET_F2 if cfg["kind"] == "pet" else HUMAN_F2
            for pose in ("idle", "coding", "greeting"):
                base_raw = find_raw(cid, pose)
                assert base_raw, f"Missing base raw {cid}/{pose}"
                f2_jobs.append((cid, f"{pose}_f2", f2_map[pose], [base_raw], "9:16"))

        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
            futs = [ex.submit(call_abacus_retry, api_key, pr, rf, asp, cid, stem, args.overwrite) for cid, stem, pr, rf, asp in f2_jobs]
            for f in concurrent.futures.as_completed(futs):
                f.result()

    if args.phase == "all":
        for c in char_ids:
            build_char(c)


if __name__ == "__main__":
    main()
