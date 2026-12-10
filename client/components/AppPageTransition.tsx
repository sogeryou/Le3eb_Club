import type { ReactNode } from 'react';
import type { PageDirection } from '../router/pageTransition';
import type { View } from '../router/routes';
import './appPageTransition.css';

export function AppPageTransition({ view, direction, children }: {
  view: View;
  direction: PageDirection;
  children: ReactNode;
}) {
  return (
    <div className="app-page-viewport">
      <div key={view} className="app-page-frame" data-page-direction={direction}>
        {children}
      </div>
    </div>
  );
}
