// Colour themes staff can pick in admin Settings. Each name has a matching block in ui.css.
export const THEMES = {green:'#24634f',ocean:'#1f5a8a',terracotta:'#9a4a2f',slate:'#3d4f63',red:'#b42318',pink:'#a23b6b',yellow:'#8a5a00',white:'#1f2937'};
// remember=false is for previews: only a theme loaded from the saved settings is remembered for other pages.
export function applyTheme(name, remember = true) {
  if (!Object.hasOwn(THEMES, name)) return;
  document.documentElement.dataset.theme = name;
  if (remember) try { localStorage.setItem('printhub-theme', name); } catch (e) {}
}
