import crypto from 'node:crypto';
import { config } from '../config.js';
import { unprocessable } from '../shared/lib/errors.js';
import { putTemp, takeTemp } from '../../../05-redis-and-service-sync/src/kv.js';

// Text captchas rendered as SVG, similar to the ones on IRCTC's login and review pages.
// Each captcha can be checked once and expires after five minutes.
//
// The answer is kept in the shared temporary store: in the microservices the
// user service issues a captcha and the reservation service may be the one that
// checks it (booking review), so it cannot live in one process's memory.

const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TTL_MS = 5 * 60 * 1000;

const rand = (min, max) => min + Math.random() * (max - min);
const colors = ['#1b3a73', '#8a2d0b', '#0f5132', '#5b2a86', '#7a4b00', '#23395d'];

function renderSvg(text) {
  const width = 170;
  const height = 50;
  const noise = Array.from({ length: 6 }, () => {
    const color = colors[Math.floor(Math.random() * colors.length)];
    return `<path d="M${rand(0, 30)} ${rand(5, 45)} Q ${rand(40, 130)} ${rand(0, 50)} ${rand(140, 170)} ${rand(5, 45)}" stroke="${color}" stroke-opacity="0.35" fill="none" stroke-width="${rand(1, 2).toFixed(1)}"/>`;
  }).join('');
  const dots = Array.from({ length: 40 }, () => `<circle cx="${rand(0, width).toFixed(1)}" cy="${rand(0, height).toFixed(1)}" r="${rand(0.5, 1.6).toFixed(1)}" fill="#555" fill-opacity="0.35"/>`).join('');
  const glyphs = [...text]
    .map((ch, i) => {
      const x = 14 + i * 30 + rand(-2, 2);
      const y = 35 + rand(-4, 4);
      const rotate = rand(-20, 20).toFixed(1);
      const color = colors[Math.floor(Math.random() * colors.length)];
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" transform="rotate(${rotate} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${color}" font-family="Verdana, Arial, sans-serif" font-size="${rand(23, 27).toFixed(0)}" font-weight="700">${ch}</text>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#f3f1e7"/>${dots}${noise}${glyphs}</svg>`;
}

export async function createCaptcha() {
  const answer = Array.from({ length: 5 }, () => CHARSET[crypto.randomInt(CHARSET.length)]).join('');
  const captchaId = crypto.randomUUID();
  await putTemp(`captcha:${captchaId}`, answer, TTL_MS);
  const image = `data:image/svg+xml;base64,${Buffer.from(renderSvg(answer)).toString('base64')}`;
  return { captchaId, image, expiresInSeconds: TTL_MS / 1000, ...(config.captchaDebug ? { answer } : {}) };
}

// Reading the answer deletes it, so a captcha is good for exactly one attempt.
export async function verifyCaptcha(captchaId, text) {
  const answer = captchaId ? await takeTemp(`captcha:${captchaId}`) : null;
  if (!answer) {
    throw unprocessable('CAPTCHA_EXPIRED', 'Captcha has expired. Please enter the new captcha.');
  }
  if (String(text ?? '').trim().toUpperCase() !== answer) {
    throw unprocessable('INVALID_CAPTCHA', 'Invalid Captcha. Please try again.');
  }
}
