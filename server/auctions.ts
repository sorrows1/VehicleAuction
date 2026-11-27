import { Router } from 'express';
import { Transaction } from 'sequelize';
import { z } from 'zod';
import type { Account, Auction, Catalog, Vehicle } from '../shared/types.ts';
import { requireAccount, requireAdmin } from './auth.ts';
import { BidModel, databaseTime, db, VehicleModel } from './db.ts';
import { HttpError } from './http.ts';

const maxPrice = 1_000_000_000;
const wholePrice = z.number().int().min(1).max(maxPrice);
const localImage = /^\/vehicles\/[a-z0-9-]+\.(avif|webp|jpe?g|png)$/i;

const vehicleInput = z.object({
  title: z.string().trim().min(1).max(120),
  registrationYear: z.number().int().min(1886).max(2100),

  startingPrice: wholePrice,
  bidIncrement: z.number().int().min(1).max(1_000_000),

  mileage: z.number().int().min(0).max(10_000_000),
  depreciation: z.number().int().min(0).max(maxPrice),
  coeExpiry: z.iso.date(),

  endsAt: z.iso.datetime().transform((date) => new Date(date)),

  imageUrl: z.string().trim().max(500)
    .refine(
      (url) => localImage.test(url) || z.url({ protocol: /^https$/ }).safeParse(url).success,
      'Use an HTTPS image URL or a bundled vehicle image.',
    )
    .nullable().default(null),
  transmission: z.string().trim().min(1).max(40).nullable().default(null),
  description: z.string().trim().min(1).max(2000).nullable().default(null),
});

function nextBid(row: VehicleModel) {
  return row.currentBid === null ? row.startingPrice : row.currentBid + row.bidIncrement;
}

function serializeVehicle(row: VehicleModel, now: Date): Vehicle {
  const open = row.endsAt > now;
  const minimum = nextBid(row);

  return {
    id: row.id,
    title: row.title,
    registrationYear: row.registrationYear,

    startingPrice: row.startingPrice,
    bidIncrement: row.bidIncrement,

    mileage: row.mileage,
    depreciation: row.depreciation,
    coeExpiry: row.coeExpiry,

    endsAt: row.endsAt.toISOString(),

    imageUrl: row.imageUrl,
    transmission: row.transmission,
    description: row.description,

    currentBid: row.currentBid,
    bidCount: row.bidCount,
    minimumBid: open && minimum <= maxPrice ? minimum : null,
    status: open ? 'open' : 'closed',
  };
}

async function findVehicle(id: number, transaction: Transaction, forUpdate = false) {
  const vehicle = await VehicleModel.findByPk(id, {
    transaction,
    lock: forUpdate ? transaction.LOCK.UPDATE : undefined,
  });

  if (!vehicle) throw new HttpError(404, 'Vehicle not found.');

  return vehicle;
}

async function changeVehicle<T>(
  id: number,
  change: (vehicle: VehicleModel, now: Date, transaction: Transaction) => Promise<T>,
) {
  return db.transaction(async (transaction) => {
    const vehicle = await findVehicle(id, transaction, true);
    const now = await databaseTime(transaction);

    return change(vehicle, now, transaction);
  });
}

export function auctions(notify: (id: number) => void) {
  const router = Router();
  const vehicleId = z.coerce.number().int().min(1).max(4_294_967_295);

  router.get('/vehicles', async (_req, res) => {
    const rows = await VehicleModel.findAll({ order: [['endsAt', 'ASC'], ['id', 'ASC']] });
    const now = await databaseTime();

    res.json({
      vehicles: rows.map((row) => serializeVehicle(row, now)),
      serverTime: now.toISOString(),
    } satisfies Catalog);
  });

  router.get('/vehicles/:id', async (req, res) => {
    const id = vehicleId.parse(req.params.id);
    const auction = await db.transaction({
      isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ,
    }, async (transaction): Promise<Auction> => {
      const vehicle = await findVehicle(id, transaction);
      const bids = await BidModel.findAll({
        where: { vehicleId: id },
        order: [['id', 'DESC']],
        limit: 50,
        transaction,
      });
      const now = await databaseTime(transaction);

      return {
        vehicle: serializeVehicle(vehicle, now),
        bids: bids.map((bid) => ({
          id: bid.id,
          amount: bid.amount,
          bidder: `Bidder ${bid.accountId}`,
          placedAt: bid.placedAt.toISOString(),
        })),
        serverTime: now.toISOString(),
      };
    });

    res.json(auction);
  });

  router.post('/vehicles/:id/bids', requireAccount, async (req, res) => {
    const id = vehicleId.parse(req.params.id);
    const { amount } = z.object({ amount: wholePrice }).parse(req.body);
    const account: Account = res.locals.account;

    const bid = await changeVehicle(id, async (vehicle, now, transaction) => {
      if (vehicle.endsAt <= now) throw new HttpError(409, 'This auction has closed.');

      const minimum = nextBid(vehicle);
      if (minimum > maxPrice) throw new HttpError(409, 'This auction has reached the bid limit.');
      if (amount < minimum) {
        throw new HttpError(409, `The minimum bid is now S$${minimum.toLocaleString('en-SG')}.`);
      }

      const accepted = await BidModel.create({
        vehicleId: id,
        accountId: account.id,
        amount,
        placedAt: now,
      }, { transaction });
      await vehicle.update({ currentBid: amount, bidCount: vehicle.bidCount + 1 }, { transaction });

      return { id: accepted.id, amount, placedAt: now.toISOString() };
    });

    notify(id);
    res.status(201).json(bid);
  });

  router.use('/admin', requireAccount, requireAdmin);

  router.post('/admin/vehicles', async (req, res) => {
    const input = vehicleInput.parse(req.body);
    const now = await databaseTime();

    if (input.endsAt <= now) throw new HttpError(400, 'Choose an auction closing time in the future.');

    const vehicle = await VehicleModel.create(input);
    notify(vehicle.id);
    res.status(201).json(serializeVehicle(vehicle, now));
  });

  router.put('/admin/vehicles/:id', async (req, res) => {
    const id = vehicleId.parse(req.params.id);
    const input = vehicleInput.parse(req.body);

    const updated = await changeVehicle(id, async (vehicle, now, transaction) => {
      if (
        input.endsAt.getTime() !== vehicle.endsAt.getTime() &&
        (vehicle.endsAt <= now || input.endsAt <= now)
      ) {
        throw new HttpError(409, 'Change the closing time only while the auction is open.');
      }
      if (
        vehicle.bidCount > 0 &&
        (input.startingPrice !== vehicle.startingPrice || input.bidIncrement !== vehicle.bidIncrement)
      ) {
        throw new HttpError(409, 'Starting price and bid increment are locked once bidding starts.');
      }

      await vehicle.update(input, { transaction });

      return serializeVehicle(vehicle, now);
    });

    notify(id);
    res.json(updated);
  });

  router.post('/admin/vehicles/:id/close', async (req, res) => {
    const id = vehicleId.parse(req.params.id);

    const closed = await changeVehicle(id, async (vehicle, now, transaction) => {
      if (vehicle.endsAt > now) await vehicle.update({ endsAt: now }, { transaction });
      return serializeVehicle(vehicle, now);
    });

    notify(id);
    res.json(closed);
  });

  router.delete('/admin/vehicles/:id', async (req, res) => {
    const id = vehicleId.parse(req.params.id);

    await changeVehicle(id, async (vehicle, _now, transaction) => {
      if (vehicle.bidCount > 0) throw new HttpError(409, 'Vehicles with bids are kept for their auction history.');

      await vehicle.destroy({ transaction });
    });

    notify(id);
    res.sendStatus(204);
  });

  return router;
}
