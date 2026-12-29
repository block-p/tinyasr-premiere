import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import { promises as fs } from "node:fs";
const root = await fs.mkdtemp(path.join(os.tmpdir(), "tiny-ui-"));
const server = spawn(process.execPath, ["scripts/standalone.mjs"], {
  env: { ...process.env, TINYASR_HOME: root, PORT: "0" },
});
const url = String((await once(server.stdout, "data"))[0])
  .trim()
  .split(" ")
  .pop();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 960 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.setDefaultTimeout(8000);
  await page.goto(url);
  await page.waitForFunction(
    () => document.querySelector("#overlay").naturalWidth > 0,
  );
  const fonts = page.locator('select[data-prop="font"]');
  assert.equal(await fonts.count(), 1);
  assert.equal(await page.locator("#appFont").count(), 0);
  const uiFont = await page.evaluate(
    () => getComputedStyle(document.body).fontFamily,
  );
  await fonts.selectOption("Vazirmatn");
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.body).fontFamily),
    uiFont,
  );
  await page.locator(".line").nth(2).locator(".token").nth(2).click();
  await page.locator("#word").fill("Adobe");
  await page.click("#correct");
  await page.click("#split");
  await page.click("#undo");
  assert.equal(await page.locator(".line").count(), 4);
  await page.click("#scope button:nth-child(2)");
  await page.click("[title=Pop]");
  await page.fill("#presetName", "Example");
  await page.click("#savePreset");
  await page.waitForFunction(
    () => document.querySelector("#presets").value === "Example",
  );
  await page.waitForFunction(() =>
    document.querySelector("#saved").textContent.endsWith("r5"),
  );
  await page.reload();
  await page.waitForFunction(() => document.body.innerText.includes("Adobe"));
  assert.equal(await fonts.inputValue(), "Vazirmatn");
  await page.setViewportSize({ width: 320, height: 790 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.click("#share");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#write"),
  ]);
  const data = await fs.readFile(await download.path(), "utf8");
  assert.match(data, /Adobe Pro/);
  if (process.env.TEST_SPEECH) {
    const src = path.resolve(process.env.TEST_SPEECH);
    await fs.copyFile(
      path.join(src, "packs/en-ru-uk.tzf.gz"),
      path.join(root, "packs/en-ru-uk.tzf.gz"),
    );
    await page.click("#import");
    await page.setInputFiles("#file", path.join(src, "en.wav"));
    await page.selectOption("#language", "en");
    await page.fill("#placement", "10");
    await page.click("#transcribe");
    await page.waitForFunction(() =>
      document.querySelector("#message").textContent.includes("Transcribed"),
    );
    assert.ok(Number(await page.inputValue("#start")) >= 10000);
  }
  assert.deepEqual(errors, []);
  console.log("Editor, responsive sizing, local persistence and export OK");
} finally {
  await browser.close();
  server.kill();
  await once(server, "exit");
  await fs.rm(root, { recursive: true, force: true });
}
