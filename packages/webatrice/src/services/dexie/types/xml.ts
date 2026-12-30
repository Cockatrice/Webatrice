// @critical Mirrors carddatabase_v4/cards.xsd; every leaf is `{ value, ...attrs }`. Dexie indexes depend on this shape.
export interface XmlNode<V = string> {
  value: V;
  [attribute: string]: unknown;
}

// A v4 property can have its own "value" attribute as well as text. '$' cannot start an XML name.
export const XML_VALUE_ATTRIBUTE = '$value';

// XML keeps one occurrence as a node and collects repeated siblings in order.
export type XmlSiblings<T> = T | T[];

export interface XmlFields {
  [tag: string]: XmlSiblings<XmlNode<string | XmlFields>> | undefined;
}

export interface CardInSet extends XmlNode<string> {
  picurl?: string;
  picURL?: string;
  num?: string;
  rarity?: string;
  uuid?: string;
  muid?: string;
  isOnlineOnly?: string;
  isRebalanced?: string;
  flavorName?: string;
}

export interface RelatedCard extends XmlNode<string> {
  attach?: string;
  count?: string;
  exclude?: string;
  persistent?: string;
}

// The v4 cardPropertyGroup allows arbitrary children, including nested and repeated tags.
export type CardProperties = XmlNode<XmlFields>;
