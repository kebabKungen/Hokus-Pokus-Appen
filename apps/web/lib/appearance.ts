import { colorsForAppearance, cssVariables, type Appearance } from '@hpq/ui';

const KEY = 'hpq.appearance';
/** Färdiga CSS-variabler; läses av skriptet i layout.tsx före första renderingen. */
export const APPEARANCE_CSS_KEY = 'hpq.appearanceCss';

export const isDefaultAppearance = (a: Appearance | null | undefined) => !a || (a.preset === 'standard' && !a.primary && !a.background);

function systemMode(): 'light' | 'dark' {
  const t = document.documentElement.dataset.theme;
  if (t === 'light' || t === 'dark') return t;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Lägger det valda utseendet som CSS-variabler på <html> och minns det i webbläsaren. */
export function applyAppearance(a: Appearance | null | undefined): void {
  const root = document.documentElement;
  try {
    if (isDefaultAppearance(a)) {
      root.style.cssText = '';
      localStorage.removeItem(KEY);
      localStorage.removeItem(APPEARANCE_CSS_KEY);
      return;
    }
    const r = colorsForAppearance(a, systemMode());
    const css = `${cssVariables(r.colors).replace(/\n/g, ' ')} color-scheme: ${r.mode}; --c-backdrop: ${r.backdrop ?? r.colors.bg};`;
    root.style.cssText = css;
    localStorage.setItem(KEY, JSON.stringify(a));
    localStorage.setItem(APPEARANCE_CSS_KEY, css);
  } catch {
    // localStorage kan saknas (privat läge); utseendet gäller då bara den här sidan.
  }
}

export function storedAppearance(): Appearance | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Appearance) : null;
  } catch {
    return null;
  }
}
