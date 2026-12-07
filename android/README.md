# NIIS Field for Android

The Android app is a Trusted Web Activity: a thin Android shell that opens https://www.niiplr.org/field/ full screen in Chrome. Questions, checks, encryption, offline work and sending all come from the website's field app (`public/field/`). A push to the website updates every tablet, and the Android app only needs a new release when this folder changes.

Made with Bubblewrap 1.28.1. Settings: `twa-manifest.json`. Package `org.niiplr.field`, minimum Android 7.0 (SDK 24), target Android 16 (SDK 36). The only Android permission is location, delegated to the web app, which asks for it only when the officer taps "Find the location". The camera is Chrome's own permission.

## Tools (outside the repository)

`C:\Users\emman\dev\android-tools` holds JDK 17 (Temurin 17.0.21.1+2), the Android SDK (build-tools 36.1.0, platform 36; only the Android SDK license accepted) and Bubblewrap. `~\.bubblewrap\config.json` points Bubblewrap at them. Gradle 8.11.1 downloads itself on the first build.

## The upload key

`C:\Users\emman\dev\niis-android-keys\niis-field-upload.jks`, alias `niis-field`. It is outside the repository, and `.gitignore` refuses key files here as well. `release.ps1` makes the key on its first run and asks the owner for the password; nobody else types it.

Google Play signs the published app with its own app signing key. The upload key only proves to Google that an upload comes from NIIP. If it is lost, the Play Console can reset it after a request, but that takes days. Keep a copy of the key folder and its password off this computer.

## Making a release

In PowerShell, from this folder:

```powershell
.\release.ps1
```

The first run makes the upload key. Every run builds and signs the app, reads the key's fingerprint from the signed APK, writes `public\.well-known\assetlinks.json`, and copies the results to `deliverables\NIIS-Field-Play-Store\`:

- `NIIS-Field-<version>.aab`: the file to upload to Google Play.
- `NIIS-Field-<version>.apk`: the file to install on a tablet by hand, for testing.

It also puts the APK on the website as `public/download/NIIS-Field.apk`, with `niis-field.json` (version, size, checksums). Officers download it from the install page, https://www.niiplr.org/app (`public/field/install.html`), after the next push.

Every later upload to Google Play needs a higher version:

```powershell
.\release.ps1 -Version 1.0.1
```

## The website's part: Digital Asset Links

Android shows the app full screen, without an address bar, only when https://www.niiplr.org/.well-known/assetlinks.json lists the SHA-256 fingerprint of the key that signed the installed app. There are two keys to list:

1. **The upload key.** `release.ps1` adds it. It covers APKs installed by hand.
2. **Google Play's app signing key.** It covers the app installed from Google Play. After the first upload, copy the SHA-256 from Play Console > Test and release > App integrity > App signing, then run:

```powershell
.\release.ps1 -PlayFingerprint "AB:CD:...:EF"
```

After either change, push the website so the new `assetlinks.json` goes live. If a fingerprint is missing, the app still works, but Chrome shows a small address bar at the top.

## Test builds without the key

To check that the project builds, without signing anything:

```powershell
$env:JAVA_HOME = 'C:\Users\emman\dev\android-tools\jdk-17.0.21.1+2'; $env:ANDROID_HOME = 'C:\Users\emman\dev\android-tools\sdk'; $env:Path = "$PWD;$env:Path"; node C:\Users\emman\dev\android-tools\bw\node_modules\@bubblewrap\cli\bin\bubblewrap.js build --skipSigning --skipPwaValidation
```

## Changing the app's settings

Edit `twa-manifest.json`, then run `bubblewrap update --skipVersionUpgrade` (with the same environment as above) to regenerate the Android project. Stop Gradle's helper first (`.\gradlew.bat --stop`), or the regeneration cannot replace the build files it holds open. `release.ps1` does both for a version change.

## Google Play

The store listing, the Data safety answers and the steps for the Play Console are in `deliverables\NIIS-Field-Play-Store\PLAY-STORE-GUIDE.md`.
