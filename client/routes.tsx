import { lazy, Suspense, useLayoutEffect } from 'react';
import Button from '@mui/material/Button';
import { Link, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';

import { CatalogPage } from './catalog.js';
import { Loading } from './common.js';

const AuctionPage = lazy(() => import('./auction.js'));
const AccountPage = lazy(() => import('./account.js'));
const AdminPage = lazy(() => import('./admin.js'));

export function AppRoutes() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  useLayoutEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navigationType]);

  return (
    <main className="shell main">
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route index element={<CatalogPage />} />
          <Route path="vehicles/:id" element={<AuctionPage />} />
          <Route path="login" element={<AccountPage key="login" mode="login" />} />
          <Route path="signup" element={<AccountPage key="signup" mode="signup" />} />
          <Route path="admin" element={<AdminPage />} />
          <Route path="*" element={
            <>
              <h1>Page not found</h1>
              <Button component={Link} to="/">Back to auctions</Button>
            </>
          } />
        </Routes>
      </Suspense>
    </main>
  );
}
