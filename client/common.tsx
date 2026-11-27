import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api, errorMessage, store, useSessionQuery, useSignOutMutation } from './api.js';

export function LiveUpdates() {
  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'], tryAllTransports: true });
    socket.on('connect', () => store.dispatch(api.util.invalidateTags(['Catalog', 'Vehicle'])));
    socket.on('auction:changed', (id: number) => {
      store.dispatch(api.util.invalidateTags(['Catalog', { type: 'Vehicle', id }]));
    });
    return () => { socket.disconnect(); };
  }, []);
  return null;
}

export function Header() {
  const { data } = useSessionQuery();
  const [signOut, { isLoading }] = useSignOutMutation();
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const account = data?.user;

  async function logout() {
    setError('');
    try {
      await signOut().unwrap();
      if (location.pathname === '/admin') navigate('/');
    } catch (error) {
      setError(errorMessage(error, 'Could not sign out. Try again.'));
    }
  }

  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Link to="/" className="brand" aria-label="VehicleAuction home">
          <span className="brand-mark" aria-hidden="true">VA</span>
          <span>VehicleAuction</span>
        </Link>
        <nav aria-label="Main navigation" className="site-nav">
          <NavLink to="/" end className={account?.role === 'admin' ? 'admin-auctions-link' : undefined}>Auctions</NavLink>
          {account?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
          {account ? <>
            <span className="account-name" title={account.name}>{account.name}</span>
            <Button size="small" variant="outlined" color="secondary" onClick={() => void logout()} disabled={isLoading}>Sign out</Button>
          </> : (
            <Button component={Link} to="/login" size="small" variant="contained" color="secondary">Sign in</Button>
          )}
        </nav>
      </div>
      {error && <Alert severity="error" className="shell" onClose={() => setError('')}>{error}</Alert>}
    </header>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return <div className="loading"><CircularProgress size={28} aria-label={label} /></div>;
}

export function FetchError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <Alert severity="error" action={retry && <Button color="inherit" size="small" onClick={retry}>Retry</Button>}>
      {message}
    </Alert>
  );
}

export function Status({ open }: { open: boolean }) {
  return <span className={open ? 'status status-live' : 'status'}>{open ? 'Live' : 'Closed'}</span>;
}

export function VehicleImage({ url, title, lazy = false }: { url: string | null; title: string; lazy?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  if (!url || failedUrl === url) {
    return <div className="vehicle-image vehicle-image-empty">Photo unavailable</div>;
  }
  return (
    <img className="vehicle-image" src={url} alt={title} width={836} height={470}
      loading={lazy ? 'lazy' : 'eager'} onError={() => setFailedUrl(url)} />
  );
}
