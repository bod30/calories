# Tally

A personal calorie tracker that runs as a web app on an iPhone. It replaces a paid tracker for four jobs: counting calories, scanning barcodes, tracking weight, and adding calories burnt from Apple Health.

The app was first called Calories. The web address, browser storage keys and Google Drive file still use that name on purpose: changing them would disconnect existing diaries.

Live at: https://bod30.github.io/calories/ (once GitHub Pages is on)

## How it works

- **Diary:** a daily target, four meals, and calories left. Tap an entry to change the amount or delete it.
- **Adding food:** scan a barcode, search, pick a recent food, or type it in. Barcode and search lookups use [Open Food Facts](https://world.openfoodfacts.org), a free open database. When a product is missing or has no calories, you type in the label once and the app remembers it.
- **Saved meals:** tap "Save as a meal" under anything you've logged, then add it all at once from Add food › Meals. "Copy from yesterday" repeats the same meal from the day before.
- **Undo:** deleting a food, weigh-in or saved meal shows an Undo button for 8 seconds. Adding a saved or copied meal does too.
- **History:** a week or month of calories against each day's allowance, with a 7-day average. Averages leave out today and days with nothing logged. Changing your target doesn't re-mark past days. Tap a day to open it.
- **Workouts:** a weekly home-exercise log (strength days, walks, yoga or rest, active recovery) with sets to tick off, walking minutes and a weekly count of core sessions. It syncs with the rest of your data. It does not change your calorie allowance.
- **Weight:** log weigh-ins in kg or stone and pounds, with a trend chart. Add your height in Settings to see your BMI and the healthy weight range for it.
- **Steps:** a weekly steps goal (Monday to Sunday), set in Settings. The Diary shows this week's total and the daily pace needed to reach it. History shows each day or week, plus your average over the last four finished weeks. Steps come from an iOS Shortcut (see below) or can be typed in. They don't change your calorie allowance.
- **Measurements:** on the Weight tab, log your neck, chest, arm, waist, thigh and calf in cm or inches, with a trend chart for each. Fill in any you like.
- **Calories burnt:** comes from an iOS Shortcut (see below) or can be typed in. If you turn on "Add calories burnt to my allowance", it is added to your target.
- **Your data** is kept in the browser on each device. If you connect Google Drive, it also goes to a private file in your Drive that only this app can see, and your devices stay in step. Otherwise nothing leaves the device except barcode and search lookups to Open Food Facts.

## Install on iPhone

1. Open the live link in Safari.
2. Tap Share › Add to Home Screen.
3. Open it from the home screen and allow the camera when you first scan.

## Google Drive sync: one-time setup

Google needs a "client ID" so it knows which app is asking for your Drive. It's free. Google renames these screens now and then, so the labels may differ slightly.

1. Go to https://console.cloud.google.com and sign in with your Google account.
2. Create a project (top bar › project picker › New project), name it `Calories`, and select it.
3. Search for **Google Drive API** and click **Enable**.
4. Open **Google Auth Platform** (it may be called *OAuth consent screen*) and click **Get started**. Use app name `Calories`, your email as support email, and Audience **External**. Then finish.
5. Under **Audience**, add your own Gmail address as a **test user**. Leave the app in Testing mode; that's fine for personal use.
6. Under **Clients**, click **Create client**, choose **Web application**, and under **Authorised JavaScript origins** add `https://bod30.github.io`. Create it.
7. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`) and put it in `config.js`, or paste it into Settings › Google client ID on each device.

Then on each device: Settings › Connect Google Drive, and sign in with the same Google account. Google will warn that the app is unverified. That's expected for your own test app: choose Continue.

How it behaves:
- It syncs when you open the app and a few seconds after each change.
- A browser-only app gets a one-hour pass from Google. After that a "Tap to sync" bar appears on the diary; one tap re-connects. Your data is safe on the device in the meantime.
- If you edit on both devices, each item keeps its newest version, and deletions carry across.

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

### Steps Shortcut

This sends the last two weeks of daily totals each time, so days you forgot are filled in and half-finished days are corrected.

1. **Find Health Samples** where *Type* is *Steps* and *Start Date* is *in the last 14 days*. Set *Group By* to *Day*. If you wear an Apple Watch, also add the filter *Source* is your watch. Otherwise steps counted by both the watch and the phone may be added twice.
2. **Repeat with Each** item in *Health Samples*. Inside the repeat, add a **Text** action containing `[Start Date]:[Value]`. For each part, insert the *Repeat Item* variable, then tap it and choose *Start Date* or *Value*. Set the Start Date's format to *Custom*, `yyyy-MM-dd`, with no time.
3. After the repeat, **Combine Text**: *Repeat Results* with *Custom* separator `,`. The result looks like `2026-01-30:10250,2026-01-31:8123`.
4. Then pick one ending:
   - **A. Copy to Clipboard**. In the app, tap *Add steps* (or *Update*) › *Paste from Shortcut*.
   - **B. URL** `https://bod30.github.io/calories/?steps=` followed by the *Combined Text* variable, then open it in the browser you use the app in. The same storage warning as above applies to the home screen app.

The oldest day in the list is ignored, because it may only be part of a day. The first time, compare a few days with the Health app.

## Files

- `index.html`, `style.css`, `app.js`: the app
- `zxing.min.js`: barcode reader ([@zxing/library](https://github.com/zxing-js/library) 0.21.3, Apache-2.0), used when the browser has no built-in barcode reader (iPhone Safari)
- `sync.js`, `merge.js`, `config.js`: Google Drive sync
- `sw.js`, `manifest.webmanifest`, `icon-*.png`: lets it work offline and install to the home screen
