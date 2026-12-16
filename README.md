# MacroMate

A responsive daily food and macro tracker. Add food manually or look up a packaged product by barcode using the Open Food Facts API. Food logs and goals are stored in the browser on the current device.

## Run locally

Open `index.html` in a browser, or serve this folder over HTTP:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`. Camera access requires a secure context: use HTTPS in production (localhost is also treated as secure by browsers).

## Barcode scanning

Camera scanning uses a locally hosted, pinned html5-qrcode 2.3.8 release to read EAN/UPC barcodes across mobile browsers. Camera access requires HTTPS and permission from the browser. If the camera is unavailable, enter the barcode digits in the lookup field. Product and nutrition information comes from [Open Food Facts](https://world.openfoodfacts.org/), so some products may be missing or have incomplete nutrition data. Camera frames are decoded in the browser and are not uploaded. The scanner library is [html5-qrcode](https://github.com/mebjas/html5-qrcode) by mebjas, licensed under Apache 2.0; its license is included in `third_party/`.

## Deploy with GitHub Pages

The workflow in `.github/workflows/pages.yml` deploys the site on every push to `main`. In the repository's **Settings → Pages**, choose **GitHub Actions** as the build and deployment source if Pages is not already enabled. GitHub Pages availability for private repositories depends on the account plan.

## Data and privacy

Food entries and nutrition goals are kept in local browser storage and are not synced between devices. Barcode lookups send the barcode to Open Food Facts.
