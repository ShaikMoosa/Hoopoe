#!/usr/bin/env node
/**
 * Screenshot parity against the reference captures.
 *
 *   node scripts/parity.mjs            capture, then compare with the baseline
 *   node scripts/parity.mjs capture    only write parity/shots/*.png
 *   node scripts/parity.mjs compare    only compare what was captured
 *
 * The app is rendered in the browser build at 1920x1032: that build keeps the
 * workspace in memory, so a run never touches the person's store, and the
 * browser is headless, so it never takes focus. The reference folder defaults
 * to ../reference; set HOOPOE_REFERENCE or pass --reference <dir> to move it.
 * Chromium comes from `npx playwright install chromium`.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const command = args.find((a) => ["capture", "compare", "all"].includes(a)) ?? "all";
const noBuild = args.includes("--no-build");
const refFlag = args.indexOf("--reference");
const referenceDir = path.resolve(
  refFlag >= 0 ? args[refFlag + 1] : (process.env.HOOPOE_REFERENCE ?? path.join(root, "..", "reference")),
);
const shotDir = path.join(root, "parity", "shots");
const baselineFile = path.join(root, "parity", "baseline.json");
const port = 4173;
const devPort = 5173;

const chord = async (page, ...parts) => {
  for (const part of parts) {
    await page.keyboard.press(part);
    await page.waitForTimeout(70);
  }
};

/** One entry per captured screen. `prepare` drives the app the way a person
 *  would, with the same shortcuts. */
const SCREENS = [
  {
    name: "issue-list",
    reference: "17-team-issues.png",
    prepare: async (page) => {
      await chord(page, "g", "m");
      await page.waitForSelector(".row");
    },
  },
  {
    name: "board",
    reference: "29-board-view.png",
    prepare: async (page) => {
      await chord(page, "Shift+V");
      await page.waitForSelector(".dop");
      await page.locator(".dop-seg-item", { hasText: "Board" }).click();
      await page.keyboard.press("Escape");
      await page.waitForSelector(".board");
    },
  },
  {
    name: "issue-detail",
    reference: "19-issue-detail.png",
    prepare: async (page) => {
      await chord(page, "g", "m");
      await page.waitForSelector(".row");
      await page.locator(".row").first().click();
      await page.waitForSelector(".issue-page");
    },
  },
  {
    name: "inbox",
    reference: "06-inbox.png",
    prepare: async (page) => {
      await chord(page, "g", "i");
      await page.waitForSelector(".inbox");
    },
  },
  {
    name: "projects",
    reference: "08-projects.png",
    prepare: async (page) => {
      await chord(page, "g", "p");
      await page.waitForSelector(".cell-name");
    },
  },
  {
    name: "project-overview",
    reference: "32-project-overview.png",
    prepare: async (page) => {
      await chord(page, "g", "p");
      await page.waitForSelector(".cell-name");
      await page.locator(".cell-name").first().click();
      await page.waitForSelector(".project-rail");
    },
  },
  {
    name: "project-activity",
    reference: "33-project-activity.png",
    prepare: async (page) => {
      await chord(page, "g", "p");
      await page.waitForSelector(".cell-name");
      await page.locator(".cell-name").first().click();
      await page.waitForSelector(".project-rail");
      await page.getByRole("button", { name: "Activity", exact: true }).click();
      await page.waitForTimeout(250);
    },
  },
  {
    name: "command-menu",
    reference: "04-command-palette.png",
    prepare: async (page) => {
      await page.keyboard.press("Control+k");
      await page.waitForSelector(".cm-panel");
    },
  },
  {
    name: "display-options",
    reference: "28-display-options.png",
    prepare: async (page) => {
      await chord(page, "Shift+V");
      await page.waitForSelector(".dop");
    },
  },
];

const ping = async (at) => {
  try {
    const res = await fetch(at);
    return res.ok;
  } catch {
    return false;
  }
};

const waitForServer = async (at, deadlineMs = 20000) => {
  const start = Date.now();
  while (Date.now() - start < deadlineMs) {
    if (await ping(at)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
};

async function capture() {
  fs.mkdirSync(shotDir, { recursive: true });
  // Vite allows one command per project, so a running dev server is reused;
  // otherwise the built app is served by preview.
  let baseUrl = null;
  let server = null;
  for (const p of [devPort, port]) {
    const at = `http://localhost:${p}/`;
    if (await ping(at)) {
      baseUrl = at;
      console.log(`using the server already running at ${at}`);
      break;
    }
  }
  if (!baseUrl) {
    if (!noBuild) {
      const built = spawnSync(
        process.execPath,
        [path.join(root, "node_modules", "vite", "bin", "vite.js"), "build"],
        { cwd: root, stdio: "inherit" },
      );
      if (built.status !== 0) throw new Error("the build failed");
    }
    server = spawn(
      process.execPath,
      [
        path.join(root, "node_modules", "vite", "bin", "vite.js"),
        "preview",
        "--port",
        String(port),
        "--strictPort",
      ],
      { cwd: root, stdio: "ignore" },
    );
    baseUrl = `http://localhost:${port}/`;
    if (!(await waitForServer(baseUrl))) throw new Error("the preview server did not start");
  }
  try {
    let browser;
    try {
      browser = await chromium.launch({ headless: true });
    } catch (e) {
      throw new Error(
        `Chromium is not installed for Playwright; run \`npx playwright install chromium\`.\n${e}`,
      );
    }
    const page = await browser.newPage({
      viewport: { width: 1920, height: 1032 },
      deviceScaleFactor: 1,
    });
    for (const screen of SCREENS) {
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      await page.waitForSelector(".app");
      await screen.prepare(page);
      await page.waitForTimeout(350);
      const file = path.join(shotDir, `${screen.name}.png`);
      await page.screenshot({ path: file });
      console.log(`captured ${screen.name} -> ${path.relative(root, file)}`);
    }
    await browser.close();
  } finally {
    server?.kill();
  }
}

function compare() {
  if (!fs.existsSync(referenceDir)) {
    console.log(`reference folder not found at ${referenceDir}; skipping comparison`);
    return 0;
  }
  const baseline = fs.existsSync(baselineFile)
    ? JSON.parse(fs.readFileSync(baselineFile, "utf8"))
    : null;
  const scores = {};
  let failures = 0;
  console.log("\nscreen              score   reference");
  for (const screen of SCREENS) {
    const shot = path.join(shotDir, `${screen.name}.png`);
    const ref = path.join(referenceDir, screen.reference);
    if (!fs.existsSync(shot)) {
      console.log(`${screen.name.padEnd(20)} MISSING  ${screen.reference}`);
      failures += 1;
      continue;
    }
    if (!fs.existsSync(ref)) {
      console.log(`${screen.name.padEnd(20)} no capture  ${screen.reference}`);
      continue;
    }
    const out = spawnSync("python", [path.join(referenceDir, "compare.py"), ref, shot], {
      encoding: "utf8",
    });
    const m = /overall pixels differing:\s*([\d.]+)%/.exec(out.stdout ?? "");
    if (out.error || out.status !== 0 || !m) {
      console.log(`${screen.name.padEnd(20)} unreadable  ${screen.reference}`);
      failures += 1;
      continue;
    }
    const score = Math.round((100 - Number(m[1])) * 10) / 10;
    scores[screen.name] = score;
    const before = baseline?.[screen.name];
    const drop = before !== undefined ? Math.round((before - score) * 10) / 10 : 0;
    const flag = drop > 1 ? `  DROP from ${before}` : "";
    if (drop > 1) failures += 1;
    console.log(`${screen.name.padEnd(20)} ${String(score).padStart(5)}%  ${screen.reference}${flag}`);
  }
  if (!baseline) {
    fs.mkdirSync(path.dirname(baselineFile), { recursive: true });
    fs.writeFileSync(baselineFile, `${JSON.stringify(scores, null, 2)}\n`, "utf8");
    console.log(`\nbaseline written to ${path.relative(root, baselineFile)}`);
  }
  return failures;
}

try {
  if (command === "capture" || command === "all") await capture();
  if (command === "compare" || command === "all") {
    const failures = compare();
    if (failures > 0) {
      console.error(`\n${failures} screen(s) dropped against the baseline`);
      process.exitCode = 1;
    }
  }
} catch (e) {
  console.error(String(e?.message ?? e));
  process.exitCode = 1;
}
