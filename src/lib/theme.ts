// Light or dark. Saved on this phone only, so each person has their own.
export type Theme = 'auto' | 'light' | 'dark';
const KEY = 'cp.theme'; // index.html reads this too, to avoid a flash of white when opening in dark
const phoneDark = matchMedia('(prefers-color-scheme: dark)');

export const loadTheme = (): Theme => {
  const t = localStorage.getItem(KEY);
  return t === 'light' || t === 'dark' ? t : 'auto';
};

function apply() {
  const t = loadTheme(); const dark = t === 'dark' || (t === 'auto' && phoneDark.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#F2F2F7');
}

export function saveTheme(t: Theme) { localStorage.setItem(KEY, t); apply(); }

export function watchTheme() { apply(); phoneDark.addEventListener('change', apply); }
