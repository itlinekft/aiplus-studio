/**
 * Exit codes of `npm run studio:admin` (aiplus-exit-codes v1, namespace cli; studio-self-host-mode D6).
 *
 * 0 OK · 1 FAILED (a store or network failure only) · 2 USAGE (every usage or config error) ·
 * 3 UNAVAILABLE (a tool the step needs is not installed: `gh` for `site:language`) ·
 * 6 SIGN_IN_REQUIRED (the tool is there and the person is not signed in to it) ·
 * 4 REFUSED (`first-admin` / `seed-content` on a store that already holds their file, an empty repo) ·
 * 130 INTERRUPTED (Ctrl-C at the password prompt).
 */
export const EXIT = Object.freeze({ OK: 0, FAILED: 1, USAGE: 2, UNAVAILABLE: 3, REFUSED: 4, SIGN_IN_REQUIRED: 6, INTERRUPTED: 130 });

/** A failure the CLI turns into its exit code; `message` is person-facing and holds no secret. */
export class AdminError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AdminError';
    this.code = code;
  }
}
