import type { CropId, MealId } from '../core/types';

export interface TerribleMealCardModel {
  readonly mealId: MealId;
  readonly cropId: CropId;
  readonly cropName: string;
  readonly cropOwned: number;
  readonly grandName: string;
  readonly visualLook: string;
  readonly pipNote: string;
  readonly buffLabel: string;
  readonly tasted: boolean;
  readonly active: boolean;
}

export interface MealsDrawerCallbacks {
  readonly onCookMeal: (mealId: MealId) => void;
  readonly onClose: () => void;
  readonly onUiTap?: () => void;
}

/**
 * Bram's Kitchen Counter — Terrible Meals drawer.
 * Feed harvested crops to Bram for his hilariously alarming AI gastronomy dishes,
 * deadpan Pip tasting notes, and genuinely useful 3-minute buffs that stack cleanly
 * alongside Proper Cuppa!
 */
export class MealsDrawer {
  private readonly backdropEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly callbacks: MealsDrawerCallbacks;
  private open = false;

  constructor(parent: HTMLElement, callbacks: MealsDrawerCallbacks) {
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'bw-modal-backdrop';
    this.backdropEl.dataset.testid = 'meals-drawer';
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
    drawer.setAttribute('aria-label', "Bram's Terrible Meals");
    drawer.addEventListener('click', (ev) => ev.stopPropagation());

    const header = document.createElement('div');
    header.className = 'bw-drawer-header';
    const title = document.createElement('h2');
    title.className = 'bw-drawer-title';
    title.textContent = "Bram's AI Kitchen";
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'bw-icon-btn';
    closeBtn.dataset.testid = 'meals-close-btn';
    closeBtn.textContent = 'Done';
    closeBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.setOpen(false);
    });
    header.append(title, closeBtn);

    const body = document.createElement('div');
    body.className = 'bw-drawer-body';

    const intro = document.createElement('p');
    intro.className = 'bw-controls-note';
    intro.textContent =
      'Hand Bram a fresh garden crop and he will beam with pride preparing an alarming dish with a cosy 3-minute buff (stacks happily with Proper Cuppa!).';

    this.listEl = document.createElement('div');
    this.listEl.className = 'bw-card-stack';

    body.append(intro, this.listEl);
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

  public render(meals: readonly TerribleMealCardModel[]): void {
    this.listEl.replaceChildren();
    for (const meal of meals) {
      const card = document.createElement('div');
      card.className = 'bw-item-card';
      card.dataset.testid = `meal-card-${meal.mealId}`;

      const top = document.createElement('div');
      top.className = 'bw-item-top';
      const title = document.createElement('span');
      title.className = 'bw-setting-label';
      title.textContent = meal.grandName;
      const badge = document.createElement('span');
      badge.className = 'bw-item-badge';
      badge.textContent = meal.active ? 'Active ✨' : meal.tasted ? 'Tasted ✓' : 'New!';
      top.append(title, badge);

      const look = document.createElement('p');
      look.className = 'bw-toast-msg';
      look.textContent = meal.visualLook;

      const pip = document.createElement('span');
      pip.className = 'bw-setting-hint';
      pip.textContent = `Pip: "${meal.pipNote}"`;

      const buff = document.createElement('span');
      buff.className = 'bw-meal-buff-tag';
      buff.textContent = `✨ 3 min: ${meal.buffLabel}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bw-action-btn${meal.cropOwned > 0 ? ' is-primary' : ''}`;
      btn.dataset.testid = `meal-cook-${meal.mealId}`;
      btn.disabled = meal.cropOwned <= 0;
      btn.textContent =
        meal.cropOwned > 0
          ? `Cook with 1 ${meal.cropName} (${meal.cropOwned} in basket)`
          : `Harvest ${meal.cropName} in the garden first`;
      btn.addEventListener('click', () => {
        this.callbacks.onUiTap?.();
        this.callbacks.onCookMeal(meal.mealId);
      });

      card.append(top, look, pip, buff, btn);
      this.listEl.appendChild(card);
    }
  }

  public dispose(): void {
    this.backdropEl.remove();
  }
}
