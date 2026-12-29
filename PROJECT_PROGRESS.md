# PDFOrbit Project Progress

## Current status

- Existing homepage and All Tools page preserved.
- Browser-side PDF foundation added with reusable tool configuration, validation, upload UI, and a dynamic tool route.
- 28 tool entries are available through `/tools/[slug]`.
- All 28 tool cards connect to a matching dynamic route.
- The tool workspace includes drag-and-drop, file validation, progress, preview, reset, and download UI.

## Merge PDF filename feature

- Added a Merge PDF-only editable **File Name** field in the successful merge preview.
- The default and empty-input fallback are `merged-document.pdf`. The download filename is sanitized, spaces are retained and normalized, invalid filename characters are replaced, and repeated `.pdf` extensions are reduced to one.
- Changing the filename only updates the download name and preview label; the generated PDF URL and page content remain unchanged.
- Browser verification merged two PDFs, confirmed the default name, retained/normalized spaces, sanitized special characters, removed duplicate extensions, and checked the empty-name fallback. The generated blob remained the same while editing and returned `application/pdf`; its two-page preview stayed visible.
- Manual click-to-save and reopening the downloaded file still require confirmation in a regular browser because the integrated test harness does not expose native download events.

## Audit after development phase

### Detailed audit: 28 tools

1. **Merge PDF** — `/tools/merge-pdf` — **Fully functional (browser-tested).** Combines all selected PDFs in order, previews the generated merged document page by page in PDF.js, and provides a real downloadable PDF. Browser tests verified two- and three-file merges, page counts/order, incremental add, removal, invalid/empty/damaged input handling, and per-file size rejection. Password-protected files and severely corrupted PDFs are not guaranteed.
2. **Split PDF** — `/tools/split-pdf` — **Fully functional.** Creates individual PDF files for selected pages and provides a downloadable ZIP. It is not an interactive page-picker.
3. **Organize PDF** — `/tools/organize-pdf` — **Fully functional.** Reorders pages using an explicit page sequence such as `3,1-2` and provides a downloadable PDF. Visual drag-and-drop page ordering is missing.
4. **Scan to PDF** — `/tools/scan-to-pdf` — **Fully functional.** Converts uploaded JPEG and PNG images into a browser-generated PDF for download. Camera capture and scanner hardware integration are not included.
5. **Delete PDF Pages** — `/tools/delete-pdf-pages` — **Fully functional.** Removes comma-separated or ranged pages and provides a downloadable modified PDF. Visual page selection is missing.
6. **Extract PDF Pages** — `/tools/extract-pdf-pages` — **Fully functional.** Copies selected pages into a new PDF available for download. Visual page selection is missing.
7. **Compress PDF** — `/tools/compress-pdf` — **Partially implemented.** Re-saves the PDF using object streams. It provides a downloadable PDF, but size reduction is not guaranteed and image/font optimization is missing.
8. **Repair PDF** — `/tools/repair-pdf` — **Partially implemented.** Reopens PDFs accepted by pdf-lib and re-saves them as a downloadable PDF. It cannot guarantee recovery from severe structural corruption.
9. **PDF to Word** — `/tools/pdf-to-word` — **Partially implemented.** Extracts selectable text and provides a downloadable `.txt` file. It does not create formatted `.docx`, Word layout, tables, or embedded images.
10. **Word to PDF** — `/tools/word-to-pdf` — **Partially implemented.** Converts plain `.txt` content into a downloadable PDF. `.doc`, `.docx`, rich formatting, tables, and images are not supported.
11. **PDF to PowerPoint** — `/tools/pdf-to-powerpoint` — **Partially implemented.** Extracts text into a numbered text-outline file. It provides a downloadable text file, not a real `.pptx` presentation.
12. **PowerPoint to PDF** — `/tools/powerpoint-to-pdf` — **Unsupported.** The route and interface exist, but no PPT/PPTX parser or browser renderer is configured. It does not provide genuine output.
13. **PDF to Excel** — `/tools/pdf-to-excel` — **Partially implemented.** Extracts PDF text/tables and creates an XLSX workbook locally; extraction may need manual review.
14. **Excel to PDF** — `/tools/excel-to-pdf` — **Limited.** CSV conversion remains available locally; XLS/XLSX parsing is deferred because the current parser has unresolved security advisories.
15. **PDF to JPG** — `/tools/pdf-to-jpg` — **Fully functional.** Renders PDF pages with PDF.js and provides a downloadable ZIP containing rendered JPG pages. Quality and resolution controls are limited.
16. **JPG to PDF** — `/tools/jpg-to-pdf` — **Fully functional.** Embeds JPEG and PNG images into PDF pages and provides a downloadable PDF. Advanced image sizing and visual ordering controls are missing.
17. **HTML to PDF** — `/tools/html-to-pdf` — **Limited and browser-tested.** Converts a restricted static HTML subset locally through a CSP-constrained Web Worker. Scripts, active elements, images, forms, and remote resources are rejected; input, complexity, time, pages, and output are capped.
18. **Edit PDF** — `/tools/edit-pdf` — **Fully functional.** Adds entered text as a simple overlay near the top of each page and provides a downloadable modified PDF. Fonts, colors, sizing, positioning, and visual editing are limited.
19. **Watermark PDF** — `/tools/watermark-pdf` — **Fully functional.** Adds a rotated text watermark to every page and provides a downloadable PDF. Custom opacity, position, size, angle, and image watermarks are missing.
20. **Rotate PDF** — `/tools/rotate-pdf` — **Fully functional.** Rotates every page by 90, 180, or 270 degrees and provides a downloadable PDF. Per-page rotation is missing.
21. **Page Numbers** — `/tools/page-numbers` — **Fully functional.** Adds `N / total` text to each page and provides a downloadable numbered PDF. Position, format, font, and starting-number controls are missing.
22. **Crop PDF** — `/tools/crop-pdf` — **Fully functional.** Applies a fixed 36-point margin crop box and provides a downloadable PDF. Custom edges and visual crop selection are missing.
23. **PDF Forms** — `/tools/pdf-forms` — **Partially implemented.** Lists PDF form fields and can fill matching text fields from JSON, producing a downloadable filled and flattened PDF. Checkbox, radio, dropdown, button, signature fields, and visual editing are unsupported.
24. **Sign PDF** — `/tools/sign-pdf` — **Partially implemented.** Places a drawn or typed signature on the final page and provides a downloadable PDF. It does not support page/position resizing or cryptographic digital certificates.
25. **Protect PDF** — `/tools/protect-pdf` — **Unsupported.** The route and interface exist, but audited browser-side PDF password encryption is not configured. It does not provide genuine output.
26. **Unlock PDF** — `/tools/unlock-pdf` — **Unsupported.** The route and interface exist, but audited browser-side password removal is not configured. It does not provide genuine output.
27. **AI Summarizer** — `/tools/ai-summarizer` — **Partially implemented.** Extracts selectable PDF text and creates a local extractive sentence summary for download. OCR and semantic/generative AI summarization are missing.
28. **Translate PDF** — `/tools/translate-pdf` — **Unsupported.** The route and interface exist, but no approved external translation integration or browser-side translation model is configured. It does not provide genuine output.

### Final counts

- Fully functional: 13
- Partially implemented: 10
- Unsupported: 5
- Total unique tools: 28

## Output preview and editable filenames

- Added a reusable browser-side result review for the 21 supported output-producing tools other than Merge PDF and Split PDF. Their existing processing remains in place; Merge and Split keep their existing result UIs.
- Generated PDFs use the existing PDF.js preview with page navigation and page count. Generated TXT and CSV files show their actual contents in a read-only preview.
- PDF to JPG now exposes each generated JPG in a selector with its own preview, editable filename, and individual download. Its ZIP download remains available; filenames inside the ZIP reflect edits, duplicate names are numbered, and the ZIP filename is editable.
- Output names are prefilled from each tool's generated source/operation name. Editing preserves spaces, sanitizes invalid characters, applies the generated file's extension once, and does not rerun processing.
- The result review is used by Organize PDF, Scan to PDF, Delete PDF Pages, Extract PDF Pages, Compress PDF, Repair PDF, PDF to Word, Word to PDF, PDF to PowerPoint, PDF to Excel, PDF to JPG, JPG to PDF, HTML to PDF, Edit PDF, Watermark PDF, Rotate PDF, Page Numbers, Crop PDF, PDF Forms, Sign PDF, and AI Summarizer. Limited tools remain limited; this UI does not change their processing fidelity.
- The five unsupported tools still do not produce output, and no placeholder preview or download was added for them.

### Verification

- Browser-tested all 21 listed tools with local PDF, form, text, HTML, and image fixtures. PDF outputs rendered to a canvas; TXT/CSV previews showed generated content; image-to-PDF outputs rendered; PDF-to-JPG displayed all three image outputs.
- Verified custom filenames with spaces, invalid characters, missing extensions, and repeated extensions. PDF page navigation remained available after filename edits.
- Inspected the generated PDF-to-JPG ZIP blob: it contained the edited filenames and numbered duplicate names, and the edited ZIP filename had one `.zip` extension.
- Regression-tested Merge PDF and Split PDF after the shared workspace integration: Merge retained its six-page preview and custom name, while Split retained its output selector, filename, PDF preview, and ZIP action.
- The integrated browser harness did not emit native download events. It verified output blob links, filenames, PDF previews, and ZIP contents; manually saving and reopening downloads remains a regular-browser check.
- TypeScript, ESLint, and production build pass.

## Unfinished features

- Add secure authentication only after selecting a provider and backend.
- Implement the dashboard only after account storage is defined.
- Replace the contact placeholder with a real configured contact backend or mail endpoint.
- Add persistent automated browser tests for tool processing and preview regressions.
- Add password encryption/decryption support if a compatible audited library becomes available.
- Improve Word, PowerPoint, Excel, translation, and full form fidelity.

## Known issues

- Merge preview PDF.js loading and page rendering have been browser-verified. Password-protected PDFs are not supported and may fail with the friendly invalid-PDF message.
- The integrated browser test harness did not expose a native download event. It verified that the download link returns an `application/pdf` blob and that PDF.js opens/renders those output bytes; manually click Download PDF in a regular browser and reopen the saved copy.
- The 50 MiB (52.4 MB) limit is per file, not combined. Large combined selections may exceed available browser memory; aggregate memory/performance limits have not been benchmarked.
- Contact form is intentionally non-sending until a real backend/contact address is configured.
- TypeScript, ESLint, and Next.js production build currently pass.

## FUTURE_IMPROVEMENTS

- **OCR fidelity:** OCR accuracy can vary with handwriting, low-resolution scans, multilingual layout, and complex tables. The existing browser-side implementation is retained. Improving it would require broader OCR models or a separately approved processing architecture; no external OCR service was added.
- **Office conversion fidelity:** Full-fidelity DOCX, PPTX, XLS/XLSX, and HTML conversion requires layout-aware parsers or rendering engines beyond the current browser-only implementation. These features remain as local text or structure-based conversions rather than claiming perfect visual fidelity.
- **Complex PDF layout extraction:** Tables, columns, forms, charts, embedded images, XFA structures, and signatures can require more advanced parsing. Preserve existing browser parsers and defer any paid or external processing service because it would change the Zero-Knowledge architecture.
- **Large-document memory performance:** Aggregate memory use for many or very large PDFs is not fully benchmarked. Improve this only with isolated streaming or worker capabilities after browser-memory regression testing.
