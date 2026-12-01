# Real Android screenshots

Captured on Android from the existing **1.0.2/code7 internal QA release**, with a separately validated 90-day fictional dataset. The normal package and personal data were not modified. Names were made readable only in the isolated fixture; no generator or production UI was changed. Two fictional entries were recorded through the QA interface before capture.

- `today.png`: grouped daily habits and the three current states.
- `history.png`: real monthly calendar, today/selected/future dates and record counts.
- `statistics.png`: 30-day indicators, explicit denominators and state distribution.
- `management.png`: habit list, search/filter and contextual action controls.
- `settings.png`: appearance, export, backup and application information.

Source: ADB `screencap`, not mockups or generated imagery. Cropped to the application viewport to exclude personal status-bar notifications and Android navigation controls; no UI/data was repainted or composited. The app's DEMO indicator remains wherever present in the captured viewport. PNGs are re-encoded without source metadata. The handwritten font is the device's existing preference, not a new forced application typeface. These images show the light theme; earlier acceptance of other themes is documented separately.

Raw captures and the independent fixture/backup are retained privately outside Git. Future replacements must use the isolated package and fictional data, verify the foreground application first and undergo a visual privacy review. No screenshots of personal records are permitted.

## v1.0.4 unit selector

`unit-selector.png` is a real ADB capture from the isolated 1.0.4 internal QA release, in the light theme, with no personal records. Only the application viewport is retained; status/navigation bars and source metadata are excluded. The original five images remain unchanged. The selector opens as a sheet without a mode banner; its QA package provenance was checked before capture. Dark rendering was also sampled privately. No screen content was repainted.
