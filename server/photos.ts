import { raw } from 'express';
import type { Request } from 'express';
import type { Transaction } from 'sequelize';

import { maxPhotoBytes, maxPhotos } from '../shared/photos.ts';
import type { PhotoType } from '../shared/photos.ts';
import type { VehiclePhoto } from '../shared/types.ts';
import { VehiclePhotoModel } from './db.ts';
import { HttpError } from './http.ts';

interface UploadedPhoto {
  contentType: PhotoType;
  data: Buffer;
}

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export const photoUpload = raw({
  type: 'multipart/form-data',
  limit: maxPhotos * maxPhotoBytes + 128 * 1024,
  inflate: false,
});

function photoType(data: Buffer): PhotoType | undefined {
  if (data.length < 12) return undefined;

  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (data.subarray(0, 8).equals(pngSignature)) return 'image/png';
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
}

export async function readVehicleForm(req: Request): Promise<{ payload: unknown; uploads: UploadedPhoto[] }> {
  if (!req.is('multipart/form-data')) return { payload: req.body, uploads: [] };

  let form: FormData;
  let payload: unknown;

  try {
    if (!Buffer.isBuffer(req.body)) throw new Error('Missing multipart body');

    form = await new Response(new Uint8Array(req.body), {
      headers: { 'Content-Type': req.get('content-type') ?? '' },
    }).formData();

    const fields = form.getAll('vehicle');
    if (fields.length !== 1 || typeof fields[0] !== 'string' || Buffer.byteLength(fields[0]) > 16 * 1024) {
      throw new Error('Invalid vehicle fields');
    }

    payload = JSON.parse(fields[0]);
  } catch {
    throw new HttpError(400, 'Send vehicle details with the selected photos.');
  }

  const files = form.getAll('photos');
  if (files.length > maxPhotos) throw new HttpError(400, `Choose up to ${maxPhotos} photos.`);

  const uploads: UploadedPhoto[] = [];

  for (const file of files) {
    if (typeof file === 'string') throw new HttpError(400, 'Choose a JPEG, PNG or WebP image.');
    if (file.size > maxPhotoBytes) throw new HttpError(413, 'Each photo must be 4 MB or smaller.');

    const data = Buffer.from(await file.arrayBuffer());
    const contentType = photoType(data);
    if (!contentType) throw new HttpError(400, 'Choose a JPEG, PNG or WebP image.');

    uploads.push({ contentType, data });
  }

  return { payload, uploads };
}

function photoView({ id, vehicleId }: Pick<VehiclePhotoModel, 'id' | 'vehicleId'>): VehiclePhoto {
  return { id, url: `/api/vehicles/${vehicleId}/photos/${id}` };
}

export async function listVehiclePhotos(vehicleId?: number, transaction?: Transaction) {
  const rows = await VehiclePhotoModel.findAll({
    where: vehicleId === undefined ? undefined : { vehicleId },
    attributes: ['id', 'vehicleId'],
    order: [['id', 'ASC']],
    transaction,
  });
  const photos = new Map<number, VehiclePhoto[]>();

  for (const row of rows) {
    const list = photos.get(row.vehicleId) ?? [];
    list.push(photoView(row));
    photos.set(row.vehicleId, list);
  }

  return photos;
}

export async function saveVehiclePhotos(
  vehicleId: number,
  hasDefaultPhoto: boolean,
  removeIds: number[],
  uploads: UploadedPhoto[],
  transaction: Transaction,
) {
  const existing = (await listVehiclePhotos(vehicleId, transaction)).get(vehicleId) ?? [];
  const removed = new Set(removeIds);
  const retained = existing.filter(({ id }) => !removed.has(id));

  const total = retained.length + uploads.length + Number(hasDefaultPhoto);
  if (total === 0) throw new HttpError(400, 'Add at least one vehicle photo.');
  if (total > maxPhotos) throw new HttpError(400, `A vehicle can have up to ${maxPhotos} photos.`);

  if (removeIds.length) {
    await VehiclePhotoModel.destroy({ where: { vehicleId, id: removeIds }, transaction });
  }

  for (const upload of uploads) {
    const row = await VehiclePhotoModel.create({ vehicleId, ...upload }, { transaction });
    retained.push(photoView(row));
  }

  return retained;
}
