import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { generatePath, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { server } from '@cockatrice/datatrice';
import { AuthGuard, Button } from '@app/components';
import { AlertDialog } from '@app/dialogs';
import { ShortcutScope, useShortcut } from '@app/feature-widgets/shortcuts';
import { Layout } from '@app/feature-wrappers/layout';
import { useAppSelector } from '@app/store';
import { RouteEnum } from '@app/types';
import { useDeckEditorRoutePrefetch } from '../../RoutePrefetch';

import type { DeckActions, DeckStorageEditKind } from './components/list/DeckActionsMenu';
import { DeckGridToolbar } from './components/list/DeckGridToolbar';
import { DeckListEmpty, DeckListError, DeckListLoading, DeckStorageError } from './components/list/DeckListStates';
import { DeckStorageSidebar } from './components/list/DeckStorageSidebar';
import { DeckListRow, DeckTile } from './components/list/DeckTile';
import { parentDeckPath, type DeckFolderEntry } from './deckFolders';
import type { DeckTileView } from './deckGrid';
import { deckShareQuery, type DeckShareLink } from './deckSharing';
import type { DecksLocationState } from './deckShortcuts';
import type { FlatDeck } from './deckTree';
import { CreateDeckDialog } from './dialogs/CreateDeckDialog';
import { CreateFolderDialog } from './dialogs/CreateFolderDialog';
import { DeckShareLinksDialog } from './dialogs/DeckShareLinksDialog';
import { DeckStorageEditDialog } from './dialogs/DeckStorageEditDialog';
import { DeleteDeckDialog } from './dialogs/DeleteDeckDialog';
import { DeleteFolderDialog } from './dialogs/DeleteFolderDialog';
import { ImportDeckDialog } from './dialogs/ImportDeckDialog';
import { MoveDeckDialog } from './dialogs/MoveDeckDialog';
import { OpenShareLinkDialog } from './dialogs/OpenShareLinkDialog';
import { ShareDeckDialog } from './dialogs/ShareDeckDialog';
import { DECK_LIST_ROW_ATTRIBUTE, useDeckDeleteFocus } from './hooks/useDeckDeleteFocus';
import { useDeckFileDownloads } from './hooks/useDeckFileDownloads';
import { useDeckGrid } from './hooks/useDeckGrid';
import { useDeckList } from './hooks/useDeckList';
import { useDeckListViewMode } from './hooks/useDeckListViewMode';
import { type FolderShare, useDeckShareCreate, useDeckSharingSupported, useDeckVisibility } from './hooks/useDeckSharing';
import { useDeckShareLinks } from './hooks/useDeckShareLinks';
import { dragHasFiles, fromDataTransfer, type SourceFile } from './migration/fileSources';
import { MigrationDialog } from './migration/MigrationDialog';

const FOLDER_PARAM = 'folder';

type ShareTarget = { deckId: number } | { folder: FolderShare };

function Decks() {
  const navigate = useNavigate();
  const prefetchDeckEditor = useDeckEditorRoutePrefetch();
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedPath = searchParams.get(FOLDER_PARAM) ?? '';
  const userName = useAppSelector(server.Selectors.getUser)?.name;

  const openDeckById = useCallback(
    (deckId: number) => navigate(generatePath(RouteEnum.DECK, { deckId: String(deckId) })),
    [navigate],
  );
  const session = useAppSelector(server.Selectors.selectSessionEpoch);
  const [importTarget, setImportTarget] = useState<{ session: number; path: string } | null>(null);
  const importOpen = importTarget?.session === session;
  const list = useDeckList({ onDeckCreated: openDeckById, folderPath: requestedPath, openAfterCreate: !importOpen });
  const grid = useDeckGrid(list.decks, list.summaries);
  const files = useDeckFileDownloads();
  const [viewMode, setViewMode] = useDeckListViewMode();

  const [createOpen, setCreateOpen] = useState(false);
  const openImport = () => setImportTarget((current) => current?.session === session ? current : { session, path: requestedPath });
  const [importFailures, setImportFailures] = useState(0);
  const [migrateOpen, setMigrateOpen] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<SourceFile[] | undefined>(undefined);
  const [dragging, setDragging] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<FlatDeck | null>(null);
  const [pendingFolderDelete, setPendingFolderDelete] = useState<{
    folder: DeckFolderEntry;
    listing: typeof list.listing;
  } | null>(null);
  const [pendingMove, setPendingMove] = useState<{ deck: FlatDeck; busy: boolean } | null>(null);
  const [pendingEdit, setPendingEdit] = useState<{ kind: DeckStorageEditKind; deck: FlatDeck } | null>(null);

  const { checkDestination } = list;
  useLayoutEffect(() => {
    if (requestedPath && (createOpen || importOpen)) {
      checkDestination();
    }
  }, [checkDestination, requestedPath, createOpen, importOpen, importFailures]);

  // A preloaded tree may predate the first subscriber in this session.
  useEffect(() => {
    if ((requestedPath || newFolderOpen) && list.isConnected && list.listing.status === 'idle') {
      checkDestination();
    }
  }, [checkDestination, list.isConnected, list.listing.status, requestedPath, newFolderOpen]);

  const sharingSupported = useDeckSharingSupported();
  const share = useDeckShareCreate();
  const visibility = useDeckVisibility();
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [shareLinksOpen, setShareLinksOpen] = useState(false);
  const [openLinkOpen, setOpenLinkOpen] = useState(false);

  const location = useLocation();
  useEffect(() => {
    const open = (location.state as DecksLocationState | null)?.open;
    if (open === 'create') {
      setCreateOpen(true);
    } else if (open === 'import') {
      openImport();
    } else if (open === 'migrate') {
      setMigrateOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per navigation, not on every state read
  }, [location.key]);
  useShortcut('deck.new', () => setCreateOpen(true), { scope: ShortcutScope.DECK_EDITOR, enabled: list.isConnected });
  useShortcut('deck.load', openImport, { scope: ShortcutScope.DECK_EDITOR, enabled: list.isConnected });
  const shareLinks = useDeckShareLinks(shareLinksOpen);

  const startShare = (target: ShareTarget) => {
    share.reset();
    setShareTarget(target);
  };

  const checkShareFolder = () => {
    if (!shareTarget || !('folder' in shareTarget) || share.state.status === 'pending' || share.state.status === 'created') {
      return undefined;
    }
    if (list.folderCheck.pending || list.folderCheck.error) {
      return list.folderCheck;
    }
    const error = requestedPath === shareTarget.folder.path
      ? share.folderItems(shareTarget.folder).error : t('Decks.shareFolderChanged');
    return { ...list.folderCheck, error };
  };
  const shareCheck = checkShareFolder();

  const createShare = (name: string) => {
    if (!shareTarget || !list.isConnected || shareCheck?.pending || shareCheck?.error) {
      return;
    }
    share.create('folder' in shareTarget
      ? { name, folder: shareTarget.folder }
      : { name, items: [{ deckId: shareTarget.deckId }] });
  };

  const openShareLink = (link: DeckShareLink) => {
    setOpenLinkOpen(false);
    navigate({ pathname: RouteEnum.SHARED_DECK, search: `?${deckShareQuery(link)}` });
  };

  const openFolder = (path: string) => {
    setSearchParams(path ? { [FOLDER_PARAM]: path } : {});
  };

  const handleCreate = (name: string, format: string) => {
    if (list.createDeck(name, format)) {
      setCreateOpen(false);
    }
  };

  const openMigration = (files?: SourceFile[]) => {
    setDroppedFiles(files);
    setMigrateOpen(true);
  };

  const handleImport = (xml: string, colorIdentity: string, onFailure: (message: string) => void): true | 'blocked' => {
    if (!importOpen || importTarget.path !== requestedPath) {
      return 'blocked';
    }
    return list.importDeck(xml, colorIdentity, (message) => {
      // A retry needs fresh folder visibility and, for a public folder, fresh consent.
      setImportFailures((count) => count + 1);
      onFailure(message);
    }) || 'blocked';
  };

  const listRef = useRef<HTMLDivElement>(null);
  const shownSections = useMemo(() => [{ section: 'grid', decks: grid.tiles.map((view) => view.deck) }], [grid.tiles]);
  const focusAfterDelete = useDeckDeleteFocus(shownSections, listRef);

  const confirmDelete = () => {
    if (!pendingDelete) {
      return;
    }
    focusAfterDelete(pendingDelete);
    list.deleteDeck(pendingDelete);
    setPendingDelete(null);
  };

  // Equal counts can hide a replaced subtree. Bind approval to the reviewed
  // folder and list response, and require a new review after either changes.
  const { folder, currentFolder } = list;
  const reviewedFolder = pendingFolderDelete && pendingFolderDelete.folder === currentFolder
    && pendingFolderDelete.listing === list.listing && list.listing.status === 'ready' ? currentFolder : null;
  const confirmFolderDelete = () => {
    if (!reviewedFolder) {
      return;
    }
    const parent = parentDeckPath(reviewedFolder.path);
    const sent = list.deleteFolder(reviewedFolder.path);
    setPendingFolderDelete(null);
    if (!sent) {
      return;
    }
    if (folder.path === reviewedFolder.path || folder.path.startsWith(`${reviewedFolder.path}/`)) {
      openFolder(parent);
    }
  };

  const canMove = list.folderPaths.length > 1;
  const folderCount = currentFolder ? currentFolder.folderCount : list.folderPaths.length - 1;

  const deckActions = ({ deck }: DeckTileView): DeckActions => ({
    onOpen: () => openDeckById(deck.id),
    onEdit: (kind) => setPendingEdit({ kind, deck }),
    editDisabledReason: !list.isConnected
      ? t('Decks.grid.disconnected')
      : list.documents.has(deck.id) ? undefined : t('Decks.grid.stillLoading'),
    onShare: sharingSupported ? () => startShare({ deckId: deck.id }) : undefined,
    onTogglePublic: sharingSupported ? () => visibility.toggle({ deckId: deck.id }, deck.visibility) : undefined,
    onMove: canMove ? () => setPendingMove({ deck, busy: false }) : undefined,
    onDownload: () => files.download([deck], deck.path),
    onDelete: () => setPendingDelete(deck),
  });

  const Item = viewMode === 'compact' ? DeckListRow : DeckTile;
  const noDecks = list.decks.length === 0;

  return (
    <Layout>
      <AuthGuard />
      <div className="flex h-full min-h-0 bg-bg-base" inert={pendingMove?.busy}>
        <DeckStorageSidebar
          loading={list.loading}
          deckTotal={list.deckTotal}
          folders={list.folderTree}
          activePath={folder.path}
          isConnected={list.isConnected}
          onSelect={openFolder}
          onCreate={() => setCreateOpen(true)}
          onImport={openImport}
          onMigrate={() => openMigration()}
          onNewFolder={() => setNewFolderOpen(true)}
          publicDeckCount={list.publicDeckTotal}
          onPublicDecks={sharingSupported && userName
            ? () => navigate(generatePath(RouteEnum.PUBLIC_DECKS, { userName }))
            : undefined}
          onShareLinks={sharingSupported ? () => setShareLinksOpen(true) : undefined}
          onOpenShareLink={sharingSupported ? () => setOpenLinkOpen(true) : undefined}
        />
        <div
          className="relative flex min-h-0 min-w-0 flex-1 flex-col"
          onDragOver={(event) => {
            if (!migrateOpen && dragHasFiles(event.dataTransfer)) {
              event.preventDefault();
              setDragging(true);
            }
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setDragging(false);
            }
          }}
          onDrop={(event) => {
            if (migrateOpen || !dragHasFiles(event.dataTransfer)) {
              return;
            }
            event.preventDefault();
            setDragging(false);
            void fromDataTransfer(event.dataTransfer).then(openMigration);
          }}
        >
          {dragging && (
            <div
              aria-hidden
              className={[
                'pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-ui-lg',
                'border-2 border-dashed border-accent bg-accent-soft/90 text-sm font-semibold text-text-primary',
              ].join(' ')}
            >
              {t('Decks.dropToImport')}
            </div>
          )}
          <DeckGridToolbar
            title={currentFolder?.name ?? t('DeckStorageSidebar.allDecks')}
            deckCount={list.decks.length}
            folderCount={Math.max(folderCount, 0)}
            folder={currentFolder}
            folderActions={currentFolder ? {
              onNewFolder: () => setNewFolderOpen(true),
              onDownload: () => files.download(list.decksUnder(currentFolder.path), currentFolder.path),
              onDelete: () => setPendingFolderDelete({ folder: currentFolder, listing: list.listing }),
              onShare: sharingSupported ? () => startShare({ folder: share.reviewFolder(currentFolder.path) }) : undefined,
              onTogglePublic: sharingSupported
                ? () => visibility.toggle({ folderPath: currentFolder.path }, currentFolder.visibility)
                : undefined,
            } : undefined}
            grid={grid}
            isConnected={list.isConnected}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onRefresh={list.refresh}
          />
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-12 pt-4">
            <div ref={listRef} className="focus:outline-hidden">
              {list.loading && !list.listError && <DeckListLoading />}
              {list.listError && <DeckListError message={list.listError} onRetry={list.refresh} />}
              {list.storageError && <DeckStorageError message={list.storageError} onDismiss={list.dismissStorageError} />}
              {!list.loading && noDecks && folder.path === '' && (
                <DeckListEmpty
                  onCreate={() => setCreateOpen(true)}
                  onMigrate={() => openMigration()}
                  onImport={openImport}
                  disabled={!list.isConnected}
                />
              )}
              {!list.loading && noDecks && folder.path !== '' && (
                <p className="text-[13px] text-text-muted">{t('DeckFolders.empty')}</p>
              )}
              {!list.loading && !noDecks && grid.tiles.length === 0 && grid.pending === 0 && (
                <div className="flex flex-col items-start gap-2 text-[13px] text-text-muted">
                  <p>{t('Decks.grid.noMatches')}</p>
                  <Button size="sm" onClick={grid.clearFilters}>{t('DeckGridToolbar.clear')}</Button>
                </div>
              )}
              {!list.loading && grid.tiles.length > 0 && (
                <ul
                  aria-label={t('Decks.grid.decks')}
                  className={viewMode === 'compact' ? 'flex flex-col gap-2' : 'grid gap-gap'}
                  style={viewMode === 'compact' ? undefined : { gridTemplateColumns: 'repeat(auto-fill, minmax(232px, 1fr))' }}
                >
                  {grid.tiles.map((view) => (
                    <li key={view.deck.id} {...{ [DECK_LIST_ROW_ATTRIBUTE]: view.deck.id }}>
                      <Item view={view} actions={deckActions(view)} onPrefetch={prefetchDeckEditor} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>

      {pendingDelete && (
        <DeleteDeckDialog
          deckName={pendingDelete.name}
          onCancel={() => setPendingDelete(null)}
          onConfirm={confirmDelete}
        />
      )}

      {reviewedFolder && (
        <DeleteFolderDialog
          folder={reviewedFolder}
          onCancel={() => setPendingFolderDelete(null)}
          onConfirm={confirmFolderDelete}
        />
      )}

      {pendingMove && (
        <MoveDeckDialog
          deck={pendingMove.deck}
          busy={pendingMove.busy}
          folderPaths={list.folderPaths}
          moveTarget={list.moveTarget}
          onCancel={() => setPendingMove(null)}
          onMove={(target) => {
            setPendingMove({ ...pendingMove, busy: true });
            list.moveDeck(pendingMove.deck, target, () => setPendingMove(null));
          }}
        />
      )}

      {pendingEdit && list.documents.has(pendingEdit.deck.id) && (
        <DeckStorageEditDialog
          key={`${pendingEdit.kind}:${pendingEdit.deck.id}`}
          kind={pendingEdit.kind}
          deck={pendingEdit.deck}
          xml={list.documents.get(pendingEdit.deck.id)!}
          onSaved={list.detailsSaved}
          onClose={() => setPendingEdit(null)}
        />
      )}

      <CreateFolderDialog
        open={newFolderOpen}
        check={list.folderCheck}
        parentPath={requestedPath}
        siblings={folder.folders.map((f) => f.name)}
        onClose={() => setNewFolderOpen(false)}
        onCreate={(name) => {
          if (list.createFolder(name)) {
            setNewFolderOpen(false);
          }
        }}
      />

      {importOpen && (
        <ImportDeckDialog
          open
          blockedReason={importTarget.path !== requestedPath ? t('Decks.folderUnavailable') : null}
          destination={importTarget.path === requestedPath ? list.uploadDestination : undefined}
          onClose={() => {
            list.dismissImport();
            setImportTarget(null);
          }}
          onImport={handleImport}
        />
      )}

      <MigrationDialog
        open={migrateOpen}
        initialFiles={droppedFiles}
        onClose={() => setMigrateOpen(false)}
        onPasteInstead={() => {
          setMigrateOpen(false);
          openImport();
        }}
      />

      <CreateDeckDialog
        open={createOpen}
        destination={list.uploadDestination}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreate}
      />

      <AlertDialog
        isOpen={pendingFolderDelete !== null && !reviewedFolder}
        title={t('DeleteFolder.title')}
        message={t('Decks.folderChanged')}
        onDismiss={() => setPendingFolderDelete(null)}
      />

      <ShareDeckDialog
        open={shareTarget != null}
        check={shareCheck}
        folder={shareTarget && 'folder' in shareTarget ? shareTarget.folder : undefined}
        defaultName={t('DeckSharing.defaultDecksName')}
        state={share.state}
        onClose={() => {
          share.reset();
          setShareTarget(null);
        }}
        onCreate={createShare}
      />

      {shareLinksOpen && (
        <DeckShareLinksDialog
          shares={shareLinks.shares}
          error={shareLinks.error}
          pending={shareLinks.pending}
          onRevoke={shareLinks.revoke}
          onClose={() => setShareLinksOpen(false)}
        />
      )}

      <OpenShareLinkDialog open={openLinkOpen} onClose={() => setOpenLinkOpen(false)} onOpen={openShareLink} />

      <AlertDialog
        isOpen={visibility.error != null}
        title={t('DeckSharing.error')}
        message={visibility.error ?? ''}
        onDismiss={visibility.clearError}
      />
    </Layout>
  );
}

export default Decks;
