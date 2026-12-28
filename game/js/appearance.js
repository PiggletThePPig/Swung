import {
  COLOR_ITEMS, HAT_ITEMS,
  getColorInfo, getHatInfo,
  isItemUnlocked, getUnlockHowText, escapeHtml,
} from './util.js';

// =========================================================================
// Change Appearance Screen
// - Left: Live 3D rotatable character preview (equipped items only)
// - Right: Flat grid — unlocked items first (hover reveals how you earned
//   each one), locked mystery items behind a padlock emblem with zero hints
//   and zero previewing!
// =========================================================================
export class AppearanceUI {
  constructor(opts) {
    this.getBest = opts.getBest;
    this.getAchievements = opts.getAchievements || (() => ({}));
    this.getProfile = opts.getProfile;
    this.onEquip = opts.onEquip;       // (color, hat) => saves & rebuilds avatar
    this.onPreview = opts.onPreview;   // (color, hat) => updates 3D avatar
    this.onClickSfx = opts.onClickSfx || (() => {});
    this.onLockedSfx = opts.onLockedSfx || (() => {});
    this.onClose = opts.onClose || (() => {});

    this.isOpen = false;
    this.activeTab = 'colors'; // 'colors' | 'hats'
    this.autoSpin = true;
    this.previewYaw = Math.PI + 0.35;
    this.dragging = false;
    this.lastX = 0;

    this.el = document.getElementById('appearance');
    this.stageEl = document.getElementById('appStage');
    this.spinBtn = document.getElementById('appSpinBtn');
    this.closeBtn = document.getElementById('appCloseBtn');
    this.doneBtn = document.getElementById('appDoneBtn');
    this.tabColors = document.getElementById('appTabColors');
    this.tabHats = document.getElementById('appTabHats');
    this.listEl = document.getElementById('appList');
    this.bestPill = document.getElementById('appBestPill');
    this.countPill = document.getElementById('appCountPill');
    this.capTitle = document.getElementById('appCapTitle');
    this.capDesc = document.getElementById('appCapDesc');
    this.hoverBar = document.getElementById('appHoverBar');
    this.hoverText = document.getElementById('appHoverText');
    this.menuSummary = document.getElementById('appearanceSummary');

    this.bindEvents();
    this.updateMenuSummary();
  }

  bindEvents() {
    this.closeBtn.onclick = () => this.close();
    this.doneBtn.onclick = () => this.close();
    this.tabColors.onclick = () => { this.onClickSfx(); this.setTab('colors'); };
    this.tabHats.onclick = () => { this.onClickSfx(); this.setTab('hats'); };
    this.spinBtn.onclick = () => {
      this.onClickSfx();
      this.autoSpin = !this.autoSpin;
      this.spinBtn.classList.toggle('is-active', this.autoSpin);
      this.spinBtn.textContent = this.autoSpin ? '⟳ Spin: ON' : '⟳ Spin: OFF';
    };
    window.addEventListener('keydown', e => {
      if (this.isOpen && e.key === 'Escape') { e.preventDefault(); this.close(); }
    });

    // Interactive 360° drag-to-orbit on the open live 3D stage (mouse & touch)
    const startDrag = x => { this.dragging = true; this.lastX = x; this.stageEl.classList.add('dragging'); };
    const moveDrag = x => {
      if (!this.dragging) return;
      const dx = x - this.lastX;
      this.lastX = x;
      this.previewYaw += dx * 0.014;
    };
    const endDrag = () => {
      if (!this.dragging) return;
      this.dragging = false;
      this.stageEl.classList.remove('dragging');
    };

    this.stageEl.addEventListener('mousedown', e => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      startDrag(e.clientX);
    });
    window.addEventListener('mousemove', e => moveDrag(e.clientX));
    window.addEventListener('mouseup', endDrag);

    this.stageEl.addEventListener('touchstart', e => {
      if (e.target.closest('button')) return;
      if (e.touches && e.touches.length === 1) startDrag(e.touches[0].clientX);
    }, { passive: true });
    window.addEventListener('touchmove', e => {
      if (this.dragging && e.touches && e.touches.length === 1) moveDrag(e.touches[0].clientX);
    }, { passive: true });
    window.addEventListener('touchend', endDrag);
    window.addEventListener('touchcancel', endDrag);
  }

  open() {
    const p = this.getProfile();
    this.previewYaw = Math.PI + 0.35;
    this.isOpen = true;
    this.el.classList.remove('hidden');
    this.onPreview(p.color, p.hat);
    this.render();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.classList.add('hidden');
    const p = this.getProfile();
    this.onPreview(p.color, p.hat);
    this.updateMenuSummary();
    this.onClose();
  }

  setTab(tab) {
    this.activeTab = tab;
    this.tabColors.classList.toggle('is-active', tab === 'colors');
    this.tabHats.classList.toggle('is-active', tab === 'hats');
    this.showDefaultHover();
    this.renderList();
  }

  tick(dt) {
    if (!this.isOpen) return;
    if (this.autoSpin && !this.dragging) {
      this.previewYaw += dt * 0.72;
    }
  }

  getUnlockCounts() {
    const best = this.getBest();
    const achs = this.getAchievements();
    const uCols = COLOR_ITEMS.filter(c => isItemUnlocked(c, best, achs)).length;
    const uHats = HAT_ITEMS.filter(h => isItemUnlocked(h, best, achs)).length;
    return { uCols, totCols: COLOR_ITEMS.length, uHats, totHats: HAT_ITEMS.length };
  }

  updateMenuSummary() {
    if (!this.menuSummary) return;
    const p = this.getProfile();
    const cInfo = getColorInfo(p.color);
    const hInfo = getHatInfo(p.hat);
    const { uCols, totCols, uHats, totHats } = this.getUnlockCounts();
    const dotBorder = cInfo.hex === '#000000' ? 'border:1.5px solid #b79cff;' : 'border:1.5px solid #fff;';
    const dotBg = cInfo.rainbow ? 'conic-gradient(#ff5e9c,#ffd93d,#52ff9a,#38e8ff,#a86cff,#ff5e9c)' : cInfo.hex;
    this.menuSummary.innerHTML =
      `<span class="sum-dot" style="background:${dotBg};${dotBorder}"></span>${escapeHtml(cInfo.name)} · ${hInfo.icon} ${escapeHtml(hInfo.name)} · <b>${uCols + uHats}/${totCols + totHats}</b>`;
  }

  setHoverInfo(item, unlocked) {
    if (!this.hoverBar || !this.hoverText) return;
    const iconEl = this.hoverBar.querySelector('.app-hover-icon');
    this.hoverBar.classList.remove('is-unlocked', 'is-locked');
    if (!item) {
      if (iconEl) iconEl.textContent = '✨';
      this.hoverText.textContent = 'Hover an unlocked item to see how you earned it.';
      return;
    }
    if (!unlocked) {
      this.hoverBar.classList.add('is-locked');
      if (iconEl) iconEl.textContent = '🔒';
      this.hoverText.innerHTML = `<b>???</b> — Mystery unlock`;
      return;
    }
    this.hoverBar.classList.add('is-unlocked');
    if (iconEl) iconEl.textContent = '🏆';
    const how = getUnlockHowText(item);
    this.hoverText.innerHTML = `<b>${escapeHtml(item.name)}</b> — <span class="how-lbl">${escapeHtml(how)}</span>`;
  }

  showDefaultHover() {
    const p = this.getProfile();
    const item = this.activeTab === 'colors' ? getColorInfo(p.color) : getHatInfo(p.hat);
    this.setHoverInfo(item, true);
  }

  render() {
    const best = Math.floor(this.getBest() || 0);
    const { uCols, totCols, uHats, totHats } = this.getUnlockCounts();
    this.bestPill.textContent = `BEST ${best.toLocaleString('en-US')}m`;
    this.countPill.textContent = `${uCols + uHats}/${totCols + totHats} unlocked`;
    this.tabColors.textContent = `🎨 Colors (${uCols}/${totCols})`;
    this.tabHats.textContent = `🎩 Hats (${uHats}/${totHats})`;
    this.tabColors.classList.toggle('is-active', this.activeTab === 'colors');
    this.tabHats.classList.toggle('is-active', this.activeTab === 'hats');

    this.renderCaption();
    this.showDefaultHover();
    this.renderList();
    this.updateMenuSummary();
  }

  renderCaption() {
    const p = this.getProfile();
    const cInfo = getColorInfo(p.color);
    const hInfo = getHatInfo(p.hat);
    const dotBorder = cInfo.hex === '#000000' ? 'border:2px solid #b79cff;' : 'border:2px solid #fff;';
    const dotBg = cInfo.rainbow ? 'conic-gradient(#ff5e9c,#ffd93d,#52ff9a,#38e8ff,#a86cff,#ff5e9c)' : cInfo.hex;
    this.capTitle.innerHTML =
      `<span class="cap-dot" style="background:${dotBg};${dotBorder}"></span> ${escapeHtml(cInfo.name)} &nbsp;·&nbsp; ${hInfo.icon} ${escapeHtml(hInfo.name)}`;
    this.capDesc.textContent = hInfo.desc;
  }

  renderList() {
    const best = Math.floor(this.getBest() || 0);
    const achs = this.getAchievements();
    const prof = this.getProfile();
    this.listEl.innerHTML = '';

    const rawItems = this.activeTab === 'colors' ? COLOR_ITEMS : HAT_ITEMS;
    // Flat grid: all unlocked items cleanly first, then locked mystery tiles right after!
    const unlockedItems = [];
    const lockedItems = [];
    for (const item of rawItems) {
      if (isItemUnlocked(item, best, achs)) unlockedItems.push(item);
      else lockedItems.push(item);
    }
    const ordered = [...unlockedItems, ...lockedItems];

    const grid = document.createElement('div');
    grid.className = this.activeTab === 'colors' ? 'app-color-grid' : 'app-hat-grid';

    for (const item of ordered) {
      const unlocked = isItemUnlocked(item, best, achs);
      const btn = document.createElement('button');
      btn.type = 'button';

      if (this.activeTab === 'colors') {
        const isEq = unlocked && prof.color.toLowerCase() === item.hex.toLowerCase();
        const hasGlow = unlocked && !!item.glow;
        const isRainbow = unlocked && !!item.rainbow;
        btn.className = 'app-card app-color-card'
          + (isEq ? ' is-equipped' : '')
          + (hasGlow ? ' is-prestige' : '')
          + (isRainbow ? ' is-rainbow' : '')
          + (unlocked ? '' : ' locked');
        btn.dataset.id = item.hex;
        if (hasGlow) btn.style.setProperty('--glow-col', item.glow);

        const swClass = 'app-swatch' + (item.noReflect ? ' is-void' : '') + (item.metallic ? ' is-gold' : '') + (hasGlow ? ' is-glow' : '') + (isRainbow ? ' is-rainbow-swatch' : '');
        const fillStyle = item.rainbow
          ? 'background:conic-gradient(#ff5e9c,#ffd93d,#52ff9a,#38e8ff,#a86cff,#ff5e9c)'
          : `background:${item.hex}`;
        btn.innerHTML =
          `<span class="${swClass}">` +
            `<span class="app-swatch-fill" style="${fillStyle}"></span>` +
            (unlocked ? '' : '<span class="lock-emblem"><span>🔒</span></span>') +
          `</span>` +
          `<span class="app-card-label">${unlocked ? escapeHtml(item.name) : '???'}</span>`;

        btn.title = unlocked ? `${item.name} — ${getUnlockHowText(item)}` : '??? (Locked)';
      } else {
        const isEq = unlocked && prof.hat === item.id;
        const hasGlow = unlocked && !!item.glow;
        const isRainbow = unlocked && !!item.rainbow;
        btn.className = 'app-card app-hat-card'
          + (isEq ? ' is-equipped' : '')
          + (hasGlow ? ' is-prestige' : '')
          + (isRainbow ? ' is-rainbow' : '')
          + (unlocked ? '' : ' locked');
        btn.dataset.id = item.id;
        if (hasGlow) btn.style.setProperty('--glow-col', item.glow);

        btn.innerHTML =
          `<span class="app-hat-icon">` +
            `<span class="app-hat-glyph">${item.icon}</span>` +
            (unlocked ? '' : '<span class="lock-emblem"><span>🔒</span></span>') +
          `</span>` +
          `<span class="app-card-label">${unlocked ? escapeHtml(item.name) : '???'}</span>`;

        btn.title = unlocked ? `${item.name} — ${getUnlockHowText(item)}` : '??? (Locked)';
      }

      btn.onmouseenter = () => this.setHoverInfo(item, unlocked);
      btn.onfocus = () => this.setHoverInfo(item, unlocked);
      btn.onmouseleave = () => this.showDefaultHover();

      btn.onclick = () => {
        if (!unlocked) {
          // Strictly NO previewing locked items! Shake the tile & show mystery notice only.
          this.onLockedSfx();
          this.setHoverInfo(item, false);
          btn.classList.remove('lock-shake');
          void btn.offsetWidth;
          btn.classList.add('lock-shake');
          return;
        }
        this.onClickSfx();
        if (this.activeTab === 'colors') {
          this.onEquip(item.hex, prof.hat);
        } else {
          this.onEquip(prof.color, item.id);
        }
        this.render();
        this.setHoverInfo(item, true);
      };

      grid.appendChild(btn);
    }

    this.listEl.appendChild(grid);
  }
}
