#!/usr/bin/env node
/**
 * End-to-end checks that drive the running app.
 *
 *   node scripts/e2e.mjs        (or `npm run e2e`)
 *
 * Each scenario loads the app fresh, drives it the way a person would, and
 * asserts what changed. The app runs headless in Chromium against the browser
 * build, whose workspace is an in-memory fixture: no file on disk is written,
 * so the person's store is never touched. The server is reused when one is
 * already running, and started from the build otherwise. A server that does not
 * come up fails the run loudly.
 */
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(import.meta.dirname, "..");
const devPort = 5173;
const previewPort = 4173;

const fail = (scenario, what) => {
  throw new Error(`${scenario}: ${what}`);
};

const chord = async (page, ...parts) => {
  for (const part of parts) {
    await page.keyboard.press(part);
    await page.waitForTimeout(70);
  }
};

const scenarios = [
  {
    name: "opens an issue from the list",
    async run(page) {
      await chord(page, "g", "m");
      await page.waitForSelector(".row");
      await page.locator(".row").first().click();
      await page.waitForSelector(".issue-page");
      const title = await page.title();
      if (!/DSN-\d+/.test(title)) fail(this.name, `the issue tab is "${title}"`);
    },
  },
  {
    name: "files an issue from the composer",
    async run(page) {
      await chord(page, "g", "m");
      await page.waitForSelector(".row");
      await page.keyboard.press("c");
      await page.waitForSelector(".cp-title");
      await page.locator(".cp-title").fill("E2E smoke issue");
      await page.keyboard.press("Control+Enter");
      await page.waitForSelector(".cp-panel", { state: "detached" });
      await page.waitForSelector('.row-title:text-is("E2E smoke issue")');
    },
  },
  {
    name: "switches the list to the board",
    async run(page) {
      await chord(page, "g", "m");
      await page.waitForSelector(".row");
      await chord(page, "Shift+V");
      await page.waitForSelector(".dop");
      await page.locator(".dop-seg-item", { hasText: "Board" }).click();
      await page.keyboard.press("Escape");
      await page.waitForSelector(".board");
      const columns = await page.locator(".board-column, .column").count();
      if (columns < 2) fail(this.name, `only ${columns} columns rendered`);
    },
  },
  {
    name: "sets a due date from the calendar",
    async run(page) {
      await chord(page, "g", "m");
      await page.waitForSelector(".row");
      await page.locator(".row").first().click();
      await page.waitForSelector(".issue-page");
      await chord(page, "Shift+D");
      await page.waitForSelector(".cal-day.today");
      await page.locator(".cal-day.today").click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll(".rail-row")].some((r) => r.textContent?.includes("Today")),
      );
    },
  },
  {
    name: "applies a template to an issue",
    async run(page) {
      await chord(page, "g", "m");
      await page.waitForSelector(".row");
      await page.locator(".row").first().click();
      await page.waitForSelector(".issue-page");
      await chord(page, "Control+Alt+Shift+T");
      await page.waitForSelector(".tpl-panel");
      await page.locator(".tpl-row").first().click();
      await page.waitForFunction(() =>
        (document.querySelector(".issue-body")?.textContent ?? "").includes("What happened"),
      );
    },
  },
  {
    name: "explains every settings page",
    async run(page) {
      await chord(page, "g", "k");
      await page.waitForSelector(".set-list");
      const items = page.locator(".set-list button");
      const count = await items.count();
      if (count < 10) fail(this.name, `only ${count} settings entries`);
      for (let i = 0; i < count; i += 1) {
        const label = (await items.nth(i).innerText()).trim();
        await items.nth(i).click();
        await page.waitForTimeout(120);
        const text = (await page.locator("main.content").innerText()).trim();
        if (text.length < 20) fail(this.name, `${label} has no content`);
      }
    },
  },
  {
    name: "does not offer what is not in Hoopoe",
    async run(page) {
      for (const label of ["Agent", "Automations"]) {
        const items = await page.locator(".rail-item", { hasText: label }).count();
        if (items > 0) fail(this.name, `the sidebar still offers ${label}`);
      }
      await chord(page, "g", "k");
      await page.waitForSelector(".set-list");
      const listed = await page.locator(".set-list").innerText();
      for (const label of ["AI & agents", "Automations", "SLAs", "Pulse"]) {
        if (listed.includes(label)) fail(this.name, `settings still list ${label}`);
      }
      if ((await page.locator(".cm-ask").count()) > 0) fail(this.name, "Ctrl K still offers Ask");
    },
  },
  {
    name: "marks the inbox read",
    async run(page) {
      await chord(page, "g", "i");
      await page.waitForSelector(".inbox");
      const mark = page.getByRole("button", { name: "Mark all as read" });
      if ((await mark.count()) === 0) fail(this.name, "nothing was unread to begin with");
      await mark.click();
      await page.waitForFunction(
        () => !document.body.textContent?.includes(" unread"),
      );
    },
  },
];

const ping = async (at) => {
  try {
    return (await fetch(at)).ok;
  } catch {
    return false;
  }
};

const waitFor = async (at, deadlineMs = 20000) => {
  const start = Date.now();
  while (Date.now() - start < deadlineMs) {
    if (await ping(at)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
};

const capture = async () => {
  // One Vite command per project, so a running dev server is reused.
  let base = null;
  let server = null;
  for (const port of [devPort, previewPort]) {
    const at = `http://localhost:${port}/`;
    if (await ping(at)) {
      base = at;
      break;
    }
  }
  if (!base) {
    const built = spawnSyncBuild();
    if (!built) throw new Error("the build failed");
    server = spawn(
      process.execPath,
      [
        path.join(root, "node_modules", "vite", "bin", "vite.js"),
        "preview",
        "--port",
        String(previewPort),
        "--strictPort",
      ],
      { cwd: root, stdio: "ignore" },
    );
    base = `http://localhost:${previewPort}/`;
    if (!(await waitFor(base))) {
      server.kill();
      throw new Error("the app did not start");
    }
  }

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (e) {
    server?.kill();
    throw new Error(
      `Chromium is not installed for Playwright; run \`npx playwright install chromium\`.\n${e}`,
    );
  }

  let failures = 0;
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    for (const scenario of scenarios) {
      await page.goto(base, { waitUntil: "networkidle" });
      await page.waitForSelector(".app");
      try {
        await scenario.run(page);
        console.log(`ok   ${scenario.name}`);
      } catch (e) {
        failures += 1;
        console.error(`FAIL ${scenario.name}\n     ${e.message}`);
      }
    }
  } finally {
    await browser.close();
    server?.kill();
  }
  if (failures > 0) {
    console.error(`\n${failures} end-to-end check(s) failed`);
    process.exitCode = 1;
  } else {
    console.log(`\n${scenarios.length} end-to-end checks passed`);
  }
};

function spawnSyncBuild() {
  const out = spawnSync(
    process.execPath,
    [path.join(root, "node_modules", "vite", "bin", "vite.js"), "build"],
    { cwd: root, stdio: "inherit" },
  );
  return out.status === 0;
}

await capture();
