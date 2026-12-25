/**
 * Text somebody is still writing, kept in this tab until it is saved.
 *
 * Another page opened for a moment, a reload, a save the server refused: on return the words are there. They are kept
 * in session storage, so they end with the sign-in they belong to (services/api.ts empties it) and go nowhere else.
 */
const key = (name: string) => `draft:${name}`;

export const readDraft = <T>(name: string): T | null => {
  try {
    return JSON.parse(sessionStorage.getItem(key(name)) || 'null') as T | null;
  } catch {
    return null;
  }
};

export const keepDraft = (name: string, value: unknown) => {
  try {
    sessionStorage.setItem(key(name), JSON.stringify(value));
  } catch {
    // Storage blocked or full: the text is still on screen, only not kept past it.
  }
};

export const dropDraft = (name: string) => {
  try {
    sessionStorage.removeItem(key(name));
  } catch {
    // Nothing was kept.
  }
};
