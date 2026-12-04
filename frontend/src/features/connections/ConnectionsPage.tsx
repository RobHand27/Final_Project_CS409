import { Topbar } from '../../components/Topbar';
import { FullPageSpinner, QueryError } from '../../components/ui';
import { useDocumentTitle } from '../../lib/hooks';
import { CONNECTABLE_PLATFORMS } from '../../lib/platforms';
import { PlatformCard } from './PlatformCards';
import { useConnectFlow } from './useConnectFlow';

export function ConnectionsPage() {
  useDocumentTitle('Connections');
  const flow = useConnectFlow();

  return (
    <>
      <Topbar>
        <h1 className="page-title">Connections</h1>
      </Topbar>
      <main className="page-body">
        <section aria-labelledby="platforms-title">
          <h2 className="h4" id="platforms-title">
            Where your assignments come from
          </h2>
          <p className="text-body-secondary">
            Duely reads assignment names and due dates. It never submits or changes anything. Canvas stays up to date by itself; PrairieLearn and
            Gradescope are imported from your browser whenever you choose.
          </p>
          {flow.connections.isPending ? (
            <FullPageSpinner label="Loading your connection…" />
          ) : flow.connections.isError ? (
            <QueryError error={flow.connections.error} onRetry={() => flow.connections.refetch()} what="your connections" />
          ) : (
            <div className="platform-grid">
              {CONNECTABLE_PLATFORMS.map((p) => (
                <PlatformCard
                  key={p}
                  platform={p}
                  connection={flow.connections.data?.find((c) => c.platform === p)}
                  pending={flow.pendingPlatform === p}
                  onConnect={() => flow.start(p)}
                  onDisconnect={() => flow.requestDisconnect(p)}
                />
              ))}
            </div>
          )}
        </section>

      </main>
      {flow.modals}
    </>
  );
}
