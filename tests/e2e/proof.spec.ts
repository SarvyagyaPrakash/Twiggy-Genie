import { expect, test } from "@playwright/test";

test("proof board link, keyboard tabs, live attack, and 375px layout work without errors", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => consoleErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Run 12 live proofs/i })).toBeVisible();
  await page.getByRole("link", { name: "Try to break it" }).click();
  await expect(page).toHaveURL(/\/proof$/);
  await expect(page.getByRole("heading", { name: /Try to break Twiggy Genie/ })).toBeVisible();

  // Keyboard navigation across tabs
  const tab1 = page.getByRole("tab", { name: /1\. Try to break it/i });
  await tab1.focus();
  await expect(tab1).toBeFocused();
  await page.keyboard.press("ArrowRight");
  const tab2 = page.getByRole("tab", { name: /2\. Where each requirement lives/i });
  await expect(tab2).toBeFocused();
  await expect(page.getByRole("cell", { name: "M1" })).toBeVisible();

  await page.keyboard.press("ArrowRight");
  const tab3 = page.getByRole("tab", { name: /3\. The eval results/i });
  await expect(tab3).toBeFocused();
  await expect(page.getByText("32/40 (80%)")).toBeVisible();
  await expect(page.getByText("What happened on Intent 13")).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await expect(tab1).toBeFocused();

  // Run Attack 1 against the live E2E server
  await page.getByRole("button", { name: /Run attack 1:/i }).click();
  await expect(page.getByText("Blocked as expected").first()).toBeVisible({ timeout: 15000 });

  // 375px mobile width audit across all 3 tabs
  await page.setViewportSize({ width: 375, height: 812 });
  for (const tab of [tab1, tab2, tab3]) {
    await tab.click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow, `Horizontal overflow at 375px on tab ${await tab.innerText()}`).toBe(false);
  }

  expect(consoleErrors).toEqual([]);
});
