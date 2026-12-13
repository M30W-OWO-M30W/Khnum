const { chromium } = require("playwright");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.KHNUM_BROWSER || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on("pageerror", (err) => console.error(err));
    await page.goto(pathToFileURL(resolve("encounter/index.html")).href + "?lab=1");
    await page.evaluate(() => window.khnumLab.ready);
    const files = await page.evaluate(() => window.khnumLab.assets());
    for (const [name, data] of Object.entries(files)) {
      if (!data.startsWith("data:image/webp;base64,")) throw Error("Invalid " + name + " output");
      fs.writeFileSync("encounter/" + name + ".webp", Buffer.from(data.split(",")[1], "base64"));
      console.log("Exported " + name);
    }
    const out = process.env.KHNUM_PREVIEWS;
    if (out) {
      fs.mkdirSync(out, { recursive: true });
      await page.evaluate(() => window.khnumLab.quality("high"));
      const capture = async (name) => {
        await page.evaluate(
          () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
        );
        await page.screenshot({ path: out + "/" + name + ".png", timeout: 90000 });
      };
      await capture("Board");
      await page.click("#inspect", { timeout: 60000 });
      for (const name of ["Alden", "Iria", "Sentinel", "Warden"]) {
        await capture(name);
        await page.click("#next", { timeout: 60000 });
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
