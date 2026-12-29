import type { CardInSet, CardProperties, RelatedCard, XmlNode, XmlSiblings } from './xml';

export class Token {
  name: XmlNode<string>;
  text?: XmlNode<string>;
  prop?: CardProperties;
  set?: XmlSiblings<CardInSet>;
  related?: XmlSiblings<RelatedCard>;
  'reverse-related'?: XmlSiblings<RelatedCard>;
  token?: XmlNode<string>;
  tablerow?: XmlNode<string>;
}
