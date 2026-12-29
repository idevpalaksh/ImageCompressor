# Image Compressor

A browser-based image optimization workspace built with Astro, React, TypeScript, Tailwind CSS v4, and JSZip. All image decoding, encoding, resizing, cropping, conversion, and ZIP packaging run locally in the user's browser.

---

## Features

- **Image Compression & Target-Size Mode:** Compress images by quality level or target a specific file size (using preset targets or custom KB/MB limits via binary/iterative target-size search).
- **Format Conversion:** Convert images between JPEG, PNG, and WebP while preserving dimensions, EXIF orientation, and transparency where supported.
- **Image Resizing:** Resize by exact dimensions, percentage scaling, or maximum width/height bounds with optional aspect-ratio locking and upscale protection.
- **Image Cropping:** Interactive crop overlay and coordinate calculation before export.
- **Smart Presets:** Built-in presets that configure compression, resizing, and conversion settings across modes.
- **Batch Processing & ZIP Export:** Queue multiple files, inspect outputs side by side, and download individual files or batch ZIP archives generated in-browser with JSZip.
- **Client-Side Privacy:** Image files are processed locally using browser Canvas/Web APIs without uploading images to a backend server.

---

## Tech Stack

| Category | Technologies |
| :--- | :--- |
| **Framework** | Astro |
| **Interactive UI** | React 19 (Astro islands) |
| **Language** | TypeScript (strict mode) |
| **Styling** | Tailwind CSS v4 |
| **Archive Export** | JSZip |
| **Testing** | Vitest, Testing Library, jsdom |

---

## Prerequisites

- **Node.js** and **npm**

---

## Installation & Local Development

```powershell
npm install
npm.cmd run dev
```

*(On Unix/macOS shells, use `npm run dev`.)*

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm.cmd run dev` | Start the local Astro development server |
| `npm.cmd run build` | Build the production static site into `dist/` |
| `npm.cmd run preview` | Preview the production build locally |
| `npm.cmd run check` | Run Astro and TypeScript diagnostics |
| `npm.cmd test` | Run the Vitest unit and component test suite |

---

## Testing

Run the full test suite (`tests/engine/` and `tests/components/`):

```powershell
npm.cmd test
```

---

## Build

Generate the static production output in `dist/`:

```powershell
npm.cmd run build
```

---

## Project Structure

```text
ImageCompressor/
├── public/                 # Static public assets (favicon)
├── src/
│   ├── components/         # React UI islands and Astro layout/header/footer components
│   ├── engine/             # Client-side compression, conversion, crop, resize, decoding & ZIP logic
│   ├── layouts/            # Base Astro page layout
│   ├── pages/              # Astro routes (index, about, contact, privacy, terms)
│   ├── styles/             # Global Tailwind CSS v4 styles
│   └── types/              # TypeScript domain types
├── tests/                  # Vitest unit and component tests
├── astro.config.mjs
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## Client-Side Privacy

Image validation (magic-byte checks), decoding, canvas re-encoding, target-size search, cropping, resizing, and ZIP creation (`JSZip`) are executed entirely inside the browser. External requests in the base layout are limited to loading typography from Google Fonts.
