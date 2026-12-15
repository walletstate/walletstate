// Renders the icons in public/ from the brand files in ../design/brand. Run `npm run icons` after changing them.
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const brand = new URL('../../design/brand/', import.meta.url);
const out = new URL('../public/', import.meta.url);

const browser = await chromium.launch();
const page = await browser.newPage();

async function png(source, size) {
  const svg = await readFile(new URL(source, brand), 'utf8');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  return page.screenshot({ omitBackground: true });
}

/** An ICO file that holds PNG images: a 6-byte header, a 16-byte entry per image, then the images. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size, at);
    header.writeUInt8(size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map(({ data }) => data)]);
}

const save = (name, data) => writeFile(new URL(name, out), data);

await copyFile(new URL('favicon.svg', brand), new URL('favicon.svg', out));
const tabs = [];
for (const size of [16, 32, 48]) tabs.push({ size, data: await png('favicon.svg', size) });
await save('favicon.ico', ico(tabs));
await save('apple-touch-icon.png', await png('app-icon-full.svg', 180));
for (const size of [192, 512]) {
  await save(`icon-${size}.png`, await png('app-icon.svg', size));
  await save(`icon-maskable-${size}.png`, await png('app-icon-full.svg', size));
}
await browser.close();
