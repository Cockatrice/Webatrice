import type {
  AllowedCount, Card, CardSourceRecords, Format, FormatException, Info, Set, Token, XmlFields, XmlNode, XmlSiblings,
} from '../dexie/types';
import { XML_VALUE_ATTRIBUTE } from '../dexie/types/xml';

type ParsedNode = XmlNode<string | XmlFields>;

export interface ParsedCockatriceXml {
  info?: Info;
  formats?: Format[];
  sets?: Set[];
  cards?: Card[];
  tokens?: Token[];
}

// Optional XML fields can repeat or contain child nodes. Leave whitespace handling to each reader.
export function xmlText(node: XmlSiblings<XmlNode<unknown>> | undefined): string | undefined {
  return !Array.isArray(node) && typeof node?.value === 'string' ? node.value : undefined;
}

function serializeFieldContents(child: Element, defaultNamespace: string | null): string {
  const serializer = new XMLSerializer();
  if (!defaultNamespace) {
    return Array.from(child.childNodes, part => serializer.serializeToString(part)).join('');
  }
  // Standalone serialization drops xmlns="" on descendants that reset the field's default namespace.
  // Supply that context on a wrapper whose only attribute is the default namespace declaration.
  const wrapper = child.ownerDocument.createElementNS(defaultNamespace, 'field');
  for (const part of child.childNodes) {
    wrapper.appendChild(part.cloneNode(true));
  }
  const xml = serializer.serializeToString(wrapper);
  return xml.slice(xml.indexOf('">') + 2, -'</field>'.length);
}

// Keep only the extra source data needed to export the field alongside its desktop value.
function retainV4Field(child: Element, node: ParsedNode, previous: XmlFields[string], textField: boolean) {
  if (previous && !Array.isArray(previous)) {
    // Keep a flat list so a long run of repeats takes linear time and space.
    const earlier = previous.$previous ?? [];
    delete previous.$previous;
    earlier.push(previous);
    node.$previous = earlier;
  }
  const defaultNamespace = child.prefix ? child.lookupNamespaceURI(null) : child.namespaceURI;
  if (textField && child.children.length && typeof node.value === 'string') {
    // XML normalizes literal carriage returns on the next read.
    const innerXml = serializeFieldContents(child, defaultNamespace).replace(/\r/g, '&#13;');
    node.$markup = { text: node.value, innerXml };
  }
  if (typeof node.value === 'object' && Object.keys(node.value).length !== child.children.length) {
    node.$order = Array.from(child.children, property => property.localName);
  }
  // The namespace declaration may have been on the database root, which isn't stored on the card.
  if (child.prefix) {
    node.$qualifiedName = child.tagName;
    node[`xmlns:${child.prefix}`] = child.namespaceURI;
  }
  if (defaultNamespace) {
    node.xmlns = defaultNamespace;
  }
  for (const attr of child.attributes) {
    if (attr.prefix && attr.prefix !== 'xmlns' && attr.prefix !== 'xml') {
      node[`xmlns:${attr.prefix}`] = attr.namespaceURI;
    }
  }
}

class CockatriceXmlParser {
  private parsedSources = new WeakMap<CardSourceRecords, string>();

  parseSource(text: string, preview?: CardSourceRecords): CardSourceRecords {
    if (preview && this.parsedSources.get(preview) === text) {
      return preview;
    }
    const parsed = this.parse(text);
    const records: CardSourceRecords = {
      cards: parsed.cards ?? [], sets: parsed.sets ?? [], tokens: parsed.tokens ?? [], formats: parsed.formats ?? [], info: parsed.info,
    };
    this.parsedSources.set(records, text);
    return records;
  }

  parse(text: string): ParsedCockatriceXml {
    const dom = new DOMParser().parseFromString(text, 'application/xml');

    if (dom.querySelector('parsererror')) {
      throw new Error('Cockatrice XML is malformed');
    }

    const root = dom.documentElement;
    if (!root) {
      throw new Error('Cockatrice XML has no root element');
    }
    const isLegacyTokenRoot = root.tagName === 'cockatrice_tokens';
    if (!isLegacyTokenRoot && root.tagName !== 'cockatrice_carddatabase') {
      throw new Error('Cockatrice XML has an unsupported root element');
    }
    const isV3 = !isLegacyTokenRoot && root.getAttribute('version') === '3';
    if (!isLegacyTokenRoot && !isV3 && root.getAttribute('version') !== '4') {
      throw new Error('Cockatrice XML has an unsupported version');
    }

    const result: ParsedCockatriceXml = {};

    const infoEl = this.directChild(root, 'info');
    if (infoEl) {
      result.info = this.parseInfo(infoEl);
    }

    const formatsEl = this.directChild(root, 'formats');
    if (formatsEl) {
      const formats = this.directChildren(formatsEl, 'format').map(el => this.parseFormat(el));
      if (formats.length) {
        result.formats = formats;
      }
    }

    const setsEl = this.directChild(root, 'sets');
    if (setsEl) {
      const sets = this.directChildren(setsEl, 'set').map(el => {
        const set = this.parseElement(el);
        this.requireName(set);
        return set;
      });
      if (sets.length) {
        result.sets = sets;
      }
    }

    const cardElements: Element[] = [];
    const cardsEl = this.directChild(root, 'cards');
    if (cardsEl) {
      cardElements.push(...this.directChildren(cardsEl, 'card'));
    }
    cardElements.push(...this.directChildren(root, 'card'));

    if (cardElements.length) {
      const cards: Card[] = [];
      const tokens: Token[] = [];
      const tokenByName = new Map<string, boolean>();

      cardElements.forEach(el => {
        const fields = isV3 ? this.parseV3Card(el) : this.parseElement(el, isLegacyTokenRoot ? 'generic' : 'v4-card');
        if (this.hasNoName(fields)) {
          return;
        }
        this.requireName(fields);
        const printings = Array.isArray(fields.set) ? fields.set : fields.set ? [fields.set] : [];
        if (printings.some(printing => typeof printing.value !== 'string' || !printing.value.trim())) {
          throw new Error('Cockatrice XML contains an invalid printing');
        }
        const parsed: Card = fields;
        const isToken = tokenByName.get(parsed.name.value) ?? (isLegacyTokenRoot || parsed.token?.value === '1');
        tokenByName.set(parsed.name.value, isToken);
        if (isToken) {
          tokens.push(parsed);
        } else {
          cards.push(parsed);
        }
      });

      if (cards.length) {
        result.cards = cards;
      }
      if (tokens.length) {
        result.tokens = tokens;
      }
    }

    return result;
  }

  private requireName(record: XmlFields): asserts record is XmlFields & { name: XmlNode<string> } {
    if (Array.isArray(record.name) || typeof record.name?.value !== 'string' || !record.name.value.trim()) {
      throw new Error('Cockatrice XML contains a record without a valid name');
    }
  }

  private hasNoName({ name }: XmlFields): boolean {
    return name === undefined || (!Array.isArray(name) && typeof name.value === 'string' && !name.value.trim());
  }

  private parseV3Card(el: Element): XmlFields {
    const card = this.parseElement(el);
    const properties: XmlFields = {};
    for (const field of ['manacost', 'cmc', 'type', 'pt', 'loyalty']) {
      if (card[field] !== undefined) {
        properties[field] = card[field];
        delete card[field];
      }
    }
    const type = this.directChild(el, 'type')?.textContent;
    if (type != null) {
      properties.maintype = { value: type.split(/-|—|\/\//)[0].trim().split(/\s+/).at(-1) ?? '' };
    }
    properties.colors = {
      value: Array.from(el.children)
        .filter(child => child.tagName === 'color' || child.tagName === 'colors')
        .map(child => child.textContent ?? '').join(''),
    };
    delete card.color;
    delete card.colors;
    card.prop = { value: properties };

    const normalizePrinting = ({ value, ...attributes }: ParsedNode): ParsedNode => ({
      value,
      ...Object.fromEntries(Object.entries(attributes).map(([key, attr]) => [key.toLowerCase(), attr])),
    });
    if (Array.isArray(card.set)) {
      card.set = card.set.map(normalizePrinting);
    } else if (card.set) {
      card.set = normalizePrinting(card.set);
    }
    return card;
  }

  // @critical Dexie indexes name.value. Collect siblings in arrays except where desktop assigns a single value.
  parseElement(dom: Element, scope: 'generic' | 'v4-card' | 'v4-prop' = 'generic'): XmlFields {
    return Array.from(dom.children).reduce<XmlFields>((attributes, child) => {
      // CockatriceXml4Parser reads rules and each direct property with IncludeChildElements.
      // Grouping child elements first would lose the text between them.
      const propertyBlock = scope === 'v4-card' && child.localName === 'prop';
      const textField = scope === 'v4-prop' || (scope === 'v4-card' && child.localName === 'text');
      const value = !textField && child.children.length
        ? this.parseElement(child, propertyBlock ? 'v4-prop' : 'generic')
        : child.textContent ?? '';

      let parsedAttributes: ParsedNode = { value };

      if (child.attributes.length) {
        const attrs = Object.fromEntries(Array.from(child.attributes, ({ name, value: attrValue }) => [
          (textField || propertyBlock) && name === 'value' ? XML_VALUE_ATTRIBUTE : name, attrValue,
        ]));
        parsedAttributes = { ...parsedAttributes, ...attrs };
      }

      if (textField || propertyBlock) {
        // QXmlStreamReader::name() returns the local name. A second block replaces the entire first one.
        retainV4Field(child, parsedAttributes, attributes[child.localName], textField);
        attributes[child.localName] = parsedAttributes;
        return attributes;
      }

      const existing = attributes[child.tagName];
      if (existing !== undefined) {
        if (Array.isArray(existing)) {
          existing.push(parsedAttributes);
        } else {
          attributes[child.tagName] = [existing, parsedAttributes];
        }
      } else {
        attributes[child.tagName] = parsedAttributes;
      }

      return attributes;
    }, scope === 'v4-prop' ? Object.create(null) : {});
  }

  private parseInfo(infoEl: Element): Info {
    const fields = this.parseElement(infoEl);
    return {
      id: 'singleton',
      source: 'oracle-local-fs',
      author: xmlText(fields.author),
      createdAt: xmlText(fields.createdAt),
      sourceUrl: xmlText(fields.sourceUrl),
      sourceVersion: xmlText(fields.sourceVersion),
      importedAt: new Date().toISOString(),
    };
  }

  private parseFormat(formatEl: Element): Format {
    const formatName = formatEl.getAttribute('formatName') ?? '';
    if (!formatName.trim()) {
      throw new Error('Cockatrice XML contains a format without a valid name');
    }
    const fields = this.parseElement(formatEl);

    const minDeckSize = this.toInt(fields.minDeckSize);
    const maxDeckSize = this.toInt(fields.maxDeckSize);
    const maxSideboardSize = this.toInt(fields.maxSideboardSize);
    const allowedCounts = this.toAllowedCounts(fields.allowedCounts);
    const exceptions = this.parseExceptions(formatEl);

    return {
      formatName,
      ...(minDeckSize !== undefined && { minDeckSize }),
      ...(maxDeckSize !== undefined && { maxDeckSize }),
      ...(maxSideboardSize !== undefined && { maxSideboardSize }),
      ...(allowedCounts && { allowedCounts }),
      ...(exceptions.length > 0 && { exceptions }),
    };
  }

  private parseExceptions(formatEl: Element): FormatException[] {
    const container = this.directChild(formatEl, 'exceptions');
    if (!container) {
      return [];
    }
    return this.directChildren(container, 'exception').map(ex => ({
      maxCopies: this.directChild(ex, 'maxCopies')?.textContent?.trim() || 'unlimited',
      conditions: this.directChildren(ex, 'cardCondition').map(cond => ({
        field: cond.getAttribute('field') ?? '',
        match: cond.getAttribute('match') ?? '',
        value: cond.getAttribute('value') ?? '',
      })),
    }));
  }

  private toInt(node: unknown): number | undefined {
    const raw = (node as XmlNode<string> | undefined)?.value;
    if (raw === undefined || raw === '') {
      return undefined;
    }
    const n = parseInt(raw, 10);
    return Number.isNaN(n) ? undefined : n;
  }

  private toAllowedCounts(node: unknown): AllowedCount[] | undefined {
    const allowed = node as { value?: { count?: unknown } } | undefined;
    const countNode = allowed?.value?.count;
    if (!countNode) {
      return undefined;
    }
    const arr = Array.isArray(countNode) ? countNode : [countNode];
    return arr.map((c: Record<string, string>) => ({
      max: c.max ?? '',
      label: typeof c.value === 'string' ? c.value : '',
    }));
  }

  private directChild(parent: Element, tagName: string): Element | null {
    return Array.from(parent.children).find(c => c.tagName === tagName) ?? null;
  }

  private directChildren(parent: Element, tagName: string): Element[] {
    return Array.from(parent.children).filter(c => c.tagName === tagName);
  }
}

export const cockatriceXmlParser = new CockatriceXmlParser();
