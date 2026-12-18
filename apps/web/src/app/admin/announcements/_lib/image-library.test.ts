import { readdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { ANNOUNCEMENT_IMAGE_LIBRARY, isPhoneShaped } from './image-library';

const PUBLIC_DIR = path.resolve(__dirname, '../../../../../public');

function rasterFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return rasterFiles(full);
    return /\.(webp|png|jpe?g)$/.test(entry.name) ? [full] : [];
  });
}

describe('ANNOUNCEMENT_IMAGE_LIBRARY', () => {
  it('lists every raster image under public/images with its pixel size', async () => {
    const onDisk = await Promise.all(
      rasterFiles(path.join(PUBLIC_DIR, 'images'))
        .sort()
        .map(async (file) => {
          const { width, height } = await sharp(file).metadata();
          const src = `/${path.relative(PUBLIC_DIR, file).split(path.sep).join('/')}`;
          return { src, width, height };
        })
    );

    const asSource = onDisk
      .map(({ src, width, height }) => `  { src: '${src}', width: ${width}, height: ${height} },\n`)
      .join('');
    expect(
      ANNOUNCEMENT_IMAGE_LIBRARY,
      `public/images changed. Replace the entries of ANNOUNCEMENT_IMAGE_LIBRARY (image-library.ts) with:\n${asSource}`
    ).toEqual(onDisk);
  });
});

describe('isPhoneShaped', () => {
  it('takes a phone screenshot but not a square or a landscape image', () => {
    expect(isPhoneShaped({ width: 540, height: 995 })).toBe(true);
    expect(isPhoneShaped({ width: 960, height: 958 })).toBe(false);
    expect(isPhoneShaped({ width: 1536, height: 1024 })).toBe(false);
  });
});
