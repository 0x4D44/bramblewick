import type { ZoneId } from '../core/types';

export interface AlmanacZoneEntry {
  readonly zoneId: ZoneId;
  readonly label: string;
  readonly cleanPct: number;
  readonly spotlessCount: number;
  readonly totalCount: number;
  readonly unlocked: boolean;
  readonly isCurrent: boolean;
  readonly canFastTravel: boolean;
}

export interface AlmanacAnimalEntry {
  readonly creatureId: string;
  readonly name: string;
  readonly home: string;
  readonly rescued: boolean;
  readonly timesPetted: number;
}

export interface AlmanacCurioEntry {
  readonly curioId: string;
  readonly name: string;
  readonly regionLabel: string;
  readonly found: boolean;
}

export interface AlmanacViewModel {
  readonly overallCleanPct: number;
  readonly mugSwaps: number;
  readonly goldenKettleCharms: number;
  readonly charmPerkNote: string;
  readonly nextStepNote?: string;
  readonly tastedMealsCount: number;
  readonly totalMealsCount: number;
  readonly unlockedSeedsCount: number;
  readonly totalCropsCount: number;
  readonly completedShrinesCount: number;
  readonly totalShrinesCount: number;
  readonly zones: readonly AlmanacZoneEntry[];
  readonly animals: readonly AlmanacAnimalEntry[];
  readonly curios: readonly AlmanacCurioEntry[];
}

export interface AlmanacDrawerCallbacks {
  readonly onFastTravel: (zoneId: ZoneId) => void;
  readonly onClose: () => void;
  readonly onUiTap?: () => void;
}

/**
 * Cosy Farm Almanac & Island Map drawer.
 * Displays regional cleanliness, 1-tap Pip's Signpost fast-travel between
 * unlocked zones/shrines, rescued animals, Porcelain Curio Teacups, tasted
 * Terrible Meals, Golden Kettle Charm perks, and Tea-Cup Swap tally — designed
 * for joyful, zero-stress 10-minute sofa sessions.
 */
export class AlmanacDrawer {
  private readonly backdropEl: HTMLDivElement;
  private readonly summaryEl: HTMLParagraphElement;
  private readonly perkEl: HTMLParagraphElement;
  private readonly nextStepEl: HTMLParagraphElement;
  private readonly zonesListEl: HTMLDivElement;
  private readonly animalsListEl: HTMLDivElement;
  private readonly curiosListEl: HTMLDivElement;
  private readonly callbacks: AlmanacDrawerCallbacks;
  private open = false;

  constructor(parent: HTMLElement, callbacks: AlmanacDrawerCallbacks) {
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'bw-modal-backdrop';
    this.backdropEl.dataset.testid = 'almanac-drawer';
    this.backdropEl.hidden = true;
    this.backdropEl.addEventListener('click', (ev) => {
      if (ev.target === this.backdropEl) {
        this.setOpen(false);
      }
    });

    const drawer = document.createElement('section');
    drawer.className = 'bw-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-label', 'Farm Almanac and Island Map');
    drawer.addEventListener('click', (ev) => ev.stopPropagation());

    const header = document.createElement('div');
    header.className = 'bw-drawer-header';
    const title = document.createElement('h2');
    title.className = 'bw-drawer-title';
    title.textContent = 'Farm Almanac & Map';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'bw-icon-btn';
    closeBtn.dataset.testid = 'almanac-close-btn';
    closeBtn.textContent = 'Done';
    closeBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.setOpen(false);
    });
    header.append(title, closeBtn);

    const body = document.createElement('div');
    body.className = 'bw-drawer-body';

    const overviewSec = document.createElement('section');
    overviewSec.className = 'bw-section';
    const overviewHeading = document.createElement('h3');
    overviewHeading.className = 'bw-section-title';
    overviewHeading.textContent = 'Cosy Progress';
    this.summaryEl = document.createElement('p');
    this.summaryEl.className = 'bw-toast-msg';
    this.summaryEl.dataset.testid = 'almanac-summary';
    this.perkEl = document.createElement('p');
    this.perkEl.className = 'bw-setting-hint';
    this.perkEl.dataset.testid = 'almanac-charm-perk';
    this.nextStepEl = document.createElement('p');
    this.nextStepEl.className = 'bw-almanac-next-tip';
    this.nextStepEl.dataset.testid = 'almanac-next-tip';
    this.nextStepEl.hidden = true;
    overviewSec.append(overviewHeading, this.summaryEl, this.perkEl, this.nextStepEl);

    const zonesSec = document.createElement('section');
    zonesSec.className = 'bw-section';
    const zonesHeading = document.createElement('h3');
    zonesHeading.className = 'bw-section-title';
    zonesHeading.textContent = "Island Map & Pip's Signpost";
    this.zonesListEl = document.createElement('div');
    this.zonesListEl.className = 'bw-card-stack';
    zonesSec.append(zonesHeading, this.zonesListEl);

    const animalsSec = document.createElement('section');
    animalsSec.className = 'bw-section';
    const animalsHeading = document.createElement('h3');
    animalsHeading.className = 'bw-section-title';
    animalsHeading.textContent = 'Rescued Farm Animals';
    this.animalsListEl = document.createElement('div');
    this.animalsListEl.className = 'bw-card-stack';
    animalsSec.append(animalsHeading, this.animalsListEl);

    const curiosSec = document.createElement('section');
    curiosSec.className = 'bw-section';
    const curiosHeading = document.createElement('h3');
    curiosHeading.className = 'bw-section-title';
    curiosHeading.textContent = 'Kitchen Tea-Shelf Curio Teacups';
    this.curiosListEl = document.createElement('div');
    this.curiosListEl.className = 'bw-card-stack';
    curiosSec.append(curiosHeading, this.curiosListEl);

    body.append(overviewSec, zonesSec, animalsSec, curiosSec);
    drawer.append(header, body);
    this.backdropEl.appendChild(drawer);
    parent.appendChild(this.backdropEl);
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(next: boolean): void {
    if (this.open === next) return;
    this.open = next;
    this.backdropEl.hidden = !next;
    if (!next) {
      this.callbacks.onClose();
    }
  }

  public render(model: AlmanacViewModel): void {
    const swapWord = model.mugSwaps === 1 ? 'mug swap' : 'mug swaps';
    this.summaryEl.textContent =
      `Island ${Math.round(model.overallCleanPct)}% clean · 🔔 ${model.goldenKettleCharms} Charms · ` +
      `⛩ ${model.completedShrinesCount}/${model.totalShrinesCount} Shrines · ` +
      `🌱 ${model.unlockedSeedsCount}/${model.totalCropsCount} Crops · ` +
      `🍽 ${model.tastedMealsCount}/${model.totalMealsCount} Meals · ☕ ${model.mugSwaps} ${swapWord}`;
    this.perkEl.textContent = model.charmPerkNote;
    if (model.nextStepNote) {
      this.nextStepEl.textContent = model.nextStepNote;
      this.nextStepEl.hidden = false;
    } else {
      this.nextStepEl.hidden = true;
    }

    // 1. Zones & Fast Travel
    this.zonesListEl.replaceChildren();
    for (const z of model.zones) {
      const card = document.createElement('div');
      card.className = 'bw-item-card';
      card.dataset.testid = `almanac-zone-${z.zoneId}`;

      const top = document.createElement('div');
      top.className = 'bw-item-top';
      const name = document.createElement('span');
      name.className = 'bw-setting-label';
      name.textContent = z.isCurrent ? `${z.label} (Here)` : z.label;
      const badge = document.createElement('span');
      badge.className = 'bw-item-badge';
      badge.textContent = z.unlocked ? `${Math.round(z.cleanPct)}% (${z.spotlessCount}/${z.totalCount})` : 'Locked';
      top.append(name, badge);
      card.appendChild(top);

      if (z.canFastTravel && !z.isCurrent) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bw-small-btn is-primary';
        btn.dataset.testid = `almanac-travel-${z.zoneId}`;
        btn.textContent = `Signpost Travel → ${z.label}`;
        btn.addEventListener('click', () => {
          this.callbacks.onUiTap?.();
          this.setOpen(false);
          this.callbacks.onFastTravel(z.zoneId);
        });
        card.appendChild(btn);
      }
      this.zonesListEl.appendChild(card);
    }

    // 2. Rescued Animals
    this.animalsListEl.replaceChildren();
    for (const a of model.animals) {
      const card = document.createElement('div');
      card.className = 'bw-item-card';
      card.dataset.testid = `almanac-animal-${a.creatureId}`;

      const top = document.createElement('div');
      top.className = 'bw-item-top';
      const name = document.createElement('span');
      name.className = 'bw-setting-label';
      name.textContent = a.rescued ? a.name : 'Grimy Island Critter';
      const badge = document.createElement('span');
      badge.className = 'bw-item-badge';
      badge.textContent = a.rescued ? `♥ ${a.timesPetted} pets` : 'Waiting for a wash';
      top.append(name, badge);

      const sub = document.createElement('span');
      sub.className = 'bw-setting-hint';
      sub.textContent = a.rescued ? `Happy home: ${a.home}` : 'Wash off the gravy to invite home to Bramblewick Farm!';

      card.append(top, sub);
      this.animalsListEl.appendChild(card);
    }

    // 3. Porcelain Curio Teacups
    this.curiosListEl.replaceChildren();
    for (const c of model.curios) {
      const card = document.createElement('div');
      card.className = 'bw-item-card';
      card.dataset.testid = `almanac-curio-${c.curioId}`;

      const top = document.createElement('div');
      top.className = 'bw-item-top';
      const name = document.createElement('span');
      name.className = 'bw-setting-label';
      name.textContent = c.found ? `☕ ${c.name}` : 'Hidden Porcelain Curio';
      const badge = document.createElement('span');
      badge.className = 'bw-item-badge';
      badge.textContent = c.found ? 'On Tea-Shelf ✨' : c.regionLabel;
      top.append(name, badge);
      card.appendChild(top);
      this.curiosListEl.appendChild(card);
    }
  }

  public dispose(): void {
    this.backdropEl.remove();
  }
}
