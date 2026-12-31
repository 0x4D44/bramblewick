import { PERSONAL_DETAILS, type CupPersonalSpec } from '../data/personal';

/**
 * Generates an unmistakable miniature inline SVG for either cup driven directly
 * from `src/data/personal.ts` so visual edits to personal details automatically
 * update every HUD prompt, buff pill, and backup/loading icon.
 */
export function renderCupSvg(spec: CupPersonalSpec, sizePx = 36): string {
  const v = spec.visual;
  const isTall = v.silhouette === 'tall-camp-tin' || v.heightM / Math.max(0.01, v.radiusM) > 2.3;
  const bodyX = isTall ? 13 : 9;
  const bodyY = isTall ? 7 : 15;
  const bodyW = isTall ? 18 : 24;
  const bodyH = isTall ? 31 : 23;
  const bodyRx = isTall ? 2.5 : 5.5;

  const handleSvg =
    v.handleStyle === 'boxy-metal'
      ? `<path d="M${bodyX + bodyW} ${bodyY + 6} H${bodyX + bodyW + 6.5} V${bodyY + bodyH - 7} H${bodyX + bodyW}" fill="none" stroke="${v.rimHex}" stroke-width="3.2" stroke-linejoin="round"/>`
      : `<path d="M${bodyX + bodyW - 1} ${bodyY + 5} C${bodyX + bodyW + 9} ${bodyY + 5}, ${bodyX + bodyW + 9} ${bodyY + bodyH - 5}, ${bodyX + bodyW - 1} ${bodyY + bodyH - 5}" fill="none" stroke="${v.primaryHex}" stroke-width="4" stroke-linecap="round"/>` +
        `<path d="M${bodyX + bodyW - 1} ${bodyY + 5} C${bodyX + bodyW + 9} ${bodyY + 5}, ${bodyX + bodyW + 9} ${bodyY + bodyH - 5}, ${bodyX + bodyW - 1} ${bodyY + bodyH - 5}" fill="none" stroke="#3a2c23" stroke-width="1.2" stroke-linecap="round" opacity="0.35"/>`;

  const stripesSvg = isTall
    ? `<rect x="${bodyX}" y="${bodyY + 7}" width="${bodyW}" height="5" fill="${v.secondaryHex}"/>` +
      `<rect x="${bodyX}" y="${bodyY + 18}" width="${bodyW}" height="5" fill="${v.secondaryHex}"/>`
    : '';

  const motifSvg = renderMotif(v.motif, bodyX + bodyW / 2, bodyY + bodyH / 2 + 1, v.motifPrimaryHex, v.motifDetailHex);

  return `
<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M${bodyX + 5} ${bodyY - 2} Q${bodyX + 3} ${bodyY - 6} ${bodyX + 6} ${bodyY - 8}" stroke="#FFF8EB" stroke-width="1.7" stroke-linecap="round" opacity="0.8"/>
  <path d="M${bodyX + bodyW - 5} ${bodyY - 2} Q${bodyX + bodyW - 3} ${bodyY - 6} ${bodyX + bodyW - 6} ${bodyY - 8}" stroke="#FFF8EB" stroke-width="1.7" stroke-linecap="round" opacity="0.75"/>
  ${handleSvg}
  <rect x="${bodyX}" y="${bodyY}" width="${bodyW}" height="${bodyH}" rx="${bodyRx}" fill="${v.primaryHex}" stroke="#3A2C23" stroke-width="1.5"/>
  ${stripesSvg}
  <rect x="${bodyX - 1}" y="${bodyY}" width="${bodyW + 2}" height="4" rx="2" fill="${v.rimHex}" stroke="#3A2C23" stroke-width="1.2"/>
  ${motifSvg}
</svg>`.trim();
}

function renderMotif(
  motif: CupPersonalSpec['visual']['motif'],
  cx: number,
  cy: number,
  primary: string,
  detail: string,
): string {
  switch (motif) {
    case 'bumblebee':
      return (
        `<ellipse cx="${cx - 2.2}" cy="${cy - 3.6}" rx="2.7" ry="1.8" fill="#FFFFFF" opacity="0.9"/>` +
        `<ellipse cx="${cx + 2.2}" cy="${cy - 3.6}" rx="2.7" ry="1.8" fill="#FFFFFF" opacity="0.9"/>` +
        `<ellipse cx="${cx}" cy="${cy + 0.5}" rx="5.2" ry="3.7" fill="${primary}" stroke="${detail}" stroke-width="1.1"/>` +
        `<line x1="${cx - 1.5}" y1="${cy - 3}" x2="${cx - 1.5}" y2="${cy + 4}" stroke="${detail}" stroke-width="1.4"/>` +
        `<line x1="${cx + 1.5}" y1="${cy - 3}" x2="${cx + 1.5}" y2="${cy + 4}" stroke="${detail}" stroke-width="1.4"/>`
      );
    case 'crooked-rocket':
      return (
        `<g transform="translate(${cx}, ${cy - 2}) rotate(-18)">` +
        `<path d="M0 -5.5 C2.5 -2.5 2.8 1.5 2 4.5 H-2 C-2.8 1.5 -2.5 -2.5 0 -5.5 Z" fill="${detail}" stroke="#233D63" stroke-width="0.9"/>` +
        `<path d="M0 -5.5 L2 -2.5 H-2 Z" fill="${primary}"/>` +
        `<circle cx="0" cy="0" r="1.1" fill="${primary}"/>` +
        `</g>`
      );
    case 'daisy-ring':
      return `<circle cx="${cx}" cy="${cy}" r="3.4" fill="${detail}"/><circle cx="${cx}" cy="${cy}" r="1.8" fill="${primary}"/>`;
    case 'tiny-teapot':
      return `<circle cx="${cx}" cy="${cy}" r="3.6" fill="${primary}" stroke="${detail}" stroke-width="1"/>`;
    case 'stripes-only':
      return '';
  }
}

export function renderHerCupSvg(sizePx = 36): string {
  return renderCupSvg(PERSONAL_DETAILS.herCup, sizePx);
}

export function renderHisCupSvg(sizePx = 36): string {
  return renderCupSvg(PERSONAL_DETAILS.hisCup, sizePx);
}

export function renderSpeakerPortraitSvg(speaker: 'bram' | 'pip' | 'maren', sizePx = 38): string {
  if (speaker === 'pip') {
    return `
<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <circle cx="20" cy="20" r="19" fill="#E8F1E8" stroke="#4D7C66" stroke-width="1.6"/>
  <line x1="20" y1="5" x2="20" y2="11" stroke="#C97D45" stroke-width="2" stroke-linecap="round"/>
  <circle cx="20" cy="4.5" r="2.2" fill="#E5A23C"/>
  <rect x="10" y="11" width="20" height="19" rx="5" fill="#F5EBD6" stroke="#3A2C23" stroke-width="1.5"/>
  <rect x="12" y="10" width="16" height="3.2" rx="1.6" fill="#D48842"/>
  <circle cx="20" cy="20" r="4.8" fill="#3A2C23"/>
  <circle cx="20" cy="20" r="3.2" fill="#F7B84B"/>
  <circle cx="21.2" cy="18.8" r="1.1" fill="#FFF8E7"/>
  <rect x="14" y="26.5" width="12" height="2.4" rx="1" fill="#E3D5B7" transform="rotate(-3 20 27)"/>
</svg>`.trim();
  }

  if (speaker === 'bram') {
    return `
<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <circle cx="20" cy="20" r="19" fill="#F5E9D0" stroke="#93835E" stroke-width="1.6"/>
  <path d="M10 34 C11 27 29 27 30 34" fill="#93835E"/>
  <circle cx="20" cy="18.5" r="8.5" fill="#F4CEB1" stroke="#3A2C23" stroke-width="1.4"/>
  <path d="M11.5 16 C12 9 28 9 28.5 16 C25 13 15 13 11.5 16 Z" fill="#6E4E37"/>
  <circle cx="16.5" cy="18.5" r="2.7" fill="#FFF8EB" stroke="#C98D3E" stroke-width="1.4"/>
  <circle cx="23.5" cy="19.2" r="2.7" fill="#FFF8EB" stroke="#C98D3E" stroke-width="1.4"/>
  <line x1="19.2" y1="18.7" x2="20.8" y2="19" stroke="#C98D3E" stroke-width="1.2"/>
  <circle cx="16.5" cy="18.5" r="1" fill="#3A2C23"/>
  <circle cx="23.5" cy="19.2" r="1" fill="#3A2C23"/>
  <path d="M16.5 23.2 Q20 25.5 23.5 23.2" stroke="#3A2C23" stroke-width="1.4" stroke-linecap="round" fill="none"/>
</svg>`.trim();
  }

  return `
<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <circle cx="20" cy="20" r="19" fill="#FAE9E4" stroke="#C9524A" stroke-width="1.6"/>
  <circle cx="20" cy="9.5" r="4.2" fill="#6B442E"/>
  <rect x="17" y="11" width="6" height="2" rx="1" fill="#7DA88B"/>
  <path d="M10 34 C11 27 29 27 30 34" fill="#C9524A"/>
  <circle cx="20" cy="19" r="8" fill="#F6D2B8" stroke="#3A2C23" stroke-width="1.4"/>
  <circle cx="17" cy="18.5" r="1.1" fill="#3A2C23"/>
  <circle cx="23" cy="18.5" r="1.1" fill="#3A2C23"/>
  <path d="M17.2 22.8 Q20 24.8 22.8 22.8" stroke="#3A2C23" stroke-width="1.4" stroke-linecap="round" fill="none"/>
</svg>`.trim();
}
