import { useState } from 'react';
import { Offcanvas } from 'react-bootstrap';
import { Outlet, useOutletContext } from 'react-router';
import { FiltersProvider } from '../state/FiltersContext';
import { Sidebar } from './Sidebar';
import { BrandMark } from './ui';

interface LayoutContext {
  openMenu: () => void;
}

/** Signed-in shell: sidebar (an off-canvas menu below the lg breakpoint) + page content. */
export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const context: LayoutContext = { openMenu: () => setMenuOpen(true) };

  return (
    <FiltersProvider>
      <a href="#main" className="visually-hidden-focusable skip-link">
        Skip to content
      </a>
      <div className="app-shell">
        <Offcanvas
          show={menuOpen}
          onHide={() => setMenuOpen(false)}
          responsive="lg"
          className="app-sidebar"
          aria-label="Main menu"
        >
          <Offcanvas.Header closeButton>
            <Offcanvas.Title as="div">
              <BrandMark to="/calendar" onClick={() => setMenuOpen(false)} />
            </Offcanvas.Title>
          </Offcanvas.Header>
          <Offcanvas.Body>
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </Offcanvas.Body>
        </Offcanvas>
        <div className="app-main" id="main">
          <Outlet context={context} />
        </div>
      </div>
    </FiltersProvider>
  );
}

export function useLayout(): LayoutContext {
  return useOutletContext<LayoutContext>();
}
