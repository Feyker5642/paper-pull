# Paper Pull

Pull PDF pages out like real paper — 100% in-browser, zero server uploads, zero external CDN.

**Live demo**: https://feyker.dev/tools/paper-pull/

*Concept inspired by [@peterdev934](https://x.com/peterdev934/status/2135337052010877072), built into a real, lossless, offline-capable PDF page extractor and bundler.*

## What it does (and who this is for)

If you need batch OCR or automated enterprise PDF pipelines, use `qpdf` or `pypdf`. If you occasionally need to pull 1–5 pages out of a confidential contract, invoice, slide deck, or report without uploading your file to an online PDF site, drop it here:

- **Zero uploads**: Rendering (`pdfjs-dist` with local worker) and lossless page extraction/bundling (`pdf-lib`) run strictly inside browser memory.
- **No eye-flicker page flipping**: Right-edge index tabs use a 95ms hover debounce with a 180ms double-buffered cross-dissolve, plus automatic sliding windows for long PDFs (16+ pages).
- **Retina-sharp readability**: Renders pages at ≥2.25× DPR and includes a 1:1 high-res zoom modal (`Z` or double-click).
- **Tactile pull + ergonomics**: Drag right to pull a sheet off the stack and drop it into a downloadable single-page `.pdf` card—or press `E` / click **抽出此頁** for one-click extraction without wrist strain. Extract 2+ pages to bundle them into one merged PDF.

## Honest Boundaries

- Does not bypass password-protected / encrypted PDFs (prompts you to unlock them first).
- Does not edit text, compress images, or run OCR.
- Very large 200+ page scans are limited by local browser memory.

## Run Locally

```bash
npm install
npm test        # 19 unit tests (WebGL2 40x56 isometric paper mesh, gesture mode-lock, physics, lossless PDF extract & merge)
npm run dev     # local dev server
npm run build   # builds self-contained relative-path static bundle in dist/
```

## License

MIT
