import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.join(process.cwd(), "docs", "screenshots");

test("guest tries Genie, sees enforced profile, previews via Quick Order, and confirms order", async ({
  page,
}) => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Twiggy Genie" })).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home.png"), fullPage: true });

  await page.getByRole("link", { name: "Try as guest (20s)" }).click();
  await expect(page).toHaveURL(/\/try$/);

  await page.getByRole("button", { name: "peanut" }).click();
  await page.getByRole("button", { name: "Start guest session" }).click();

  await expect(page).toHaveURL(/\/genie$/);
  await expect(page.getByText("City: Bengaluru")).toBeVisible();
  await expect(page.getByText("Allergens: peanut")).toBeVisible();
  await expect(page.getByText("Picked for right now")).toBeVisible();
  await expect(page.getByText("Weather data by Open-Meteo.com")).toBeVisible();

  // Deterministic clarifying fast-path check
  await page.getByLabel("Message to Genie").fill("something nice");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("button", { name: "Biryani", exact: true })).toBeVisible();

  // Open Quick Order, add dish, preview, capture screenshot, and confirm
  await page.getByRole("button", { name: /Open Quick Order/i }).click();
  await page.getByRole("button", { name: "Find safe food" }).click();
  await expect(page.getByRole("button", { name: "Add & preview" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Add & preview" }).first().click();

  await expect(page.getByText("Order Preview")).toBeVisible();
  await expect(page.getByText("Safety Receipt")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "genie-preview.png"), fullPage: true });

  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(page.getByText(/Confirmed and placed! Order ID:/)).toBeVisible();

  // Mobile 375px layout and heading/accessibility check across all routes
  await page.setViewportSize({ width: 375, height: 812 });
  for (const route of [
    "/genie",
    "/",
    "/try",
    "/orders",
    "/profile",
    "/connect",
    "/login",
    "/signup",
  ]) {
    await page.goto(route);
    await expect(page.locator("h1").first()).toBeVisible();
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasOverflow, `Horizontal overflow on ${route} at 375px`).toBe(false);
  }
});
