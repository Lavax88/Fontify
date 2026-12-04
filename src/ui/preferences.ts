/**
 * Fontify - Preferences Tab Controller (M3E Expressive)
 * Manages Experimental app font forcing, Appearance (theme scheme & Material color variant),
 * and Credits links.
 */

import { store } from '../state/store';
import { fontService } from '../bridge/service';
import { themeManager, type ThemeScheme, type ThemeVariant } from './theme';
import { showToast } from './components/toast';

type SwitchElement = HTMLElement & { checked: boolean; disabled: boolean };
type SelectElement = HTMLElement & { value: string };

export function setupPreferencesTab(): void {
  const forceAppsSwitch = document.getElementById('toggle-force-apps') as SwitchElement | null;
  const schemeSelect = document.getElementById('pref-theme-scheme') as SelectElement | null;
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

  if (schemeSelect) {
    schemeSelect.value = themeManager.getScheme();
    schemeSelect.addEventListener('change', () => {
      const next = schemeSelect.value as ThemeScheme;
      if (next) {
        themeManager.setScheme(next);
      }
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
}
