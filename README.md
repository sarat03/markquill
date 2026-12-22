<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="96" height="96" alt="MarkQuill logo" />

<h1>MarkQuill</h1>

<p>
  <strong>A small, fast, local-first Markdown viewer and editor for macOS, Windows, and Linux.</strong>
</p>

<p>
  <a href="https://github.com/sarat03/markquill/releases/latest">
    <img src="https://img.shields.io/github/v/release/sarat03/markquill?style=flat-square&color=blue" alt="Latest Release" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/github/license/sarat03/markquill?style=flat-square" alt="License: GPL-3.0" />
  </a>
  <img src="https://img.shields.io/badge/stack-Tauri%20v2%20%C2%B7%20Rust%20%C2%B7%20Vditor%20%C2%B7%20Swift-24292f?style=flat-square" alt="Stack: Tauri v2, Rust, Vditor, Swift" />
  <img src="https://img.shields.io/badge/platforms-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-24292f?style=flat-square" alt="Platforms: macOS, Windows, Linux" />
</p>

<p>
  <a href="https://github.com/sarat03/markquill/releases/download/v1.0.0/MarkQuill_1.0.0_mac-m-arm.dmg">
    <img src="https://img.shields.io/badge/Download_for_macOS-Apple_Silicon-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Download for macOS Apple Silicon" />
  </a>
  <a href="https://github.com/sarat03/markquill/releases/download/v1.0.0/MarkQuill_1.0.0_win-x64-setup.exe">
    <img src="https://img.shields.io/badge/Download_for_Windows-x64_.exe-0078D6?style=for-the-badge&logo=windows11&logoColor=white" alt="Download for Windows x64 .exe" />
  </a>
  <a href="https://github.com/sarat03/markquill/releases/download/v1.0.0/MarkQuill_1.0.0_linux-amd64.deb">
    <img src="https://img.shields.io/badge/Download_for_Linux-amd64_.deb-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Download for Linux amd64 .deb" />
  </a>
</p>

<p>
  <sub><strong>v1.0.0</strong> · <a href="https://github.com/sarat03/markquill/releases/download/v1.0.0/MarkQuill_1.0.0_mac-intel-x64.dmg">macOS Intel .dmg</a> · <a href="https://github.com/sarat03/markquill/releases/download/v1.0.0/MarkQuill_1.0.0_win-arm-setup.exe">Windows ARM .exe</a> · <a href="https://github.com/sarat03/markquill/releases/download/v1.0.0/MarkQuill_1.0.0_win-x64.msi">Windows .msi</a> · <a href="https://github.com/sarat03/markquill/releases/download/v1.0.0/MarkQuill_1.0.0_linux-x86_64.rpm">Linux .rpm</a> · <a href="#homebrew-macos">Homebrew Cask</a> · <a href="https://github.com/sarat03/markquill/releases">All Releases</a></sub>
</p>

<p>
  <a href="#why-markquill">Why MarkQuill</a> ·
  <a href="#how-it-works">How It Works</a> ·
  <a href="#features">Features</a> ·
  <a href="#security--privacy">Security</a> ·
  <a href="#build-from-source">Build from Source</a>
</p>

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
    <img alt="MarkQuill showing a Markdown document with a task list, a table, highlighted code, math, and a diagram" src="docs/screenshot-light.png">
  </picture>
</p>

</div>

---

## Why MarkQuill

MarkQuill opens `.md`, `.markdown`, `.mdown`, and `.txt` files in a clean reading view and lets you edit them inline like a document or as raw Markdown, one shortcut apart. Instead of bundling Chromium, it uses your operating system's native web engine (WebKit on macOS, WebView2 on Windows, WebKitGTK on Linux), keeping installers around **5 MB** on Windows and Linux and **11 MB** on macOS (Quick Look included). All math, diagram, and syntax-highlighting engines ship offline inside a zero-framework single-page UI (`web/index.html`) backed by a thin Rust/Tauri v2 shell.

| | MarkQuill | Typical Electron Markdown Editors |
|---|---|---|
| **Footprint & Engine** | ~5–11 MB; uses OS webview (`WKWebView`, `WebView2`, `WebKitGTK`) | Usually 80 MB+; bundles Chromium |
| **Offline Rendering** | Bundled KaTeX, Mermaid, markmap, flowchart.js, and code highlighting | Often relies on CDN assets or external plugins |
| **Modes in One Window** | **View**, **Edit**, **Source**, and **Split preview** (`⌘1`–`⌘4`) + Typewriter & Focus modes | Often separates preview and source or lacks inline block editing |
| **macOS Quick Look** | Bundled `MarkQuillPreview.appex` renders `.md` files on Spacebar in Finder | Rarely included |
| **Security & File Scope** | Sanitized HTML, Mermaid strict mode, navigation-locked webview, file writes scoped to user-opened/chosen paths | Broad renderer or filesystem access in many Electron apps |
| **Open Source** | Yes — `GPL-3.0-only`, inspectable and buildable from source | Often proprietary or freemium |

---

## How It Works

```mermaid
flowchart LR
    Page["Single-Page UI (web/index.html + Bundled Vditor)"] -->|"native.postMessage({cmd, ...})"| Shell["Native Shell (Tauri v2 Rust / Swift App)"]
    Shell -->|"Scoped Files, Workspace, Clipboard, PDF"| OS["OS WebView & Filesystem (WebKit / WebView2 / WebKitGTK)"]
    Finder["macOS Finder (Spacebar)"] --> QL["Quick Look Extension (MarkQuillPreview.appex)"]
    QL --> Page
```

Everything — UI, editing, settings, and export layout — lives in `web/index.html` with plain HTML, CSS, and JavaScript (no frontend framework or bundler). The native shell handles only what a web page cannot (`state`, `open`, `save`, `rename`, `asset`, `export`, `copy`, `print`, `link`, `newWindow`, `closeWindow`, plus Tauri commands for `workspace`, `mtime`, `reload`, `pdf`, and in-app updates).

---

## Features

### Reading, Writing & Rendering

- **Four Modes, One Shortcut Apart**:
  - **View (`⌘1`)**: Read-only by default (enable *Interactive reading* in Settings to toggle task checkboxes; Replace All requires a writing mode).
  - **Edit (`⌘2`)**: Inline document editing with a `/` Quick Insert menu (on empty lines for headings, lists, tables, math, diagrams, or mid-line after a space for links, images, inline math, dates).
  - **Source (`⌘3`)**: Raw Markdown editor with Standard, Typewriter (keeps the caret line centered), and Focus (dims everything except the active block) writing modes.
  - **Split preview (`⌘4`)**: Live rendered preview beside Edit or Source (stacks vertically in narrow windows), resizable by dragging or keyboard arrows, with optional *Preview follows editor scrolling* sync.
- **Offline Rendering & GitHub-Style Preview**: CommonMark and GFM (tables, task lists, strikethrough, autolinks), footnotes, `[toc]`, `==highlight==`, `^sup^` / `~sub~`, YAML front matter, sanitized HTML, KaTeX math, syntax highlighting, and diagrams via Mermaid (flowchart, sequence, Gantt, etc.), markmap mind maps, and flowchart.js. Enable **GitHub-style preview** in Settings for styled GitHub alerts and GitHub-style heading links in View and Split.
- **Block & Table Controls**: Click a margin badge (`¶`, `H1`, …) to duplicate, convert, or delete a block, or drag it to reorder. In Edit mode, right-click table cells to insert, move, delete, align, or copy as CSV; navigate cells with `Tab` / `Shift+Tab`; drag cell edges to resize columns; or paste a rectangular spreadsheet selection into an empty paragraph to create a Markdown table.
- **Compare Documents**: Open **Compare documents** from Commands (`⇧⌘P`) to see line additions and removals against the last saved version or another open tab.
- **Writing Statistics & Dates**: Live status-bar word count and save feedback (click for characters, paragraphs, selection word count, and reading time at 225 wpm), spell-check toggle, and plain-text date insertion via `/date` or the Insert menu with configurable formats.
- **Themes & Typography**: Auto, Light, Dark, Paper, Nord, Midnight, and High Contrast themes; independent text and code fonts, font size, line height, page width, tab width, syntax colors, and live custom CSS.

### Tabs, Workspaces & Export

- **Tabs, Windows & Session Restore**: Drag tabs to reorder or pull them out into a new window; double-click a tab to rename the file on disk; restore open files across launches; preserve original line endings (`CRLF`/`LF`) and UTF-8 BOM on save.
- **Folder Explorer & Search**: Open Explorer (`⌘\`) and folders (`⇧⌘O`) with up to 12 recent folders, pinned documents, document/folder creation, rename/move/trash (using relative paths), and a `.gitignore` toggle (skipping hidden entries, `node_modules`, and `target`). Includes `⌘P` quick open, `⇧⌘P` command palette, Back/Forward tab navigation, and `⇧⌘F` folder text search (including unsaved edits, up to 200 matching lines).
- **Attachments, Images & Link Tools**: Paste, drop, or attach images and files into `./assets` or `./images` next to the document without overwriting existing files. **Document images** inspects referenced images at fit or actual size, reports dimensions or load failures, and inserts local images. **Check local links** verifies same-document headings and, in saved desktop documents, relative file and image path existence (without checking headings inside linked files). Renaming a document from its tab or moving a single file in Explorer updates conventional inline links and reference definitions in open saved tabs, marking affected tabs as edited so you can review or save the changes. Web links open in your browser, `.md` links open in a tab, and other file links reveal in Finder or Explorer.
- **Auto-Save, Drafts & Version History**: Optional per-file auto-save pauses if the file changes externally on disk (save a copy or refresh from disk). **Recovery drafts** preserve unsaved and untitled work locally in IndexedDB; **Previous versions** keep up to 30 earlier saved texts per path for 7, 30 (default), or 90 days.
- **Export & Copy**:
  - Export to self-contained **HTML** or **Markdown**, or copy as Markdown, rich text, HTML, or plain text.
  - **PDF**: Direct-to-file PDF export with **A4 report**, **US Letter report**, and **Landscape table** presets (all values adjustable before export), plus paginated sheet previews in A4, Letter, Legal, A3, or A5 with orientation, margins, font size, line height, header, and page numbers rendered in light colors.
  - **Word (DOCX)**: The Tauri desktop app supports optional Word export via [Pandoc](https://pandoc.org/installing.html) (install Pandoc, restart MarkQuill, and choose Word from the export menu). Conversion runs with [Pandoc's sandbox](https://pandoc.org/MANUAL.html#option--sandbox) enabled, so images that require file or network access may be omitted.

### Quick Look, Windows Preview & Keyboard Shortcuts

- **Quick Look on macOS**: Selecting any `.md` file in Finder and pressing Spacebar renders it with the same View-mode pipeline (math, diagrams, highlighted code) via `MarkQuillPreview.appex`. Launch MarkQuill once after installation so macOS registers the extension.
- **Windows Explorer Preview & System Tray**: With MarkQuill running, select one UTF-8 Markdown file up to 8 MiB in File Explorer and press Space (press Space or Escape to close the read-only preview). **Settings → Windows** controls Spacebar preview and **Show in system tray**; enable the tray to keep preview available after closing the last editor window, with a tray menu to open the editor or quit MarkQuill.
- **Customizable Shortcuts**: Remap mode, preview, file, search, and tab shortcuts in **Settings → Keyboard shortcuts**. On Windows and Linux, `⌘` maps to `Ctrl` and `⌥` maps to `Alt`.

<details>
<summary><strong>Keyboard Shortcuts Reference</strong></summary>

<br />

| Action | Keys | Action | Keys |
|---|---|---|---|
| View / Edit / Source | `⌘1` / `⌘2` / `⌘3` | Split preview | `⌘4` |
| Open… / Open folder | `⌘O` / `⇧⌘O` | Open documents sidebar | `⌘\` |
| Quick open / Commands | `⌘P` / `⇧⌘P` | Search in folder | `⇧⌘F` |
| Save / Find & replace | `⌘S` / `⌘F` | Settings | `⌘,` |
| New tab / Close tab | `⌘T` / `⌘W` | New window | `⌘N` |
| Next / Previous tab | `Ctrl+Tab` / `Ctrl+⇧Tab` | Focus tab nav / close | Arrow keys, `Home`/`End` / `Delete` |
| Paragraph / Heading 1–6 *(Edit)* | `⌥⌘0` / `⌥⌘1–6` | Quote *(Edit)* | `⌥⌘Q` |
| Ordered / Bullet / Task list *(Edit)* | `⌥⇧⌘O` / `U` / `X` | Duplicate / New / Delete block *(Edit)* | `⇧⌘P` / `⇧⌘N` / `⇧⌘D` |

</details>

---

## Homebrew (macOS)

```bash
brew tap sarat03/markquill https://github.com/sarat03/markquill
brew install --cask markquill
```

---

## First-Run Notes

> [!IMPORTANT]
> **Unsigned Local Builds**
> Local builds and macOS bundles without an Apple Developer ID are ad-hoc signed (`signingIdentity: "-"`):
> - **macOS**: On first launch, go to **System Settings → Privacy & Security → Open Anyway**. If macOS reports the app as damaged, run `xattr -dr com.apple.quarantine /Applications/MarkQuill.app` in Terminal.
> - **Windows**: On the SmartScreen prompt, click **More info → Run anyway**.
> - **Linux**: Ensure system `WebKitGTK 4.1` runtime/development libraries are installed.

> [!NOTE]
> **Local Drafts & Version History**
> Recovery drafts and previous versions are stored locally in the webview profile's IndexedDB without additional encryption. Clearing app data removes them, and storage limits or interrupted writes can prevent recovery — keep separate backups of important files.

---

## Security & Privacy

- **Zero telemetry, offline engines**: MarkQuill collects no telemetry and ships its editor, math, diagram, and syntax engines locally. In-app update checks (**Settings → Install updates**) are user-triggered and verify artifacts against the Minisign public key in [`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json).
- **Sanitized document rendering**: HTML inside Markdown documents is sanitized before display, Mermaid runs in strict mode, and script links, event handlers, and embedded frames are stripped from diagram SVG output.
- **Scoped file writes & path checks**: The native shell restricts `save`, `rename`, `reload`, `mtime`, and `asset` operations to files you opened or picked in a dialog, and workspace operations block symlinks and path traversal outside the open folder.
- **Navigation & link isolation**: The webview window cannot navigate away from the bundled app page. Web/email links open in your external browser, `.md` links open in a tab, and other file links reveal in Finder or Explorer without executing.
- **Vulnerability reporting**: See [SECURITY.md](SECURITY.md) for private disclosure via GitHub Security Advisories.

---

## Build from Source

### Prerequisites

- **Rust** stable toolchain ([rustup.rs](https://rustup.rs))
- **Node.js 18+** (CI runs Node.js 22)
- Platform dependencies:
  - **macOS**: Xcode Command Line Tools (also required for the Swift shell & Quick Look extension)
  - **Windows**: MSVC Build Tools + WebView2
  - **Linux (Debian/Ubuntu)**:
    ```bash
    sudo apt install build-essential file libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libssl-dev
    ```

### Cross-Platform App (Tauri v2)

```bash
npm install
npm run dev      # launches MarkQuill_dev with hot-reloadable web/ assets
npm run build    # outputs platform installers under src-tauri/target/release/bundle/
```

On macOS, `npm run build` automatically runs `macos/build-ql.sh` and embeds `MarkQuillPreview.appex` inside the `.app` bundle.

### macOS Swift Shell with Quick Look

```bash
macos/build.sh
open build/MarkQuill.app
```

### Tests & Benchmarks

```bash
npm test                                          # Node.js document lifecycle & editing unit tests
cargo test --manifest-path src-tauri/Cargo.toml   # Rust backend unit tests
```

Optional browser smoke and benchmark checks require Microsoft Edge and `playwright-core`:

```bash
npm install --no-save --package-lock=false playwright-core
node tests/editor.smoke.js
node tests/editor.bench.js
```

<details>
<summary><strong>Project Structure</strong></summary>

```text
├── web/                            # Single-page UI (plain HTML/CSS/JS, no bundler)
│   ├── index.html                  # App shell, editing modes, settings, export
│   ├── editing.js                  # Block & table editing helpers
│   ├── workspace.js / .css         # Folder explorer & text search UI
│   ├── recovery.js / reliability.js # IndexedDB drafts, version history, save lifecycle
│   ├── polish.js                   # UI interactions & polish
│   └── vditor/                     # Bundled Vditor editor, KaTeX, Mermaid, markmap, highlighters
├── src-tauri/                      # Cross-platform Tauri v2 (Rust) native shell
│   ├── src/main.rs                 # Native command bridge, session restore, PDF export, updater
│   ├── src/workspace.rs            # Scoped folder traversal, search, file/folder actions
│   ├── tauri.conf.json             # App metadata, file associations, updater pubkey
│   ├── tauri.macos.conf.json       # macOS Quick Look embedding & ad-hoc signing
│   └── icons/source/               # SVG sources & build-icons.sh
├── macos/                          # macOS-only Swift shell & Quick Look extension
│   ├── App/                        # Cocoa + WKWebView native shell
│   ├── QuickLook/                  # MarkQuillPreview.appex Finder extension
│   └── build.sh / build-ql.sh      # Swift app & Quick Look build scripts
├── tests/                          # Node unit tests, Playwright smoke test, and benchmark
├── docs/                           # Product page & assets (served via GitHub Pages from /docs)
├── Casks/markquill.rb              # Homebrew Cask formula
└── .github/workflows/tauri.yml     # CI test, multi-OS release build, and launch check
```

</details>

---

## Contributing & License

- **Product Page**: The product page and its assets live in the [docs directory](docs/), which can be served from the repository's `/docs` folder with GitHub Pages.
- **Contributing**: Pull requests and bug reports are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
- **Security**: Report vulnerabilities privately per [SECURITY.md](SECURITY.md).
- **License**: GNU General Public License v3.0 (`GPL-3.0-only`) — see [LICENSE](LICENSE). Copyright © 2026 Sarat. Bundled third-party components keep their own licenses, including [Vditor](https://github.com/Vanessa219/vditor) (MIT, © B3log) in `web/vditor/` along with its bundled math, diagram, and code-highlighting libraries.
