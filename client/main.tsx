import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import CssBaseline from '@mui/material/CssBaseline';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import '@fontsource-variable/instrument-sans';
import { store } from './api.js';
import { Header, LiveUpdates } from './common.js';
import { AppRoutes } from './routes.js';
import './styles.css';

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
          <AppRoutes />
          <footer className="site-footer"><div className="shell">VehicleAuction · Local demo</div></footer>
        </BrowserRouter>
      </ThemeProvider>
    </Provider>
  </StrictMode>,
);
