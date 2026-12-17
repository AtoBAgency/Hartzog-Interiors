"""Resize original photos into web sizes (WebP + one JPEG fallback).

Usage: python3 tools/optimize_images.py <originals_dir> <map.json>
map.json: {"output-name": {"src": "original-file.jpg", "widths": [800, 1600]}}
Originals are NOT kept in the repo (they are 400+ MB); only the optimized output is.
"""
import json, os, sys
from PIL import Image, ImageOps

def main(src_dir, map_path, out_dir="public/img"):
    spec = json.load(open(map_path))
    os.makedirs(out_dir, exist_ok=True)
    meta = {}
    for name, cfg in spec.items():
        im = Image.open(os.path.join(src_dir, cfg["src"]))
        im = ImageOps.exif_transpose(im)
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGBA" if "transparency" in im.info or im.mode == "P" else "RGB")
        keep_alpha = cfg.get("alpha", False)
        if not keep_alpha and im.mode == "RGBA":
            bg = Image.new("RGB", im.size, (255, 255, 255)); bg.paste(im, mask=im.split()[3]); im = bg
        w0, h0 = im.size
        made = []
        for w in cfg.get("widths", [800, 1600]):
            if w > w0: w = w0
            if w in made: continue
            r = im.resize((w, round(h0 * w / w0)), Image.LANCZOS)
            r.save(os.path.join(out_dir, f"{name}-{w}.webp"), "WEBP", quality=cfg.get("q", 80), method=6)
            made.append(w)
        if cfg.get("jpg"):
            w = min(cfg["jpg"], w0)
            im.convert("RGB").resize((w, round(h0 * w / w0)), Image.LANCZOS).save(os.path.join(out_dir, f"{name}-{w}.jpg"), "JPEG", quality=82, optimize=True, progressive=True)
        if cfg.get("png"):
            w = min(cfg["png"], w0)
            im.resize((w, round(h0 * w / w0)), Image.LANCZOS).save(os.path.join(out_dir, f"{name}.png"), "PNG", optimize=True)
        meta[name] = {"w": w0, "h": h0, "widths": made}
    json.dump(meta, open(os.path.join(out_dir, "_meta.json"), "w"), indent=1, sort_keys=True)
    print(len(meta), "images processed")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
