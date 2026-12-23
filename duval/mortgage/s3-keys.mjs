/**
 * Key layout of the private mortgage documents bucket (transaction-harvest.md §4.3).
 *   documents/<ST>/<county>/<year>/<instrument>/{document.pdf,index.json}
 *   index-backups/<ST>/<county>/<year>/<instrument>/index.json   (one backup before enrichment)
 * The documents/ prefix is not repeated under index-backups/.
 */
export const indexKey = (year, instrument) => `documents/FL/duval/${year}/${instrument}/index.json`;
export const backupKey = (key) => `index-backups/${key.replace(/^documents\//, "")}`;
/** Where store-index.mjs wrote backups before 2026-12-03 (wrong: documents/ repeated). */
export const legacyBackupKey = (key) => `index-backups/${key}`;
