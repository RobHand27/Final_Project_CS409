import { NavLink, useSearchParams } from 'react-router';
import { BrandMark } from '../../components/ui';
import { useDocumentTitle } from '../../lib/hooks';
import { LoginForm } from './LoginForm';
import { SignupForm } from './SignupForm';

export function AuthPage({ mode }: { mode: 'signup' | 'login' }) {
  useDocumentTitle(mode === 'signup' ? 'Sign up' : 'Log in');
  const [params] = useSearchParams();
  const query = params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : '';

  return (
    <div className="auth-page">
      <AuthIntro />
      <main className="auth-main">
        <div className="auth-card">
          <nav className="auth-tabs" aria-label="Sign up or log in">
            <NavLink to={`/signup${query}`} replace>
              Sign up
            </NavLink>
            <NavLink to={`/login${query}`} replace>
              Log in
            </NavLink>
          </nav>
          <div className="auth-card-body">{mode === 'signup' ? <SignupForm /> : <LoginForm />}</div>
        </div>
      </main>
    </div>
  );
}

export function AuthIntro({ compact = false }: { compact?: boolean }) {
  return (
    <section className={`auth-intro ${compact ? 'auth-intro-compact' : ''}`}>
      <BrandMark size="lg" />
      <h1 className="auth-headline">Every Canvas and Coursera due date, on one calendar.</h1>
      {!compact && (
        <>
          <ul className="auth-points d-none d-md-block">
            <li>Connect Canvas and Coursera once by pasting each one’s calendar link.</li>
            <li>See every due date in one place, and jump straight to the assignment.</li>
            <li>Get suggestions for which days to work on what.</li>
          </ul>
          <div className="auth-art d-none d-md-flex" aria-hidden="true">
            <div className="auth-art-sources">
              {['CV', 'CO'].map((abbr) => (
                <div key={abbr} className="auth-art-list">
                  <span className="platform-badge">{abbr}</span>
                  <i />
                  <i />
                  <i />
                </div>
              ))}
            </div>
            <div className="auth-art-arrow">→</div>
            <div className="auth-art-calendar">
              {Array.from({ length: 21 }, (_, i) => (
                <span key={i} className={[3, 8, 9, 12, 17].includes(i) ? `dot dot-${i % 4}` : ''} />
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
