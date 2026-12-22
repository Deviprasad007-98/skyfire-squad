# Skyfire Squad — Play With Friends & Google Play Store Guide

## 1. Play Locally Right Now (PC or Same Wi-Fi)

Start the server from this folder:

```bash
npm start
```

- **On your PC:** Open `http://localhost:3000`
- **With friends on the same Wi-Fi:** Find your PC's local IP (`ipconfig` → IPv4 Address, e.g. `192.168.1.25`) and have friends open `http://192.168.1.25:3000` on their phone or PC browser.
- **Create a Room** → share the 4-character Room Code → click **Start Match**!
- You can also click **Play vs Bots (Offline)** anytime — it runs 100% locally with AI bots.

---

## 2. Host Multiplayer Online (Free)

To play with friends over the internet (and for your Google Play Store Android app):

1. Push this project to a GitHub repository.
2. Go to [Render](https://render.com) (or Railway / Fly.io), click **New → Blueprint**, and select your repo. It will automatically detect `render.yaml`.
3. Once deployed, copy your HTTPS URL (for example `https://skyfire-squad-server.onrender.com`).
4. In the game's **Main Menu → ⚙ (Server Settings)**, enter your WebSocket URL:
   ```text
   wss://skyfire-squad-server.onrender.com
   ```
   *(Or hardcode it as the default in `public/client.js` before building your Play Store app.)*

---

## 3. Build & Upload to Google Play Store (Android `.aab`)

This project is pre-configured with **Capacitor** (`capacitor.config.json`, `appId: "com.skyfiresquad.game"`, landscape fullscreen, icons, and offline bot support bundled inside `public/`).

### Prerequisites
- Install [Android Studio](https://developer.android.com/studio) (includes JDK 21 and the Android SDK).
- Create a **Google Play Developer account** ($25 one-time fee) at [play.google.com/console](https://play.google.com/console).

### Steps
1. Generate the native Android project and sync your game assets:
   ```bash
   npm run android:add
   npm run android:sync
   ```
2. Open the Android project in Android Studio:
   ```bash
   npm run android:open
   ```
3. In `android/app/src/main/AndroidManifest.xml`, lock orientation to landscape by adding `android:screenOrientation="sensorLandscape"` on the `<activity>` tag.
4. Generate launcher icons from `public/icons/icon.svg` inside Android Studio (**Right-click `res` → New → Image Asset**).
5. Build a **Signed Android App Bundle (`.aab`)**:
   - **Build → Generate Signed Bundle / APK → Android App Bundle**
   - Create a new upload keystore (back it up safely!)
   - Select **release** build variant → Finish.
6. Upload the generated `.aab` in **Google Play Console → Your App → Testing / Production → Create new release**.
7. Complete the required store listing items:
   - App title, short & full description, screenshots (16:9 landscape), 512×512 icon, 1024×500 feature graphic.
   - Privacy Policy URL (simple static page stating what nickname/room data is sent in memory during matches).
   - Content Rating questionnaire (mild cartoon shooter violence).
   - Data Safety form.
8. Whenever you update the game in `public/`, run:
   ```bash
   npm run android:sync
   ```
   and increment `versionCode` / `versionName` in `android/app/build.gradle`.
