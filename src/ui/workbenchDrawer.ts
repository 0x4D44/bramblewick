import type { GadgetId, GadgetTier } from '../core/types';

export interface WorkbenchGadgetCardModel {
  readonly gadgetId: GadgetId;
  readonly name: string;
  readonly bramOriginalName: string;
  readonly description: string;
  readonly unlocked: boolean;
  readonly tier: GadgetTier;
  readonly maxTier: GadgetTier;
  readonly actionLabel: string;
  readonly costSummary: string;
  readonly canAfford: boolean;
  readonly maxed: boolean;
}

export interface WorkbenchSpruceUpCardModel {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly dewCost: number;
  readonly unlocked: boolean;
  readonly canAfford: boolean;
}

export interface WorkbenchViewModel {
  readonly sparkleDew: number;
  readonly brassCogs: number;
  readonly cropSummary: string;
  readonly gadgets: readonly WorkbenchGadgetCardModel[];
  readonly spruceUps: readonly WorkbenchSpruceUpCardModel[];
}

export interface WorkbenchDrawerCallbacks {
  readonly onCraftOrUpgradeGadget: (gadgetId: GadgetId) => void;
  readonly onUnlockSpruceUp: (spruceUpId: string) => void;
  readonly onClose: () => void;
  readonly onUiTap?: () => void;
}

/**
 * Storybook Workbench drawer for fixing & upgrading Bram's contraptions into
 * zero-fail gadgets (Brass Nozzle Mk I-II, Suds Cannon Mk I-II) and spending
 * Sparkle Dew on cosy Farm Spruce-Ups.
 */
export class WorkbenchDrawer {
  private readonly backdropEl: HTMLDivElement;
  private readonly resourcesEl: HTMLParagraphElement;
  private readonly gadgetsListEl: HTMLDivElement;
  private readonly spruceUpsListEl: HTMLDivElement;
  private readonly callbacks: WorkbenchDrawerCallbacks;
  private open = false;

  constructor(parent: HTMLElement, callbacks: WorkbenchDrawerCallbacks) {
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'bw-modal-backdrop';
    this.backdropEl.dataset.testid = 'workbench-drawer';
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
    drawer.setAttribute('aria-label', "Bram's Tinkering Workbench");
    drawer.addEventListener('click', (ev) => ev.stopPropagation());

    const header = document.createElement('div');
    header.className = 'bw-drawer-header';
    const title = document.createElement('h2');
    title.className = 'bw-drawer-title';
    title.textContent = "Bram's Workbench";
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'bw-icon-btn';
    closeBtn.dataset.testid = 'workbench-close-btn';
    closeBtn.textContent = 'Done';
    closeBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.setOpen(false);
    });
    header.append(title, closeBtn);

    const body = document.createElement('div');
    body.className = 'bw-drawer-body';

    this.resourcesEl = document.createElement('p');
    this.resourcesEl.className = 'bw-controls-note';
    this.resourcesEl.dataset.testid = 'workbench-resources';

    const gadgetSec = document.createElement('section');
    gadgetSec.className = 'bw-section';
    const gadgetHeading = document.createElement('h3');
    gadgetHeading.className = 'bw-section-title';
    gadgetHeading.textContent = 'Gadgets & Upgrades (Zero-Fail)';
    this.gadgetsListEl = document.createElement('div');
    this.gadgetsListEl.className = 'bw-card-stack';
    gadgetSec.append(gadgetHeading, this.gadgetsListEl);

    const spruceSec = document.createElement('section');
    spruceSec.className = 'bw-section';
    const spruceHeading = document.createElement('h3');
    spruceHeading.className = 'bw-section-title';
    spruceHeading.textContent = 'Cosy Farm Spruce-Ups';
    this.spruceUpsListEl = document.createElement('div');
    this.spruceUpsListEl.className = 'bw-card-stack';
    spruceSec.append(spruceHeading, this.spruceUpsListEl);

    body.append(this.resourcesEl, gadgetSec, spruceSec);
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

  public render(model: WorkbenchViewModel): void {
    this.resourcesEl.textContent = `💧 ${model.sparkleDew} Sparkle Dew · ⚙ ${model.brassCogs} Brass Cogs${model.cropSummary ? ` · ${model.cropSummary}` : ''}`;

    this.gadgetsListEl.replaceChildren();
    for (const item of model.gadgets) {
      const card = document.createElement('div');
      card.className = 'bw-item-card';
      card.dataset.testid = `workbench-gadget-${item.gadgetId}`;

      const top = document.createElement('div');
      top.className = 'bw-item-top';
      const name = document.createElement('span');
      name.className = 'bw-setting-label';
      name.textContent = item.unlocked ? `${item.name} · Mk ${item.tier}` : item.name;
      const badge = document.createElement('span');
      badge.className = 'bw-item-badge';
      badge.textContent = item.maxed ? 'Maxed ✨' : item.unlocked ? `Next: Mk ${item.tier + 1}` : 'Prototype';
      top.append(name, badge);

      const bramSub = document.createElement('span');
      bramSub.className = 'bw-setting-hint';
      bramSub.textContent = `Bram called it: "${item.bramOriginalName}"`;

      const desc = document.createElement('p');
      desc.className = 'bw-toast-msg';
      desc.textContent = item.description;

      card.append(top, bramSub, desc);

      if (!item.maxed) {
        const cost = document.createElement('span');
        cost.className = 'bw-setting-hint';
        cost.textContent = `Needs: ${item.costSummary}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `bw-action-btn${item.canAfford ? ' is-primary' : ''}`;
        btn.dataset.testid = `workbench-craft-${item.gadgetId}`;
        btn.disabled = !item.canAfford;
        btn.textContent = item.actionLabel;
        btn.addEventListener('click', () => {
          this.callbacks.onUiTap?.();
          this.callbacks.onCraftOrUpgradeGadget(item.gadgetId);
        });
        card.append(cost, btn);
      }

      this.gadgetsListEl.appendChild(card);
    }

    this.spruceUpsListEl.replaceChildren();
    for (const sp of model.spruceUps) {
      const card = document.createElement('div');
      card.className = 'bw-item-card';
      card.dataset.testid = `workbench-spruce-${sp.id}`;

      const top = document.createElement('div');
      top.className = 'bw-item-top';
      const name = document.createElement('span');
      name.className = 'bw-setting-label';
      name.textContent = sp.name;
      const badge = document.createElement('span');
      badge.className = 'bw-item-badge';
      badge.textContent = sp.unlocked ? 'Installed ✨' : `💧 ${sp.dewCost} Dew`;
      top.append(name, badge);

      const desc = document.createElement('p');
      desc.className = 'bw-toast-msg';
      desc.textContent = sp.description;

      card.append(top, desc);

      if (!sp.unlocked) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `bw-action-btn${sp.canAfford ? ' is-warm' : ''}`;
        btn.dataset.testid = `workbench-spruce-btn-${sp.id}`;
        btn.disabled = !sp.canAfford;
        btn.textContent = sp.canAfford ? `Build for ${sp.dewCost} Dew` : `Need ${sp.dewCost} Dew`;
        btn.addEventListener('click', () => {
          this.callbacks.onUiTap?.();
          this.callbacks.onUnlockSpruceUp(sp.id);
        });
        card.append(btn);
      }

      this.spruceUpsListEl.appendChild(card);
    }
  }

  public dispose(): void {
    this.backdropEl.remove();
  }
}
