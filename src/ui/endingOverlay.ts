import { PERSONAL_DETAILS } from '../data/personal';
import { renderHerCupSvg, renderHisCupSvg, renderSpeakerPortraitSvg } from './cupIcons';

export interface EndingViewModel {
  readonly overallCleanPct: number;
  readonly spotlessSurfaces: number;
  readonly totalSurfaces: number;
  readonly rescuedAnimalsCount: number;
  readonly totalAnimalsCount: number;
  readonly goldenKettleCharms: number;
  readonly totalShrinesCount: number;
  readonly curiosFoundCount: number;
  readonly totalCuriosCount: number;
  readonly mealsTastedCount: number;
  readonly mugSwaps: number;
}

export interface EndingOverlayCallbacks {
  readonly onKeepPlaying: () => void;
  readonly onUiTap?: () => void;
}

function renderHonestSoupPotSvg(size = 56): string {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M22 18c0-4 3-6 2-10M32 16c0-4 3-6 2-10M42 18c0-4 3-6 2-10" stroke="#F7E3B5" stroke-width="2.6" stroke-linecap="round"/>
      <ellipse cx="32" cy="27" rx="19" ry="5.5" fill="#EDE2BE" stroke="#3A2C23" stroke-width="2.4"/>
      <path d="M13 27v14c0 9 8.5 15 19 15s19-6 19-15V27" fill="#C96A42" stroke="#3A2C23" stroke-width="2.5"/>
      <path d="M8 31h5v7H8c-2 0-3-1.6-3-3.5S6 31 8 31ZM56 31h-5v7h5c2 0 3-1.6 3-3.5S58 31 56 31Z" fill="#D98B4C" stroke="#3A2C23" stroke-width="2.2"/>
      <circle cx="25" cy="27" r="2.2" fill="#7FB880"/>
      <circle cx="34" cy="28" r="2.4" fill="#F2D478"/>
      <circle cx="40" cy="26.5" r="2" fill="#7FB880"/>
    </svg>
  `;
}

/**
 * Illustrated Storybook Ending & Postcard Credits Overlay.
 * Celebrates Bram serving Honest Leek & Potato Soup (zero AI!) and handing
 * Maren Her Mint-Green Bee Mug first try, shows her real Bramblewick journey
 * postcard, and returns seamlessly to Keep Playing post-ending mode.
 */
export class EndingOverlay {
  private readonly backdropEl: HTMLDivElement;
  private readonly stepTagEl: HTMLSpanElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly artEl: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly nextBtnEl: HTMLButtonElement;
  private readonly keepPlayingBtnEl: HTMLButtonElement;
  private readonly callbacks: EndingOverlayCallbacks;

  private open = false;
  private pageIndex = 0;
  private model: EndingViewModel | null = null;

  constructor(parent: HTMLElement, callbacks: EndingOverlayCallbacks) {
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'bw-ending-backdrop';
    this.backdropEl.dataset.testid = 'ending-overlay';
    this.backdropEl.hidden = true;

    const card = document.createElement('section');
    card.className = 'bw-ending-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', 'Bramblewick Ending Storybook');
    card.addEventListener('click', (ev) => ev.stopPropagation());

    this.stepTagEl = document.createElement('span');
    this.stepTagEl.className = 'bw-ending-tag';

    this.titleEl = document.createElement('h2');
    this.titleEl.className = 'bw-ending-title';

    this.artEl = document.createElement('div');
    this.artEl.className = 'bw-ending-art';

    this.bodyEl = document.createElement('div');
    this.bodyEl.className = 'bw-ending-body';

    const footer = document.createElement('div');
    footer.className = 'bw-ending-actions';

    this.nextBtnEl = document.createElement('button');
    this.nextBtnEl.type = 'button';
    this.nextBtnEl.className = 'bw-action-btn is-warm';
    this.nextBtnEl.dataset.testid = 'ending-next-btn';
    this.nextBtnEl.textContent = 'Turn Page →';
    this.nextBtnEl.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.pageIndex = Math.min(2, this.pageIndex + 1);
      this.renderCurrentPage();
    });

    this.keepPlayingBtnEl = document.createElement('button');
    this.keepPlayingBtnEl.type = 'button';
    this.keepPlayingBtnEl.className = 'bw-action-btn is-primary';
    this.keepPlayingBtnEl.dataset.testid = 'ending-keep-playing-btn';
    this.keepPlayingBtnEl.textContent = 'Keep Playing Bramblewick ✨';
    this.keepPlayingBtnEl.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.close();
      this.callbacks.onKeepPlaying();
    });

    footer.append(this.nextBtnEl, this.keepPlayingBtnEl);
    card.append(this.stepTagEl, this.titleEl, this.artEl, this.bodyEl, footer);
    this.backdropEl.appendChild(card);
    parent.appendChild(this.backdropEl);
  }

  public isOpen(): boolean {
    return this.open;
  }

  public show(model: EndingViewModel): void {
    this.model = model;
    this.pageIndex = 0;
    this.open = true;
    this.backdropEl.hidden = false;
    this.renderCurrentPage();
  }

  public close(): void {
    if (!this.open) return;
    this.open = false;
    this.backdropEl.hidden = true;
  }

  public dispose(): void {
    this.backdropEl.remove();
  }

  private renderCurrentPage(): void {
    const m = this.model;
    if (!m) return;

    this.bodyEl.replaceChildren();

    if (this.pageIndex === 0) {
      this.stepTagEl.textContent = 'Storybook Finale · Page 1 of 3';
      this.titleEl.textContent = 'Honest Soup & The Right Mug';
      this.artEl.innerHTML = `${renderHerCupSvg(54)}${renderHonestSoupPotSvg(58)}${renderHisCupSvg(52)}`;

      const p1 = document.createElement('p');
      p1.className = 'bw-ending-lead';
      p1.textContent =
        `Sunday Roast 2.0 sits quietly unplugged with a daisy in its spout. On the warm range simmers ` +
        `Bram’s Honest Leek & Potato Soup — made by hand, zero algorithms, zero flying gravy.`;

      const p2 = document.createElement('p');
      p2.className = 'bw-ending-quote';
      p2.textContent =
        `Bram sets down two steaming mugs — and hands you your ${PERSONAL_DETAILS.herCup.shortLabel} ` +
        `on the very first try. "Didn't even need a smart sensor this time, love."`;

      const p3 = document.createElement('p');
      p3.className = 'bw-ending-sub';
      p3.textContent = `Pip clinks a tiny teaspoon in approval. "Tea temperature: optimal. Company: irreplaceable."`;

      this.bodyEl.append(p1, p2, p3);
      this.nextBtnEl.hidden = false;
      this.nextBtnEl.textContent = 'Read Farm Postcard →';
      return;
    }

    if (this.pageIndex === 1) {
      this.stepTagEl.textContent = 'Postcard from Bramblewick · Page 2 of 3';
      this.titleEl.textContent = 'Your Island Keepsake';
      this.artEl.innerHTML = `${renderSpeakerPortraitSvg('maren', 48)}${renderSpeakerPortraitSvg('bram', 48)}${renderSpeakerPortraitSvg('pip', 48)}`;

      const grid = document.createElement('div');
      grid.className = 'bw-ending-stats';
      grid.dataset.testid = 'ending-postcard-stats';

      const swapWord = m.mugSwaps === 1 ? 'Mug Swap' : 'Mug Swaps';
      const stats: readonly [string, string][] = [
        ['Island Gleam', `${Math.round(m.overallCleanPct)}% (${m.spotlessSurfaces}/${m.totalSurfaces})`],
        ['Farm Friends', `${m.rescuedAnimalsCount}/${m.totalAnimalsCount} Rescued`],
        ['Kettle Charms', `${m.goldenKettleCharms}/${m.totalShrinesCount} Shrines`],
        ['Tea-Shelf Curios', `${m.curiosFoundCount}/${m.totalCuriosCount} Teacups`],
        ['Terrible Meals', `${m.mealsTastedCount} Tasted`],
        ['Tea Ritual', `${m.mugSwaps} ${swapWord}`],
      ];

      for (const [label, value] of stats) {
        const tile = document.createElement('div');
        tile.className = 'bw-ending-stat-tile';
        const l = document.createElement('span');
        l.className = 'bw-setting-hint';
        l.textContent = label;
        const v = document.createElement('span');
        v.className = 'bw-setting-label';
        v.textContent = value;
        tile.append(l, v);
        grid.appendChild(tile);
      }

      const note = document.createElement('p');
      note.className = 'bw-ending-sub';
      note.textContent =
        'Every rescued animal now lives happily in your sunny Farmstead Yard, and every teacup sparkles on the Kitchen shelf.';

      this.bodyEl.append(grid, note);
      this.nextBtnEl.hidden = false;
      this.nextBtnEl.textContent = 'Credits & Keep Playing →';
      return;
    }

    this.stepTagEl.textContent = 'With Love · Page 3 of 3';
    this.titleEl.textContent = 'Thank You for Playing Bramblewick';
    this.artEl.innerHTML = `${renderHerCupSvg(56)}${renderHonestSoupPotSvg(56)}`;

    const p1 = document.createElement('p');
    p1.className = 'bw-ending-lead';
    p1.textContent =
      'Built for cosy sofa evenings, warm tea in the right mug, shiny copper kettles, and zero rushing.';
    const p2 = document.createElement('p');
    p2.className = 'bw-ending-sub';
    p2.textContent =
      'Your island stays wide open — keep playing at your own pace to polish every last corner, pet all 16 farm friends, collect every teacup, and clink mugs for a Proper Cuppa whenever you like!';

    this.bodyEl.append(p1, p2);
    this.nextBtnEl.hidden = true;
  }
}
