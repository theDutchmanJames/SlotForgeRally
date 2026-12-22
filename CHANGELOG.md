# Changelog

## 0.1.0 — in progress

SlotForge Rally, forked from SlotForge Timing 2.12.2, becomes a slot car rally app.

- **Its own identity.** The app is called SlotForge Rally, with its own icon (a tyre track through a warning diamond on the SlotForge red tile),
  wordmark and slogan ("Every stage counts"), and a start-up window whose five start lights run as a standing start while the database opens.
- **Its own data.** The database lives in its own folder (`%APPDATA%\slotforge-rally` on Windows), backups in `Documents\SlotForge Rally backups`,
  and the app id, file names, backups and exports carry the Rally name. SlotForge Rally and SlotForge Timing can run side by side and never touch
  each other's data: a Timing backup or export is refused with a clear message.
- **Standing on its own.** No Paddock, shared library, Circuit track import or timing-legacy link.
- **No update check yet.** It is switched off until SlotForge Rally has a place for its releases.
