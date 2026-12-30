const byteUnits = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];

/** Format a measured byte count for display in the user's locale. */
export function formatBytes(bytes: number, maximumFractionDigits = 1): string {
  let unit = 0;
  while (Math.abs(bytes) >= 1024 && unit < byteUnits.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return bytes.toLocaleString(undefined, { maximumFractionDigits }) + ' ' + byteUnits[unit];
}
