import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import TextField from '@mui/material/TextField';
import { errorMessage, useSessionQuery, useSignInMutation, useSignUpMutation } from './api.js';

export default function AccountPage({ mode }: { mode: 'login' | 'signup' }) {
  const [search] = useSearchParams();
  const [error, setError] = useState('');
  const { data: session, isLoading } = useSessionQuery();
  const [signIn, login] = useSignInMutation();
  const [signUp, signup] = useSignUpMutation();
  const navigate = useNavigate();
  const location = useLocation();
  const target: unknown = location.state?.returnTo;
  const returnTo = typeof target === 'string' && /^\/(admin|vehicles\/\d+)$/.test(target) ? target : '/';
  const googleError = search.get('google');
  const isSignup = mode === 'signup';
  const busy = login.isLoading || signup.isLoading;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const credentials = { email: String(form.get('email')), password: String(form.get('password')) };
    try {
      const result = isSignup
        ? await signUp({ ...credentials, name: String(form.get('name')) }).unwrap()
        : await signIn(credentials).unwrap();
      navigate(returnTo === '/' && result.user?.role === 'admin' ? '/admin' : returnTo, { replace: true });
    } catch (error) {
      setError(errorMessage(error, isSignup ? 'Could not create your account.' : 'Could not sign in.'));
    }
  }

  return (
    <section className="account-panel" aria-labelledby="account-heading">
      <h1 id="account-heading">{isSignup ? 'Create an account' : 'Sign in'}</h1>
      {googleError && <Alert severity="error">
        {googleError === 'existing' ? 'This email already has an account. Sign in with your password.'
          : 'Google sign-in could not finish. Try again.'}
      </Alert>}
      <form className="form-stack" onSubmit={submit}>
        {isSignup && <TextField id="account-name" name="name" label="Name" autoComplete="name" required
          slotProps={{ htmlInput: { maxLength: 80 } }} />}
        <TextField id="account-email" name="email" label="Email" type="email" autoComplete="email" required
          slotProps={{ htmlInput: { maxLength: 254 } }} />
        <TextField id="account-password" name="password" label="Password" type="password" required
          autoComplete={isSignup ? 'new-password' : 'current-password'}
          helperText={isSignup ? 'Use at least 8 characters.' : undefined}
          slotProps={{ htmlInput: { minLength: isSignup ? 8 : undefined, maxLength: 128 } }} />
        {error && <Alert severity="error">{error}</Alert>}
        <Button variant="contained" color="secondary" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
        </Button>
      </form>
      <Divider>or</Divider>
      {session?.googleEnabled
        ? <Button variant="outlined" color="secondary" href="/api/auth/google" fullWidth>Continue with Google</Button>
        : <Button variant="outlined" color="secondary" disabled fullWidth>Continue with Google</Button>}
      {!isLoading && !session?.googleEnabled && <p className="google-note muted">Google sign-in is disabled for this instance.</p>}
      <div className="account-switch">
        <Link to={isSignup ? '/login' : '/signup'} state={{ returnTo }}>
          {isSignup ? 'Already have an account? Sign in' : 'Create an account'}
        </Link>
      </div>
    </section>
  );
}
