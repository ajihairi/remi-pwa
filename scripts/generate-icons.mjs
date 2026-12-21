import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = path.join(projectRoot, 'public', 'icons');
const sourceSvg = path.join(iconsDir, 'icon.svg');
const sizes = [192, 512];

async function main() {
  const svg = await readFile(sourceSvg);
  await mkdir(iconsDir, { recursive: true });

  for (const size of sizes) {
    const outFile = path.join(iconsDir, `icon-${size}.png`);
    await sharp(svg, { density: Math.max(72, size * 2) })
      .resize(size, size)
      .png()
      .toFile(outFile);
    console.log(`Generated ${path.relative(projectRoot, outFile)} (${size}x${size})`);
  }
}

main().catch((error) => {
  console.error('Failed to generate PWA icons:', error);
  process.exitCode = 1;
});
