# Calories

A personal calorie tracker that runs as a web app on an iPhone. It replaces a paid tracker for four jobs: counting calories, scanning barcodes, tracking weight, and adding calories burnt from Apple Health.

Live at: https://bod30.github.io/calories/ (once GitHub Pages is on)

## How it works

- **Diary:** a daily target, four meals, and calories left. Tap an entry to change the amount or delete it.
- **Adding food:** scan a barcode, search, pick a recent food, or type it in. Barcode and search lookups use [Open Food Facts](https://world.openfoodfacts.org), a free open database. When a product is missing or has no calories, you type in the label once and the app remembers it.
- **Weight:** log weigh-ins in kg or stone and pounds, with a trend chart.
- **Calories burnt:** comes from an iOS Shortcut (see below) or can be typed in. If you turn on "Add calories burnt to my allowance", it is added to your target.
- **Your data** stays on the phone, in the browser's storage. Nothing is sent anywhere except barcode and search lookups to Open Food Facts. Use Settings › Download backup regularly.

## Install on iPhone

1. Open the live link in Safari.
2. Tap Share › Add to Home Screen.
3. Open it from the home screen and allow the camera when you first scan.

## Apple Health Shortcut

A web app can't read Apple Health, so a Shortcut reads it for you.

In the Shortcuts app, create a new shortcut with these actions:

1. **Find Health Samples** where *Type* is *Active Energy* and *Start Date* is *Today*.
2. **Calculate Statistics**: *Sum* of *Health Samples*.
3. **Round Number** to *Ones Place*.
4. Then pick one ending:
   - **A. Copy to Clipboard** (Rounded Number). In the app, tap *Burnt › edit › Paste number from Shortcut*. Use this one if the app is on your home screen.
   - **B. URL** `https://bod30.github.io/calories/?burnt=` followed by the *Rounded Number* variable, then **Open URLs**. This opens the app in Safari and fills in today's figure. It only reaches your diary if you use the app in Safari rather than from the home screen, because iOS keeps those two apps' storage separate.

Add the shortcut to a Home Screen widget, or to Back Tap, so it's one tap.

## Files

- `index.html`, `style.css`, `app.js`: the app
- `zxing.min.js`: barcode reader ([@zxing/library](https://github.com/zxing-js/library) 0.21.3, Apache-2.0), used when the browser has no built-in barcode reader (iPhone Safari)
- `sw.js`, `manifest.webmanifest`, `icon-*.png`: lets it work offline and install to the home screen
