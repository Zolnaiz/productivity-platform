/**
 * For a page's reads that failed, where the page has nothing of its own to add.
 *
 * services/unreadData.ts has already noted the failure, and the layout's NotReadNotice says above every page that some
 * information did not arrive and offers to read it again. Without a catch the same failure also surfaces as an
 * unhandled error, and is reported to the error tracker as if the page had broken.
 */
export const saidByNotice = (): undefined => undefined;
