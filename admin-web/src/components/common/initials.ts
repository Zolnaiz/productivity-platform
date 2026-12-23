/** Two letters for an avatar: the first of the first two names, else of the email. */
export const initialsOf = (name?: string, email?: string) => {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return (words[0] || email || '?').slice(0, 2).toUpperCase();
};
