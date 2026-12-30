/**
 * Fontify - Application Bootstrap Entrypoint (M3E Expressive)
 */

import './ui/m3e';
import './styles/style.css';

import { fontService } from './bridge/service';
import { themeManager } from './ui/theme';
import { setupOverviewTab } from './ui/overview';
import { setupBrowseTab } from './ui/browse';
import { setupCustomizeTab } from './ui/customize';
import { setupEmojiTab } from './ui/emoji';
import { setupPreferencesTab } from './ui/preferences';
import { initNavigation } from './ui/navigation';

async function reconcileDiskStatus(): Promise<void> {
  try {
    await fontService.refreshStatus();
  } catch (err) {
    console.warn('Background status sync error:', err);
  }
}

function markAppReady(): void {
  document.documentElement.classList.add('app-ready');
}

async function revealAppWhenSettled(): Promise<void> {
  const appTheme = document.getElementById('app-theme') as (HTMLElement & { updateComplete?: Promise<unknown> }) | null;
  if (appTheme?.updateComplete) {
    try {
      await appTheme.updateComplete;
    } catch (_) {}
  }

  if (typeof requestAnimationFrame === 'function') {
    await new Promise<void>(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  }

  markAppReady();
}

function init(): void {
  try {
    themeManager.init();
    setupOverviewTab();
    setupBrowseTab();
    setupCustomizeTab();
    setupEmojiTab();
    setupPreferencesTab();
    initNavigation();
  } finally {
    void revealAppWhenSettled();
  }

  void reconcileDiskStatus();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
