import { expectHydrated } from '../support/checks';
import { expect, test } from '../support/fixtures';

// How four pages look, on a phone and a desk (#405): what no other test sees, such as a color or a gap. The 3D harbor has
// none, since each graphics card draws it a little differently. `docs/runbooks/updating-visual-baselines.md` has the rules.
test.use({ webgl: false });

test.beforeEach(() => {
  test.skip(!process.env.CI, 'the pictures are drawn on Linux in CI: other systems draw letters differently');
  test.skip(!['chromium-1280', 'chromium-pixel-7'].includes(test.info().project.name), 'one phone, one desk');
});

for (const [name, path, fullPage] of [
  ['plain', './plain/', true],
  ['project', './projects/asktrace/', true],
  ['not-found', './404.html', false],
  ['flat-map', './', false],
] as const)
  test(`${name} looks as it did`, async ({ page }) => {
    await page.goto(path);
    if (name === 'flat-map') await expectHydrated(page);
    // The version and the commit change with every build.
    await page.evaluate(() => {
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const { currentNode: text } = texts;
        if (text.parentElement?.closest('header, footer'))
          text.nodeValue = (text.nodeValue ?? '')
            .replace(/v\d+\.\d+\.\d+/, 'v0.0.0')
            .replace(/\(\w{3,7}\)/, '(0000000)');
      }
    });
    // Pictures below the fold load only once they're near the window.
    await page.evaluate(async () => {
      for (const img of document.images) img.loading = 'eager';
      await Promise.all([...document.images].map((img) => img.decode().catch(() => undefined)));
      await document.fonts.ready;
    });
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage });
  });
