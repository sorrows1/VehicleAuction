import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import mysql from 'mysql2/promise';
import { io } from 'socket.io-client';

const base = process.env.TEST_BASE_URL ?? process.env.APP_ORIGIN ?? 'http://localhost:5173';

async function request(path, { method = 'GET', cookie, body, origin } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  const response = await fetch(`${base}/api${path}`, {
    method, headers, body: JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(10_000),
  });
  const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
  return { response, data, status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

test('local API and MySQL', { timeout: 45_000 }, async (t) => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3307),
    database: process.env.DB_NAME ?? 'vehicle_auction',
    user: process.env.DB_USER ?? 'vehicle_auction',
    password: process.env.DB_PASSWORD,
    timezone: 'Z',
  });
  const fixtureEmail = `api-${randomUUID()}@example.test`;
  const fixturePassword = 'ApiFixture-2026';
  const vehicleIds = [];
  let admin;
  let bidder;
  let vehicle;
  let vehicleInput;
  let socket;

  async function create(title, endsAt = new Date(Date.now() + 60_000).toISOString()) {
    vehicleInput = {
      title, registrationYear: 2021, startingPrice: 25000, bidIncrement: 500,
      mileage: 32100, depreciation: 12000, coeExpiry: '2031-06-09', endsAt,
    };
    const result = await request('/admin/vehicles', { method: 'POST', cookie: admin, body: vehicleInput });
    assert.equal(result.status, 201, JSON.stringify(result.data));
    vehicleIds.push(result.data.id);
    return result.data;
  }

  try {
    await t.test('health, catalog, signup, session, login and logout', async () => {
      assert.equal((await request('/health')).data.status, 'ok');
      const catalog = await request('/vehicles');
      assert.ok(catalog.data.vehicles.some(({ status }) => status === 'open'));
      const body = { name: 'API fixture', email: fixtureEmail, password: fixturePassword };
      const created = await request('/auth/signup', { method: 'POST', body: { ...body, role: 'admin' } });
      assert.equal(created.status, 201, JSON.stringify(created.data));
      assert.equal(created.data.user.role, 'bidder');
      assert.equal('passwordHash' in created.data.user, false);
      assert.match(created.response.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
      bidder = created.cookie;
      assert.equal((await request('/auth/session', { cookie: bidder })).data.user.email, fixtureEmail);
      assert.equal((await request('/auth/signup', { method: 'POST', body })).status, 409);
      assert.equal((await request('/auth/login', { method: 'POST', body: { ...body, password: 'wrong' } })).status, 401);
      const login = await request('/auth/login', { method: 'POST', body });
      assert.equal(login.status, 200);
      const logout = await request('/auth/logout', { method: 'POST', cookie: login.cookie });
      assert.equal(logout.status, 204);
      assert.match(logout.response.headers.get('set-cookie'), /^va_session=;/);
      assert.equal((await request('/auth/session')).data.user, null);
      if (!(await request('/auth/session')).data.googleEnabled) {
        assert.equal((await request('/auth/google')).status, 503);
      }
      const administrator = await request('/auth/login', {
        method: 'POST', body: {
          email: process.env.DEMO_ADMIN_EMAIL, password: process.env.DEMO_ADMIN_PASSWORD,
        },
      });
      assert.equal(administrator.data.user?.role, 'admin');
      admin = administrator.cookie;
    });

    await t.test('admin authorization, origin, validation and CRUD', async () => {
      assert.equal((await request('/admin/vehicles', { method: 'POST', body: {} })).status, 401);
      assert.equal((await request('/admin/vehicles', { method: 'POST', cookie: bidder, body: {} })).status, 403);
      assert.equal((await request('/admin/vehicles', {
        method: 'POST', cookie: admin, origin: 'https://example.test', body: {},
      })).status, 403);
      assert.equal((await request('/admin/vehicles', { method: 'POST', cookie: admin, body: {} })).status, 400);
      const draft = await create('API CRUD fixture');
      const detail = await request(`/vehicles/${draft.id}`);
      assert.equal(detail.data.vehicle.mileage, 32100);
      assert.equal(detail.data.vehicle.coeExpiry, '2031-06-09');
      const updated = await request(`/admin/vehicles/${draft.id}`, {
        method: 'PUT', cookie: admin, body: { ...vehicleInput, title: 'Updated API CRUD fixture' },
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.data.title, 'Updated API CRUD fixture');
      assert.equal((await request(`/admin/vehicles/${draft.id}`, { method: 'DELETE', cookie: admin })).status, 204);
      assert.equal((await request(`/vehicles/${draft.id}`)).status, 404);
    });

    await t.test('concurrent minimum bid, Socket.IO notification, history and close', async () => {
      vehicle = await create('API concurrent bid fixture');
      const path = `/vehicles/${vehicle.id}/bids`;
      assert.equal((await request(path, { method: 'POST', body: { amount: 25000 } })).status, 401);
      assert.equal((await request(path, { method: 'POST', cookie: bidder, body: { amount: 24999 } })).status, 409);

      socket = io(base, { transports: ['websocket'], reconnection: false, timeout: 3000 });
      await once(socket, 'connect', { signal: AbortSignal.timeout(4000) });
      const changed = once(socket, 'auction:changed', { signal: AbortSignal.timeout(5000) });
      const submit = () => request(path, { method: 'POST', cookie: bidder, body: { amount: 25000 } });
      const [first, second] = await Promise.all([submit(), submit()]);
      assert.deepEqual([first.status, second.status].sort(), [201, 409]);
      assert.deepEqual(await changed, [vehicle.id]);
      const detail = await request(`/vehicles/${vehicle.id}`);
      assert.equal(detail.data.vehicle.bidCount, 1);
      assert.equal(detail.data.vehicle.currentBid, 25000);
      assert.equal(detail.data.vehicle.minimumBid, 25500);
      assert.equal(detail.data.bids[0].amount, 25000);

      const closing = request(`/admin/vehicles/${vehicle.id}/close`, { method: 'POST', cookie: admin });
      const nextBid = request(path, { method: 'POST', cookie: bidder, body: { amount: 25500 } });
      const [closed, racingBid] = await Promise.all([closing, nextBid]);
      assert.equal(closed.data.status, 'closed');
      assert.ok([201, 409].includes(racingBid.status));
      const final = (await request(`/vehicles/${vehicle.id}`)).data;
      assert.equal(final.vehicle.bidCount, racingBid.status === 201 ? 2 : 1);
      if (racingBid.status === 201) {
        assert.ok(Date.parse(final.bids[0].placedAt) <= Date.parse(final.vehicle.endsAt));
      }
      assert.equal((await request(path, { method: 'POST', cookie: bidder, body: { amount: 26000 } })).status, 409);
      const reopen = await request(`/admin/vehicles/${vehicle.id}`, {
        method: 'PUT', cookie: admin, body: { ...vehicleInput, endsAt: new Date(Date.now() + 60_000).toISOString() },
      });
      assert.equal(reopen.status, 409);
      assert.equal((await request(`/admin/vehicles/${vehicle.id}`, { method: 'DELETE', cookie: admin })).status, 409);
    });

    await t.test('a bid waiting for the row lock is rejected after the deadline', async () => {
      const expiresAt = Date.now() + 2400;
      const expiring = await create('API expiry fixture', new Date(expiresAt).toISOString());
      await connection.beginTransaction();
      let pending;
      try {
        await connection.execute('SELECT id FROM vehicles WHERE id = ? FOR UPDATE', [expiring.id]);
        let settled = false;
        pending = request(`/vehicles/${expiring.id}/bids`, {
          method: 'POST', cookie: bidder, body: { amount: 25000 },
        }).then((result) => { settled = true; return result; });
        await delay(300);
        assert.equal(settled, false, 'request must wait for the auction row');
        await delay(Math.max(0, expiresAt - Date.now() + 150));
      } finally {
        await connection.rollback();
      }
      const outcome = await pending;
      assert.equal(outcome.status, 409);
      assert.match(outcome.data.message, /closed/);
      const detail = (await request(`/vehicles/${expiring.id}`)).data;
      assert.equal(detail.vehicle.status, 'closed');
      assert.equal(detail.vehicle.bidCount, 0);
    });
  } finally {
    socket?.disconnect();
    try {
      await connection.beginTransaction();
      for (const id of vehicleIds) {
        await connection.execute('DELETE FROM bids WHERE vehicleId = ?', [id]);
        await connection.execute('DELETE FROM vehicles WHERE id = ?', [id]);
      }
      await connection.execute('DELETE FROM accounts WHERE email = ?', [fixtureEmail]);
      await connection.commit();
    } finally {
      await connection.end();
    }
  }
});
