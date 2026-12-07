# startpage

A personal new-tab page for Brave (or any Chromium browser), built as a Manifest V3 extension in plain HTML, CSS and JavaScript. No build step, no frameworks, no remote code. Themed after the Obsidian [Minimal](https://github.com/kepano/obsidian-minimal) theme (default dark, with Minimal's named colours as highlights).

![startpage](assets/screenshot.png)

<sub>The screenshot was rendered outside the extension, so the live widgets (bookmarks, activity, weather, daily note) show their empty states.</sub>

## features

- **Clock**: rolling digits in Pendule Ornamental, a 60-tick seconds bar, greeting, date and a day-progress bar. Everything runs off one shared [anime.js v4](https://animejs.com) `createTimer` at 30 fps, which pauses in background tabs.
- **Search**: a large Google search box (`/` to focus).
- **Quick links**: your most-visited sites (`chrome.topSites`) with pinned favourites first, a pin toggle on hover, and a `+` to pin any URL. Keys `1`–`9` open them.
- **Daily note**: shows today's Obsidian daily note (`YYYYMMDD.md`), read directly from the vault through the File System Access API. It also shows the "Day Plan for Tomorrow" from your previous note. Front-matter appears as chips and plugin blocks as labels. Read-only.
- **Web activity**: time spent per site (today / 7 days), tracked by the service worker from active-tab focus and idle state. Stored locally and pruned after 35 days.
- **Bookmarks**: a collapsible bookmark tree with a filter across all bookmarks (`B` to focus), so you can hide the bookmark bar.
- **Weather**: [Open-Meteo](https://open-meteo.com) (no API key). Uses your location or a city you set; cached for 30 minutes.
- **Calendar**: month view (Monday first) with animated month changes. Days with a daily note are marked and open the note in Obsidian.
- **World clock**: editable cities with mini analog faces, elastic hands, rolling digits and night tinting.
- **Timer**: ring countdown with presets (5/15/25/50) or a typed time. Sends a browser notification when done, even with no tab open.

## install

1. Clone this repo.
2. Open `brave://extensions` (or `chrome://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. For the daily note in Brave, enable `brave://flags/#file-system-access-api`. Then click **connect vault** on the card and choose your vault root.

After changing `manifest.json` or `background.js`, click reload on the extension card. Page files are re-read on every new tab.

### configuration

- Vault name and daily-notes folder: `VAULT_NAME` and `FOLDER` in `widgets.js` (`Daily`).
- Greeting name: `onMinute()` in `script.js`.
- Colours: the `--base-*` / `--accent-*` knobs at the top of `style.css`.

## files

| File | Description |
|---|---|
| `manifest.json` | MV3 manifest: new-tab override, service worker, permissions |
| `index.html` | Fixed 16×12 grid of cards, dialogs |
| `style.css` | Minimal-derived palette, layout, all widget styles |
| `script.js` | Master clock (`createTimer`), rolling digits, keyboard shortcuts |
| `widgets.js` | Quick links, web activity, daily note, bookmarks |
| `extras.js` | Weather, calendar, world clock, timer |
| `background.js` | Activity tracking and timer alarm/notification |
| `assets/vendor/anime.umd.min.js` | anime.js v4.5.0 (MIT) |
| `assets/pendule-ornamental.otf` | Pendule Ornamental font (Bleullama) |
| `assets/favicon.svg`, `assets/icon128.png` | Accent-square logo |

## privacy

Everything stays in your browser: pins, activity, layout state and the vault folder handle. The only network requests go to Open-Meteo, for weather and city lookup.
