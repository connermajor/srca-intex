// tests/field/ui.mjs: taps through the field app's screens the way a person would, for the browser tests.
// It finds things by data-* attributes and ids (never by the words on the buttons), so changing a label or the layout does not break the tests.
//   one step per screen: Home -> project -> pillar -> entry type -> numbers (some types) -> photos -> consent (photos or a story) -> Check and Save

/** Wait until the project and business buttons are there (the list loaded or came from the phone's cache). */
export const waitForProjects = (page) => page.waitForFunction(() => document.querySelectorAll('#project-list [data-target]').length > 0);

export async function goHome(page) {
  await page.evaluate(() => { window.location.hash = '#/'; });
  await page.waitForSelector('#go-new');
}

/** Go to the Sync screen and press Send Now once. */
export async function sendNow(page) {
  await page.evaluate(() => { window.location.hash = '#/sync'; });
  await page.click('#send-now');
}

/** Make one large "camera" photo in the page (window.__bigPhoto), like a phone camera would. Returns its size in bytes. */
export async function makeBigPhoto(page) {
  return page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 3000; canvas.height = 2000;
    const ctx = canvas.getContext('2d'); const img = ctx.createImageData(3000, 2000);
    for (let i = 0; i < img.data.length; i += 4) { const v = (Math.random() * 255) | 0; img.data[i] = v; img.data[i + 1] = 255 - v; img.data[i + 2] = (i / 4000) & 255; img.data[i + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    window.__bigPhoto = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.95));
    return window.__bigPhoto.size;
  });
}

/**
 * Record one entry from Home to Saved.
 * @param {{target:string, pillar:string, type:string, metrics?:object, photo?:boolean, consentNames?:string}} entry
 */
export async function recordEntry(page, { target, pillar, type, metrics = {}, photo = false, consentNames = '' }) {
  await goHome(page);
  await page.click('#go-new');
  await page.click(`#project-list [data-target="${target}"]`);
  await page.click(`#pillar-list [data-pillar="${pillar}"]`);
  await page.click(`#type-list [data-type="${type}"]`);
  if (Object.keys(metrics).length) {
    for (const [name, value] of Object.entries(metrics)) await page.fill(`#${name}`, String(value));
    await page.click('#numbers-form [type=submit]');
  }
  await page.waitForSelector('#photos-next');
  if (photo) {
    const before = await page.locator('#photo-list li').count();
    await page.evaluate(() => {
      const input = document.getElementById('photos'); const dt = new DataTransfer();
      dt.items.add(new File([window.__bigPhoto], 'photo.jpg', { type: 'image/jpeg' }));
      input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction((n) => document.querySelectorAll('#photo-list li').length > n, before);
  }
  await page.click('#photos-next');
  if (consentNames) {
    await page.check('#consent'); await page.fill('#consent-names', consentNames);
    await page.click('#consent-form [type=submit]');
  }
  await page.click('#save-entry');
  await page.waitForSelector('#h-saved');
}
