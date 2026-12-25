# Hearth

Run many terminals and AI coding CLIs side by side, grouped by project, with a git view next to them.
Use it in the browser or as a desktop app.

![Hearth: terminals grouped by project, the new-console menu, the git view, the folders view and the file view](docs/hearth.gif)

Hearth is for people who keep several AI agents and shells busy in several repositories at once.
Every folder gets a section in the sidebar; every console in it keeps running when you close the
browser tab, and comes back after a restart.

## Features

- **Consoles per project.** PowerShell, cmd, Git Bash, WSL, bash, zsh or fish, and the AI CLIs
  [Claude Code](https://github.com/anthropics/claude-code), Antigravity (`agy`),
  [GitHub Copilot CLI](https://github.com/github/copilot-cli), [OpenAI Codex](https://github.com/openai/codex)
  and [OpenCode](https://github.com/sst/opencode). Only installed ones are offered.
- **Status at a glance.** Each tab shows whether it is working, waiting for you or done, with
  optional desktop notifications. Running time is counted per tool and, for the AI CLIs, per section; the
  analytics page also reads the local logs of the AI CLIs (turns, tokens, models).
  With *AI CLI status through hooks* Claude Code, Codex, GitHub Copilot and
  Antigravity report working, waiting and done themselves (Hearth asks when one is first opened,
  before it adds hooks to its configuration); otherwise Hearth judges by the terminal output.
  Codex runs the hooks only after you trust them once with `/hooks`.
  The desktop app marks its taskbar icon while a tab that finished or waits has not been looked at.
  With *Auto move session to new folder* (off by default) a tab follows a `cd` in PowerShell, cmd or Bash,
  and its AI CLI (needs the hooks), to the section of the folder or worktree. A section opened that way closes again with its last
  tab, and a section without tabs closes when its folder is deleted.
- **Questions on a page.** Tell Claude Code to *ask me in Hearth*: its questions, each with a
  recommended answer, show on a page of the tab instead of the terminal, and the answers go back to
  the session when you submit them. Unanswered questions stay with their tab over a restart; their answers are then typed into the resumed session. Only for Claude Code tabs opened by Hearth, which gets the tool
  through `--mcp-config`; its configuration is not changed.
- **Sessions survive.** Open tabs and their output are kept by the server; after a restart the AI
  CLIs resume their last session. Old sessions can be reopened from the history.
  With the hooks on, each tab of Claude Code, Codex, GitHub Copilot and Antigravity remembers its
  own conversation: *Restart* and a server restart continue exactly that one.
- **Faster start of AI CLIs** (Windows, optional). *AI CLI start: via cmd* skips PowerShell, which
  takes about half a second to start; the tab is a cmd after the CLI ends.
- **Sections and pages.** Colors, renaming, fixed / A–Z / last-finished order, collapse all; pages
  such as work and private, plus an All page that shows and searches everything. A page can also
  open in its own window, e.g. one per screen; closing that window gives the page back.
- **AI CLI updates.** The settings show the installed version of each AI CLI and update or install
  it in a new tab.
- **Git view.** Graph of all branches, staging, commit, push/pull, diffs inline or side by side.
  A file opens at its first change.
- **Folder view.** Browse folders; repositories show their changes (green: clean and pushed), compose projects their
  Podman or Docker containers, with links to their web addresses.
- **File view.** All files of a section with a preview; open files or folders in VS Code or the
  file manager.
- **One place for state.** Settings, sections and pages live in a small SQLite database that the
  browser and the desktop app share.
- English and German UI. Windows and Linux (macOS untested).

## Install

### Desktop app

| | Download |
| --- | --- |
| Windows installer | [Hearth-Setup.exe](https://github.com/rapdue/hearth/releases/latest/download/Hearth-Setup.exe) |
| Windows portable | [Hearth-portable.exe](https://github.com/rapdue/hearth/releases/latest/download/Hearth-portable.exe) |
| Linux AppImage | [Hearth.AppImage](https://github.com/rapdue/hearth/releases/latest/download/Hearth.AppImage) |
| Linux .deb | [all releases](https://github.com/rapdue/hearth/releases) |

The Windows installer installs per user (no admin rights). The installed app and the AppImage
**update themselves**: a new release downloads in the background and installs when you quit
Hearth, or right away from the tray menu. The portable exe does not update.

- The app's own server listens on a random port that only its window can use.
- **Browser access** is off until you switch it on in Settings (port 4455 by default); it then
  opens again at every start. The tray menu switches it too.
- Closing the window asks whether Hearth should keep running in the tray (with "remember").

The installers are not code-signed yet, so Windows SmartScreen asks once before running them.

### Browser, from source

Needs [Node.js](https://nodejs.org) 22.13 or newer (24 recommended) and git.

```sh
git clone https://github.com/rapdue/hearth.git
cd hearth
npm install
npm run web:build    # the user interface (SvelteKit), once and after changes to web/
npm start            # http://localhost:4455
```

On Windows, `.\start.ps1` does the same and opens the browser.

### Docker / Podman

```sh
HEARTH_ROOT=/path/to/your/code docker compose up -d     # http://localhost:4455
```

The container sees only `HEARTH_ROOT` (as `/work`). Behind a Traefik reverse proxy, add
[`compose.traefik.yaml`](compose.traefik.yaml).

## Security

Hearth runs commands on your machine and has **no login**. It listens on `127.0.0.1` only and
answers only the host names `localhost`, `127.0.0.1` and `[::1]` (plus `HEARTH_HOSTS`), which
blocks pages of other sites, including DNS rebinding. Do not publish it on a network or the
internet. Found a problem? See [SECURITY.md](SECURITY.md).

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `4455` | Port of the browser server |
| `HOST` | `127.0.0.1` | Address it listens on |
| `HEARTH_ID` | `hearth` | Id of the server: names its list of open tabs. Only one server per id runs. The desktop app uses `hearth` too, so it shares the tabs of `npm start`; start a second server with another id (`.\start.ps1 -Id dev`). |
| `HEARTH_DATA` | see below | Folder of the database |
| `HEARTH_HOSTS` | | Extra host names to answer, comma separated (`.lan` allows all subdomains) |
| `HEARTH_PORT` | random | Desktop app: fixed port of its own server |
| `HEARTH_STANDALONE` | | Desktop app: `1` never connects to a running `npm start` server |

The database `hearth.db` lives in `%APPDATA%\hearth` (Windows), `~/Library/Application Support/hearth`
(macOS) or `~/.config/hearth` (Linux).

## Development

```sh
npm test             # server tests (node:test)
npm run web:dev      # the UI with hot reload on http://localhost:5173, using a server on :4467
npm run web:check    # type check of the UI
npm run app          # desktop app from source (needs npm run web:build)
npm run dist         # Windows installer and portable exe in dist/
npm run dist:linux   # AppImage and .deb (run on Linux)
```

Releases are built by GitHub Actions: bump the version and push the tag.

```sh
npm version patch    # or minor / major: updates package.json and tags v<version>
git push --follow-tags
```

The [release workflow](.github/workflows/release.yml) tests, builds Windows and Linux, and
attaches the files to the release that the apps update from.

The server is plain Node (`server.js`, no build step): `pty-sessions.js` keeps the terminals,
`store.js` the database, `electron/main.js` is the desktop shell. The user interface in `web/`
is a SvelteKit app (Svelte 5, TypeScript, Tailwind CSS) built to static files in `web/build`,
which the server serves. Tests of the UI: `npx vitest run --project server` (logic) and
`npx playwright test` (end to end against a real server on port 4469), both in `web/`.

## License

[MIT](LICENSE). Bundled libraries: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
