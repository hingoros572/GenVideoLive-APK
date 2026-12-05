Gen Video Live — Translation Update

Files:
- App.js: 51-language interface picker and on-device translation controls.
- package.json: includes expo-translate-text 0.4.0.

Build and use:
- This native module requires a custom Android build; it does not run inside Expo Go.
- Internet is needed to download a language model the first time. Wi-Fi is recommended, but the app does not force Wi-Fi; mobile data may be used.
- After the required model is downloaded, translation can work offline.
- The 51-language app picker is not the same as 51-language translation support. On-device translation is available only for the target languages included in App.js. Other picker languages remain selectable for the interface, but Translate will explain when on-device translation is not available.
- Messages, comments and descriptions are translated only after the viewer taps Translate. The original Firebase text is not overwritten; Show Original restores the original display.
