import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import mysql from 'mysql2/promise';
import { io } from 'socket.io-client';

const base = process.env.TEST_BASE_URL ?? process.env.APP_ORIGIN ?? 'http://localhost:5173';

async function request(path, { method = 'GET', cookie, body, origin } = {}) {
  const headers = {};
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  const response = await fetch(`${base}/api${path}`, {
    method, headers, body: multipart ? body : JSON.stringify(body),
    redirect: 'manual', signal: AbortSignal.timeout(10_000),
  });
  const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
  return { response, data, status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

function vehicleForm(input, files) {
  const form = new FormData();
  form.set('vehicle', JSON.stringify(input));

  for (const [index, file] of files.entries()) form.append('photos', file, `photo-${index + 1}.jpg`);

  return form;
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
  const civic = await readFile(new URL('../public/vehicles/civic.jpg', import.meta.url));
  const golf = await readFile(new URL('../public/vehicles/golf.jpg', import.meta.url));
  const civicPhoto = new Blob([civic], { type: 'image/jpeg' });
  const golfPhoto = new Blob([golf], { type: 'image/jpeg' });
  let admin;
  let bidder;
  let vehicle;
  let vehicleInput;
  let socket;

  function fixture(title, endsAt = new Date(Date.now() + 60_000).toISOString()) {
    return {
      title, make: 'Honda', model: 'Civic', registrationYear: 2021,
      startingPrice: 25000, bidIncrement: 500,
      mileage: 32100, depreciation: 12000, coeExpiry: '2031-06-09', endsAt,
      specifications: { registrationDate: '2021-06-10', engineCapacity: 1996, coePaid: 25000 },
    };
  }

  async function create(title, endsAt, files = [civicPhoto]) {
    vehicleInput = fixture(title, endsAt);
    const result = await request('/admin/vehicles', {
      method: 'POST', cookie: admin, body: vehicleForm(vehicleInput, files),
    });
    assert.equal(result.status, 201, JSON.stringify(result.data));
    vehicleIds.push(result.data.id);
    return result.data;
  }

  try {
    await t.test('health, catalog, signup, session, login and logout', async () => {
      assert.equal((await request('/health')).data.status, 'ok');
      const catalog = await request('/vehicles');
      assert.ok(catalog.data.vehicles.length > 0);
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

    await t.test('vehicle specifications, required photos, multiple uploads and removal', async () => {
      const input = fixture('API photo fixture');
      const createPhotoVehicle = (body, cookie = admin) => request('/admin/vehicles', {
        method: 'POST', cookie, body,
      });

      assert.equal((await createPhotoVehicle(vehicleForm(input, [civicPhoto]), bidder)).status, 403);
      assert.match((await createPhotoVehicle(input)).data.message, /at least one vehicle photo/);
      assert.equal((await createPhotoVehicle(vehicleForm(input, [
        new Blob(['fake image'], { type: 'image/jpeg' }),
      ]))).status, 400);
      assert.equal((await createPhotoVehicle(vehicleForm(input, [
        new Blob([new Uint8Array(4 * 1024 * 1024 + 1)], { type: 'image/jpeg' }),
      ]))).status, 413);

      const draft = await create(input.title, undefined, [civicPhoto, golfPhoto]);
      const [first, second] = draft.photos;
      assert.equal(draft.photos.length, 2);
      assert.equal(draft.make, 'Honda');
      assert.equal(draft.model, 'Civic');
      assert.deepEqual(draft.specifications, input.specifications);

      const firstResponse = await fetch(base + first.url);
      assert.equal(firstResponse.headers.get('content-type'), 'image/jpeg');
      assert.deepEqual(Buffer.from(await firstResponse.arrayBuffer()), civic);
      assert.deepEqual(Buffer.from(await (await fetch(base + second.url)).arrayBuffer()), golf);

      const edit = (body) => request(`/admin/vehicles/${draft.id}`, {
        method: 'PUT', cookie: admin, body,
      });
      assert.equal((await edit({ ...vehicleInput, removePhotoIds: [first.id, second.id] })).status, 400);
      const retained = await request(`/vehicles/${draft.id}`);
      assert.equal(retained.data.vehicle.photos.length, 2);

      const updated = await edit({
        ...vehicleInput,
        removePhotoIds: [first.id],
        specifications: { ...input.specifications, powerKw: 228 },
      });
      assert.equal(updated.status, 200);
      assert.deepEqual(updated.data.photos, [second]);
      assert.equal(updated.data.specifications.powerKw, 228);
      assert.equal((await fetch(base + first.url)).status, 404);

      assert.equal((await request(`/admin/vehicles/${draft.id}`, { method: 'DELETE', cookie: admin })).status, 204);
      assert.equal((await fetch(base + second.url)).status, 404);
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
