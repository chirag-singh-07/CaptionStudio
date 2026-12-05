import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

test.describe("Caption Studio End-to-End Workflow", () => {
  let sampleVideoPath = "";
  let tmpDir = "";

  test.beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "caption-studio-e2e-"));
    sampleVideoPath = path.join(tmpDir, "e2e-sample.mp4");
    execFileSync("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=#1F2229:s=640x360:r=30:d=3",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=520:sample_rate=44100:duration=3",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      sampleVideoPath,
    ]);
  });

  test.afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  });

  test("dashboard -> create project -> upload video -> edit captions & timeline -> persist & export", async ({
    page,
  }) => {
    const projectName = `E2E Creator ${Date.now()}`;
    await page.goto("/dashboard");
    await expect(page.getByText("Caption Studio")).toBeVisible();

    // Create new project
    await page.getByTestId("new-project-btn").click();
    await page.getByLabel("Project name").fill(projectName);
    await page.getByRole("button", { name: "Create & Open Editor" }).click();

    await page.waitForURL(/\/editor\/.+/);
    const editorUrl = page.url();

    // Upload sample video
    const fileInput = page.getByTestId("video-file-input");
    await fileInput.setInputFiles(sampleVideoPath);
    await expect(page.getByText("e2e-sample.mp4")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("640×360")).toBeVisible();

    // Add captions (English + Hinglish + Gujarati)
    await page.getByTestId("add-caption-btn").click();
    const firstTextarea = page.locator("textarea").first();
    await firstTextarea.fill("Guys aaj hum Gujarati શીખીશું");

    await page.getByTestId("add-caption-btn").click();
    const secondTextarea = page.locator("textarea").nth(1);
    await secondTextarea.fill("Second animated line");

    await expect(page.getByText("2 lines")).toBeVisible();

    // Undo / Redo test (first undo reverts text edit, second undo reverts adding 2nd line)
    await page.locator("header").click();
    await page.getByLabel("Undo").click();
    await expect(secondTextarea).toHaveValue("New caption line");
    await page.getByLabel("Undo").click();
    await expect(page.getByText("1 line")).toBeVisible();
    await page.getByLabel("Redo").click();
    await page.getByLabel("Redo").click();
    await expect(page.getByText("2 lines")).toBeVisible();
    await expect(secondTextarea).toHaveValue("Second animated line");

    // Search filter
    await page.getByTestId("caption-search").fill("Gujarati");
    await expect(page.locator("textarea")).toHaveCount(1);
    await page.getByTestId("caption-search").fill("");
    await expect(page.locator("textarea")).toHaveCount(2);

    // Split second caption, then merge back
    await page.getByTitle("Split caption").nth(1).click();
    await expect(page.getByText("3 lines")).toBeVisible();
    await page.getByTitle("Merge with next").nth(1).click();
    await expect(page.getByText("2 lines")).toBeVisible();

    // Switch preset & animation in right sidebar
    await page.getByRole("button", { name: /Neon Glow/i }).click();
    await page.getByRole("tab", { name: "Animate" }).click();
    await page.getByTestId("animation-preset-select").click();
    await page.getByRole("option", { name: "Karaoke Highlight" }).click();
    await page.getByRole("button", { name: "Apply All" }).click();

    // Verify timeline clips rendered, drag clip horizontally, and zoom
    const firstClip = page.locator("[data-clip-id]").first();
    await expect(page.locator("[data-clip-id]")).toHaveCount(2);
    const clipBox = await firstClip.boundingBox();
    if (clipBox) {
      await page.mouse.move(clipBox.x + clipBox.width / 2, clipBox.y + clipBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(clipBox.x + clipBox.width / 2 + 24, clipBox.y + clipBox.height / 2);
      await page.mouse.up();
    }
    await page.getByLabel("Zoom in timeline").click();

    // Save and reload to verify SQLite persistence
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved locally")).toBeVisible({ timeout: 10000 });

    await page.goto(editorUrl);
    await expect(page.getByText("e2e-sample.mp4")).toBeVisible();
    await expect(page.locator("textarea").first()).toHaveValue("Guys aaj hum Gujarati શીખીશું");

    // Verify SRT & VTT export endpoints
    const projectId = editorUrl.split("/editor/")[1];
    const srtRes = await page.request.get(`/api/projects/${projectId}/export/srt`);
    expect(srtRes.ok()).toBe(true);
    const srtText = await srtRes.text();
    expect(srtText).toContain("Guys aaj hum Gujarati શીખીશું");

    const vttRes = await page.request.get(`/api/projects/${projectId}/export/vtt`);
    expect(vttRes.ok()).toBe(true);
    expect(await vttRes.text()).toContain("WEBVTT");

    // Clean up project from dashboard
    await page.goto("/dashboard");
    await expect(page.getByText(projectName)).toBeVisible();
    await page.getByLabel(`Delete ${projectName}`).click();
    await expect(page.getByText(projectName)).not.toBeVisible();
  });
});
