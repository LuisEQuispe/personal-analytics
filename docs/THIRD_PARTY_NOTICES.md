# Third-party notices and license review

The license of original Personal Analytics contributions is pending owner approval. Third-party terms remain applicable regardless of that decision. This inventory is based on the committed lockfile and installed package notices, not a legal certification.

## Expo template attribution

The original template MIT notice is retained verbatim in [EXPO_TEMPLATE_LICENSE.txt](licenses/EXPO_TEMPLATE_LICENSE.txt). Its Expo copyright must not be presented as authorship of the complete application.

## Direct packages

| Package | Locked version | Declared license |
| --- | --- | --- |
| @expo/vector-icons | 15.1.1 | MIT |
| @types/react | 19.3.1 | MIT |
| eslint | 9.39.5 | MIT |
| eslint-config-expo | 58.0.4 | MIT |
| expo | 58.1.0 | MIT |
| expo-constants | 58.0.16 | MIT |
| expo-file-system | 58.0.15 | MIT |
| expo-font | 58.0.12 | MIT |
| expo-glass-effect | 58.0.6 | MIT |
| expo-linking | 58.0.17 | MIT |
| expo-navigation-bar | 58.0.4 | MIT |
| expo-router | 58.0.33 | MIT |
| expo-sharing | 58.0.24 | MIT |
| expo-splash-screen | 58.0.15 | MIT |
| expo-sqlite | 58.0.18 | MIT |
| expo-status-bar | 58.0.5 | MIT |
| expo-system-ui | 58.0.7 | MIT |
| react | 19.3.0 | MIT |
| react-dom | 19.3.0 | MIT |
| react-native | 0.88.1 | MIT |
| react-native-gesture-handler | 3.3.0 | MIT |
| react-native-reanimated | 4.7.1 | MIT |
| react-native-safe-area-context | 5.11.1 | MIT |
| react-native-screens | 4.30.1 | MIT |
| react-native-svg | 15.16.0 | MIT |
| react-native-web | 0.21.4 | MIT |
| react-native-worklets | 0.13.0 | MIT |
| typescript | 6.0.3 | Apache-2.0 |

## Transitive packages and resources

The lockfile also includes permissive MIT, ISC, BSD, Apache-2.0, 0BSD, BlueOak, CC0/Unlicense and Python-2.0 declarations. Platform optional packages are included; metadata counts are not the number of packages distributed in an APK. Preserve upstream notices when distributing source or binaries.

- Lightning CSS and its platform binaries declare MPL-2.0; file-level copyleft obligations require review if those files are modified/distributed. These are web/build tools, not a license for the application.
- caniuse-lite declares CC-BY-4.0; retain required attribution when distributing that dataset.
- node-forge declares BSD-3-Clause OR GPL-2.0; review the offered BSD alternative rather than incorrectly labeling the entire project GPL.
- The interface uses Feather through @expo/vector-icons/react-native-vector-icons. Preserve the packages’ MIT notices and the upstream [Feather MIT notice](https://github.com/feathericons/feather/blob/main/LICENSE). The icon bundle contains other families with their own notices; do not assume every font shares one license. Only the actually used/bundled family was identified here.
- React Native SVG retains its upstream MIT notice. SQLite licensing/provenance is described by [SQLite](https://www.sqlite.org/copyright.html); the expo-sqlite wrapper has its own package license.
- Editable brand marks in assets/brand and PNG generation scripts are repository-created assets, not copied from a reference product. No external stock imagery was added. Original branding rights remain subject to the owner’s project-license decision.
- Portfolio screenshots are real captures of this application with isolated synthetic records. No personal screenshots, copied product screens or fabricated feature images are included.

Before public binary distribution, review the exact bundled notices (JavaScript, fonts and native libraries), not just npm metadata. Existing locally signed APKs and signing keys are intentionally excluded from the public source candidate.
