// Key-looking values: the privacy scan, the config validator and log redaction use the same list.
// Prefix-less assignments (B6): a well-known secret name bound to a literal value. The quoted
// forms cover code/JSON (any name case); the bare forms cover env-style text (ALL-CAPS name, "="
// only), so a variable reference such as `apiKey = process.env.X` never matches. Placeholder
// values (your-..., xxxx, ****, <...>, example/dummy...) are excluded by lookahead.
export const SECRET_RES = [
    /\bsk-[A-Za-z0-9_-]{20,}/,
    /\bgh[pousr]_[A-Za-z0-9]{20,}/,
    /\bgithub_pat_[A-Za-z0-9_]{20,}/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}/,
    /\bAIza[0-9A-Za-z_-]{35}\b/,
    /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
    /\b(?:api[-_]?key|secret[-_]?key|access[-_]?token|auth[-_]?token|client[-_]?secret|private[-_]?key)\b["']?\s*[:=]\s*(["'])(?!your[-_]|x{4,}|[*]{3,}|<|placeholder|example|dummy)[A-Za-z0-9_\-+/=]{12,}\1/i,
    /\b(?:token|secret)\b["']?\s*[:=]\s*(["'])(?!your[-_]|x{4,}|[*]{3,}|<|placeholder|example|dummy)[A-Za-z0-9_\-+/=]{16,}\1/i,
    /\b(?:API[-_]?KEY|SECRET[-_]?KEY|ACCESS[-_]?TOKEN|AUTH[-_]?TOKEN|CLIENT[-_]?SECRET|PRIVATE[-_]?KEY|TOKEN|SECRET)\s*=\s*(?!your[-_]|x{4,}|[*]{3,}|<|placeholder|example|dummy)[A-Za-z0-9_\-+/=]{16,}/,
    /\bBearer\s+(?!your[-_]|x{4,}|[*]{3,}|<|placeholder|example|dummy)[A-Za-z0-9_\-.+/=]{10,}/,
    /(?:^|[^\p{L}0-9_])[\p{L}0-9_-]*?(?:password|passwd|passphrase|pwd|parola|sifre|şifre)\b["']?\s*[:=]\s*(["'])(?!your[-_]|x{4,}|[*•·]{3,}|<|placeholder|example|dummy)[^"'\r\n]{6,}\1/iu,
    /\b[\w-]*?(?:PASSWORD|PASSWD|PASSPHRASE|PWD|PAROLA|SIFRE|ŞIFRE)\b\s*=\s*(?!your[-_]|x{4,}|[*]{3,}|<|placeholder|example|dummy)[^\s"']{6,}/,
];
