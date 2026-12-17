# Hartzog Interiors website

Static site for hartzoginteriors.com, rebuilt from the original Framer site.

- `content/` — page wording and settings (JSON). This is what the editor will change.
- `src/` — page templates.
- `public/` — CSS, JS, fonts and web-sized images, copied as-is.
- `build.mjs` — builds everything into `dist/` (`node build.mjs`, no dependencies).
- `tools/optimize_images.py` — turns original photos into web sizes. Originals are not stored here.

Netlify runs `node build.mjs` and publishes `dist/`.
