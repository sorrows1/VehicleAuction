import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import Button from '@mui/material/Button';
import CssBaseline from '@mui/material/CssBaseline';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import '@fontsource-variable/instrument-sans';
import { store } from './api.js';
import { Header, LiveUpdates, Loading } from './common.js';
import { CatalogPage } from './catalog.js';
import './styles.css';

const AuctionPage = lazy(() => import('./auction.js'));
const AccountPage = lazy(() => import('./account.js'));
const AdminPage = lazy(() => import('./admin.js'));

const theme = createTheme({
  palette: {
    primary: { main: '#a63124', dark: '#842218' },
    secondary: { main: '#222321' },
    background: { default: '#f7f6f2', paper: '#fff' },
    text: { primary: '#212220', secondary: '#625f59' },
    divider: '#dfdcd5',
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: '"Instrument Sans Variable", Arial, sans-serif',
    button: { textTransform: 'none', fontWeight: 650, fontSize: '0.95rem' },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { lineHeight: 1.35, minHeight: 42, paddingInline: 15 }, sizeSmall: { minHeight: 34, paddingInline: 11 } },
    },
    MuiOutlinedInput: {
      styleOverrides: { root: { backgroundColor: '#fff' }, notchedOutline: { borderColor: '#cfcac1' } },
    },
    MuiTableCell: { styleOverrides: { head: { fontWeight: 700, background: '#f0eeea' } } },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter>
          <LiveUpdates />
          <Header />
          <main className="shell main">
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route index element={<CatalogPage />} />
                <Route path="vehicles/:id" element={<AuctionPage />} />
                <Route path="login" element={<AccountPage key="login" mode="login" />} />
                <Route path="signup" element={<AccountPage key="signup" mode="signup" />} />
                <Route path="admin" element={<AdminPage />} />
                <Route path="*" element={<><h1>Page not found</h1><Button component={Link} to="/">Back to auctions</Button></>} />
              </Routes>
            </Suspense>
          </main>
          <footer className="site-footer"><div className="shell">VehicleAuction · Local demo</div></footer>
        </BrowserRouter>
      </ThemeProvider>
    </Provider>
  </StrictMode>,
);
