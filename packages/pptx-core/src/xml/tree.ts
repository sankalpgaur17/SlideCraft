export interface XmlElement {
  type: 'element';
  /** Qualified name, e.g. "p:sp". */
  name: string;
  /** Attributes in source order, including xmlns declarations. */
  attrs: Array<[string, string]>;
  children: XmlNode[];
  selfClosing: boolean;
}

export interface XmlText {
  type: 'text';
  value: string;
}

export interface XmlComment {
  type: 'comment';
  value: string;
}

export interface XmlPI {
  type: 'pi';
  target: string;
  body: string;
}

export interface XmlCData {
  type: 'cdata';
  value: string;
}

export type XmlNode = XmlElement | XmlText | XmlComment | XmlPI | XmlCData;

export interface XmlDocument {
  /** Raw text before the root element (XML declaration, whitespace, comments); BOM stripped. */
  prolog: string;
  bom: boolean;
  root: XmlElement;
  /** Raw text after the root element. */
  epilog: string;
}
