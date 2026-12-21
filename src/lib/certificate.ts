import type { Certificate } from './types';
import { formatDate } from './format';
import { SCHOOL } from '../components/Brand';

const W = 1600;
const H = 1131;
const NAVY = '#0B2545';
const TURQ = '#0E8F9A';
const MUTED = '#4A5D78';
const DISPLAY = '"Aref Ruqaa", "IBM Plex Sans Arabic", serif';
const SANS = '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: string, family: string, start: number, maxWidth: number): number {
  let size = start;
  ctx.font = `${weight} ${size}px ${family}`;
  while (size > 28 && ctx.measureText(text).width > maxWidth) {
    size -= 4;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  return size;
}

export async function renderCertificate(c: Certificate): Promise<HTMLCanvasElement> {
  try {
    await Promise.all([
      document.fonts.load(`700 90px ${DISPLAY}`),
      document.fonts.load(`600 34px ${SANS}`),
      document.fonts.load(`400 30px ${SANS}`),
    ]);
  } catch {
    /* fall back to system fonts */
  }
  const logo = await loadImage('/brand/almanhal-logo.png');

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 16;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.strokeStyle = TURQ;
  ctx.lineWidth = 3;
  ctx.strokeRect(58, 58, W - 116, H - 116);

  let y = 96;
  if (logo) {
    const lw = 270;
    const lh = (logo.height / logo.width) * lw;
    ctx.drawImage(logo, (W - lw) / 2, y, lw, lh);
    y += lh + 70;
  } else {
    y += 90;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = NAVY;
  ctx.font = `700 84px ${DISPLAY}`;
  ctx.fillText('شهادة إتمام', W / 2, y);
  y += 66;

  ctx.fillStyle = MUTED;
  ctx.font = `400 32px ${SANS}`;
  // issued officially by the school (middle and secondary section)
  for (const line of [`تشهد ${SCHOOL.certificateIssuer}`, 'بأنّ الطالبة']) {
    for (const part of wrap(ctx, line, W - 300)) {
      ctx.fillText(part, W / 2, y);
      y += 46;
    }
  }
  y += 62;

  ctx.fillStyle = TURQ;
  fitFont(ctx, c.student_name, '700', DISPLAY, 96, W - 320);
  ctx.fillText(c.student_name, W / 2, y);
  y += 54;

  ctx.fillStyle = MUTED;
  ctx.font = `500 30px ${SANS}`;
  ctx.fillText(c.grade_label, W / 2, y);
  y += 70;

  ctx.fillStyle = NAVY;
  ctx.font = `600 36px ${SANS}`;
  const games = c.games_title && c.games_title !== c.campaign_title ? c.games_title : null;
  const body = games
    ? `قد أتمّت ألعاب «${games}» ضمن فعاليات ${c.campaign_title}`
    : `قد أتمّت مبادرة «${c.campaign_title}»${c.occasion ? ` ${c.occasion}` : ''}`;
  for (const line of wrap(ctx, body, W - 300)) {
    ctx.fillText(line, W / 2, y);
    y += 52;
  }
  if (c.tagline) {
    ctx.fillStyle = TURQ;
    ctx.font = `700 40px ${DISPLAY}`;
    ctx.fillText(c.tagline, W / 2, y + 4);
    y += 62;
  }
  ctx.fillStyle = NAVY;
  ctx.font = `600 34px ${SANS}`;
  ctx.fillText(`وحصلت على ${c.score} نقطة من ${c.max_score}`, W / 2, y);

  // footer: date (right) and the issuing body (left); no personal signature
  const fy = H - 118;
  ctx.font = `400 26px ${SANS}`;
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'right';
  ctx.fillText('التاريخ', W - 150, fy - 40);
  ctx.textAlign = 'left';
  ctx.fillText('جهة الإصدار', 150, fy - 40);
  ctx.fillStyle = NAVY;
  ctx.font = `600 30px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(formatDate(c.completed_at), W - 150, fy);
  ctx.textAlign = 'left';
  const [issuerSchool, issuerSection] = SCHOOL.certificateIssuer.split(' – ');
  ctx.fillText(issuerSchool, 150, fy);
  if (issuerSection) ctx.fillText(issuerSection, 150, fy + 38);

  ctx.textAlign = 'center';
  ctx.font = `400 22px ${SANS}`;
  ctx.fillStyle = MUTED;
  ctx.direction = 'ltr';
  ctx.fillText(c.code, W / 2, H - 84);
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/png'));
}

/** Share sheet on phones (save to Photos), download elsewhere. */
export async function saveCertificate(canvas: HTMLCanvasElement, filename: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await canvasToBlob(canvas);
  const file = new File([blob], filename, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: 'شهادة إتمام' });
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return 'downloaded';
}
