import { useState } from 'react';

import type { Vehicle } from '../shared/types.js';
import { VehicleImage } from './common.js';

export function vehiclePhotos(vehicle: Pick<Vehicle, 'photos' | 'imageUrl'>) {
  const photos = vehicle.photos ?? [];

  return vehicle.imageUrl
    ? [{ id: 'default' as const, url: vehicle.imageUrl }, ...photos]
    : photos;
}

export function VehicleGallery({ vehicle }: { vehicle: Vehicle }) {
  const [selected, setSelected] = useState<number | 'default'>();
  const photos = vehiclePhotos(vehicle);
  const photo = photos.find(({ id }) => id === selected) ?? photos[0];

  return (
    <div className="vehicle-gallery">
      <div className="detail-photo">
        <VehicleImage url={photo?.url ?? null} title={vehicle.title} />
      </div>

      {photos.length > 1 && (
        <div className="gallery-thumbnails" role="group" aria-label="Vehicle photos">
          {photos.map(({ id, url }, index) => (
            <button
              type="button"
              key={id}
              aria-label={`Show photo ${index + 1}`}
              aria-pressed={id === photo?.id}
              onClick={() => setSelected(id)}
            >
              <img src={url} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
