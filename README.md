# MacroMate

A responsive daily food and macro tracker. Add food manually or look up a packaged product by barcode using the Open Food Facts API. Food logs and goals are stored in the browser on the current device.

## Run locally

Open `index.html` in a browser, or serve this folder over HTTP:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`. Camera access requires a secure context: use HTTPS in production (localhost is also treated as secure by browsers).

## Barcode scanning

Camera scanning uses the browser's built-in `BarcodeDetector` API for EAN/UPC codes. Browser support varies; when it is unavailable, enter the barcode digits in the lookup field. Product and nutrition information comes from [Open Food Facts](https://world.openfoodfacts.org/), so some products may be missing or have incomplete nutrition data.

## Deploy with GitHub Pages

The workflow in `.github/workflows/pages.yml` deploys the site on every push to `main`. In the repository's **Settings → Pages**, choose **GitHub Actions** as the build and deployment source if Pages is not already enabled. GitHub Pages availability for private repositories depends on the account plan.

## Data and privacy

Food entries and nutrition goals are kept in local browser storage and are not synced between devices. Barcode lookups send the barcode to Open Food Facts.
