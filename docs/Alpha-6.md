# AeroStride Alpha 6 · Android setup

The trial and permanent builds are independent. Preserve existing apps with run data. This version does not migrate workouts between package IDs.

| Build | Package | Purpose |
| --- | --- | --- |
| AeroStride-Android-debug | app.aero.stride.alpha6 | Separate temporary trial. No Google key. CI debug signatures may change between builds. |
| AeroStride-Android-unsigned | app.aero.stride | Input for the owner's local signing tool. Cannot be installed as-is. |
| AeroStride-Android-signed | app.aero.stride | Permanent installation and future in-place updates with the same signing key. Requires GitHub signing setup. |

Alpha 4 may already occupy **app.aero.stride** with a different debug signature. In that case Android will reject the new permanent APK. Preserve that installation and any data until it can be migrated. Alpha 5 and the Alpha 6 debug trial have separate package IDs.

## 1. Establish the permanent signer

Run the included **setup-signing.py** on your own computer with Python 3.9 or newer and JDK 21 (`keytool` on PATH). In the repository it is in the scripts folder. Use the same private OS account every time. If you already created a permanent AeroStride signing key, restore it before running the helper. Do not generate a second signer.

```sh
python3 setup-signing.py
```

Windows can use `py -3 setup-signing.py`. Choose a long random password in your password manager. The helper creates a dedicated RSA 4096 PKCS12 key with a 36,500-day certificate, alias **aerostride**. It prints the public SHA-1 and SHA-256 fingerprints. Rerun it to read the fingerprints again. It checks the public certificate and leaves the existing files in place.

**Back up the signing folder** at `~/.aerostride/signing` in encrypted offline storage. Keep the password separately and verify you can recover both. Losing the keystore or its password can prevent future updates. Keep the private .p12 file and its password out of source control, Railway, chat and ordinary file sharing.

## 2. Set the keys

1. Enable **Maps SDK for Android** in your Google Cloud project, link billing and review cost alerts. In [Credentials](https://console.cloud.google.com/apis/credentials), restrict the key to **Android apps**. Add the package **app.aero.stride** and paste the printed **Google SHA-1**. Restrict API usage to **Maps SDK for Android**. No map ID is needed. Android map keys are embedded in the built application, so the restrictions matter.
2. Open [AeroStride → Settings → Secrets and variables → Actions → Secrets](https://github.com/VirgilOvid/AeroStride/settings/secrets/actions). Choose **New repository secret**, name it **MAPS_API_KEY** and paste the restricted Google key.
3. Give the Railway administrator **Railway.md**. They set **ORS_API_KEY** on the isolated Railway service and send back its HTTPS origin. Keep this provider key exclusively on the server.
4. Verify that the returned domain belongs to the team and the deployed code is trusted. In [GitHub Actions variables](https://github.com/VirgilOvid/AeroStride/settings/variables/actions), add **STRIDE_ROUTING_URL** with the full HTTPS origin, no trailing slash. The Android app sends an Aero device credential to this service for authenticated routing.

Each integration works independently. Missing values leave local route tools available. Changes to Android configuration require a fresh build.

## 3. Choose how to sign

**GitHub Actions** is convenient for a private development team with trusted workflow writers. Install [GitHub CLI](https://cli.github.com/), run `gh auth login` for GitHub.com with repository admin access, then run the following from the same folder as the helper.

```sh
python3 setup-signing.py --github
```

This uploads the encrypted keystore and password as **STRIDE_KEYSTORE_BASE64** and **STRIDE_STORE_PASSWORD** repository secrets and pins the certificate using the **STRIDE_SIGNER_SHA256** repository variable. It checks for existing values and stops on conflicts. A matching pin plus both secret names skips reconfiguration. The workflow verifies the actual signer's fingerprint before uploading the signed APK. Anyone who can change workflows may be able to use signing secrets. Use local signing if that access is too broad.

Open [AeroStride checks](https://github.com/VirgilOvid/AeroStride/actions), select the latest **alpha-6 push** run and **Re-run all jobs** after saving settings. Download **AeroStride-Android-signed**, extract and install **AeroStride.apk**. Confirm certificate.txt matches the SHA-256 from setup. A skipped signing job means no signed APK was produced.

**Local signing** keeps your key on your computer. Skip the GitHub signing step. Download **AeroStride-Android-unsigned** from a trusted build you reviewed. Extract it. Put the Android SDK Build Tools containing apksigner and aapt on PATH. Then run the following in the folder containing the APK and script.

```sh
python3 setup-signing.py --sign app-release-unsigned.apk
```

The helper checks the application ID and verifies the output against the local certificate. Install **AeroStride.apk**. For future Play App Signing releases, review the actual Play-distributed signing certificate and add that SHA-1 restriction separately.

## 4. Check a real phone

- With location denied, choose **Routes → Enter coordinates**, then pan, add pins, undo and save. Reopen and check the distance. Manual pins use straight lines. GPX import accepts a single track segment or route up to 5 MB and 20,000 points. The current attached route is replaced only when you save.
- With location allowed, use **Routes → Use my location**. Select **Show streets** if you want to share the viewed area with OpenStreetMap. With Google configured, open the native Google map, add pins, cancel once, then confirm. Check rotation, zoom, attribution, and a return from background.
- With routing configured, sign into a test Aero account. Allow online routing and request a loop from a single start pin. With two or more pins choose **Follow paths**. Test a failed request without losing pins. Confirm course elevation when available and use the live Map + Stats view. The live HUD uses the existing optional OpenStreetMap layer. Google Maps is in the route planner.
- Run offline with an already attached course. Verify recording, pause and recovery. Street images may be absent. Courses are previews without turn-by-turn navigation. Check route safety and access in person.
- Install a later signed build over the first and confirm the saved activity remains. This is the acceptance check for permanent signing.

[Android signing](https://developer.android.com/studio/publish/app-signing) · [Maps restrictions](https://developers.google.com/maps/api-security-best-practices) · [GitHub secret handling](https://cli.github.com/manual/gh_secret_set)
