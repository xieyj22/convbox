# Task 1 Brief — ConvBox MVP: Project scaffold + tooling

> Source plan: `docs/superpowers/plans/2026-07-15-convbox-mvp.md`
> Repo (your working directory): `E:\claude\convbox`
> Current branch: `feat/mvp` (already created — work here, commit here)
> This brief is your requirements. The Global Constraints and the full task text below are verbatim from the plan — use the exact values.

## Global Constraints (bind every task)

- **Platform:** Windows + macOS. MVP runs in `dev`; installable packaging is deferred to v2.
- **Core is pure Node:** `src/core/**` MUST NOT import `electron`. GUI (main) and a future CLI both consume it.
- **Source files are never deleted.** Output naming: source basename + target ext; on conflict append `_1`, `_2`, …; overwrite is opt-in.
- **Concurrency** default = `max(1, CPU − 1)`, runtime-settable.
- **Engines are not in git.** `vendor/` and `resources/engines/` are gitignored. sharp comes from npm.
- **Chinese UI copy.** Errors surfaced to the user are friendly Chinese, never raw stderr.
- **MVP scope = architecture + image conversion (sharp) + GUI core + TaskQueue + tests.** No audio/video/office (v1), no packaging/CLI (v2).
- **TDD:** every task writes the failing test first, runs it red, implements, runs it green, commits.

## Network note (IMPORTANT — this machine is on a China network)

`npm install` will download Electron + sharp native binaries from GitHub by default, which often times out here. If `npm install` hangs or fails on electron/sharp, configure mirrors BEFORE retrying (this is known-good on this machine):

```bash
# set npm registry + binary mirrors for this install
npm config set registry https://registry.npmmirror.com
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
export SHARP_BINARY_HOST=https://npmmirror.com/mirrors/sharp
export SHARP_LIBVIPS_BINARY_HOST=https://npmmirror.com/mirrors/sharp-libvips
npm install
```

(`ELECTRON_MIRROR` as an env var is what actually takes effect here — a `.npmrc` electron mirror does NOT reliably work on this machine.) If install still fails on a specific package, report BLOCKED with the exact error rather than disabling/tampering with deps.

## Task 1 full text

**Files:**
- Create: `package.json`, `tsconfig.json`, `electron.vite.config.ts`, `vitest.config.ts`, `.gitignore`, `tests/core/sanity.test.ts`
- Create: `src/main/index.ts`, `src/preload/index.ts`, `src/renderer/index.html`, `src/renderer/src/main.ts`, `src/renderer/src/App.vue` (minimal placeholders to let `dev` boot; real logic in later tasks)

**Interfaces:**
- Produces: a booting electron-vite app (`npm run dev` opens a window titled ConvBox) and a working vitest (`npm test` runs).

### Step 1: Create `package.json`

```json
{
  "name": "convbox",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "electron-vite dev",
    "build": "electron-vite build",
    "preview": "electron-vite preview",
    "test": "vitest run",
    "test:e2e": "vitest run --config vitest.e2e.config.ts",
    "typecheck": "vue-tsc --noEmit -p tsconfig.json"
  },
  "dependencies": {
    "pinia": "^2.1.7",
    "sharp": "^0.33.4"
  },
  "devDependencies": {
    "@playwright/test": "^1.45.0",
    "@vitejs/plugin-vue": "^5.0.5",
    "electron": "^31.0.0",
    "electron-vite": "^2.3.0",
    "typescript": "^5.5.0",
    "vite": "^5.3.0",
    "vitest": "^2.0.0",
    "vue": "^3.4.0",
    "vue-tsc": "^2.0.0"
  }
}
```

### Step 2: Create `.gitignore`

```
node_modules/
dist/
out/
release/
vendor/
resources/engines/
*.log
.DS_Store
```

### Step 3: Create `tsconfig.json` (single config; `vue-tsc` typechecks main, preload, core, shared, renderer, and tests together)

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["node"],
    "strict": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "jsx": "preserve",
    "useDefineForClassFields": true,
    "noEmit": true
  },
  "include": [
    "src/**/*.ts",
    "src/**/*.vue",
    "tests/**/*.ts",
    "electron.vite.config.ts",
    "vitest.config.ts"
  ]
}
```

### Step 4: Create `electron.vite.config.ts`

```ts
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin()] },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: { plugins: [vue()] }
})
```

### Step 5: Create `vitest.config.ts` (unit tests, node env, excludes e2e)

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**'],
    environment: 'node'
  }
})
```

### Step 6: Create minimal main / preload / renderer so `dev` boots

`src/main/index.ts`:
```ts
import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    title: 'ConvBox',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

> Note: electron-vite v2 outputs preload to `out/preload/index.mjs` under `"type": "module"`. If a future electron-vite version changes the extension, adjust this path.

`src/preload/index.ts`:
```ts
import { contextBridge } from 'electron'
// Real API is added in Task 7; placeholder keeps the app booting.
contextBridge.exposeInMainWorld('convbox', { ready: true })
```

`src/renderer/index.html`:
```html
<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ConvBox</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

`src/renderer/src/main.ts`:
```ts
import { createApp } from 'vue'
import App from './App.vue'
createApp(App).mount('#app')
```

`src/renderer/src/App.vue`:
```vue
<script setup lang="ts"></script>
<template>
  <div class="placeholder">ConvBox 启动中…</div>
</template>
<style scoped>
.placeholder { padding: 2rem; font-family: system-ui, sans-serif; }
</style>
```

### Step 7: Create sanity test `tests/core/sanity.test.ts`

```ts
import { describe, it, expect } from 'vitest'

describe('sanity', () => {
  it('vitest runs', () => {
    expect(1 + 1).toBe(2)
  })
})
```

### Step 8: Install deps and verify

Run: `npm install`
Then: `npm test`
Expected: 1 test passes (`sanity > vitest runs`).

### Step 9: Manual boot smoke

Run: `npm run dev`
Expected: a desktop window titled **ConvBox** opens showing "ConvBox 启动中…". Close it.
(Since you are an automated subagent without eyes on the screen: launch `npm run dev` in the background, wait a few seconds, then confirm the electron process is running and the dev server printed a renderer URL / no fatal error in its output. Then kill it. Treat a clean startup log as the pass signal; report BLOCKED with the log if startup errors.)

### Step 10: Commit

```bash
git add -A
git commit -m "chore: scaffold electron-vite + vue3 + vitest project"
```
