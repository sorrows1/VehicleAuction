import { useState } from 'react';
import type { FormEvent } from 'react';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { errorMessage, useCreateVehicleMutation, useUpdateVehicleMutation } from './api.js';
import type { Vehicle, VehicleInput } from '../shared/types.js';

const singaporeOffset = 8 * 60 * 60 * 1000;

function singaporeInput(iso: string) {
  return new Date(Date.parse(iso) + singaporeOffset).toISOString().slice(0, 16);
}

export function VehicleForm({ vehicle, onCancel, onSave }: {
  vehicle?: Vehicle;
  onCancel: () => void;
  onSave: (message: string) => void;
}) {
  const [error, setError] = useState('');
  const [create, creating] = useCreateVehicleMutation();
  const [update, updating] = useUpdateVehicleMutation();
  const busy = creating.isLoading || updating.isLoading;
  const closingInput = singaporeInput(vehicle?.endsAt ?? new Date(Date.now() + 86_400_000).toISOString());
  const hasBids = Boolean(vehicle?.bidCount);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const time = text('endsAt');
    try {
      const input: VehicleInput = {
        title: text('title'),
        registrationYear: Number(text('registrationYear')),
        startingPrice: Number(form.get('startingPrice') ?? vehicle?.startingPrice),
        bidIncrement: Number(form.get('bidIncrement') ?? vehicle?.bidIncrement),
        mileage: Number(text('mileage')),
        depreciation: Number(text('depreciation')),
        coeExpiry: text('coeExpiry'),
        endsAt: vehicle && (!time || time === closingInput) ? vehicle.endsAt : new Date(time + '+08:00').toISOString(),
        imageUrl: text('imageUrl') || null,
        transmission: text('transmission') || null,
        description: text('description') || null,
      };
      const saved = vehicle ? await update({ id: vehicle.id, body: input }).unwrap() : await create(input).unwrap();
      onSave(vehicle ? `Updated ${saved.title}.` : `Added ${saved.title}.`);
    } catch (error) {
      setError(errorMessage(error, 'Could not save the vehicle. Check the form and try again.'));
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onCancel} maxWidth="sm" fullWidth aria-labelledby="vehicle-form-title">
      <DialogTitle id="vehicle-form-title">{vehicle ? 'Edit vehicle' : 'Add vehicle'}</DialogTitle>
      <form className="vehicle-dialog-form" onSubmit={submit}>
        <DialogContent dividers className="form-stack">
          {error && <Alert severity="error">{error}</Alert>}
          <TextField id="vehicle-title" name="title" label="Vehicle name" defaultValue={vehicle?.title}
            required autoFocus fullWidth slotProps={{ htmlInput: { maxLength: 120 } }} />

          <div className="form-grid">
            <TextField id="registration-year" name="registrationYear" type="number" label="Registration year"
              defaultValue={vehicle?.registrationYear} required
              slotProps={{ htmlInput: { min: 1886, max: 2100, step: 1 } }} />
            <TextField id="mileage" name="mileage" type="number" label="Mileage (km)"
              defaultValue={vehicle?.mileage} required slotProps={{ htmlInput: { min: 0, max: 10_000_000, step: 1 } }} />

            <TextField id="starting-price" name="startingPrice" type="number" label="Starting price (S$)"
              defaultValue={vehicle?.startingPrice} required disabled={hasBids}
              slotProps={{ htmlInput: { min: 1, max: 1_000_000_000, step: 1 } }} />
            <TextField id="bid-increment" name="bidIncrement" type="number" label="Bid increment (S$)"
              defaultValue={vehicle?.bidIncrement ?? 500} required disabled={hasBids}
              slotProps={{ htmlInput: { min: 1, max: 1_000_000, step: 1 } }} />
            <TextField id="depreciation" name="depreciation" type="number" label="Depreciation (S$ / yr)"
              defaultValue={vehicle?.depreciation} required
              slotProps={{ htmlInput: { min: 0, max: 1_000_000_000, step: 1 } }} />
            <TextField id="coe-expiry" name="coeExpiry" type="date" label="COE expiry"
              defaultValue={vehicle?.coeExpiry} required slotProps={{ inputLabel: { shrink: true } }} />
          </div>

          <TextField id="closing-time" name="endsAt" type="datetime-local" label="Closing time (SGT)"
            defaultValue={closingInput} required disabled={vehicle?.status === 'closed'}
            slotProps={{ inputLabel: { shrink: true } }} />

          <Accordion disableGutters elevation={0} className="optional-fields">
            <AccordionSummary
              id="optional-details-header"
              aria-controls="optional-details-panel"
              expandIcon={<span aria-hidden="true">⌄</span>}
            >
              Optional details
            </AccordionSummary>
            <AccordionDetails className="form-stack">
              <TextField id="image-url" name="imageUrl" label="Image URL" defaultValue={vehicle?.imageUrl ?? ''}
                helperText="Use HTTPS or a bundled path such as /vehicles/civic.jpg."
                slotProps={{ htmlInput: { maxLength: 500 } }} />
              <TextField id="transmission" name="transmission" label="Transmission"
                defaultValue={vehicle?.transmission ?? ''} slotProps={{ htmlInput: { maxLength: 40 } }} />
              <TextField id="description" name="description" label="Description" multiline minRows={3}
                defaultValue={vehicle?.description ?? ''} slotProps={{ htmlInput: { maxLength: 2000 } }} />
            </AccordionDetails>
          </Accordion>
        </DialogContent>

        <DialogActions>
          <Button onClick={onCancel} disabled={busy} color="secondary">Cancel</Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {busy ? 'Saving…' : vehicle ? 'Save changes' : 'Add vehicle'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
