# Changelog

All notable changes to TOTEM are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/) and the project uses [semantic versioning](https://semver.org/).

## [1.3.0] – 2026-11-19

First public release.

### Added
- Browser extension (Chrome, Edge, Brave) that blocks websites during sessions in the web version.
- **Get app** tab in the web version, with links to every download.
- **Stop all** button in the sound mixer.
- Licence, source code and third-party credits in Settings.

### Fixed
- Ambient sounds could keep playing after leaving the app on Android or after a session ended.
- Distractions from the browser extension weren't counted live.

### Changed
- **Pack** (group sessions) is disabled until TOTEM has its own server.

## [1.2.0]

### Added
- Exact replica of the reference Pomodoro blue noise, matched to its measured spectrum.
- Redesigned wave sound.
- Desktop layout with a sidebar and two columns.
- Light theme.
- Exact minute input for each block.
- Splash screen with slogan.
- English by default, with the chosen language remembered.

## [1.1.0]

### Changed
- Android blocking now uses Usage Access and an overlay instead of the Accessibility Service, so Google Play Protect no longer blocks the install.

### Added
- English/Spanish interface.
- Pack: synchronised group sessions.

## [1.0.0]

### Added
- First version: stopwatch and chained timers, Strict Mode, totem levels, subjects and statistics.
- App blocking on Android and Windows.
- Ambient sound mixer.
