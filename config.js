// Firebase web settings are served from Vercel environment variables by /api/public-config.
export const CFG = await fetch('/api/public-config').then(async r => {
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(data.error || 'Site configuration is unavailable. Reload to retry.');
  return data;
});
