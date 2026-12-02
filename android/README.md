# HSS Planner for Android

The native Jetpack Compose app covers Kerala Plus One and Plus Two Computer Science. It packages the web planner’s study selector, resource catalog, and DHSE timetables. Pick a published exam or a custom date and choose your second language. English is included in the published timetables. Guest progress and reminder settings stay on the device.

The exam sprint opens within seven days of the Computer Science paper when its date is published. It follows available Computer Science blocks in the account timetable. A guest sprint follows the chosen date and available study minutes. When a verified video fits, the first study action opens the full lesson or its timed segment. Plus Two study sessions include the related Centum chapter PDF. The PDFs are available offline and open in an installed PDF viewer.

## Build

Use JDK 17, Android SDK 36, build tools 35.0.0 and the included Gradle wrapper. If the Android project sits in a separate worktree, set HSS_WEB_SOURCE to the root of the web planner checkout before building.

```powershell
cd android
.\gradlew.bat :app:assembleDebug :app:testDebugUnitTest
```

The debug APK is in `app/build/outputs/apk/debug/app-debug.apk`. Run `adb install -r app/build/outputs/apk/debug/app-debug.apk` with an emulator or Android device connected. The shared JavaScript selector requires Android 8.0 or later and a WebView provider that supports Jetpack JavaScriptEngine.

## Account plan

Register the Android app ID `org.hssplanner.study` and signing fingerprints in the existing `mission-plustwo` Firebase project. Enable Google sign-in and place the resulting `google-services.json` in `app/`. Use `gradlew.bat :app:signingReport` to see the fingerprints. The build remains usable in guest mode without this file.

After sign-in, use Settings to switch between the guest and account plans. Android reads the account timetable from `users/{uid}` and shares per-topic checkpoints through `users/{uid}/csStudyProgress/{entryId}`. It keeps pending changes locally and retries when the connection returns. Create and restore the account timetable in the web planner. Reminders remain device-specific.
