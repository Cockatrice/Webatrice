import { create } from '@bufbuild/protobuf';
import { Response_DeckListSchema } from '@cockatrice/sockatrice/generated';

// Each segment fits alone. Truncating the 256-byte private path at 255 bytes names its public sibling.
export const segment = '界'.repeat(28);
export const parentPath = `${segment}/${segment}`;
export const publicName = `${segment}x`;
export const privateName = `${segment}xx`;
export const publicPath = `${parentPath}/${publicName}`;
export const privatePath = `${parentPath}/${privateName}`;

export function similarDeckFolders() {
  return create(Response_DeckListSchema, { root: { items: [
    { name: 'Work', folder: { isPublic: true } },
    { name: 'wórk', folder: { items: [{ id: 2, name: 'Private', file: {} }] } },
  ] } });
}

export function deckPathSiblings() {
  const parent = { items: [
    { name: publicName, folder: { isPublic: true, items: [{ id: 1, name: 'Public', file: {} }] } },
    { name: privateName, folder: { items: [{ id: 2, name: 'Private', file: {} }] } },
  ] };
  return create(Response_DeckListSchema, {
    root: { items: [{ name: segment, folder: { items: [{ name: segment, folder: parent }] } }] },
  });
}
