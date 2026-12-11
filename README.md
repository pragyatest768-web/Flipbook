# Flipbook
Pdf 3d flip book
# FlipPDF – setup guide

Opens any PDF as a page-turning book (modal popup or new window). Built on PDF.js + StPageFlip.

## 1. Files you need

Put these in **one folder** on your server (e.g. `/flip/`):

| File | What it is |
|---|---|
| `flippdf.js` | the plugin |
| `flippdf.css` | styles (loaded automatically) |
| `viewer.html` | page used for "new window" mode |
| `flip-sound.mp3` | page-turn sound (optional) |
| `page-flip.browser.min.js` | StPageFlip library (download: https://github.com/Nodlik/StPageFlip → `dist/js/page-flip.browser.js`) |
| `pdf.js` | PDF.js **ES module** build, renamed (see step 2) |
| `pdf.worker.min.mjs` (or `.js`) | PDF.js worker, **same version** as `pdf.js` |

Old files `flip.js` and `style.css` are obsolete – delete them.

## 2. Get PDF.js

Download a release from https://github.com/mozilla/pdf.js/releases (tested with 6.4.299). From its `build/` folder copy:

- `pdf.min.mjs` → save as **`pdf.js`**
- `pdf.worker.min.mjs` → keep as is

Both must be the same version.

**Worker file gives a MIME-type error?** Apache does not serve `.mjs` as JavaScript. Fix one of two ways:

- add to `.htaccess`: `AddType text/javascript .mjs`
- or rename it to `pdf.worker.min.js` and tell the plugin: `FlipPDF.config({ workerSrc: 'pdf.worker.min.js' });`

## 3. Add it to your page

```html
<script src="flip/page-flip.browser.min.js"></script>
<script src="flip/flippdf.js"></script>
```

Load `page-flip` first. Do **not** add a `<script>` tag for pdf.js – the plugin loads it by itself from the same folder.

## 4. Open a PDF

**A. With an attribute (no JavaScript)** – works on any element, so 100 PDFs need no extra code:

```html
<a href="#" data-flippdf="books/one.pdf">Book 1</a>
<a href="#" data-flippdf="books/two.pdf" data-flippdf-mode="window">Book 2 (new window)</a>
<button data-flippdf="books/three.pdf"
        data-flippdf-options='{"theme":"light","search":false,"menu":{"theme":false}}'>Book 3</button>
```

**B. From JavaScript**

```js
FlipPDF.open('books/one.pdf', { mode: 'modal', page: 5, theme: 'wood' });
FlipPDF.close();
```

Only one book is open at a time; opening another fully closes the previous one.

## 5. Shared settings for many PDFs

Create `flippdf-config.js`, load it after `flippdf.js`:

```js
FlipPDF.config({ /* paths, translation, security – global */ });
FlipPDF.setDefaults({ theme: 'dark', bookmark: true, share: false }); // applies to every book
```

Per-book options (attribute or `open()`) override these defaults.

## 6. Options (true = the control is created, false = it does not exist)

| Option | Default | Meaning |
|---|---|---|
| `mode` | `'modal'` | `'modal'` or `'window'` |
| `page` | `1` | start page |
| `theme` | `'dark'` | `dark`, `light`, `wood` |
| `view` | `'auto'` | `auto`, `single`, `double` |
| `speed` | `600` | flip time (ms) |
| `title` | `''` | window title |
| `close`, `arrows`, `pageIndicator` | `true` | layout elements |
| `zoom`, `thumbnails`, `search`, `bookmark`, `autoplay`, `share`, `more`, `fullscreen` | `true` | toolbar buttons |
| `translate` | `true` | translate panel (selected text or page) |
| `translateLang` | `'en'` | default target language |
| `autoHide` | `true` | controls fade while reading, return on mouse move/touch |
| `autoHideDelay` | `3000` | ms before fading |
| `blurUp` | `true` | skeleton + blurred preview while a page draws |
| `sound` | `true` | flip sound |
| `autoplayDelay` | `2500` | ms per page in autoplay |
| `cacheBust` | `false` | add `?_=time` to the PDF URL (use if the browser shows an old version of a PDF) |
| `menu` | – | hide items inside the More menu, e.g. `{ "download": false, "theme": false }` |

## 7. Global config (`FlipPDF.config({...})`)

| Key | Purpose |
|---|---|
| `pdfjsSrc` | path to the PDF.js module (default: `pdf.js` next to `flippdf.js`) |
| `workerSrc` | path to the worker file |
| `soundSrc`, `cssSrc`, `viewerUrl` | override file locations |
| `allowedOrigins` | PDFs from other sites, e.g. `['https://cdn.example.com']` (same-site PDFs always work) |
| `maxPagePixels`, `renderAhead`, `cacheBytes` | memory tuning |
| `translate` | see below |

## 8. Translate

By default it uses the browser's built-in translator when available, otherwise the free **MyMemory** service – which sends the text to `api.mymemory.translated.net`. To keep text private:

```js
FlipPDF.config({ translate: { fn: async (text, from, to) => myTranslate(text, from, to) } });
// or your own endpoint: POST {text, source, target} -> {translation}
FlipPDF.config({ translate: { url: '/api/translate' } });
```

## 9. New-window mode

`mode: 'window'` opens `viewer.html`. Open it and edit the one line `var LIB = '';` to the folder holding `page-flip.browser.min.js` and `flippdf.js` (relative to `viewer.html`). If it shows "Could not load …", that path is wrong.

## 10. Troubleshooting

| Message | Fix |
|---|---|
| `FlipPDF is not defined` | `flippdf.js` not loaded / wrong path in the `<script>` tag |
| `page-flip library is not loaded` | load `page-flip.browser.min.js` **before** `flippdf.js` |
| `pdf.js is not loaded` / old messages | an old `flippdf.js` is on the server or cached – replace it and hard-refresh (Ctrl+F5) |
| Worker MIME type `""` / fake worker | see step 2 (`.mjs` MIME fix or rename) |
| `Cannot use 'import.meta' outside a module` | you added `pdf.js` as a normal `<script>`; remove that tag |
| Styles missing | `flippdf.css` must be next to `flippdf.js`, or set `cssSrc` |
| PDF refuses to load | file is on another domain → add it to `allowedOrigins`; the server must allow CORS |
| Shows an old PDF | use `cacheBust: true` and clear the browser cache |

## 11. Quick test

Open `index.php` (demo) on your server. Click "Book 1" – the book should open in a popup. Replace `book.pdf` etc. with your own PDF paths.
