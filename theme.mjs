// Colour themes staff can pick in admin Settings. Each name has a matching block in ui.css.
export const THEMES = {green:'#24634f',ocean:'#1f5a8a',terracotta:'#9a4a2f',slate:'#3d4f63',red:'#b42318',pink:'#a23b6b',yellow:'#8a5a00',white:'#1f2937'};
export function applyTheme(name) {
  if (!Object.hasOwn(THEMES, name)) return;
  document.documentElement.dataset.theme = name;
  try { localStorage.setItem('printhub-theme', name); } catch (e) {}
}
