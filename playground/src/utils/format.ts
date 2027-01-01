/**
 * Format byte counts in binary kilobytes.
 * @param bytes - Size in bytes
 * @returns File size with one decimal place
 */
export function formatSize(bytes: number) {
  return (bytes / 1024).toFixed(1) + ' KiB'
}
