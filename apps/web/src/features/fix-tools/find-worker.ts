import type { FindRequest, FindResponse } from '../file-tools/protocol';
import { handleFind } from './find-engine';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<FindRequest>) => void) | null;
  postMessage(message: FindResponse | { type: 'searching' }, transfer: Transferable[]): void;
};

scope.onmessage = (e) =>
  handleFind(e.data, (msg, transfer = []) => scope.postMessage(msg, transfer));
