<div align="center">

# ☕ jvmConfig

### A modern, visual configurator for JVM flags — heap, garbage collector, debugging & performance tuning across **JDK 8 → 27**.

[![Live](https://img.shields.io/badge/live-jvmconfig.in-ea580c?style=flat-square&logo=netlify&logoColor=white)](https://jvmconfig.in)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat-square)](https://github.com/sachin-handiekar/jvmconfig/pulls)

[![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![TanStack Start](https://img.shields.io/badge/TanStack-Start-FF4154?style=flat-square&logo=react-query&logoColor=white)](https://tanstack.com/start)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Deployed on Netlify](https://img.shields.io/badge/Netlify-deployed-00C7B7?style=flat-square&logo=netlify&logoColor=white)](https://www.netlify.com)

**[🌐 Try it live → jvmconfig.in](https://jvmconfig.in)**

</div>

---

## ✨ Overview

`jvmConfig` turns the sprawl of JVM command-line flags into a clean, point-and-click interface. Pick your JDK version, dial in heap and metaspace sizes, choose a garbage collector, toggle debugging and performance options — and copy a ready-to-run argument string straight into your launch script.

Version-incompatible options are **hidden automatically** based on the JDK you select, so you only ever see flags that actually apply to your runtime.

## 🚀 Features

- **🎛️ Visual flag builder** — configure heap, metaspace/perm gen, GC, debugging and performance options without grep-ing the docs.
- **🧬 JDK-aware** — supports **JDK 8, 11, 17, 21, 25 (LTS)** and interim releases **22, 23, 24, 26, 27**; incompatible flags are filtered out per version.
- **♻️ Garbage collectors** — G1, ZGC (incl. generational), Shenandoah, Parallel, Serial, Epsilon and CMS, with collector-specific sub-options; experimental collectors automatically get `-XX:+UnlockExperimentalVMOptions`, and vendor-unavailable collectors (e.g. Shenandoah on Oracle JDK) are hidden.
- **📦 Container-aware** — `-XX:MaxRAMPercentage` / `InitialRAMPercentage` / `ActiveProcessorCount` for sizing the JVM from container limits (JDK 10+).
- **⚡ Live output** — the flag string updates as you type, with an argument count and syntax highlighting.
- **🔗 Shareable configs** — your selection is encoded into the URL (`?c=…`), so you can bookmark or share a tuned config.
- **🐚 Ready-to-paste formats** — command line (quoted for zsh/bash), plain `JAVA_OPTS`, `JAVA_TOOL_OPTIONS`, Dockerfile, Kubernetes YAML and `@argfile`.
- **🚀 Presets** — start from a container web service, low latency or batch job setup that adapts to the selected JDK.
- **📥 Import & upgrade check** — paste an existing command line, see which flags the selected JDK rejects, ignores or deprecates, and load the rest into the form.
- **📋 Copy & download** — one-click copy (`⌘/Ctrl + Shift + C`) or download in the selected format.
- **🌗 Light / dark / system theme** — with no flash of the wrong theme on load.
- **📱 Responsive & accessible** — keyboard shortcuts, ARIA live regions, and a mobile-friendly layout.

## 🧱 Tech Stack

| Layer      | Technology                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------- |
| Framework  | [TanStack Start](https://tanstack.com/start) + [TanStack Router](https://tanstack.com/router)     |
| UI library | [React 19](https://react.dev) + [TypeScript](https://www.typescriptlang.org)                      |
| Styling    | [Tailwind CSS 4](https://tailwindcss.com) + [shadcn/ui](https://ui.shadcn.com) (Radix primitives) |
| Build tool | [Vite 8](https://vite.dev)                                                                        |
| Icons      | [lucide-react](https://lucide.dev)                                                                |
| Validation | [Zod](https://zod.dev)                                                                            |
| Hosting    | [Netlify](https://www.netlify.com) (SSR via `@netlify/vite-plugin-tanstack-start`)                |

## 🏁 Getting Started

### Prerequisites

- **Node.js 22+** (Node 22 is used for production builds and CI)
- **npm**

### Installation

```bash
# Clone the repository
git clone https://github.com/sachin-handiekar/jvmconfig.git
cd jvmconfig

# Install dependencies
npm install

# Start the dev server
npm run dev
```

The app will be available at **http://localhost:3000**.

### Available Scripts

| Script              | Description                                                     |
| ------------------- | --------------------------------------------------------------- |
| `npm run dev`       | Start the local development server                              |
| `npm run build`     | Production build (output in `dist/`)                            |
| `npm run build:dev` | Build in development mode                                       |
| `npm run preview`   | Preview the production build locally                            |
| `npm run lint`      | Run ESLint                                                      |
| `npm run format`    | Format the codebase with Prettier                               |
| `npm test`          | Run the vitest suite (engine + data-contract tests)             |
| `npm run test:e2e`  | Run the browser tests (`npx playwright install chromium` first) |

## 📂 Project Structure

```
jvmconfig/
├── src/
│   ├── data/
│   │   └── jvm-data.json      # Single source of truth: all flags, GCs, versions
│   ├── components/
│   │   ├── ui/                # shadcn/ui components
│   │   ├── theme-provider.tsx
│   │   └── theme-toggle.tsx
│   ├── routes/
│   │   ├── __root.tsx         # Root layout, <head>, error & 404 boundaries
│   │   ├── index.tsx          # Main configurator UI
│   │   └── sitemap[.]xml.ts   # Dynamic sitemap
│   ├── lib/
│   │   ├── jvm.ts             # Flag building, validation, share links
│   │   ├── import.ts          # Import & upgrade check
│   │   └── formats.ts         # Output formats
│   ├── router.tsx             # Router setup
│   └── styles.css             # Tailwind entry + theme tokens
├── public/                    # Static assets (robots.txt, …)
├── netlify.toml               # Netlify build configuration
└── vite.config.ts             # Vite + TanStack Start + Netlify plugins
```

## 🔧 How It Works

All flag definitions live in **`src/data/jvm-data.json`** — vendors, JDK versions, garbage collectors, and option groups, each annotated with optional `minVersion` / `maxVersion` (and `legacyValue` for pre-JDK 9 syntax). The UI in `src/routes/index.tsx` shows the options the selected JDK supports, and `buildFlags()` in `src/lib/jvm.ts` assembles the final argument string.

An option can have **editable values**: write `{name}` in its `value` and describe it under `params`. The form fields, validation, share links and import all follow from that.

The import check reads **`src/data/hotspot-flags.json`**, generated from real JVMs. After adding a JDK version, rebuild it with `node scripts/build-flag-table.mjs 8=/path/to/jdk8 11=/path/to/jdk11 …`, listing every version the app offers.

The pages under **`/guides`** come from `src/lib/guides.ts`. Tests check each flag they mention against the JVM data and start a JVM with each example.

The picture shown for shared links is **`public/preview.png`**. To change it, edit and run `scripts/build-preview-image.mjs`.

> **Want to add a flag?** In most cases you only need to edit `jvm-data.json` — no component changes required.

## 🤝 Contributing

Contributions are welcome! To add or correct a JVM option:

1. Fork the repo and create a branch (`git checkout -b feat/my-flag`).
2. Edit `src/data/jvm-data.json` (add `minVersion`/`maxVersion` where relevant — cite the JEP in your PR).
3. Run `npm run lint` and `npm test` (the data-contract tests check flags against HotSpot facts) and verify locally with `npm run dev`.
4. Commit and open a Pull Request.

Please note that this project has a [Code of Conduct](CODE_OF_CONDUCT.md). By taking part, you agree to follow it.

## 📄 License

Distributed under the **MIT License**. See [`LICENSE`](LICENSE) for details.

---

<div align="center">

Developed with ❤️ by the jvmconfig contributors

</div>
