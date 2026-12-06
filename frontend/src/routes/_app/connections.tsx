import { createFileRoute } from '@tanstack/react-router';
import { useAppState } from '../../context/AppStateContext';

export const Route = createFileRoute('/_app/connections')({
  component: ConnectionsPage,
});

function ConnectionsPage() {
  const {
    platforms,
    connectedPlatforms,
    requestPlatformConnection,
    confirmDisconnect,
    openModal,
  } = useAppState();

  return (
    <div className="connections-grid">
      {platforms.map((platform) => {
        const connected = connectedPlatforms.has(platform.id);
        return (
          <div className="connection-card" key={platform.id}>
            <h3>{platform.name}</h3>
            <p>
              {connected
                ? 'Connected in demo mode.'
                : 'Connect to sync your assignments.'}
            </p>
            <button
              className={connected ? 'secondary' : 'primary'}
              style={{ width: '100%' }}
              data-platform={platform.id}
              onClick={() =>
                connected
                  ? confirmDisconnect(platform)
                  : requestPlatformConnection(platform)
              }
            >
              {connected ? 'Disconnect' : 'Connect'}
            </button>
          </div>
        );
      })}
      <div className="connection-card">
        <h3>Import syllabus</h3>
        <p>Add dates from a syllabus to your calendar.</p>
        <button
          className="secondary"
          id="importBtn"
          style={{ width: '100%' }}
          onClick={() =>
            openModal(
              'Import syllabus',
              'Syllabus date detection is not connected in this prototype.',
            )
          }
        >
          Import syllabus
        </button>
      </div>
    </div>
  );
}
