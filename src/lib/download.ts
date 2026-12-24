/** Hands a file the application fetched (an invoice) to the browser's own download. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // The download has started by the next task; the object URL is not needed after that.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
