import { useEffect, useRef, useState } from 'react';
import Button from '@mui/material/Button';

import { maxPhotoBytes, maxPhotos, photoTypes } from '../shared/photos.js';
import type { vehiclePhotos } from './vehicle-gallery.js';

export interface PhotoSelection {
  saved: ReturnType<typeof vehiclePhotos>;
  pending: File[];
}

function fileKey(file: File) {
  return [file.name, file.size, file.lastModified].join(':');
}

function FilePreview({ file }: { file: File }) {
  const [url, setUrl] = useState('');

  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);

    return () => URL.revokeObjectURL(preview);
  }, [file]);

  return url ? <img src={url} alt={file.name} /> : null;
}

export function VehiclePhotoPicker({ photos, onChange, disabled }: {
  photos: PhotoSelection;
  onChange: (photos: PhotoSelection) => void;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const photoCount = photos.saved.length + photos.pending.length;

  function addFiles(files: FileList) {
    if (disabled) return;

    const pending = [...photos.pending];
    const keys = new Set(pending.map(fileKey));
    let problem = '';

    for (const file of files) {
      if (keys.has(fileKey(file))) continue;

      const supported = photoTypes.some((type) => type === file.type)
        || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
      if (!supported || file.size === 0) {
        problem = 'Choose JPEG, PNG or WebP images.';
        continue;
      }

      if (file.size > maxPhotoBytes) {
        problem = 'Each photo must be 4 MB or smaller.';
        continue;
      }

      if (photos.saved.length + pending.length === maxPhotos) {
        problem = `A vehicle can have up to ${maxPhotos} photos.`;
        break;
      }

      pending.push(file);
      keys.add(fileKey(file));
    }

    setMessage(problem);
    onChange({ ...photos, pending });
  }

  return (
    <section className="form-stack photo-picker" aria-labelledby="vehicle-photos-heading">
      <h3 id="vehicle-photos-heading">Vehicle photos</h3>

      <div
        className="photo-drop-zone"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          addFiles(event.dataTransfer.files);
        }}
      >
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept={photoTypes.join(',')}
          aria-label="Vehicle photos"
          onChange={(event) => {
            if (event.target.files?.length) addFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <Button
          type="button"
          variant="outlined"
          aria-describedby="vehicle-photo-hint"
          disabled={disabled || photoCount >= maxPhotos}
          onClick={() => input.current?.click()}
        >
          Choose photos
        </Button>
        <span className="muted">or drag them here</span>
      </div>

      <p className="muted" id="vehicle-photo-hint">
        At least one photo is required. Add up to {maxPhotos} JPEG, PNG or WebP images, 4 MB each.
      </p>
      {message && <p className="photo-error" role="alert">{message}</p>}

      {photoCount > 0 && (
        <ul className="photo-previews" aria-label="Selected photos">
          {photos.saved.map(({ id, url }, index) => (
            <li key={id}>
              <img src={url} alt={`Saved photo ${index + 1}`} />
              <Button
                size="small"
                disabled={disabled}
                aria-label={`Remove photo ${index + 1}`}
                onClick={() => {
                  setMessage('');
                  onChange({ ...photos, saved: photos.saved.filter((photo) => photo.id !== id) });
                }}
              >
                Remove
              </Button>
            </li>
          ))}

          {photos.pending.map((file, index) => (
            <li key={fileKey(file)}>
              <FilePreview file={file} />
              <Button
                size="small"
                disabled={disabled}
                aria-label={`Remove photo ${photos.saved.length + index + 1}`}
                onClick={() => {
                  setMessage('');
                  onChange({ ...photos, pending: photos.pending.filter((entry) => entry !== file) });
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
