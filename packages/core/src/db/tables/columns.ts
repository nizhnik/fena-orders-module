import type { ColumnType } from 'kysely';

/** Shared column types for the hand-written table interfaces in this folder. */
export type Ts = ColumnType<Date, Date | string | undefined, Date | string>;
export type CreatedAt = ColumnType<Date, Date | string | undefined, never>;
/** numeric / bigint columns come back from pg as strings. */
export type PgNumeric = ColumnType<string, number | string, number | string>;
