/**
 * Högsta antal ID:n i ett `.in(...)`-filter. Listan hamnar i URL:en (UUID + kodat komma ≈ 39 tecken),
 * och PostgREST/Kong svarar "URI too long" kring 8 kB. 150 ID:n ≈ 6 kB.
 */
export const IN_CHUNK = 150;
