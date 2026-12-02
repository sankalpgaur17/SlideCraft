// pdf.js ships no types for its worker module; it is only registered as the in-thread worker.
declare module 'pdfjs-dist/build/pdf.worker.mjs' {
  export const WorkerMessageHandler: unknown;
}
