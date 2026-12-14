import type { en } from './en';

/** The shape of one language's copy. English (en.ts) is the reference; every other file must match it. */
export type Dict = typeof en;
