import { Router } from 'express';
import { Transaction } from 'sequelize';
import { z } from 'zod';
import { maxPhotos } from '../shared/photos.ts';
import type { Account, Auction, Catalog, Vehicle, VehiclePhoto } from '../shared/types.ts';
import { requireAccount, requireAdmin } from './auth.ts';
import { BidModel, databaseTime, db, VehicleModel, VehiclePhotoModel } from './db.ts';
import { HttpError } from './http.ts';
import { listVehiclePhotos, photoUpload, readVehicleForm, saveVehiclePhotos } from './photos.ts';

const maxPrice = 1_000_000_000;
const wholePrice = z.number().int().min(1).max(maxPrice);
const vehicleId = z.coerce.number().int().min(1).max(4_294_967_295);
const optionalMoney = z.number().int().min(0).max(maxPrice).optional();
const shortSpecification = z.string().trim().min(1).max(60).optional();

const vehicleSpecifications = z.object({
  registrationDate: z.iso.date().optional(),
  manufactureYear: z.number().int().min(1886).max(2100).optional(),
  bodyType: shortSpecification,
  fuelType: shortSpecification,
  engineCapacity: z.number().int().min(0).max(30_000).optional(),
  powerKw: z.number().int().min(0).max(4000).optional(),
  owners: z.number().int().min(0).max(100).optional(),

  coePaid: optionalMoney,
  omv: optionalMoney,
  arf: optionalMoney,
  roadTax: optionalMoney,

  features: z.string().trim().min(1).max(2000).optional(),
  accessories: z.string().trim().min(1).max(2000).optional(),
});

const vehicleInput = z.object({
  title: z.string().trim().min(1).max(120),
  make: z.string().trim().min(1).max(60).optional(),
  model: z.string().trim().min(1).max(80).optional(),
  registrationYear: z.number().int().min(1886).max(2100),

  startingPrice: wholePrice,
  bidIncrement: z.number().int().min(1).max(1_000_000),

  mileage: z.number().int().min(0).max(10_000_000),
  depreciation: z.number().int().min(0).max(maxPrice),
  coeExpiry: z.iso.date(),

  endsAt: z.iso.datetime().transform((date) => new Date(date)),

  transmission: z.string().trim().min(1).max(40).nullable().default(null),
  description: z.string().trim().min(1).max(2000).nullable().default(null),
  specifications: vehicleSpecifications.optional(),

  removePhotoIds: z.array(vehicleId).max(maxPhotos).default([]),
  removeDefaultImage: z.boolean().default(false),
});

function nextBid(row: VehicleModel) {
  return row.currentBid === null ? row.startingPrice : row.currentBid + row.bidIncrement;
}

function serializeVehicle(row: VehicleModel, now: Date, photos: VehiclePhoto[]): Vehicle {
  const open = row.endsAt > now;
  const minimum = nextBid(row);

  return {
    id: row.id,
    title: row.title,
    make: row.make,
    model: row.model,
    registrationYear: row.registrationYear,

    startingPrice: row.startingPrice,
    bidIncrement: row.bidIncrement,

    mileage: row.mileage,
    depreciation: row.depreciation,
    coeExpiry: row.coeExpiry,

    endsAt: row.endsAt.toISOString(),

    imageUrl: row.imageUrl,
    photos,
    transmission: row.transmission,
    description: row.description,
    specifications: row.specifications ?? {},

    currentBid: row.currentBid,
    bidCount: row.bidCount,
    minimumBid: open && minimum <= maxPrice ? minimum : null,
    status: open ? 'open' : 'closed',
  };
}

function checkRegistrationYear(registrationDate: string | undefined, year: number) {
  if (registrationDate && Number(registrationDate.slice(0, 4)) !== year) {
    throw new HttpError(400, 'Registration date must match the registration year.');
  }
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

  router.get('/vehicles', async (_req, res) => {
    const catalog = await db.transaction({
      isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ,
    }, async (transaction): Promise<Catalog> => {
      const rows = await VehicleModel.findAll({ order: [['endsAt', 'ASC'], ['id', 'ASC']], transaction });
      const photos = await listVehiclePhotos(undefined, transaction);
      const now = await databaseTime(transaction);

      return {
        vehicles: rows.map((row) => serializeVehicle(row, now, photos.get(row.id) ?? [])),
        serverTime: now.toISOString(),
      };
    });

    res.json(catalog);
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
      const photos = await listVehiclePhotos(id, transaction);
      const now = await databaseTime(transaction);

      return {
        vehicle: serializeVehicle(vehicle, now, photos.get(id) ?? []),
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

  router.get('/vehicles/:id/photos/:photoId', async (req, res) => {
    const id = vehicleId.parse(req.params.id);
    const photoId = vehicleId.parse(req.params.photoId);
    const photo = await VehiclePhotoModel.findOne({ where: { vehicleId: id, id: photoId } });

    if (!photo) throw new HttpError(404, 'Photo not found.');

    res.type(photo.contentType).send(photo.data);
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

  router.post('/admin/vehicles', photoUpload, async (req, res) => {
    const { payload, uploads } = await readVehicleForm(req);
    const { removePhotoIds: _removePhotoIds, removeDefaultImage: _removeDefaultImage, ...input } = vehicleInput.parse(payload);

    if (!input.make || !input.model) throw new HttpError(400, 'Choose a make and model.');
    if (!uploads.length) throw new HttpError(400, 'Add at least one vehicle photo.');
    checkRegistrationYear(input.specifications?.registrationDate, input.registrationYear);

    const created = await db.transaction(async (transaction) => {
      const now = await databaseTime(transaction);
      if (input.endsAt <= now) throw new HttpError(400, 'Choose an auction closing time in the future.');

      const vehicle = await VehicleModel.create({
        ...input, imageUrl: null, specifications: input.specifications ?? {},
      }, { transaction });
      const photos = await saveVehiclePhotos(vehicle.id, false, [], uploads, transaction);

      return serializeVehicle(vehicle, now, photos);
    });

    notify(created.id);
    res.status(201).json(created);
  });

  router.put('/admin/vehicles/:id', photoUpload, async (req, res) => {
    const id = vehicleId.parse(req.params.id);
    const { payload, uploads } = await readVehicleForm(req);
    const { removePhotoIds, removeDefaultImage, ...input } = vehicleInput.parse(payload);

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

      const make = input.make ?? vehicle.make;
      const model = input.model ?? vehicle.model;
      if (!make || !model) throw new HttpError(400, 'Choose a make and model.');

      const specifications = input.specifications ?? vehicle.specifications;
      checkRegistrationYear(specifications?.registrationDate, input.registrationYear);

      const imageUrl = removeDefaultImage ? null : vehicle.imageUrl;
      const photos = await saveVehiclePhotos(id, Boolean(imageUrl), removePhotoIds, uploads, transaction);
      await vehicle.update({ ...input, make, model, specifications, imageUrl }, { transaction });

      return serializeVehicle(vehicle, now, photos);
    });

    notify(id);
    res.json(updated);
  });

  router.post('/admin/vehicles/:id/close', async (req, res) => {
    const id = vehicleId.parse(req.params.id);

    const closed = await changeVehicle(id, async (vehicle, now, transaction) => {
      if (vehicle.endsAt > now) await vehicle.update({ endsAt: now }, { transaction });
      const photos = await listVehiclePhotos(id, transaction);

      return serializeVehicle(vehicle, now, photos.get(id) ?? []);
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
