/**
 * Draws public/preview.png, the picture sites show when someone shares a link.
 *
 *   npx playwright install chromium   (or set PW_CHANNEL=chrome to use Chrome)
 *   node scripts/build-preview-image.mjs
 *
 * It names no JDK version, so a new release does not make it out of date.
 */
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const FLAGS = [
  ["-Xmx", "4g"],
  ["-XX:+UseG1GC", ""],
  ["-XX:MaxGCPauseMillis=", "100"],
  ["-XX:+HeapDumpOnOutOfMemoryError", ""],
];

// Colours are the dark theme's, from src/styles.css.
const html = `<!doctype html>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@500;700;800&family=JetBrains+Mono:wght@500&display=block">
<style>
  * { box-sizing: border-box; margin: 0; }
  body {
    width: 1200px; height: 630px; padding: 64px 72px;
    display: flex; flex-direction: column; justify-content: space-between;
    font-family: Inter, sans-serif; color: oklch(0.95 0.01 250);
    background:
      radial-gradient(700px 420px at 100% 0%, oklch(0.72 0.18 45 / 0.22), transparent),
      oklch(0.16 0.018 260);
  }
  .site { display: flex; align-items: center; gap: 18px; font-size: 30px; font-weight: 700; }
  .site svg { width: 56px; height: 56px; }
  h1 { font-size: 76px; line-height: 1.08; font-weight: 800; letter-spacing: -0.03em; }
  em { font-style: normal; color: oklch(0.72 0.18 45); }
  pre {
    padding: 26px 32px; border-radius: 18px; font: 500 28px/1.5 "JetBrains Mono", monospace;
    background: oklch(0.205 0.022 260); border: 2px solid oklch(0.32 0.022 260);
  }
</style>
<div class="site">
  <svg viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#ea580c"/><path fill="#fff" d="M11 8h10v2h-2v8a4 4 0 0 1-4 4h-1v2h6v2H10v-2h3v-2h-1a4 4 0 0 1-4-4h2a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-8h-5V8z"/></svg>
  jvmconfig.in
</div>
<h1>Build your <em>JVM flags</em><br>without grep-ing the docs.</h1>
<pre>${FLAGS.map(([flag, value]) => `${flag}<em>${value}</em>`).join("\n")}</pre>`;

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html, { waitUntil: "networkidle" });
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family);
  });
  if (!["Inter", "JetBrains Mono"].every((name) => fonts.some((f) => f.includes(name)))) {
    throw new Error("The fonts did not load; check the network connection.");
  }
  await page.screenshot({
    path: fileURLToPath(new URL("../public/preview.png", import.meta.url)),
  });
} finally {
  await browser.close();
}
