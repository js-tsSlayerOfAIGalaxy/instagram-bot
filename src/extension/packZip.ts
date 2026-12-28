import JSZip from 'jszip';
import { BROWSER_META, ExtensionConfig, TargetBrowser } from './types';
import { generateExtensionFiles } from './generator';

/**
 * Generates crisp cobalt-and-white Cadence PNG icons on an offscreen canvas
 * so the downloaded Manifest V3 extension loads cleanly into Edge, Chrome,
 * and Firefox with zero missing icon warnings.
 */
async function renderIconPng(size: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const r = Math.round(size * 0.22);
  ctx.fillStyle = '#0F62FE';
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(size - r, 0);
  ctx.quadraticCurveTo(size, 0, size, r);
  ctx.lineTo(size, size - r);
  ctx.quadraticCurveTo(size, size, size - r, size);
  ctx.lineTo(r, size);
  ctx.quadraticCurveTo(0, size, 0, size - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.5, size * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.22, size * 0.64);
  ctx.bezierCurveTo(
    size * 0.36,
    size * 0.22,
    size * 0.62,
    size * 0.78,
    size * 0.78,
    size * 0.36
  );
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(size * 0.78, size * 0.36, Math.max(1.4, size * 0.085), 0, Math.PI * 2);
  ctx.fill();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode icon PNG'));
    }, 'image/png');
  });
}

export async function downloadExtensionZip(
  cfg: ExtensionConfig,
  target: TargetBrowser = 'edge'
): Promise<void> {
  const meta = BROWSER_META[target];
  const zip = new JSZip();
  const root = zip.folder(meta.folderName);
  if (!root) throw new Error('Could not initialize zip archive');

  const files = generateExtensionFiles(cfg, target);
  for (const file of files) {
    root.file(file.path, file.content);
  }

  const iconsFolder = root.folder('icons');
  if (iconsFolder) {
    const [icon16, icon48, icon128] = await Promise.all([
      renderIconPng(16),
      renderIconPng(48),
      renderIconPng(128),
    ]);
    iconsFolder.file('icon16.png', icon16);
    iconsFolder.file('icon48.png', icon48);
    iconsFolder.file('icon128.png', icon128);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = meta.zipName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
