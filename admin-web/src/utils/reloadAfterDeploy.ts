/**
 * Keeps a tab that was open during a deploy working.
 *
 * Pages are fetched when first opened, from files named by their contents. A deploy replaces those files, so a tab
 * loaded before it asks for one that is gone, and the page ends in the error screen. Vite announces that as
 * `vite:preloadError`; loading the site again gets the new build, at the address the person was going to.
 */
const LAST_RELOAD_KEY = 'reloadedForNewBuild';
const ONCE_PER_MS = 60_000;

/** Whether this tab was reloaded for this a moment ago: then the file is missing for some other reason, and we stop. */
const justReloaded = () => Date.now() - Number(sessionStorage.getItem(LAST_RELOAD_KEY) ?? 0) < ONCE_PER_MS;

export const reloadAfterDeploy = (reload: () => void = () => window.location.reload()) => {
  const onMissingFile = async () => {
    if (justReloaded()) return;
    // Offline, the file is missing too, and reloading would trade the app for the browser's own error page.
    const answers = await fetch('/', { cache: 'no-store' }).then((response) => response.ok, () => false);
    if (!answers || justReloaded()) return;
    sessionStorage.setItem(LAST_RELOAD_KEY, String(Date.now()));
    reload();
  };
  window.addEventListener('vite:preloadError', onMissingFile);
  return () => window.removeEventListener('vite:preloadError', onMissingFile);
};
