export function saveBlob(blob: Blob, name: string): void {
  // The neutral type makes the browser save the file, never open it.
  const url = URL.createObjectURL(new Blob([blob], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // The browser needs the link until the save has started.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
