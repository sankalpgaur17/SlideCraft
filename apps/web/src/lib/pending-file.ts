/** Hands a file picked on the home page to a tool page across a client-side navigation. */
let pending: File | null = null;

export function setPendingFile(file: File): void {
  pending = file;
}

/** Returns the pending file once, then forgets it. */
export function takePendingFile(): File | null {
  const f = pending;
  pending = null;
  return f;
}
