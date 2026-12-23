/**
 * A list this person may not read, as no rows instead of a failed page.
 *
 * A viewer may open the home page, the projects and their own profile, but not the expenses or the hours those pages
 * also ask for. Asked for together, one refusal left the whole page saying it could not load. Only a refusal counts:
 * a server that is down is not an empty list, and the page still has to say so.
 */
import { errorCodeOf } from '../i18n/apiError';

export const ifAllowed = <T>(request: Promise<T[]>): Promise<T[]> =>
  request.catch((error) => {
    if (errorCodeOf(error) !== 'ACCESS_DENIED') throw error;

    return [];
  });
