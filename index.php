<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>FlipPDF demo</title>
    <link rel="stylesheet" href="flippdf.css" type="text/css">
    <style>
        body { font-family: system-ui, sans-serif; margin: 0; padding: 48px 24px; background: #f4f5f7; color: #1d1d1f; }
        main { max-width: 760px; margin: 0 auto; }
        h1 { margin: 0 0 6px; } p { color: #555; margin: 0 0 28px; }
        .grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
        .card { display: block; padding: 18px; border-radius: 14px; background: #fff; border: 1px solid #e3e4e8; color: inherit; text-decoration: none; cursor: pointer; font: inherit; text-align: left; }
        .card:hover { box-shadow: 0 8px 24px rgba(0,0,0,.1); transform: translateY(-2px); }
        .card b { display: block; margin-bottom: 4px; } .card small { color: #777; }
    </style>
</head>
<body>
<main>
    <h1>My books</h1>
    <p>Each item below just carries a <code>data-flippdf</code> attribute. Only one flipbook is open at a time.</p>

    <div class="grid">
        <!-- Modal popup (default) -->
        <a class="card" href="#" data-flippdf="book.pdf"><b>Book 1</b><small>Opens in a modal popup</small></a>

        <!-- New window -->
        <a class="card" href="#" data-flippdf="book.pdf" data-flippdf-mode="window" data-flippdf-options='{"theme":"light","search":false,"share":true,"menu":{"theme":false}}'><b>Book 2</b><small>Opens in a new window</small></a>

        <!-- Any element works; options as JSON (set a feature to false and it is not created) -->
        <button class="card" data-flippdf="book.pdf" data-flippdf-options='{"theme":"light","search":false,"share":false,"menu":{"theme":false}}'>
            <b>Book 3</b><small>Light theme, no search / share</small>
        </button>
    </div>
</main>

<!-- Libraries: keep these files next to each other -->
<script src="page-flip.browser.min.js"></script>
<script src="flippdf.js"></script>

<script>
    // Optional: call it from JavaScript too
    // FlipPDF.open('book.pdf', { mode: 'modal', bookmark: true, zoom: true });
    // FlipPDF.close();
   FlipPDF.setDefaults({
        mode: 'modal',        // 'modal' (popup on this page) | 'window' (new browser window)
        theme: 'light',
        view: 'double',
        speed: 1200,
        bookmark: true,
        search: true,
        autoplay: false,
        sound: false,
        menu: { download: false, theme: false },
        renderAhead: 8 
    });
</script>
</body>
</html>
