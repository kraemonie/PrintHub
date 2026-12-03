// Colour themes staff can pick in admin Settings. Each name has a matching block in ui.css.
export const THEMES = {green:'#24634f',ocean:'#1f5a8a',terracotta:'#9a4a2f',slate:'#3d4f63',red:'#b42318',pink:'#a23b6b',yellow:'#8a5a00',white:'#1f2937'};
// Same icon as favicon.svg, with the theme colour as its background.
const icon = c => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${c}"/><g fill="none" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"><path d="M20 24V12h24v12M20 45H12V25h40v20h-8M20 37h24v17H20z"/><path d="M43 31h3"/></g></svg>`);
export function applyTheme(name, remember = true) {
  if (!Object.hasOwn(THEMES, name)) return;
  document.documentElement.dataset.theme = name;
  if (!remember) return;
  document.querySelector('link[rel=icon]')?.setAttribute('href', icon(THEMES[name]));
  try { localStorage.setItem('printhub-theme', name); } catch (e) {}
}
