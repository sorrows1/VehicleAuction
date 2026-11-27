import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { UniqueConstraintError } from 'sequelize';
import { z } from 'zod';
import type { Account, Session } from '../shared/types.ts';
import { config } from './config.ts';
import { AccountModel } from './db.ts';
import { HttpError } from './http.ts';
import { hashPassword, verifyPassword } from './passwords.ts';

export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const password = z.string().min(8).max(128);
const credentials = z.object({ email, password: z.string().min(1).max(128) });
const signup = credentials.extend({ name: z.string().trim().min(1).max(80), password });
const sessionCookie = 'va_session';
const oauthCookie = 'va_oauth';
const cookieOptions: CookieOptions = { httpOnly: true, secure: config.secureCookies, sameSite: 'lax' };
const oauthOptions = { ...cookieOptions, path: '/api/auth/google' };
const issuer = 'vehicle-auction';
const redirectUri = `${config.APP_ORIGIN}/api/auth/google/callback`;
const google = new OAuth2Client(config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET, redirectUri);

export const auth = Router();
const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many sign-in attempts. Try again later.' },
});

function accountView({ id, name, email, role }: AccountModel): Account {
  return { id, name, email, role };
}

function sendSession(res: Response, account: AccountModel) {
  const token = jwt.sign({}, config.JWT_SECRET, {
    algorithm: 'HS256', issuer, audience: 'session', subject: String(account.id), expiresIn: '8h',
  });
  res.cookie(sessionCookie, token, { ...cookieOptions, path: '/', maxAge: 8 * 60 * 60 * 1000 });
  return { user: accountView(account), googleEnabled: config.googleEnabled } satisfies Session;
}

async function currentAccount(req: Request) {
  const token: unknown = req.cookies[sessionCookie];
  if (typeof token !== 'string') return null;
  let accountId;
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'], issuer, audience: 'session' });
    if (typeof payload === 'string' || !payload.sub || !/^\d+$/.test(payload.sub)) return null;
    accountId = Number(payload.sub);
  } catch {
    return null;
  }
  return AccountModel.findByPk(accountId);
}

export const requireAccount: RequestHandler = async (req, res, next) => {
  const account = await currentAccount(req);
  if (!account) throw new HttpError(401, 'Sign in to continue.');
  res.locals.account = accountView(account);
  next();
};

export const requireAdmin: RequestHandler = (_req, res, next) => {
  const account: Account = res.locals.account;
  if (account.role !== 'admin') throw new HttpError(403, 'Administrator access is required.');
  next();
};

auth.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

auth.get('/session', async (req, res) => {
  const account = await currentAccount(req);
  res.json({ user: account ? accountView(account) : null, googleEnabled: config.googleEnabled } satisfies Session);
});

auth.post('/signup', authLimit, async (req, res) => {
  const { name, email, password } = signup.parse(req.body);

  try {
    const account = await AccountModel.create({ name, email, passwordHash: await hashPassword(password) });
    res.status(201).json(sendSession(res, account));
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new HttpError(409, 'This email is already registered.');
    throw error;
  }
});

auth.post('/login', authLimit, async (req, res) => {
  const { email, password } = credentials.parse(req.body);
  const account = await AccountModel.findOne({ where: { email } });
  const valid = await verifyPassword(password, account?.passwordHash ?? null);

  if (!account || !valid) throw new HttpError(401, 'Email or password is incorrect.');

  res.json(sendSession(res, account));
});

auth.post('/logout', (_req, res) => {
  res.clearCookie(sessionCookie, { ...cookieOptions, path: '/' }).sendStatus(204);
});

auth.get('/google', authLimit, async (_req, res) => {
  if (!config.googleEnabled) throw new HttpError(503, 'Google sign-in is not configured.');

  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const { codeVerifier, codeChallenge } = await google.generateCodeVerifierAsync();

  const proof = jwt.sign({ state, nonce, codeVerifier }, config.JWT_SECRET, {
    algorithm: 'HS256',
    issuer,
    audience: 'google-oauth',
    expiresIn: '10m',
  });
  res.cookie(oauthCookie, proof, { ...oauthOptions, maxAge: 600_000 });

  res.redirect(google.generateAuthUrl({
    scope: ['openid', 'email', 'profile'],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
  }) + '&nonce=' + encodeURIComponent(nonce));
});

auth.get('/google/callback', async (req, res) => {
  if (!config.googleEnabled) throw new HttpError(503, 'Google sign-in is not configured.');

  res.clearCookie(oauthCookie, oauthOptions);
  const { code, state } = req.query;
  const proof = req.cookies[oauthCookie];

  if (typeof proof !== 'string' || typeof code !== 'string' || typeof state !== 'string') {
    res.redirect('/login?google=failed');
    return;
  }

  try {
    const payload = jwt.verify(proof, config.JWT_SECRET, { algorithms: ['HS256'], issuer, audience: 'google-oauth' });
    if (typeof payload === 'string' || payload.state !== state) throw new Error('Invalid OAuth state');

    const { tokens } = await google.getToken({ code, codeVerifier: payload.codeVerifier, redirect_uri: redirectUri });
    if (!tokens.id_token) throw new Error('Missing Google ID token');

    const ticket = await google.verifyIdToken({ idToken: tokens.id_token, audience: config.GOOGLE_CLIENT_ID });
    const profile = ticket.getPayload();
    if (!profile?.email_verified || !profile.email || profile.nonce !== payload.nonce) {
      throw new Error('Invalid Google ID token claims');
    }

    const [account] = await AccountModel.findOrCreate({
      where: { googleSub: profile.sub },
      defaults: {
        googleSub: profile.sub,
        email: email.parse(profile.email),
        name: profile.name?.trim().slice(0, 80) || 'Google bidder',
      },
    });

    sendSession(res, account);
    res.redirect('/');
  } catch (error) {
    res.redirect(error instanceof UniqueConstraintError ? '/login?google=existing' : '/login?google=failed');
  }
});
