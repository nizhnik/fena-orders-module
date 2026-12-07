const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Guards a lookup by id: a malformed id is "not found", never a Postgres cast error. */
export const isUuid = (value: string): boolean => UUID_RE.test(value);
