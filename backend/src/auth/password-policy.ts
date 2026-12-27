/** How long a new password may be. Signing in is not held to it: passwords chosen under the old minimum (6) still work. */
export const PASSWORD_MIN = 8;

/** bcrypt reads 72 bytes and ignores the rest, so anything longer would be cut without a word. */
export const PASSWORD_MAX = 72;
