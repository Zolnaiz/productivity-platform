/**
 * A guard on the one build setting that can silently break the production web: where it sends its API requests.
 *
 * VITE_API_URL is baked into the bundle at build time. It is either a path on the same site ("/api", the default:
 * nginx and the dev server both pass /api to the backend) or a full address ("https://..."). Anything else is a
 * mistake that only shows once the site is up and every request fails.
 *
 * The mistake that happened: `docker compose build` run from Git Bash. MSYS turns an argument or variable that looks
 * like a Unix path into a Windows one, so "/api" reached the build as "C:/Program Files/Git/api" and the production
 * web asked that for everything. Prefixing the command with MSYS_NO_PATHCONV=1 stops the conversion (docs/DEPLOY.md).
 *
 * vite.config.ts calls this on every `vite build`; apiUrlCheck.test.ts states the rules.
 */

/** Why the value cannot be built with, or null when it can. Unset or empty is fine: the app then uses "/api". */
export const apiUrlProblem = (value: string | undefined): string | null => {
  if (value === undefined || value.trim() === '') return null;
  const url = value.trim();

  if (/^[A-Za-z]:[\\/]/.test(url) || url.includes('Program Files')) {
    return (
      `VITE_API_URL is "${url}", a Windows path: Git Bash converted "/api" while passing it on. ` +
      'Build again with MSYS_NO_PATHCONV=1 in front of the command, or from PowerShell.'
    );
  }

  if (!url.startsWith('/') && !/^https?:\/\//i.test(url)) {
    return `VITE_API_URL is "${url}": it must be a path on this site such as "/api", or an address starting with http:// or https://.`;
  }

  return null;
};

/** Stops the build with the reason when the API address would break the site. */
export const assertBuildableApiUrl = (value: string | undefined) => {
  const problem = apiUrlProblem(value);
  if (problem) throw new Error(problem);
};
