// The frame around every screen: the menu, the connection banner, and the
// page itself (<Outlet />).
//
// Desktop: a sidebar with every area.
// Phone (narrower than 768 px): a bottom bar with the four areas used
// most, plus "More" for the rest. Both menus are in the page; CSS shows
// the one that fits the screen.

import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';

import { ConnectionBanner } from './ConnectionBanner.jsx';

export const AREAS = [
  { to: '/', label: 'Home', end: true },
  { to: '/orders', label: 'Orders' },
  { to: '/customers', label: 'Customers' },
  { to: '/workers', label: 'Workers' },
  { to: '/garment-types', label: 'Garment types' },
];

// On a phone, the bottom bar has room for four areas; the rest go under More.
const PHONE_BAR = AREAS.slice(0, 4);
const PHONE_MORE = AREAS.slice(4);

export function Layout() {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreItem = useRef(null);
  const moreButton = useRef(null);
  const location = useLocation();

  // Close the More menu whenever a new page opens.
  useEffect(() => setMoreOpen(false), [location.pathname]);

  // While the More menu is open, Escape or a tap anywhere else closes it.
  useEffect(() => {
    if (!moreOpen) return undefined;

    function onKeyDown(event) {
      if (event.key !== 'Escape') return;
      setMoreOpen(false);
      moreButton.current.focus();
    }
    function onPointerDown(event) {
      if (!moreItem.current.contains(event.target)) setMoreOpen(false);
    }

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [moreOpen]);

  const moreActive = PHONE_MORE.some((area) => location.pathname.startsWith(area.to));

  return (
    <div className="app">
      <aside className="sidebar">
        <p className="brand">
          Tailor<span>Flow</span>
        </p>
        <nav aria-label="Main menu">
          <ul>
            {AREAS.map((area) => (
              <li key={area.to}>
                <NavLink to={area.to} end={area.end}>
                  {area.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className="content">
        <ConnectionBanner />
        <main>
          <Outlet />
        </main>
      </div>

      <nav className="bottom-bar" aria-label="Phone menu">
        <ul>
          {PHONE_BAR.map((area) => (
            <li key={area.to}>
              <NavLink to={area.to} end={area.end}>
                {area.label}
              </NavLink>
            </li>
          ))}
          <li className="more" ref={moreItem}>
            <button
              ref={moreButton}
              type="button"
              className={moreActive ? 'active' : undefined}
              aria-expanded={moreOpen}
              aria-controls={moreOpen ? 'more-menu' : undefined}
              onClick={() => setMoreOpen((open) => !open)}
            >
              More
            </button>
            {moreOpen && (
              <ul id="more-menu" className="more-menu">
                {PHONE_MORE.map((area) => (
                  <li key={area.to}>
                    {/* Closes the menu even when this page is already open. */}
                    <NavLink to={area.to} onClick={() => setMoreOpen(false)}>
                      {area.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            )}
          </li>
        </ul>
      </nav>
    </div>
  );
}
