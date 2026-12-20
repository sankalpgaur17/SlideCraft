import type { XmlDocument } from '@slidecraft/pptx-core';
import { nsView } from '@slidecraft/pptx-core/internal';

export type XmlElement = XmlDocument['root'];
export type NsView = ReturnType<typeof nsView>;
