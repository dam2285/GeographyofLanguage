# The Geography of Language in NYC

Side-by-side interactive maps of two Brooklyn census tracts (Sunset Park and Remsen Village), a sign gallery and field notes.

## Files
- `index.html`, `style.css`, `app.js`: the website. The short story text is in `index.html` between the EDIT ME comments.
- `data/`: map data. `facts.json` holds the field-note text and is safe to edit.
- `images/`: put your sign photos here. Filenames must match the `img` names in `data/signs.geojson` (for example `003_marketa_los_fernandez.png`).

## Publish it on GitHub Pages (no command line needed)
1. Sign in at github.com (create a free account if needed).
2. Click the + at the top right, then "New repository". Name it, for example, `dam2285-language-map`. Choose **Public**. Do not tick any of the "add a file" boxes. Click "Create repository".
3. On the empty repository page click "uploading an existing file".
4. Unzip `language-map.zip` on your computer. Open the unzipped `site` folder and drag everything inside it (`index.html`, `style.css`, `app.js`, `data`, `images`, `README.md`) into the browser window. Do not drag the zip file or the `site` folder itself: `index.html` must end up at the top level of the repository.
5. GitHub allows 100 files per upload. If your photos push you over, upload the first batch, click "Commit changes", then use "Add file > Upload files" for the next batch (drag the images into the `images` folder by typing `images/` in the path).
6. Scroll down, leave "Commit directly to the main branch" selected, and click "Commit changes".
7. Open the repository's **Settings** tab, then **Pages** in the left sidebar.
8. Under "Build and deployment", set Source to "Deploy from a branch". Under Branch pick `main` and `/ (root)`, then click Save.
9. Wait one to two minutes and refresh the Pages settings. A box appears at the top saying "Your site is live at https://YOUR-USERNAME.github.io/dam2285-language-map/".
10. Open that link in a private or incognito window to confirm it works for someone who is not signed in. Paste the link into your Word document.

## Editing later
Open a file in the repository, click the pencil icon, make the change, and click "Commit changes". The site updates in about a minute. Press Ctrl+Shift+R (Cmd+Shift+R on Mac) to see the change.

## If something looks wrong
- Blank page or "Could not load map data": the `data` folder is missing or `index.html` is not at the top level.
- Photos missing: filenames are case sensitive and must match exactly.
- Test on your own computer: run `python3 -m http.server` in this folder and open http://localhost:8000.
