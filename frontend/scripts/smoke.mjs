import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const frontendRoot = fileURLToPath(new URL("..", import.meta.url));
const screenshotRoot = path.join(frontendRoot, "smoke-shots");
const baseUrl = process.env.BASE_URL ?? "http://localhost:5173";
const roles = ["people_ops", "recruiting", "hiring_manager", "leadership"];
const routes = [
  { path: "/", name: "home", page: "overview" },
  { path: "/reconciliation", name: "reconciliation", page: "reconciliation" },
  { path: "/candidates", name: "candidates", page: "candidates" },
  { path: "/candidates/C0002", name: "candidate-C0002", page: "candidates" },
  { path: "/hiring-plan", name: "hiring-plan", page: "hiring_plan" },
  { path: "/people", name: "people", page: "people" },
  { path: "/reports", name: "reports", page: "reports" },
  { path: "/sources", name: "sources", page: "sources" },
];
const rolePages = {
  people_ops: ["overview", "reconciliation", "candidates", "hiring_plan", "people", "reports", "sources"],
  recruiting: ["overview", "reconciliation", "candidates", "hiring_plan", "reports"],
  hiring_manager: ["candidates", "hiring_plan"],
  leadership: ["overview", "hiring_plan", "people", "reports"],
};
const viewportSizes = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
];
const failures = [];
let visited = 0;

function reportFailure(role, route, message) {
  failures.push(`${role} ${route}: ${message}`);
}

async function inspectPage(page, role, route) {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

  const url = new URL(route.path, baseUrl);
  url.searchParams.set("as", role);
  url.searchParams.set("manager", "Alex Rivera");
  try {
    await page.goto(url.toString(), {
      waitUntil: "domcontentloaded",
      timeout: 20000,
    });
    await page.waitForLoadState("networkidle", { timeout: 15000 });
  } catch (error) {
    errors.push(`navigation: ${error.message}`);
  }

  const body = await page.locator("body").innerText().catch(() => "");
  if (body.includes("This page failed to render")) {
    errors.push('contains "This page failed to render"');
  }
  visited += 1;
  return { body, errors };
}

const browser = await chromium.launch({ headless: true });
try {
  for (const role of roles) {
    for (const baseRoute of routes) {
      const route =
        role === "hiring_manager" && baseRoute.path === "/candidates/C0002"
          ? { path: "/candidates/C0007", name: "candidate-C0007", page: "candidates" }
          : baseRoute;
      const allowed = rolePages[role].includes(route.page);
      const screenshots = allowed;
      const page = await browser.newPage({ viewport: viewportSizes[0] });
      const { body, errors } = await inspectPage(page, role, route);
      if (!allowed && new URL(page.url()).pathname === route.path) {
        errors.push("denied page did not redirect");
      }
      if (screenshots) {
        await mkdir(screenshotRoot, { recursive: true });
        try {
          await page.screenshot({
            path: path.join(screenshotRoot, `${role}-1280-${route.name}.png`),
            fullPage: true,
          });
          await page.setViewportSize(viewportSizes[1]);
          await page.screenshot({
            path: path.join(screenshotRoot, `${role}-1440-${route.name}.png`),
            fullPage: true,
          });
        } catch (error) {
          errors.push(`screenshot: ${error.message}`);
        }
      }
      if (role === "people_ops" && route.path === "/") {
        for (const expected of ["52", "43"]) {
          if (!body.includes(expected)) {
            errors.push(`missing expected text ${JSON.stringify(expected)}`);
          }
        }
      }
      if (role === "people_ops" && route.path === "/hiring-plan") {
        for (const expected of ["203", "117", "86", "58"]) {
          if (!body.includes(expected)) {
            errors.push(`missing expected text ${JSON.stringify(expected)}`);
          }
        }
      }
      for (const error of errors) reportFailure(role, route.path, error);
      if (errors.length === 0) console.log(`PASS ${role} ${route.path}`);
      await page.close();
    }
  }
} finally {
  await browser.close();
}

console.log(`Smoke visited ${visited} pages and wrote screenshots to ${screenshotRoot}.`);
if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exitCode = 1;
} else {
  console.log("Smoke check passed.");
}
