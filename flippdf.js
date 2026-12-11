/* =====================================================================
   FlipPDF — 3D PDF flipbook plugin (PDF.js + StPageFlip)

   Needs on the page (in this order):
     page-flip.browser.min.js, pdf.js, flippdf.js
   (flippdf.css, pdf.worker.min.js and flip-sound.mp3 are found automatically
    next to flippdf.js.)

   Usage
     <a href="#" data-flippdf="books/a.pdf">Open A</a>
     <a href="#" data-flippdf="books/b.pdf" data-flippdf-mode="window">Open B</a>
     <button data-flippdf="c.pdf" data-flippdf-options='{"search":false,"theme":"light"}'>C</button>

     FlipPDF.open('books/a.pdf', { mode: 'modal', bookmark: true, ... });
     FlipPDF.open({ src: 'books/a.pdf', mode: 'modal', theme: 'wood', ... });
     FlipPDF.close();

   Only ONE flipbook can be open at a time. Opening another one fully
   tears down the previous one (DOM, canvases, PDF, timers, listeners).
   Every control is created by JavaScript and only when its option is true.
   ===================================================================== */
(function (global) {
    'use strict';

    const SCRIPT = document.currentScript;
    const BASE = SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/[^\/]*$/, '') : '';

    /* ---------------- Global config ---------------- */
    const CONFIG = {
        pdfjsSrc: BASE + 'pdf.js',        // PDF.js 4+ is an ES module and is loaded with import(); classic builds (window.pdfjsLib) still work
        workerSrc: BASE + 'pdf.worker.min.js',                  // default: pdf.worker.min.mjs (PDF.js 4+) or pdf.worker.min.js (older). Set it if your worker file has another name.
        soundSrc: BASE + 'flip-sound.mp3',
        cssSrc: BASE + 'flippdf.css',
        viewerUrl: BASE + 'viewer.html',   // page used for mode: 'window'
        windowName: 'flippdf',
        // PDFs from the SAME site are always allowed. Add other origins here, e.g. ['https://cdn.example.com']
        allowedOrigins: [],
        maxPagePixels: 5000000,   // cap per rendered page (protects phones from huge pages)
        renderAhead: 5,
        // Translate panel: provider 'auto' = on-device browser Translator if available, else the free MyMemory service.
        // Use fn(text, from, to) -> Promise<string>, or url (your own https endpoint: POST {text,source,target} -> {translation}) to keep text private.
        translate: { provider: 'auto', fn: null, url: null, email: '' },
        cacheBytes: 150 * 1024 * 1024,   // max size of the compressed page buffer (all pages are pre-drawn in the background until this is reached)           // pages kept rendered on each side of the current page
    };

    /* ---------------- Default options (true = element is created) ---------------- */
    const DEFAULTS = {
        mode: 'modal',        // 'modal' (popup on this page) | 'window' (new browser window)
        page: 1,              // start page (1-based)
        theme: 'dark',        // dark | light | wood
        view: 'auto',         // auto | single | double
        speed: 600,           // flip time in ms
        title: '',
        // layout elements
        close: true,
        arrows: true,
        pageIndicator: true,
        // toolbar buttons
        zoom: true,
        thumbnails: true,
        search: true,
        bookmark: true,
        autoplay: true,
        share: true,
        more: true,
        fullscreen: true,
        // behaviour
        sound: true,          // play flip sound
        autoplayDelay: 2500,
        cacheBust: true,     // add ?_=time to the PDF url
        translate: true,      // translate panel (selected text or the page text)
        translateLang: 'en',  // default target language
        autoHide: true,       // toolbar / arrows / close fade out while reading, return on mouse move or touch
        autoHideDelay: 1000,
        blurUp: true,         // skeleton + blurred preview while a page is still drawing
        // items inside the "more" (⋮) menu
        menu: { sound: true, speed: true, view: true, theme: true, firstLast: true, download: true },
        onOpen: null,
        onClose: null,
    };

    /* ---------------- Icons ---------------- */
    const ICONS = {
        close: '<path d="M18 6 6 18M6 6l12 12"/>',
        left: '<path d="m15 18-6-6 6-6"/>',
        right: '<path d="m9 18 6-6-6-6"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        minus: '<path d="M5 12h14"/>',
        grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
        bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
        play: '<path d="M7 4.5v15l12-7.5z"/>',
        pause: '<path d="M8 5v14M16 5v14"/>',
        share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
        more: '<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>',
        full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
        exitFull: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
        volume: '<path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
        mute: '<path d="M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6"/>',
        download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3"/>',
        first: '<path d="m17 17-5-5 5-5M11 17l-5-5 5-5"/>',
        last: '<path d="m7 7 5 5-5 5M13 7l5 5-5 5"/>',
        translate: '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>',
        trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    };
    const ic = (n) => `<svg class="fp-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

    /* ---------------- Helpers ---------------- */
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    /* Only http(s) PDFs from this site (or an allowed origin) may be opened.
       Blocks javascript:/data: URLs and crafted links (#flippdf=… or viewer.html?src=…) that point at attacker PDFs. */
    function safeSrc(u) {
        try {
            const url = new URL(u, location.href);
            if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
            if (url.origin !== location.origin && CONFIG.allowedOrigins.indexOf(url.origin) === -1) return null;
            return url.href;
        } catch (e) { return null; }
    }
    const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
    /* PDF.js: use window.pdfjsLib if a classic build is on the page, otherwise import the ES module */
    let pdfjsPromise = null;
    function getPdfjs() {
        if (global.pdfjsLib) return Promise.resolve(global.pdfjsLib);
        if (!pdfjsPromise) {
            pdfjsPromise = import(CONFIG.pdfjsSrc).then((m) => { global.pdfjsLib = m; return m; }, (e) => { pdfjsPromise = null; throw e; });
        }
        return pdfjsPromise;
    }
    const absUrl = (u) => { try { return new URL(u, location.href).href; } catch (e) { return u; } };

    function h(tag, cls, html) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html != null) e.innerHTML = html;
        return e;
    }

    function ensureCss() {
        if (document.querySelector('link[data-flippdf-css]')) return;
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = CONFIG.cssSrc;
        l.setAttribute('data-flippdf-css', '');
        document.head.appendChild(l);
    }

    function mergeOptions(user) {
        const clean = {};
        Object.keys(user || {}).forEach((k) => { if (BAD_KEYS.indexOf(k) === -1) clean[k] = user[k]; });
        const o = Object.assign({}, DEFAULTS, clean);
        o.menu = Object.assign({}, DEFAULTS.menu);
        if (clean.menu && typeof clean.menu === 'object') {
            Object.keys(clean.menu).forEach((k) => { if (BAD_KEYS.indexOf(k) === -1) o.menu[k] = clean.menu[k]; });
        }
        // validate values that end up in class names / numbers
        if (['dark', 'light', 'wood'].indexOf(o.theme) === -1) o.theme = 'dark';
        if (['auto', 'single', 'double'].indexOf(o.view) === -1) o.view = 'auto';
        o.mode = o.mode === 'window' ? 'window' : (o.mode === 'inline' ? 'inline' : 'modal');
        o.speed = clamp(+o.speed || 600, 100, 5000);
        o.autoplayDelay = clamp(+o.autoplayDelay || 2500, 500, 60000);
        o.autoHideDelay = clamp(+o.autoHideDelay || 3000, 800, 60000);
        if (!LANGS.some((l) => l[0] === o.translateLang)) o.translateLang = 'en';
        o.page = parseInt(o.page, 10) || 1;
        o.title = String(o.title || '').slice(0, 200);
        return o;
    }

    /* ---------------- Translation ---------------- */
    const LANGS = [['en', 'English'], ['hi', 'Hindi'], ['gu', 'Gujarati'], ['mr', 'Marathi'], ['bn', 'Bengali'], ['ta', 'Tamil'], ['te', 'Telugu'], ['ur', 'Urdu'],
        ['ru', 'Russian'], ['ky', 'Kyrgyz'], ['kk', 'Kazakh'], ['uz', 'Uzbek'], ['ar', 'Arabic'], ['zh', 'Chinese'], ['fr', 'French'], ['de', 'German'],
        ['es', 'Spanish'], ['pt', 'Portuguese'], ['ja', 'Japanese'], ['ko', 'Korean'], ['tr', 'Turkish']];
    const TR_CACHE = {};

    function splitChunks(text, max) {
        const parts = text.match(/[^.!?\u0964\u061F]+[.!?\u0964\u061F]*\s*/g) || [text];
        const out = [];
        let cur = '';
        parts.forEach((p) => {
            while (p.length > max) { if (cur) { out.push(cur); cur = ''; } out.push(p.slice(0, max)); p = p.slice(max); }
            if ((cur + p).length > max) { out.push(cur); cur = p; } else cur += p;
        });
        if (cur) out.push(cur);
        return out.filter((x) => x.trim());
    }

    async function builtinTranslate(text, from, to) {
        if (!('Translator' in self)) throw new Error('on-device translation is not available');
        let src = from;
        if (src === 'auto') {
            if ('LanguageDetector' in self) {
                const d = await self.LanguageDetector.create();
                const r = await d.detect(text.slice(0, 500));
                src = (r[0] && r[0].detectedLanguage) || 'en';
            } else src = 'en';
        }
        if (src === to) return text;
        const key = src + '>' + to;
        const av = await self.Translator.availability({ sourceLanguage: src, targetLanguage: to });
        if (av === 'unavailable') throw new Error('this language pair is not available on-device');
        const tr = TR_CACHE[key] || (TR_CACHE[key] = await self.Translator.create({ sourceLanguage: src, targetLanguage: to }));
        return tr.translate(text);
    }

    async function myMemory(text, from, to) {
        const MAXC = 4000;
        const cut = text.length > MAXC;
        const chunks = splitChunks(cut ? text.slice(0, MAXC) : text, 450);
        const out = [];
        for (const ch of chunks) {
            const url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(ch) +
                '&langpair=' + encodeURIComponent((from === 'auto' ? 'Autodetect' : from) + '|' + to) +
                (CONFIG.translate.email ? '&de=' + encodeURIComponent(CONFIG.translate.email) : '');
            const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
            if (!r.ok) throw new Error('the translation service returned ' + r.status);
            const j = await r.json();
            if (+j.responseStatus !== 200) throw new Error(String(j.responseDetails || 'translation failed').slice(0, 120));
            out.push(j.responseData.translatedText);
        }
        return { text: out.join(' '), cut };
    }

    async function endpointTranslate(text, from, to) {
        const u = new URL(CONFIG.translate.url, location.href);
        if (u.origin !== location.origin && u.protocol !== 'https:') throw new Error('translation endpoint must be https');
        const r = await fetch(u.href, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, source: from, target: to }) });
        if (!r.ok) throw new Error('your translation endpoint returned ' + r.status);
        const j = await r.json();
        return String(j.translation == null ? '' : j.translation);
    }

    /* -> { text, via, cut } */
    async function translateText(text, from, to) {
        const T = CONFIG.translate;
        if (typeof T.fn === 'function') return { text: String(await T.fn(text, from, to)), via: 'your translation function' };
        if (T.url) return { text: await endpointTranslate(text, from, to), via: 'your server' };
        if (T.provider === 'builtin' || T.provider === 'auto') {
            try { return { text: await builtinTranslate(text, from, to), via: 'on-device browser translation (private)' }; }
            catch (e) { if (T.provider === 'builtin') throw e; }
        }
        const m = await myMemory(text, from, to);
        return { text: m.text, via: 'MyMemory online service (the text is sent to api.mymemory.translated.net)', cut: m.cut };
    }

    /* =================================================================
       Viewer — one instance = one open flipbook
       ================================================================= */
    class Viewer {
        constructor(src, options) {
            this.src = absUrl(src);
            this.o = mergeOptions(options);
            this.dead = false;
            this.ac = new AbortController();
            this.el = {};
            this.s = {
                pdf: null, total: 0, ratio: 0.75, canvases: [], flip: null,
                current: 0, viewMode: this.o.view, speed: +this.o.speed || 600,
                sound: !!this.o.sound, zoom: 1, panX: 0, panY: 0, pw: 0,
                playTimer: null, textCache: {}, drawer: null, mode: 'spread',
                flipping: false, bmSide: 'right', thumbsBuilt: false,
                rendered: new Set(), rendering: new Map(), previews: new Map(), previewing: new Set(), txEdited: false, blobs: new Map(), blobBytes: 0, blobFail: new Set(), fg: 0, prefetching: false, renderTasks: new Map(), renderGen: 0,
            };
            this.audio = null;
            this.buildDom();
            this.load();
        }

        on(target, type, fn, opts) {
            target.addEventListener(type, fn, Object.assign({ signal: this.ac.signal }, opts || {}));
        }

        /* ---------- DOM (all created from JS, only when enabled) ---------- */
        buildDom() {
            const o = this.o, el = this.el;
            const root = h('div', 'fp-root fp-theme-' + o.theme + ' fp-mode-' + (o.mode === 'inline' ? 'inline' : 'modal'));
            root.tabIndex = -1;
            root.setAttribute('role', 'dialog');
            root.setAttribute('aria-label', o.title || 'Flipbook');
            el.root = root;

            // loading
            el.loading = h('div', 'fp-loading',
                '<div class="fp-spinner"></div><p class="fp-loading-text">Loading document…</p><div class="fp-progress"><span></span></div>');
            el.loadText = el.loading.querySelector('.fp-loading-text');
            el.loadBar = el.loading.querySelector('.fp-progress span');
            root.appendChild(el.loading);

            // book area (always)
            el.bookArea = h('div', 'fp-book-area');
            el.stage = h('div', 'fp-stage');
            el.bookArea.appendChild(el.stage);
            if (o.zoom) {
                el.pan = h('div', 'fp-pan');
                el.bookArea.appendChild(el.pan);
            }
            el.viewer = h('div', 'fp-viewer');
            el.viewer.hidden = true;
            el.viewer.appendChild(el.bookArea);
            root.appendChild(el.viewer);

            // dim backdrop behind bottom sheets on phones (shown by CSS only while a sheet is open)
            el.scrim = h('div', 'fp-scrim');
            this.on(el.scrim, 'click', () => { this.closeDrawer(); if (el.more) el.more.hidden = true; });
            el.viewer.appendChild(el.scrim);

            // close
            if (o.close) {
                el.close = h('button', 'fp-btn fp-round fp-close', ic('close'));
                el.close.title = 'Close';
                el.close.setAttribute('aria-label', 'Close');
                this.on(el.close, 'click', () => this.close());
                el.viewer.appendChild(el.close);
            }
            // arrows
            if (o.arrows) {
                el.prev = h('button', 'fp-btn fp-round fp-side fp-prev', ic('left'));
                el.next = h('button', 'fp-btn fp-round fp-side fp-next', ic('right'));
                el.prev.title = 'Previous'; el.next.title = 'Next';
                el.prev.setAttribute('aria-label', 'Previous page');
                el.next.setAttribute('aria-label', 'Next page');
                this.on(el.prev, 'click', () => this.prev());
                this.on(el.next, 'click', () => this.next());
                el.viewer.append(el.prev, el.next);
            }

            // toolbar
            const bar = h('nav', 'fp-toolbar');
            const add = (key, enabled, icon, title, fn) => {
                if (!enabled) return;
                const b = h('button', 'fp-btn', ic(icon));
                b.title = title;
                b.setAttribute('aria-label', title);
                this.on(b, 'click', (e) => { e.stopPropagation(); fn(e); });
                el[key] = b;
                bar.appendChild(b);
            };
            if (o.pageIndicator) {
                el.indicator = h('span', 'fp-indicator', '– / –');
                bar.appendChild(el.indicator);
                if (o.zoom || o.thumbnails || o.search || o.bookmark || o.autoplay || o.share || o.more || o.fullscreen) {
                    bar.appendChild(h('span', 'fp-sep'));
                }
            }
            add('zoomOut', o.zoom, 'minus', 'Zoom out', () => this.zoomBy(-0.5));
            add('zoomIn', o.zoom, 'plus', 'Zoom in', () => this.zoomBy(0.5));
            add('thumbsBtn', o.thumbnails, 'grid', 'Thumbnails', () => this.openDrawer('thumbs'));
            add('searchBtn', o.search, 'search', 'Search', () => this.openDrawer('search'));
            add('translateBtn', o.translate, 'translate', 'Translate', () => this.openDrawer('translate'));
            add('markBtn', o.bookmark, 'bookmark', 'Bookmarks', () => this.openDrawer('marks'));
            add('playBtn', o.autoplay, 'play', 'Autoplay', () => (this.s.playTimer ? this.stopAutoplay() : this.startAutoplay()));
            add('shareBtn', o.share, 'share', 'Share link', () => this.share());
            const hasMenu = o.more && Object.values(o.menu).some(Boolean);
            add('moreBtn', hasMenu, 'more', 'More', () => this.toggleMore());
            add('fullBtn', o.fullscreen, 'full', 'Fullscreen', () => this.toggleFullscreen());
            if (bar.children.length) { el.toolbar = bar; el.viewer.appendChild(bar); }

            el.toast = h('div', 'fp-toast');
            el.toast.setAttribute('role', 'status');
            el.viewer.appendChild(el.toast);

            if (o.sound) {
                this.audio = new Audio(CONFIG.soundSrc);
                this.audio.preload = 'auto';
            }

            // events
            this.on(document, 'keydown', (e) => this.onKey(e));
            this.on(window, 'resize', () => {
                clearTimeout(this.rt);
                this.rt = setTimeout(() => { if (!this.dead && !el.viewer.hidden && this.s.pdf) this.buildBook(); }, 200);
            });
            this.on(document, 'fullscreenchange', () => {
                if (el.fullBtn) el.fullBtn.innerHTML = ic(document.fullscreenElement ? 'exitFull' : 'full');
                clearTimeout(this.rt);
                this.rt = setTimeout(() => { if (!this.dead && this.s.pdf) this.buildBook(); }, 200);
            });
            this.on(document, 'click', (e) => {
                if (el.more && !el.more.hidden && !el.more.contains(e.target)) el.more.hidden = true;
            });
            if (el.pan) this.bindPan();
            this.setupAutoHide();

            if (o.mode !== 'inline') {
                this.prevOverflow = document.body.style.overflow;
                document.body.style.overflow = 'hidden';
            }
            document.body.appendChild(root);
            root.focus({ preventScroll: true });
        }

        /* ---------- Load PDF ---------- */
        async load() {
            if (!global.St || !global.St.PageFlip) return this.fail('page-flip library is not loaded');
            let lib;
            try { lib = await getPdfjs(); } catch (e) { console.error('FlipPDF: could not load PDF.js from', CONFIG.pdfjsSrc, e); return this.fail('PDF.js could not be loaded.'); }
            if (this.dead) return;
            this.modernPdfjs = (parseInt(lib.version, 10) || 0) >= 5;
            lib.GlobalWorkerOptions.workerSrc = CONFIG.workerSrc || BASE + ((parseInt(lib.version, 10) || 0) >= 4 ? 'pdf.worker.min.mjs' : 'pdf.worker.min.js');
            const s = this.s, el = this.el;
            try {
                const url = this.o.cacheBust ? this.src + (this.src.includes('?') ? '&' : '?') + '_=' + Date.now() : this.src;
                this.task = lib.getDocument({
                    url,
                    isEvalSupported: false,      // security: no eval/new Function for fonts (malicious-PDF script execution)
                    enableXfa: false,
                    disableAutoFetch: true,      // memory/network: fetch pages on demand, not the whole file in the background
                    maxImageSize: 16777216,
                });
                this.task.onProgress = (p) => { if (p && p.total) el.loadBar.style.width = Math.round((p.loaded / p.total) * 100) + '%'; };
                const pdf = await this.task.promise;
                if (this.dead) { pdf.destroy(); return; }
                s.pdf = pdf;
                s.total = pdf.numPages;

                const first = await pdf.getPage(1);
                const base = first.getViewport({ scale: 1 });
                s.ratio = base.width / base.height;
                first.cleanup();

                // Tiny blank canvases for every page; real pixels are only kept for pages near the reader.
                for (let i = 0; i < s.total; i++) s.canvases.push(this.blankCanvas());
                s.current = clamp((parseInt(this.o.page, 10) || 1) - 1, 0, s.total - 1);
                el.loadText.textContent = 'Preparing pages…';
                await Promise.all([this.renderOne(s.current), this.renderOne(Math.min(s.current + 1, s.total - 1))]);
                if (this.dead) return;

                el.loading.hidden = true;
                el.viewer.hidden = false;
                this.buildBook();
                this.wake();
                if (typeof this.o.onOpen === 'function') this.o.onOpen(this);
            } catch (err) {
                if (this.dead) return;
                console.error('FlipPDF: failed to load', this.src, err);
                this.fail('Could not load this PDF.');
            }
        }

        /* ---- Page buffer ------------------------------------------------------------
           1. Window (current ± renderAhead): pages hold full-size pixels in their canvas.
           2. Buffer: every page is pre-drawn in the background (nearest first) and kept as a
              small JPEG blob, so showing a page = decoding a blob (a few ms), not re-drawing the PDF.
           3. Previews (blurUp): a tiny ~120px image of every page. A page that is not sharp yet shows
              this preview blurred; before the preview exists it shows a shimmering skeleton.
           4. Everything else holds almost no memory.                                              */
        blankCanvas() {
            const c = document.createElement('canvas');
            c.width = 2;
            c.height = Math.max(2, Math.round(2 / this.s.ratio));
            return c;
        }
        setPageState(i, st) {   // 'skel' | 'blur' | 'sharp'
            if (!this.o.blurUp) return;
            const c = this.s.canvases[i], p = c && c.parentNode;
            if (!p || !p.classList) return;
            p.classList.toggle('fp-skel', st === 'skel');
            p.classList.toggle('fp-blur', st === 'blur');
        }
        showPreview(i) {   // put the tiny preview (or a blank) into page i and mark it not-sharp
            const s = this.s, c = s.canvases[i], pv = s.previews.get(i);
            if (!c) return;
            if (pv && this.o.blurUp) {
                c.width = pv.width; c.height = pv.height;
                c.getContext('2d').drawImage(pv, 0, 0);
                this.setPageState(i, 'blur');
            } else {
                c.width = 2; c.height = Math.max(2, Math.round(2 / s.ratio));
                this.setPageState(i, 'skel');
            }
        }
        releasePage(i) {
            const s = this.s;
            const t = s.renderTasks.get(i);
            if (t) { try { t.cancel(); } catch (e) { /* ignore */ } s.renderTasks.delete(i); }
            s.rendered.delete(i);
            this.showPreview(i);   // frees the big pixel buffer, keeps a tiny blurred preview
        }

        /* draw PDF page i into any canvas (white background so JPEG never turns transparent into black).
           targetW: draw small (previews) instead of full size. */
        async renderToCanvas(i, canvas, targetW) {
            const s = this.s;
            const page = await s.pdf.getPage(i + 1);
            const v1 = page.getViewport({ scale: 1 });
            let scale = targetW ? targetW / v1.width : Math.min(3, 1400 / v1.width);
            const px = v1.width * scale * v1.height * scale;
            if (px > CONFIG.maxPagePixels) scale *= Math.sqrt(CONFIG.maxPagePixels / px);
            const vp = page.getViewport({ scale });
            canvas.width = Math.max(1, Math.floor(vp.width));
            canvas.height = Math.max(1, Math.floor(vp.height));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            const task = page.render(this.renderArgs(canvas, ctx, vp));
            const key = targetW ? 'p' + i : i;
            s.renderTasks.set(key, task);
            try { await task.promise; } finally { s.renderTasks.delete(key); }
            page.cleanup();
        }
        renderArgs(canvas, ctx, viewport) {
            return this.modernPdfjs ? { canvas, viewport, background: '#ffffff' } : { canvasContext: ctx, viewport };
        }
        keepBlob(i, canvas) {
            const s = this.s;
            if (s.blobs.has(i) || s.blobBytes > CONFIG.cacheBytes) return Promise.resolve();
            return new Promise((resolve) => {
                try {
                    canvas.toBlob((b) => {
                        if (b && !this.dead && !s.blobs.has(i)) { s.blobs.set(i, b); s.blobBytes += b.size; }
                        resolve();
                    }, 'image/jpeg', 0.82);
                } catch (e) { resolve(); }
            });
        }
        async fillFromBlob(i, blob) {
            const bmp = await createImageBitmap(blob);
            if (this.dead) { bmp.close(); return; }
            const c = this.s.canvases[i];
            c.width = bmp.width;
            c.height = bmp.height;
            c.getContext('2d').drawImage(bmp, 0, 0);
            bmp.close();
        }

        /* tiny preview of page i (cheap: ~120px wide) */
        async makePreview(i) {
            const s = this.s;
            if (!this.o.blurUp || s.previews.has(i) || s.previewing.has(i) || s.previews.size > 600) return;
            s.previewing.add(i);
            try {
                const c = document.createElement('canvas');
                await this.renderToCanvas(i, c, 120);
                if (this.dead) return;
                s.previews.set(i, c);
                if (!s.rendered.has(i) && !s.rendering.has(i)) this.showPreview(i);
            } catch (e) { /* preview is optional */ } finally { s.previewing.delete(i); }
        }

        /* make sure canvas i has sharp pixels (from the buffer if possible) */
        renderOne(i) {
            const s = this.s;
            if (this.dead || s.rendered.has(i)) return Promise.resolve();
            if (s.rendering.has(i)) return s.rendering.get(i);
            const p = this.drawPage(i).then(() => { s.rendering.delete(i); }, () => { s.rendering.delete(i); });
            s.rendering.set(i, p);
            return p;
        }
        async drawPage(i) {
            const s = this.s;
            try {
                const blob = s.blobs.get(i);
                if (blob) {
                    try { await this.fillFromBlob(i, blob); if (!this.dead) { s.rendered.add(i); this.setPageState(i, 'sharp'); } return; }
                    catch (e) { s.blobs.delete(i); s.blobBytes -= blob.size; }
                }
                // draw off-screen, then swap in one step: the blurred preview stays visible until the sharp page is ready
                const off = document.createElement('canvas');
                await this.renderToCanvas(i, off);
                if (this.dead) { off.width = off.height = 0; return; }
                const c = s.canvases[i];
                c.width = off.width;
                c.height = off.height;
                c.getContext('2d').drawImage(off, 0, 0);
                s.rendered.add(i);
                this.setPageState(i, 'sharp');
                this.keepBlob(i, off).then(() => { off.width = off.height = 0; });
            } catch (e) {
                if (!this.dead && !(e && e.name === 'RenderingCancelledException')) console.warn('FlipPDF: page render failed', i + 1, e);
            }
        }

        async renderAround(center) {
            const s = this.s;
            if (!s.pdf) return;
            const gen = ++s.renderGen;
            const R = CONFIG.renderAhead;
            const want = [];
            for (let d = 0; d <= R; d++) [center + d, center - d].forEach((i) => { if (i >= 0 && i < s.total && want.indexOf(i) === -1) want.push(i); });
            Array.from(s.rendered).forEach((i) => { if (Math.abs(i - center) > R + 1) this.releasePage(i); });
            s.fg++;
            try {
                if (this.o.blurUp) {   // previews first: cheap, so upcoming pages never show as blank
                    for (const i of want) {
                        if (this.dead || gen !== s.renderGen) return;
                        if (!s.rendered.has(i) && !s.previews.has(i)) await this.makePreview(i);
                    }
                }
                for (const i of want) {
                    if (this.dead || gen !== s.renderGen) return;
                    await this.renderOne(i);
                }
            } finally { s.fg--; }
            this.prefetch();
        }

        /* background pass: previews for every page, then every page once as a small JPEG (nearest to the reader first) */
        async prefetch() {
            const s = this.s;
            if (s.prefetching || this.dead) return;
            s.prefetching = true;
            const nap = (ms) => new Promise((r) => setTimeout(r, ms));
            try {
                while (!this.dead) {
                    if (s.fg > 0 || s.rendering.size) { await nap(120); continue; }   // reader comes first
                    const c = s.current;
                    const nearest = (ok) => {
                        for (let d = 0; d < s.total; d++) for (const i of [c + d, c - d]) if (i >= 0 && i < s.total && ok(i)) return i;
                        return -1;
                    };
                    if (this.o.blurUp && s.previews.size <= 600) {
                        const t = nearest((i) => !s.previews.has(i) && !s.previewing.has(i) && !s.rendered.has(i));
                        if (t >= 0) { await this.makePreview(t); await nap(10); continue; }
                    }
                    if (s.blobBytes > CONFIG.cacheBytes) break;
                    const target = nearest((i) => !s.blobs.has(i) && !s.blobFail.has(i));
                    if (target < 0) break;
                    if (s.rendered.has(target)) { await this.keepBlob(target, s.canvases[target]); if (!s.blobs.has(target)) s.blobFail.add(target); continue; }
                    const off = document.createElement('canvas');
                    try {
                        await this.renderToCanvas(target, off);
                        await this.keepBlob(target, off);
                        if (!s.blobs.has(target)) s.blobFail.add(target);
                    } catch (e) { s.blobFail.add(target); }
                    off.width = off.height = 0;
                    await nap(30);   // let the page breathe between pages
                }
            } finally { s.prefetching = false; }
        }

        fail(msg) {
            const el = this.el;
            el.loading.querySelector('.fp-spinner').style.display = 'none';
            el.loadBar.parentNode.style.display = 'none';
            el.loadText.textContent = msg;
            if (!el.failClose) {
                el.failClose = h('button', 'fp-btn fp-round fp-close', ic('close'));
                this.on(el.failClose, 'click', () => this.close());
                el.loading.appendChild(el.failClose);
            }
        }

        /* ---------- Auto-hide controls ---------- */
        setupAutoHide() {
            const o = this.o, el = this.el;
            if (!o.autoHide) return;
            ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((t) => this.on(el.root, t, () => this.wake(), { passive: true }));
            ['toolbar', 'prev', 'next', 'close'].forEach((k) => {
                if (!el[k]) return;
                this.on(el[k], 'pointerenter', () => { this.hover = true; this.wake(); });
                this.on(el[k], 'pointerleave', () => { this.hover = false; this.wake(); });
            });
            this.wake();
        }
        wake() {
            if (!this.o.autoHide || this.dead) return;
            const root = this.el.root, now = Date.now();
            const idle = root.classList.contains('fp-idle');
            if (idle) root.classList.remove('fp-idle');
            else if (now - (this.lastWake || 0) < 250) return;   // throttle pointermove
            this.lastWake = now;
            clearTimeout(this.idleT);
            this.idleT = setTimeout(() => this.idleCheck(), this.o.autoHideDelay);
        }
        idleCheck() {
            if (this.dead) return;
            const el = this.el, s = this.s, a = document.activeElement;
            const typing = a && el.root.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName);
            if (this.hover || s.drawer || (el.more && !el.more.hidden) || typing || el.viewer.hidden) {   // something is in use: try again later
                this.idleT = setTimeout(() => this.idleCheck(), 1000);
                return;
            }
            el.root.classList.add('fp-idle');
        }

        /* ---------- bottom-sheet swipe-down (phones) ---------- */
        bindSheetSwipe(sheet, handle) {
            let y0 = null, dy = 0;
            const mobile = () => window.matchMedia('(max-width: 760px)').matches;
            this.on(handle, 'pointerdown', (e) => {
                if (!mobile() || e.target.closest('button')) return;
                y0 = e.clientY; dy = 0;
                handle.setPointerCapture(e.pointerId);
                sheet.style.transition = 'none';
            });
            this.on(handle, 'pointermove', (e) => {
                if (y0 == null) return;
                dy = Math.max(0, e.clientY - y0);
                sheet.style.transform = `translateY(${dy}px)`;
            });
            const end = () => {
                if (y0 == null) return;
                y0 = null;
                sheet.style.transition = '';
                sheet.style.transform = '';
                if (dy > 90) this.closeDrawer();
            };
            this.on(handle, 'pointerup', end);
            this.on(handle, 'pointercancel', end);
        }

        /* ---------- Translate panel ---------- */
        buildTranslatePane() {
            const el = this.el;
            const p = h('div', 'fp-pane');
            const langSel = (withAuto, value) => {
                const sel = h('select', 'fp-select');
                if (withAuto) { const o = h('option', '', 'Detect language'); o.value = 'auto'; sel.appendChild(o); }
                LANGS.forEach(([c, n]) => { const o = h('option', '', n); o.value = c; sel.appendChild(o); });
                sel.value = value;
                return sel;
            };
            let target = this.o.translateLang;
            try { const t = localStorage.getItem('flippdf:lang'); if (t && LANGS.some((l) => l[0] === t)) target = t; } catch (e) { /* ignore */ }
            const row = h('div', 'fp-tx-row');
            el.txSrcLang = langSel(true, 'auto');
            el.txTgtLang = langSel(false, target);
            row.append(el.txSrcLang, h('span', 'fp-tx-arrow', '→'), el.txTgtLang);
            this.on(el.txTgtLang, 'change', () => { try { localStorage.setItem('flippdf:lang', el.txTgtLang.value); } catch (e) { /* ignore */ } });

            el.txIn = h('textarea', 'fp-tx-in');
            el.txIn.rows = 6;
            el.txIn.maxLength = 20000;
            el.txIn.spellcheck = false;
            el.txIn.setAttribute('aria-label', 'Text to translate');
            this.on(el.txIn, 'input', () => { this.s.txEdited = true; });

            const bar = h('div', 'fp-tx-bar');
            const usePage = h('button', 'fp-chip fp-chip-ghost', 'Use this page');
            usePage.type = 'button';
            el.txGo = h('button', 'fp-chip', 'Translate');
            el.txGo.type = 'button';
            this.on(usePage, 'click', () => { this.s.txEdited = false; this.fillTranslateSource(); });
            this.on(el.txGo, 'click', () => this.doTranslate());
            bar.append(usePage, el.txGo);

            el.txHint = h('p', 'fp-muted', 'Select part of the text above to translate only that, or translate all of it.');
            el.txOut = h('div', 'fp-tx-out');
            el.txOut.setAttribute('aria-live', 'polite');
            el.txCopy = h('button', 'fp-chip fp-chip-ghost', 'Copy translation');
            el.txCopy.type = 'button';
            el.txCopy.hidden = true;
            this.on(el.txCopy, 'click', async () => {
                try { await navigator.clipboard.writeText(el.txOut.textContent); this.toast('Translation copied'); } catch (e) { this.toast('Copy failed'); }
            });
            el.txNote = h('p', 'fp-muted');
            p.append(row, el.txIn, bar, el.txHint, el.txOut, el.txCopy, el.txNote);
            return p;
        }
        async fillTranslateSource() {
            const el = this.el, s = this.s;
            if (!el.txIn) return;
            const tk = (this.txFill = (this.txFill || 0) + 1);
            el.txIn.placeholder = 'Reading page text…';
            const parts = [];
            for (const i of this.visibleList()) {
                try { parts.push(await this.pageText(i + 1)); } catch (e) { parts.push(''); }
            }
            if (this.dead || tk !== this.txFill || s.txEdited) return;
            const text = parts.filter(Boolean).join('\n\n');
            el.txIn.value = text;
            el.txIn.placeholder = text ? '' : 'No selectable text on this page (it may be a scanned image). You can paste text here.';
            el.txOut.textContent = '';
            el.txNote.textContent = '';
            el.txCopy.hidden = true;
        }
        async doTranslate() {
            const el = this.el, ta = el.txIn;
            const sel = ta.selectionEnd > ta.selectionStart ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : '';
            const text = (sel || ta.value).trim();
            if (!text) { el.txNote.textContent = 'Nothing to translate.'; return; }
            const tk = (this.txToken = (this.txToken || 0) + 1);
            el.txGo.disabled = true;
            el.txCopy.hidden = true;
            el.txOut.textContent = 'Translating…';
            el.txNote.textContent = sel ? 'Translating the selected text.' : '';
            try {
                const r = await translateText(text, el.txSrcLang.value, el.txTgtLang.value);
                if (this.dead || tk !== this.txToken) return;
                el.txOut.textContent = r.text;
                el.txCopy.hidden = !r.text;
                el.txNote.textContent = 'Translated by ' + r.via + '.' + (r.cut ? ' Long text was shortened; select a smaller part to translate the rest.' : '');
            } catch (e) {
                if (this.dead || tk !== this.txToken) return;
                el.txOut.textContent = '';
                el.txNote.textContent = 'Translation failed: ' + String((e && e.message) || 'unknown error').slice(0, 160);
            } finally { if (!this.dead) el.txGo.disabled = false; }
        }

        /* ---------- Book ---------- */
        layout() {
            const s = this.s;
            const w = this.el.bookArea.clientWidth || window.innerWidth;
            const hgt = this.el.bookArea.clientHeight || window.innerHeight;
            const single = s.viewMode === 'single' || (s.viewMode === 'auto' && w < 760);
            const availH = hgt - 90;
            const availW = w - (w < 760 ? 24 : 150);
            let pw = Math.min(availH * s.ratio, single ? availW : availW / 2);
            pw = Math.max(120, Math.floor(pw));
            return { single, pw, ph: Math.floor(pw / s.ratio) };
        }

        buildBook() {
            const s = this.s, el = this.el;
            const { single, pw, ph } = this.layout();
            s.pw = pw;
            s.centerReady = false;

            if (s.flip) { try { s.flip.destroy(); } catch (e) { /* ignore */ } s.flip = null; }
            el.stage.innerHTML = '';

            const host = h('div', 'fp-flipbook');
            if (!single) host.classList.add('fp-landscape');
            host.style.width = (single ? pw : pw * 2) + 'px';
            host.style.height = ph + 'px';

            // decoration layers: paper block behind, spine shadow + bookmark folds in front
            this.decoBack = h('div', 'fp-deco fp-deco-back', '<i class="fp-base"></i>');
            if (!this.stageBound) { this.stageBound = true;
            this.on(el.stage, 'pointerdown', () => { if (this.s.zoom <= 1) this.beginFlip(); }, { capture: true });
            this.on(el.stage, 'pointerup', () => {
                clearTimeout(this.pt);
                this.pt = setTimeout(() => {   // a plain click that did not turn a page: bring the shadow back
                    if (this.dead || this.s.animating) return;
                    this.s.flipping = false; this.updateCenter(true); this.updateFolds();
                }, 500);
            }, { capture: true });
            }
            this.decoFront = h('div', 'fp-deco fp-deco-front',
                '<i class="fp-spine"></i><i class="fp-edge-l"></i><i class="fp-edge-r"></i><i class="fp-fold fp-fold-l"></i><i class="fp-fold fp-fold-r"></i>');
            el.stage.append(this.decoBack, host, this.decoFront);
            this.host = host;

            const pages = s.canvases.map((canvas, i) => {
                const d = h('div', 'fp-page');
                d.className += i % 2 === 1 ? ' fp-pl' : ' fp-pr';   // left / right page of a spread
                if (i === 0 || i === s.total - 1) d.setAttribute('data-density', 'hard');
                d.appendChild(canvas);
                return d;
            });
            pages.forEach((p) => host.appendChild(p));
            s.canvases.forEach((c, i) => { if (s.rendered.has(i)) this.setPageState(i, 'sharp'); else this.showPreview(i); });

            const flip = new global.St.PageFlip(host, {
                width: pw, height: ph, size: 'fixed',
                usePortrait: single,   // double mode is always landscape; only single mode is portrait
                autoSize: false,
                showCover: true,
                autoCenter: false,     // cover / back cover are centred by updateCenter()
                drawShadow: true, maxShadowOpacity: 0.5,
                flippingTime: s.speed,
                startPage: s.current,
                mobileScrollSupport: false,
            });
            flip.loadFromHTML(pages);
            flip.on('flip', (e) => { s.current = this.normalize(e.data); s.flipping = false; s.animating = false; this.onPageChanged(true); });
            flip.on('changeState', (e) => {
                if (e.data === 'flipping' || e.data === 'user_fold') {
                    s.flipping = true; s.animating = true;
                    this.updateCenter(true, true);
                    this.updateFolds();
                } else if (e.data === 'read') {
                    setTimeout(() => { if (this.dead) return; s.flipping = false; s.animating = false; this.updateCenter(true); this.updateFolds(); }, 40);
                }
            });
            s.flip = flip;

            this.applyZoom();
            this.onPageChanged(false);
        }

        /* hide the spine shadow instantly, before any page-turn animation starts */
        beginFlip() {
            const s = this.s;
            s.flipping = true;
            if (this.decoFront) {
                const sp = this.decoFront.children[0];
                sp.style.transition = 'none';
                sp.style.opacity = 0;
                this.decoFront.querySelectorAll('.fp-fold').forEach((f) => f.classList.remove('on'));
            }
        }
        next() { if (this.s.flip) { this.beginFlip(); this.s.flip.flipNext(); } }
        prev() { if (this.s.flip) { this.beginFlip(); this.s.flip.flipPrev(); } }

        isPortrait() { return this.s.flip && this.s.flip.getOrientation() === 'portrait'; }

        normalize(idx) {
            if (!this.isPortrait() && idx > 0 && idx % 2 === 0) return idx - 1;
            return idx;
        }

        /* which page index is on the left / right of the visible view */
        visible() {
            const s = this.s, i = s.current;
            if (this.isPortrait()) return { left: null, right: i };
            if (i === 0) return { left: null, right: 0 };
            if (i + 1 > s.total - 1) return { left: i, right: null };
            return { left: i, right: i + 1 };
        }
        visibleList() { const v = this.visible(); return [v.left, v.right].filter((x) => x != null); }

        goTo(index, animate) {
            const s = this.s;
            if (!s.flip) return;
            index = clamp(index, 0, s.total - 1);
            const need = [index, Math.min(index + 1, s.total - 1), Math.max(index - 1, 0)].filter((i, k, a) => a.indexOf(i) === k && !s.rendered.has(i));
            if (need.length) {   // pages not drawn yet: show a small spinner, draw them, then turn
                const tk = (this.goToken = (this.goToken || 0) + 1);
                this.busy(true);
                Promise.all(need.map((i) => this.renderOne(i))).then(() => {
                    if (this.dead || tk !== this.goToken) return;
                    this.busy(false);
                    this.goNow(index, animate);
                });
                return;
            }
            this.goToken = (this.goToken || 0) + 1;
            this.goNow(index, animate);
        }

        busy(on) {
            const el = this.el;
            if (on && !el.busy) { el.busy = h('div', 'fp-busy', '<div class="fp-spinner"></div>'); el.viewer.appendChild(el.busy); }
            if (el.busy) el.busy.hidden = !on;
        }

        goNow(index, animate) {
            const s = this.s;
            if (!s.flip) return;
            if (animate) { this.beginFlip(); s.flip.flip(index); } else s.flip.turnToPage(index);
            s.current = this.normalize(index);
            this.onPageChanged(false);
        }

        /* Cover & back cover = single page in the middle; paper block + spine decoration */
        updateCenter(animate, opening) {
            const s = this.s;
            if (!this.host || !s.flip) return;
            const landscape = !this.isPortrait();
            const vis = this.visibleList();
            const pw = s.pw;
            let dx = 0, mode = landscape ? 'spread' : 'single';
            if (!opening && landscape && vis.length === 1) {
                mode = s.current === 0 ? 'front' : 'back';
                dx = mode === 'front' ? -pw / 2 : pw / 2;
            }
            s.mode = mode;
            const tr = animate ? 'transform .45s ease' : 'none';
            [this.host, this.decoBack, this.decoFront].forEach((n) => {
                n.style.transition = tr;
                n.style.transform = `translateX(${dx}px)`;
            });
            let left = 0, width = landscape ? pw * 2 : pw;
            if (mode === 'front') { left = pw; width = pw; }
            if (mode === 'back') { left = 0; width = pw; }
            s.area = { left, width };
            const tz = animate ? 'left .45s ease, width .45s ease, opacity .3s' : 'none';
            this.decoBack.firstChild.style.cssText = `left:${left}px;width:${width}px;transition:${tz}`;
            const f = this.decoFront.children;   // spine, edge-l, edge-r (folds are placed in updateFolds)
            f[0].style.cssText = `left:${pw - 45}px;opacity:${mode === 'spread' && !s.flipping ? 1 : 0};transition:${s.flipping ? 'opacity .12s' : tz}`;
            f[1].style.cssText = `left:${left}px;opacity:${mode === 'front' && !s.flipping ? 1 : 0};transition:${tz}`;
            f[2].style.cssText = `left:${left + width - 26}px;opacity:${mode === 'back' && !s.flipping ? 1 : 0};transition:${tz}`;
        }

        /* Folded bookmark corners: left page → top-left, right page → top-right.
           Drawn on a static overlay (not on the turning page) so the back side is never shown. */
        updateFolds() {
            const s = this.s;
            if (!this.decoFront || !s.area) return;
            const fl = this.decoFront.querySelector('.fp-fold-l');
            const fr = this.decoFront.querySelector('.fp-fold-r');
            const marks = this.o.bookmark ? this.getMarks() : [];
            const has = (i) => i != null && marks.some((m) => m.pageIndex === i);
            const v = this.visible();
            const show = !s.flipping;
            const { left, width } = s.area;
            fl.style.left = left + 'px';
            fr.style.left = (left + width - 42) + 'px';
            fl.classList.toggle('on', show && has(v.left));
            fr.classList.toggle('on', show && has(v.right));
        }

        onPageChanged(fromFlip) {
            const s = this.s, el = this.el;
            this.updateCenter(fromFlip || s.centerReady);
            s.centerReady = true;
            const vis = this.visibleList();
            const label = vis.length === 2 ? `${vis[0] + 1}-${vis[1] + 1}` : `${vis[0] + 1}`;
            if (el.indicator) el.indicator.textContent = `${label} / ${s.total}`;
            if (el.prev) el.prev.disabled = vis[0] === 0;
            const atEnd = vis[vis.length - 1] >= s.total - 1;
            if (el.next) el.next.disabled = atEnd;

            if (fromFlip && s.sound && this.audio) {
                this.audio.currentTime = 0;
                this.audio.play().catch(() => { /* needs a user gesture first */ });
            }
            if (s.playTimer && atEnd) this.stopAutoplay();

            if (el.thumbGrid) {
                el.thumbGrid.querySelectorAll('.fp-thumb').forEach((t) => t.classList.toggle('current', vis.includes(+t.dataset.index)));
            }
            this.refreshMarks();
            this.updateFolds();
            if (s.drawer === 'translate') { s.txEdited = false; this.fillTranslateSource(); }
            this.renderAround(s.current);
        }

        /* ---------- Zoom & pan ---------- */
        applyZoom() {
            const s = this.s, el = this.el;
            if (s.zoom <= 1) { s.zoom = 1; s.panX = s.panY = 0; }
            const area = el.bookArea.getBoundingClientRect();
            const maxX = (area.width * (s.zoom - 1)) / 2, maxY = (area.height * (s.zoom - 1)) / 2;
            s.panX = clamp(s.panX, -maxX, maxX);
            s.panY = clamp(s.panY, -maxY, maxY);
            el.stage.style.transform = `translate(${s.panX}px, ${s.panY}px) scale(${s.zoom})`;
            if (el.pan) el.pan.classList.toggle('active', s.zoom > 1);
            if (el.zoomOut) el.zoomOut.disabled = s.zoom <= 1;
            if (el.zoomIn) el.zoomIn.disabled = s.zoom >= 4;
        }
        zoomBy(step) {
            if (!this.o.zoom) return;
            this.s.zoom = clamp(+(this.s.zoom + step).toFixed(2), 1, 4);
            this.applyZoom();
        }
        bindPan() {
            const s = this.s, el = this.el, layer = el.pan;
            let drag = null;
            this.on(layer, 'pointerdown', (e) => {
                drag = { x: e.clientX, y: e.clientY, px: s.panX, py: s.panY };
                layer.setPointerCapture(e.pointerId);
                layer.classList.add('grabbing');
                el.stage.classList.add('dragging');
            });
            this.on(layer, 'pointermove', (e) => {
                if (!drag) return;
                s.panX = drag.px + (e.clientX - drag.x);
                s.panY = drag.py + (e.clientY - drag.y);
                this.applyZoom();
            });
            const end = () => { drag = null; layer.classList.remove('grabbing'); el.stage.classList.remove('dragging'); };
            this.on(layer, 'pointerup', end);
            this.on(layer, 'pointercancel', end);
            this.on(layer, 'dblclick', () => { s.zoom = 1; this.applyZoom(); });
            this.on(el.stage, 'dblclick', () => { if (s.zoom === 1) { s.zoom = 2; this.applyZoom(); } });
            this.on(el.bookArea, 'wheel', (e) => {
                if (!e.ctrlKey && s.zoom <= 1) return;
                e.preventDefault();
                if (e.ctrlKey) this.zoomBy(e.deltaY < 0 ? 0.25 : -0.25);
                else { s.panX -= e.deltaX; s.panY -= e.deltaY; this.applyZoom(); }
            }, { passive: false });
        }

        /* ---------- Drawer (thumbnails / search / bookmarks) — created on demand ---------- */
        ensureDrawer() {
            if (this.el.drawer) return;
            const el = this.el, o = this.o;
            const d = h('aside', 'fp-drawer');
            d.hidden = true;
            const head = h('div', 'fp-drawer-head', '<span class="fp-grab"></span><h2></h2>');
            el.drawerTitle = head.querySelector('h2');
            const x = h('button', 'fp-btn fp-small', ic('close'));
            x.title = 'Close panel';
            this.on(x, 'click', () => this.closeDrawer());
            head.appendChild(x);
            d.appendChild(head);
            this.bindSheetSwipe(d, head);
            el.panes = {};

            if (o.thumbnails) {
                const p = h('div', 'fp-pane');
                el.thumbGrid = h('div', 'fp-thumb-grid');
                p.appendChild(el.thumbGrid);
                el.panes.thumbs = p;
            }
            if (o.search) {
                const p = h('div', 'fp-pane');
                const form = h('form', 'fp-field', ic('search'));
                el.searchInput = h('input');
                el.searchInput.type = 'search';
                el.searchInput.placeholder = 'Search in document…';
                el.searchInput.autocomplete = 'off';
                form.appendChild(el.searchInput);
                el.searchStatus = h('p', 'fp-muted');
                el.searchResults = h('ul', 'fp-list');
                this.on(form, 'submit', (e) => { e.preventDefault(); this.runSearch(el.searchInput.value); });
                p.append(form, el.searchStatus, el.searchResults);
                el.panes.search = p;
            }
            if (o.bookmark) {
                const p = h('div', 'fp-pane');
                el.markSides = h('div', 'fp-sides');
                const form = h('form', 'fp-field', ic('bookmark'));
                el.markInput = h('input');
                el.markInput.type = 'text';
                el.markInput.placeholder = 'Name this page…';
                el.markInput.maxLength = 60;
                el.markInput.autocomplete = 'off';
                el.markSave = h('button', 'fp-chip', 'Save');
                el.markSave.type = 'submit';
                el.markRemove = h('button', 'fp-chip fp-chip-ghost', 'Remove');
                el.markRemove.type = 'button';
                form.append(el.markInput, el.markSave, el.markRemove);
                this.on(form, 'submit', (e) => { e.preventDefault(); this.saveMark(el.markInput.value); el.markInput.value = ''; });
                this.on(el.markRemove, 'click', () => this.removeMark(this.markTarget()));
                el.markHint = h('p', 'fp-muted');
                el.markList = h('ul', 'fp-list');
                p.append(el.markSides, form, el.markHint, el.markList);
                el.panes.marks = p;
            }
            if (o.translate) el.panes.translate = this.buildTranslatePane();
            Object.values(el.panes).forEach((p) => { p.hidden = true; d.appendChild(p); });
            el.drawer = d;
            el.viewer.appendChild(d);
            if (o.bookmark) this.refreshMarks();
        }

        openDrawer(name) {
            const s = this.s, el = this.el;
            this.ensureDrawer();
            if (s.drawer === name) return this.closeDrawer();
            s.drawer = name;
            if (el.more) el.more.hidden = true;
            el.drawer.hidden = false;
            Object.keys(el.panes).forEach((k) => { el.panes[k].hidden = k !== name; });
            el.drawerTitle.textContent = { thumbs: 'Pages', search: 'Search', marks: 'Bookmarks', translate: 'Translate' }[name];
            if (el.thumbsBtn) el.thumbsBtn.classList.toggle('active', name === 'thumbs');
            if (el.searchBtn) el.searchBtn.classList.toggle('active', name === 'search');
            if (el.translateBtn) el.translateBtn.classList.toggle('active', name === 'translate');
            if (name === 'thumbs') {
                this.buildThumbs();
                const cur = el.thumbGrid.querySelector('.current');
                if (cur) cur.scrollIntoView({ block: 'center' });
            }
            if (name === 'search') setTimeout(() => el.searchInput.focus(), 50);
            if (name === 'marks') { this.refreshMarks(); setTimeout(() => el.markInput.focus(), 50); }
            if (name === 'translate') { s.txEdited = false; this.fillTranslateSource(); }
        }
        closeDrawer() {
            const el = this.el;
            this.s.drawer = null;
            if (el.drawer) el.drawer.hidden = true;
            if (el.thumbsBtn) el.thumbsBtn.classList.remove('active');
            if (el.searchBtn) el.searchBtn.classList.remove('active');
            if (el.translateBtn) el.translateBtn.classList.remove('active');
        }

        buildThumbs() {
            const s = this.s, el = this.el;
            if (s.thumbsBuilt) return;
            s.thumbsBuilt = true;
            const canvases = [];
            for (let i = 0; i < s.total; i++) {
                const b = h('button', 'fp-thumb');
                b.dataset.index = i;
                const c = document.createElement('canvas');
                c.width = 240;
                c.height = Math.round(240 / s.ratio);
                canvases.push(c);
                b.append(c, h('span', '', String(i + 1)));
                this.on(b, 'click', () => { this.goTo(i, false); if (window.innerWidth < 760) this.closeDrawer(); });
                el.thumbGrid.appendChild(b);
            }
            const vis = this.visibleList();
            el.thumbGrid.querySelectorAll('.fp-thumb').forEach((t) => t.classList.toggle('current', vis.includes(+t.dataset.index)));
            (async () => {   // one at a time, small canvases, stops when the book closes
                for (let i = 0; i < s.total; i++) {
                    if (this.dead) return;
                    try {
                        const page = await s.pdf.getPage(i + 1);
                        const vp = page.getViewport({ scale: 240 / page.getViewport({ scale: 1 }).width });
                        canvases[i].width = Math.floor(vp.width);
                        canvases[i].height = Math.floor(vp.height);
                        await page.render(this.renderArgs(canvases[i], canvases[i].getContext('2d'), vp)).promise;
                        page.cleanup();
                    } catch (e) { if (this.dead) return; }
                }
            })();
        }

        /* ---------- Search ---------- */
        async pageText(n) {
            const s = this.s;
            if (s.textCache[n] !== undefined) return s.textCache[n];
            const page = await s.pdf.getPage(n);
            const content = await page.getTextContent();
            page.cleanup();
            return (s.textCache[n] = content.items.map((it) => it.str).join(' ').replace(/\s+/g, ' '));
        }
        async runSearch(q) {
            const el = this.el, s = this.s;
            el.searchResults.innerHTML = '';
            q = q.trim();
            if (q.length < 2) { el.searchStatus.textContent = 'Type at least 2 characters.'; return; }
            const token = (this.searchToken = {});
            el.searchStatus.textContent = 'Searching…';
            const re = new RegExp(reEsc(q), 'i');
            let hits = 0;
            for (let n = 1; n <= s.total; n++) {
                const text = await this.pageText(n);
                if (this.dead || token !== this.searchToken) return;
                const m = re.exec(text);
                if (!m) continue;
                hits++;
                const from = Math.max(0, m.index - 40), to = Math.min(text.length, m.index + q.length + 60);
                const part = text.slice(from, to);
                let snip = '', last = 0, mm;
                const g = new RegExp(reEsc(q), 'ig');
                while ((mm = g.exec(part))) {
                    snip += esc(part.slice(last, mm.index)) + '<mark>' + esc(mm[0]) + '</mark>';
                    last = mm.index + mm[0].length;
                    if (!mm[0].length) g.lastIndex++;
                }
                snip += esc(part.slice(last));
                const li = h('li');
                const b = h('button', 'fp-result', `<b>Page ${n}</b>${from > 0 ? '…' : ''}${snip}${to < text.length ? '…' : ''}`);
                this.on(b, 'click', () => this.goTo(n - 1, false));
                li.appendChild(b);
                el.searchResults.appendChild(li);
            }
            el.searchStatus.textContent = hits ? `${hits} page${hits > 1 ? 's' : ''} found` : 'No results found.';
        }

        /* ---------- Bookmarks (stored per book, left/right page aware) ---------- */
        get storeKey() { return 'flippdf:bookmarks:' + this.src; }
        getMarks() {
            try {
                const a = JSON.parse(localStorage.getItem(this.storeKey));
                if (!Array.isArray(a)) return [];
                return a.filter((m) => m && Number.isInteger(m.pageIndex) && m.pageIndex >= 0 && m.pageIndex < this.s.total && typeof m.label === 'string')
                    .map((m) => ({ pageIndex: m.pageIndex, label: m.label.slice(0, 60) }));
            } catch (e) { return []; }
        }
        setMarks(list) {
            try { localStorage.setItem(this.storeKey, JSON.stringify(list)); } catch (e) { /* storage unavailable */ }
        }
        markTarget() {
            const v = this.visible();
            let side = this.s.bmSide;
            if (v[side] == null) side = v.right != null ? 'right' : 'left';
            this.s.bmSide = side;
            return v[side];
        }
        saveMark(label) {
            const idx = this.markTarget();
            if (idx == null) return;
            const marks = this.getMarks();
            const text = label.trim() || `Page ${idx + 1}`;
            const ex = marks.find((m) => m.pageIndex === idx);
            if (ex) ex.label = text; else marks.push({ pageIndex: idx, label: text });
            this.setMarks(marks);
            this.refreshMarks(); this.updateFolds();
            this.toast(`Bookmarked page ${idx + 1}`);
        }
        removeMark(idx) {
            this.setMarks(this.getMarks().filter((m) => m.pageIndex !== idx));
            this.refreshMarks(); this.updateFolds();
            this.toast('Bookmark removed');
        }
        refreshMarks() {
            const el = this.el;
            if (!this.o.bookmark) return;
            const marks = this.getMarks();
            const vis = this.visibleList();
            if (el.markBtn) {
                const any = vis.some((i) => marks.some((m) => m.pageIndex === i));
                el.markBtn.classList.toggle('active', any);
                el.markBtn.firstChild.style.fill = any ? 'currentColor' : 'none';
            }
            if (!el.markList) return;
            const v = this.visible();
            const idx = this.markTarget();

            // left / right page selector (only when two pages are visible)
            el.markSides.innerHTML = '';
            el.markSides.hidden = !(v.left != null && v.right != null);
            if (!el.markSides.hidden) {
                [['left', v.left], ['right', v.right]].forEach(([side, i]) => {
                    const b = h('button', 'fp-side-chip' + (this.s.bmSide === side ? ' on' : ''), `${side === 'left' ? 'Left' : 'Right'} page <b>${i + 1}</b>`);
                    b.type = 'button';
                    this.on(b, 'click', () => { this.s.bmSide = side; this.refreshMarks(); });
                    el.markSides.appendChild(b);
                });
            }
            const here = marks.find((m) => m.pageIndex === idx);
            el.markSave.textContent = here ? 'Update' : 'Save';
            el.markRemove.hidden = !here;
            el.markHint.textContent = here ? `Page ${idx + 1} is bookmarked as “${here.label}”.` : `Bookmark page ${idx + 1}`;

            el.markList.innerHTML = '';
            [...marks].sort((a, b) => a.pageIndex - b.pageIndex).forEach((m) => {
                const li = h('li');
                const b = h('button', 'fp-result', `<b>Page ${m.pageIndex + 1}</b>${esc(m.label)}`);
                this.on(b, 'click', () => this.goTo(m.pageIndex, false));
                const del = h('button', 'fp-btn fp-small', ic('trash'));
                del.title = 'Remove bookmark';
                this.on(del, 'click', () => this.removeMark(m.pageIndex));
                li.append(b, del);
                el.markList.appendChild(li);
            });
            if (!marks.length) el.markList.appendChild(h('li', 'fp-muted', 'No bookmarks yet.'));
        }

        /* ---------- "More" menu — items created only when enabled ---------- */
        toggleMore() {
            const el = this.el, m = this.o.menu;
            if (!el.more) {
                const pop = h('div', 'fp-popover');
                pop.hidden = true;
                this.on(pop, 'click', (e) => e.stopPropagation());
                const item = (tag, html) => { const n = h(tag, 'fp-menu-item', html); pop.appendChild(n); return n; };
                const select = (label, opts, value, onChange) => {
                    const l = item('label', `<span>${label}</span>`);
                    const sel = h('select');
                    opts.forEach(([v, t]) => { const op = h('option', '', t); op.value = v; if (String(v) === String(value)) op.selected = true; sel.appendChild(op); });
                    this.on(sel, 'change', () => onChange(sel.value));
                    l.appendChild(sel);
                };
                if (m.sound && this.o.sound) {
                    const b = item('button', `${ic(this.s.sound ? 'volume' : 'mute')}<span>Sound</span><b>${this.s.sound ? 'On' : 'Off'}</b>`);
                    this.on(b, 'click', () => {
                        this.s.sound = !this.s.sound;
                        b.innerHTML = `${ic(this.s.sound ? 'volume' : 'mute')}<span>Sound</span><b>${this.s.sound ? 'On' : 'Off'}</b>`;
                    });
                }
                if (m.speed) select('Flip speed', [[300, 'Fast'], [600, 'Normal'], [1200, 'Cinematic']], this.s.speed, (v) => {
                    this.s.speed = +v; this.buildBook();
                    if (this.s.playTimer) { this.stopAutoplay(); this.startAutoplay(); }
                });
                if (m.view) select('View', [['auto', 'Auto'], ['double', 'Double page'], ['single', 'Single page']], this.s.viewMode, (v) => { this.s.viewMode = v; this.buildBook(); });
                if (m.theme) select('Theme', [['dark', 'Studio dark'], ['light', 'Gallery light'], ['wood', 'Mahogany']], this.o.theme, (v) => {
                    this.o.theme = v;
                    el.root.className = el.root.className.replace(/fp-theme-\w+/, 'fp-theme-' + v);
                });
                if (m.firstLast) {
                    const a = item('button', `${ic('first')}<span>First page</span>`);
                    const b = item('button', `${ic('last')}<span>Last page</span>`);
                    this.on(a, 'click', () => { this.goTo(0, true); pop.hidden = true; });
                    this.on(b, 'click', () => { this.goTo(this.s.total - 1, true); pop.hidden = true; });
                }
                if (m.download) {
                    const a = item('a', `${ic('download')}<span>Download PDF</span>`);
                    a.href = this.src; a.setAttribute('download', '');
                }
                el.more = pop;
                el.viewer.appendChild(pop);
            }
            el.more.hidden = !el.more.hidden;
        }

        /* ---------- Autoplay / share / fullscreen / toast ---------- */
        startAutoplay() {
            const s = this.s, el = this.el;
            if (s.playTimer) return;
            if (el.next && el.next.disabled) this.goTo(0, false);
            s.playTimer = setInterval(() => this.next(), Math.max(+this.o.autoplayDelay || 2500, s.speed + 1500));
            if (el.playBtn) { el.playBtn.innerHTML = ic('pause'); el.playBtn.classList.add('active'); }
        }
        stopAutoplay() {
            const s = this.s, el = this.el;
            clearInterval(s.playTimer);
            s.playTimer = null;
            if (el.playBtn) { el.playBtn.innerHTML = ic('play'); el.playBtn.classList.remove('active'); }
        }
        async share() {
            const page = (this.visibleList()[0] || 0) + 1;
            const url = location.href.split('#')[0] + '#flippdf=' + encodeURIComponent(this.src) + '&page=' + page;
            try { if (navigator.share) { await navigator.share({ title: document.title, url }); return; } } catch (e) { return; }
            try { await navigator.clipboard.writeText(url); this.toast('Link copied to clipboard'); }
            catch (e) { window.prompt('Copy this link:', url); }
        }
        toggleFullscreen() {
            if (!document.fullscreenElement) this.el.root.requestFullscreen && this.el.root.requestFullscreen().catch(() => {});
            else document.exitFullscreen && document.exitFullscreen();
        }
        toast(msg) {
            const t = this.el.toast;
            t.textContent = msg;
            t.classList.add('show');
            clearTimeout(this.tt);
            this.tt = setTimeout(() => t.classList.remove('show'), 2200);
        }

        onKey(e) {
            if (this.dead || this.el.viewer.hidden) return;
            const el = this.el, s = this.s;
            if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) { if (e.key === 'Escape') e.target.blur(); return; }
            if (!s.flip) return;
            switch (e.key) {
                case 'ArrowRight': this.next(); break;
                case 'ArrowLeft': this.prev(); break;
                case 'Home': this.goTo(0, true); break;
                case 'End': this.goTo(s.total - 1, true); break;
                case '+': case '=': this.zoomBy(0.5); break;
                case '-': this.zoomBy(-0.5); break;
                case 'f': case 'F': if (this.o.fullscreen) this.toggleFullscreen(); break;
                case 'Escape':
                    if (el.more && !el.more.hidden) el.more.hidden = true;
                    else if (s.drawer) this.closeDrawer();
                    else if (s.zoom > 1) { s.zoom = 1; this.applyZoom(); }
                    else if (this.o.close) this.close();
                    break;
            }
        }

        /* ---------- Close / full teardown ---------- */
        close() {
            const win = this.o.mode === 'inline';
            this.destroy();
            if (win && window.opener !== undefined) { try { window.close(); } catch (e) { /* ignore */ } }
        }

        destroy() {
            if (this.dead) return;
            this.dead = true;
            const s = this.s;
            this.stopAutoplay();
            clearTimeout(this.rt); clearTimeout(this.tt); clearTimeout(this.pt); clearTimeout(this.idleT);
            this.ac.abort();
            if (document.fullscreenElement === this.el.root) document.exitFullscreen && document.exitFullscreen();
            try { s.flip && s.flip.destroy(); } catch (e) { /* ignore */ }
            try { this.task && this.task.destroy(); } catch (e) { /* ignore */ }
            try { s.pdf && s.pdf.destroy(); } catch (e) { /* ignore */ }
            s.renderTasks.forEach((t) => { try { t.cancel(); } catch (e) { /* ignore */ } });
            s.renderTasks.clear(); s.rendered.clear(); s.rendering.clear(); s.blobs.clear(); s.blobBytes = 0; s.previews.clear(); s.previewing.clear();
            s.canvases.forEach((c) => { c.width = c.height = 0; });
            s.canvases.length = 0;
            s.textCache = {};
            if (this.audio) { this.audio.pause(); this.audio.src = ''; this.audio = null; }
            this.el.root.remove();
            if (this.o.mode !== 'inline') document.body.style.overflow = this.prevOverflow || '';
            if (Viewer.current === this) Viewer.current = null;
            if (typeof this.o.onClose === 'function') this.o.onClose();
        }
    }
    Viewer.current = null;

    /* =================================================================
       Public API
       ================================================================= */
    const FlipPDF = {
        config(c) {
            // ignore prototype-polluting keys; merge the translate settings instead of replacing them
            Object.keys(c || {}).forEach((k) => {
                if (BAD_KEYS.indexOf(k) !== -1) return;
                if (k === 'translate' && c[k] && typeof c[k] === 'object') {
                    Object.keys(c[k]).forEach((j) => { if (BAD_KEYS.indexOf(j) === -1) CONFIG.translate[j] = c[k][j]; });
                } else CONFIG[k] = c[k];
            });
            return FlipPDF;
        },
        defaults: DEFAULTS,

        /** Set options once for every book (nested `menu` is merged, not replaced). */
        setDefaults(o) {
            const { menu, ...rest } = o || {};
            Object.assign(DEFAULTS, rest);
            if (menu) Object.assign(DEFAULTS.menu, menu);
            return FlipPDF;
        },

        /** Open a PDF. Only one flipbook is ever open: any previous one is destroyed first. */
        open(src, options) {
            // Also accepts a single options object:  FlipPDF.open({ src: 'a.pdf', theme: 'wood', ... })
            if (src && typeof src === 'object') {
                options = src;
                src = options.src || options.url || options.pdf;
            }
            if (!src) { console.warn('FlipPDF.open(): no PDF given. Pass a url, or { src: "book.pdf" }.'); return null; }
            const safe = safeSrc(src);
            if (!safe) { console.warn('FlipPDF: blocked PDF address (must be http/https from this site or FlipPDF.config({ allowedOrigins })):', src); return null; }
            src = safe;
            ensureCss();
            const opts = Object.assign({}, options || {});
            FlipPDF.close();

            if (opts.mode === 'window') {
                const { mode, onOpen, onClose, src: _s, url: _u, pdf: _p, ...plain } = opts;   // functions cannot cross windows
                const url = CONFIG.viewerUrl + '?src=' + encodeURIComponent(absUrl(src)) + '&o=' + encodeURIComponent(JSON.stringify(plain));
                const w = window.open(url, CONFIG.windowName,
                    `width=${screen.availWidth},height=${screen.availHeight},left=0,top=0,resizable=yes,scrollbars=no`);
                if (w) { try { w.opener = null; w.focus(); } catch (e) { /* ignore */ } return null; }
                console.warn('FlipPDF: popup blocked, opening in a modal instead.');
                opts.mode = 'modal';
            }
            const v = new Viewer(src, opts);
            Viewer.current = v;
            return v;
        },

        close() { if (Viewer.current) Viewer.current.destroy(); },
        get current() { return Viewer.current; },
    };

    /* ---------------- Attribute API: data-flippdf ---------------- */
    function parseValue(v) {
        if (v === 'true') return true;
        if (v === 'false') return false;
        if (v !== '' && !isNaN(v)) return +v;
        return v;
    }
    function optionsFromElement(node) {
        let opts = {};
        const json = node.getAttribute('data-flippdf-options');
        if (json) { try { opts = JSON.parse(json); } catch (e) { console.warn('FlipPDF: invalid data-flippdf-options JSON'); } }
        // data-flippdf-mode="window", data-flippdf-theme="light", data-flippdf-search="false" ...
        Array.from(node.attributes).forEach((a) => {
            const m = /^data-flippdf-(.+)$/.exec(a.name);
            if (m && m[1] !== 'options' && !/^(src|url|pdf|on-open|on-close)$/.test(m[1])) {
                const key = m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
                if (BAD_KEYS.indexOf(key) === -1) opts[key] = parseValue(a.value);
            }
        });
        return opts;
    }

    document.addEventListener('click', (e) => {
        const node = e.target.closest && e.target.closest('[data-flippdf]');
        if (!node) return;
        const src = node.getAttribute('data-flippdf') || node.getAttribute('href');
        if (!src || src === '#') return;
        e.preventDefault();
        FlipPDF.open(src, optionsFromElement(node));
    });

    // open from a shared link: page.html#flippdf=<pdf>&page=5
    function openFromHash() {
        const m = /[#&]flippdf=([^&]+)(?:&page=(\d+))?/.exec(location.hash);
        if (m) FlipPDF.open(decodeURIComponent(m[1]), { page: m[2] ? +m[2] : 1 });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openFromHash);
    else openFromHash();

    global.FlipPDF = FlipPDF;
})(window);
