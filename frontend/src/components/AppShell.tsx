import type { ReactNode } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useAppState } from '../context/AppStateContext';
import { formatDate, startOfWeek } from '../utils/date';

type AppPagePath = '/calendar' | '/study' | '/connections';

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const {
    visibleDate,
    currentView,
    setCurrentView,
    stepDate,
    resetToToday,
    sidebarOpen,
    setSidebarOpen,
    toggleSidebar,
  } = useAppState();

  const isCalendar = pathname === '/calendar';

  let pageTitle = '';
  if (pathname === '/study') {
    pageTitle = 'Study plan';
  } else if (pathname === '/connections') {
    pageTitle = 'Connections';
  } else if (currentView === 'month') {
    pageTitle = formatDate(visibleDate, { month: 'long', year: 'numeric' });
  } else if (currentView === 'week') {
    const firstDay = startOfWeek(visibleDate);
    const lastDay = new Date(firstDay);
    lastDay.setDate(firstDay.getDate() + 6);
    pageTitle = `${formatDate(firstDay, { month: 'short', day: 'numeric' })} – ${formatDate(lastDay, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  } else {
    pageTitle = formatDate(visibleDate, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  const handleNav = (to: AppPagePath) => {
    setSidebarOpen(false);
    void navigate({ to });
  };

  return (
    <div className="app" id="app">
      <aside className={`sidebar${sidebarOpen ? ' open' : ''}`} id="sidebar">
        <div className="brand">
          <span className="brand-mark">D</span>
          <span>Duely</span>
        </div>
        <nav className="nav">
          <button
            data-page="calendar"
            className={pathname === '/calendar' ? 'active' : undefined}
            onClick={() => handleNav('/calendar')}
          >
            <span>▣</span>Calendar
          </button>
          <button
            data-page="study"
            className={pathname === '/study' ? 'active' : undefined}
            onClick={() => handleNav('/study')}
          >
            <span>⌁</span>Study plan
          </button>
          <button
            data-page="connections"
            className={pathname === '/connections' ? 'active' : undefined}
            onClick={() => handleNav('/connections')}
          >
            <span>⇄</span>Connections
          </button>
        </nav>
        <p className="section-title">COURSES</p>
        <div className="small-note">No courses connected yet.</div>
        <p className="section-title platform">SUPPORTED PLATFORMS</p>
        <div className="small-note">
          Canvas
          <br />
          PrairieLearn
          <br />
          Gradescope
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <button className="menu-btn" id="menuBtn" onClick={toggleSidebar}>
            ☰
          </button>
          <div className="title-wrap">
            <span className="title" id="pageTitle">
              {pageTitle}
            </span>
          </div>
          <div className="top-actions">
            <div className="date-controls" id="dateControls" hidden={!isCalendar}>
              <button
                id="prevDate"
                aria-label="Previous period"
                onClick={() => stepDate(-1)}
              >
                ‹
              </button>
              <button
                id="todayBtn"
                className="today-control"
                onClick={resetToToday}
              >
                Today
              </button>
              <button
                id="nextDate"
                aria-label="Next period"
                onClick={() => stepDate(1)}
              >
                ›
              </button>
            </div>
            <div className="seg" id="viewSeg" hidden={!isCalendar}>
              <button
                className={currentView === 'month' ? 'active' : undefined}
                data-view="month"
                onClick={() => setCurrentView('month')}
              >
                Month
              </button>
              <button
                className={currentView === 'week' ? 'active' : undefined}
                data-view="week"
                onClick={() => setCurrentView('week')}
              >
                Week
              </button>
              <button
                className={currentView === 'list' ? 'active' : undefined}
                data-view="list"
                onClick={() => setCurrentView('list')}
              >
                List
              </button>
            </div>
          </div>
        </header>
        <section className="content" id="content">
          {children}
        </section>
      </main>
    </div>
  );
}
