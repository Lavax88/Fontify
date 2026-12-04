/**
 * Fontify - Preferences Tab Controller (M3E Expressive)
 * Manages Experimental app font forcing and Appearance (theme scheme & palette variant).
 */

import { store } from '../state/store';
import { fontService } from '../bridge/service';
import { themeManager, type ThemeScheme, type ThemeVariant } from './theme';
import { openExternalUrl } from '../bridge/shell';
import { showToast } from './components/toast';

type SwitchElement = HTMLElement & { checked: boolean; disabled: boolean };
type SelectElement = HTMLElement & { value: string };
type ToggleButtonElement = HTMLElement & { selected?: boolean };

function syncSchemeButtons(group: HTMLElement, activeScheme: ThemeScheme): void {
  group.querySelectorAll<ToggleButtonElement>('.theme-scheme-btn').forEach(btn => {
    const isSelected = btn.getAttribute('data-scheme') === activeScheme;
    btn.classList.toggle('active', isSelected);
    btn.selected = isSelected;
    if (isSelected) {
      btn.setAttribute('selected', '');
    } else {
      btn.removeAttribute('selected');
    }
    btn.setAttribute('aria-pressed', String(isSelected));
  });
}

export function setupPreferencesTab(): void {
  const forceAppsSwitch = document.getElementById('toggle-force-apps') as SwitchElement | null;
  const schemeGroup = document.getElementById('pref-theme-scheme-group');
  const variantSelect = document.getElementById('pref-theme-variant') as SelectElement | null;

  if (forceAppsSwitch) {
    forceAppsSwitch.checked = Boolean(store.getState().status.force_apps_enabled);

    forceAppsSwitch.addEventListener('change', async () => {
      const targetState = Boolean(forceAppsSwitch.checked);
      forceAppsSwitch.disabled = true;
      try {
        await fontService.setForceAppsEnabled(targetState);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        forceAppsSwitch.checked = !targetState;
        showToast(msg || 'Failed to update preference.');
      } finally {
        forceAppsSwitch.disabled = false;
      }
    });

    store.subscribe(
      s => Boolean(s.status.force_apps_enabled),
      enabled => {
        if (!forceAppsSwitch.disabled) {
          forceAppsSwitch.checked = Boolean(enabled);
        }
      }
    );
  }

  if (schemeGroup) {
    syncSchemeButtons(schemeGroup, themeManager.getScheme());
    schemeGroup.addEventListener('click', (e: Event) => {
      const target = (e.target as HTMLElement | null)?.closest<ToggleButtonElement>('.theme-scheme-btn');
      if (!target) return;
      const next = target.getAttribute('data-scheme') as ThemeScheme | null;
      if (!next) return;
      themeManager.setScheme(next);
      syncSchemeButtons(schemeGroup, themeManager.getScheme());
    });
  }

  if (variantSelect) {
    variantSelect.value = themeManager.getVariant();
    variantSelect.addEventListener('change', () => {
      const next = variantSelect.value as ThemeVariant;
      if (next) {
        themeManager.setVariant(next);
      }
    });
  }

  const creditsCarousel = document.getElementById('credits-carousel');
  if (creditsCarousel) {
    creditsCarousel.addEventListener('click', (e: Event) => {
      const link = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a.credit-icon-link');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href) return;
      e.preventDefault();
      void openExternalUrl(href);
    });
  }
}
