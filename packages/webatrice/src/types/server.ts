export class Host {
  id?: number;
  name: string;
  host: string;
  port: string;
  desktopPort?: string;
  editable: boolean;
  lastSelected?: boolean;
  userName?: string;
  hashedPassword?: string;
  // Invalidates late sign-in results even after an endpoint edit is undone.
  credentialRevision?: number;
  // Another account's reset invalidates pending saves, but not an opt-out for this account.
  saveRevision?: number;
  remember?: boolean;
  // Captured from Event_ServerIdentification.serverOptions during test connection.
  // `undefined` = never tested; `true`/`false` = confirmed. UI gates the
  // Remember Password and Auto Connect checkboxes on this.
  supportsHashedPassword?: boolean;
}

export type PendingLoginHost = Pick<Host, 'id' | 'host' | 'port' | 'userName' | 'credentialRevision' | 'saveRevision'> & {
  hadSavedPassword: boolean;
};
