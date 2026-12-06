import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useAppState } from '../context/AppStateContext';

export const Route = createFileRoute('/setup')({
  component: PlatformSetupPage,
});

function PlatformSetupPage() {
  const navigate = useNavigate();
  const {
    platforms,
    connectedPlatforms,
    onboardingName,
    requestPlatformConnection,
    confirmDisconnect,
  } = useAppState();

  const firstName = onboardingName ? onboardingName.split(/\s+/)[0] : '';

  const handleGoToCalendar = () => {
    void navigate({ to: '/calendar' });
  };

  return (
    <div id="onboarding">
      <main className="platform-setup onboarding-setup">
        <div className="setup-progress">
          <span className="complete">✓ &nbsp; Create account</span>
          <span className="progress-line" />
          <strong>2 &nbsp; Connect platforms</strong>
          <span className="progress-line" />
          <span>3 &nbsp; Your calendar</span>
        </div>
        <h1>
          Where are your assignments
          {firstName ? (
            <>
              , <span id="connectName">{firstName}</span>
            </>
          ) : null}
          ?
        </h1>
        <p className="setup-intro">
          Connect each platform your courses use. Duely only reads assignment
          names, due dates and descriptions. You can add or remove platforms
          later.
        </p>
        <div className="platform-cards">
          {platforms.map((platform) => {
            const connected = connectedPlatforms.has(platform.id);
            return (
              <article className="setup-platform-card" key={platform.id}>
                <div className="platform-card-heading">
                  <span className="platform-icon">{platform.abbr}</span>
                  <div>
                    <h2>{platform.name}</h2>
                    <p>{platform.host}</p>
                  </div>
                </div>
                <p>Assignment names, due dates and descriptions. Read-only.</p>
                <div className="platform-card-actions">
                  <span
                    className={`connection-status${connected ? ' connected' : ''}`}
                  >
                    {connected ? 'Connected (demo)' : 'Not connected'}
                  </span>
                  <button
                    type="button"
                    className={connected ? 'secondary' : 'primary'}
                    data-setup-platform={platform.id}
                    onClick={() =>
                      connected
                        ? confirmDisconnect(platform)
                        : requestPlatformConnection(platform)
                    }
                  >
                    {connected ? 'Disconnect' : `Connect ${platform.name}`}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <div className="setup-footer">
          <span>
            {connectedPlatforms.size} of {platforms.length} connected
          </span>
          <button
            className="text-button"
            type="button"
            id="skipSetup"
            onClick={handleGoToCalendar}
          >
            Skip for now
          </button>
          <button
            className="primary continue-button"
            type="button"
            id="continueSetup"
            disabled={connectedPlatforms.size === 0}
            onClick={handleGoToCalendar}
          >
            Continue to my calendar →
          </button>
        </div>
        <p className="prototype-note setup-note">
          Connections are simulated in this prototype; no external sign-in or
          data transfer occurs.
        </p>
      </main>
    </div>
  );
}
