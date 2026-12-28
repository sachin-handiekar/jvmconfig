import { expect, test, type Page } from "@playwright/test";

const link = (state: object) => `/?c=${encodeURIComponent(btoa(JSON.stringify(state)))}`;
const output = (page: Page) => page.locator("pre");

async function open(page: Page, url = "/") {
  await page.goto(url);
  // Server-rendered controls do nothing until React attaches its handlers.
  const dark = page.getByRole("button", { name: "Dark" });
  await expect(async () => {
    if (!(await dark.isVisible())) {
      await page.getByRole("button", { name: "Toggle theme" }).click();
    }
    await expect(dark).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.getByRole("button", { name: "System" }).click();
}

async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("the server renders a shared config, and the page hydrates cleanly", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  const url = link({ JDKVersion: "17 (LTS)", garbageCollector: "zgc", maxHeapSize: "4096" });

  expect(await (await page.request.get(url)).text()).toContain("-XX:+UseZGC");
  await open(page, url);
  await expect(output(page)).toHaveText("-Xmx4096m -XX:+UseZGC");
  expect(errors).toEqual([]);
});

test("changes update the output and the URL", async ({ page }) => {
  await open(page);
  await page.getByRole("group", { name: "Heap Size" }).getByLabel("Maximum").fill("2048");
  await expect(output(page)).toHaveText("-Xmx2048m -XX:+UseG1GC");
  await expect(page).toHaveURL(/\?c=/);
  await page.reload();
  await expect(output(page)).toHaveText("-Xmx2048m -XX:+UseG1GC");
});

test("explains when the selected JDK lacks the collector", async ({ page }) => {
  await open(page, link({ JDKVersion: "8", garbageCollector: "cms" }));
  await expect(output(page)).toHaveText("-XX:+UseConcMarkSweepGC");
  await choose(page, "JDK Version", "21 (LTS)");
  await page.getByRole("tab", { name: "Garbage Collector" }).click();
  await expect(page.getByRole("alert")).toContainText("is not available in OpenJDK 21");
  await expect(output(page)).toHaveText("");
});

test("copies the selected output format", async ({ page }) => {
  await open(page, link({ printGCDetails: true }));
  await expect(output(page)).toHaveText("-XX:+UseG1GC '-Xlog:gc*'");
  await choose(page, "Output format", "Dockerfile");
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'ENV JAVA_TOOL_OPTIONS="-XX:+UseG1GC -Xlog:gc*"',
  );
});

test("checks an old command line against a new JDK and loads it", async ({ page }) => {
  await open(page);
  await page
    .getByLabel(/Paste a java command/)
    .fill("java -Xmx4g -Xss1m -XX:+UseConcMarkSweepGC -XX:+PrintGCDetails -jar app.jar");
  const row = (flag: string) => page.getByRole("listitem").filter({ hasText: flag });

  await expect(page.getByText("JDK 21 won't start with 1 of these flags.")).toBeVisible();
  await expect(row("UseConcMarkSweepGC")).toContainText("Won't start");
  await expect(row("-Xss1m")).toContainText("Not in form");

  await choose(page, "JDK Version", "8");
  await expect(row("UseConcMarkSweepGC")).toContainText("OK");

  await choose(page, "JDK Version", "21 (LTS)");
  await page.getByRole("button", { name: "Load 2 of 4 into the form" }).click();
  await expect(output(page)).toHaveText("-Xmx4g '-Xlog:gc*'");
});

test("fits a phone screen without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByLabel(/Paste a java command/).fill("-XX:CMSInitiatingOccupancyFraction=70");
  await expect(page.getByText("Won't start", { exact: true })).toBeVisible();

  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  for (const tab of await page.getByRole("tab").all()) {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    // Checked options show their longest text and their editable values.
    for (const box of await page.getByRole("tabpanel").getByRole("checkbox").all()) {
      await box.check();
    }
    expect(await overflow(), await tab.innerText()).toBe(0);
  }
});

test("edits the values of a checked option", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Debugging" }).click();
  await page.getByRole("checkbox", { name: /Start Flight Recorder/ }).click();
  await page.getByLabel("Duration", { exact: true }).fill("5m");
  await page.getByLabel("Recording file").fill("/tmp/app.jfr");
  const jfr = (d: string) => `-XX:StartFlightRecording=duration=${d},filename=/tmp/app.jfr`;
  await expect(output(page)).toHaveText(`-XX:+UseG1GC ${jfr("5m")}`);

  await page.getByLabel("Duration", { exact: true }).fill("5");
  await expect(page.getByRole("alert")).toContainText("Using 60s instead.");
  await expect(output(page)).toHaveText(`-XX:+UseG1GC ${jfr("60s")}`);
});

test("applies a preset, and undoes it", async ({ page }) => {
  await open(page, link({ JDKVersion: "25 (LTS)", maxHeapSize: "512" }));
  const preset = page.getByRole("button", { name: "Low latency" });
  await preset.click();
  await expect(preset).toHaveAttribute("aria-pressed", "true");
  await expect(output(page)).toContainText("-XX:+UseZGC");
  await expect(output(page)).not.toContainText("-Xmx512m");

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(output(page)).toHaveText("-Xmx512m -XX:+UseG1GC");
  await expect(preset).toHaveAttribute("aria-pressed", "false");

  // Undo would discard later edits, so it goes away once there are any.
  await preset.click();
  await page.getByRole("group", { name: "Heap Size" }).getByLabel("Maximum").fill("2048");
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
});

test("shared links have a large preview image", async ({ page }) => {
  const html = await (await page.request.get(link({ maxHeapSize: "512" }))).text();
  const tag = (name: string) =>
    [...html.matchAll(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`, "g"))].map(
      (m) => m[1],
    );
  expect(tag("twitter:card")).toEqual(["summary_large_image"]);
  expect(tag("twitter:image")).toEqual(tag("og:image"));

  const [url] = tag("og:image");
  const image = await page.request.get(new URL(url).pathname);
  expect(image.headers()["content-type"]).toBe("image/png");
  // A PNG stores its width and height at bytes 16 and 20.
  const png = await image.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)].map(String)).toEqual([
    ...tag("og:image:width"),
    ...tag("og:image:height"),
  ]);
});

test("guides are in the sitemap, render on the server and fit a phone", async ({ page }) => {
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  const paths = [...sitemap.matchAll(/<loc>https:\/\/jvmconfig\.in(\/guides\/[^<]+)/g)].map(
    (m) => m[1],
  );
  expect(paths.length).toBeGreaterThan(0);

  await page.setViewportSize({ width: 390, height: 844 });
  const titles = new Set<string>();
  for (const path of paths) {
    const html = await (await page.request.get(path)).text();
    expect(html).toContain(`<link rel="canonical" href="https://jvmconfig.in${path}"/>`);
    expect(html.match(/property="og:url"/g)).toHaveLength(1);
    expect(html).toContain("<h1");
    titles.add(html.match(/<title>([^<]+)/)![1]);
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBe(0);
    // A short flag must stay on one line, not split after its dash.
    const split = await page
      .locator("[data-token]")
      .evaluateAll((tokens) =>
        tokens
          .filter((t) => t.textContent!.length < 30 && t.getBoundingClientRect().height > 30)
          .map((t) => t.textContent),
      );
    expect(split, path).toEqual([]);
  }
  expect(titles.size).toBe(paths.length);
  expect((await page.request.get("/guides/no-such-guide")).status()).toBe(404);
});

test("a guide's example opens in the configurator", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: /G1 or ZGC/ }).click();
  const example = page.getByRole("figure").filter({ hasText: "ZGC on JDK 21" });
  const flags = await example.locator("pre").innerText();
  await example.getByRole("link", { name: "Open in the configurator" }).click();
  await expect(page).toHaveURL(/\/\?c=/);
  await expect(output(page)).toHaveText(flags);
});

test("on a phone, the result stays in reach", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, link({ maxHeapSize: "512" }));
  const bar = page.getByRole("region", { name: "Result" });
  await expect(bar).toContainText("2 flags");
  await bar.getByRole("button", { name: "Copy" }).click();
  await expect(bar.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("-Xmx512m -XX:+UseG1GC");

  await page.getByRole("group", { name: "Heap Size" }).getByLabel("Minimum").fill("1024");
  await expect(bar).toContainText("Won't start as set");
  await bar.getByRole("button", { name: "View" }).click();
  await expect(output(page)).toBeInViewport();
  await expect(bar).toBeHidden();
});

test("options that give the same flag share one checkbox", async ({ page }) => {
  // An old link may use either of the two.
  await open(page, link({ printGCApplicationConcurrentTime: true }));
  await page.getByRole("tab", { name: "Debugging" }).click();
  const pauses = page.getByRole("checkbox", { name: "Application pause times" });
  const between = page.getByRole("checkbox", { name: "Time between pauses" });
  await expect(output(page)).toHaveText("-XX:+UseG1GC -Xlog:safepoint");
  await expect(pauses).toBeChecked();
  await expect(between).toBeHidden();
  await pauses.click();
  await expect(output(page)).toHaveText("-XX:+UseG1GC");

  await choose(page, "JDK Version", "8");
  await expect(between).toBeVisible();
});

test("editing does not move the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByRole("tab", { name: "Debugging" }).click();
  const option = page.getByRole("checkbox", { name: "Print compiled code" });
  await option.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(500);
  await option.click();
  await expect(page).toHaveURL(/\?c=/);
  // The jump came just after the URL changed.
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);

  // The saved link must still restore the same settings.
  await page.reload();
  await expect(output(page)).toContainText("-XX:+PrintAssembly");
});

test("every kind of page links to Netlify and to the fork page", async ({ page }) => {
  for (const path of ["/", "/guides/jdk-21-jvm-flags"]) {
    await page.goto(path);
    const netlify = page.getByRole("link", { name: "Built with Netlify" });
    await expect(netlify).toHaveAttribute("href", "https://www.netlify.com");
    const badge = netlify.getByRole("img");
    await badge.scrollIntoViewIfNeeded();
    await expect
      .poll(() => badge.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await expect(page.getByRole("link", { name: "Fork me on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/sachin-handiekar/jvmconfig/fork",
    );
  }
});
