import { useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import {
  errorMessage, liveQuery, useCatalogQuery, useCloseVehicleMutation, useDeleteVehicleMutation, useSessionQuery,
} from './api.js';
import { FetchError, Loading, Status } from './common.js';
import { dateTime, isOpen, money, useAuctionClock } from './format.js';
import { VehicleForm } from './vehicle-form.js';
import type { Catalog, Vehicle } from '../shared/types.js';

type Action =
  | { kind: 'add' }
  | { kind: 'edit' | 'close' | 'delete'; vehicle: Vehicle };

function AuctionTable({ catalog, refreshedAt, onAction }: {
  catalog: Catalog;
  refreshedAt?: number;
  onAction: (action: Action) => void;
}) {
  const now = useAuctionClock(catalog.serverTime, refreshedAt);
  const rows = catalog.vehicles.map((vehicle) => ({ vehicle, open: isOpen(vehicle, now) }));
  const live = rows.filter((row) => row.open).length;

  return (
    <>
      <dl className="admin-summary">
        <div>
          <dt>Total vehicles</dt>
          <dd>{rows.length}</dd>
        </div>
        <div>
          <dt>Live</dt>
          <dd>{live}</dd>
        </div>
        <div>
          <dt>Closed</dt>
          <dd>{rows.length - live}</dd>
        </div>
        <div>
          <dt>Total bids</dt>
          <dd>{rows.reduce((total, { vehicle }) => total + vehicle.bidCount, 0)}</dd>
        </div>
      </dl>

      {!rows.length ? <div className="empty-panel">Add a vehicle to open the first auction.</div> : (
        <div className="table-frame admin-table-frame" tabIndex={0} aria-label="Scrollable auction table" role="region">
          <Table size="small" aria-label="Auction monitoring" className="admin-table">
            <TableHead>
              <TableRow>
                <TableCell>Vehicle</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Highest bid</TableCell>
                <TableCell align="right">Bids</TableCell>
                <TableCell>Closing time (SGT)</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map(({ vehicle, open }) => (
                <TableRow key={vehicle.id}>
                  <TableCell component="th" scope="row">
                    <Link to={`/vehicles/${vehicle.id}`} className="table-link">{vehicle.title}</Link>
                  </TableCell>
                  <TableCell><Status open={open} /></TableCell>
                  <TableCell>{vehicle.currentBid === null ? '—' : money(vehicle.currentBid)}</TableCell>
                  <TableCell align="right">{vehicle.bidCount}</TableCell>
                  <TableCell><time dateTime={vehicle.endsAt}>{dateTime(vehicle.endsAt)}</time></TableCell>
                  <TableCell>
                    <div className="row-actions">
                      <Button onClick={() => onAction({ kind: 'edit', vehicle })} size="small">Edit</Button>
                      {open && <Button onClick={() => onAction({ kind: 'close', vehicle })} size="small">Close</Button>}
                      {vehicle.bidCount === 0 && <Button onClick={() => onAction({ kind: 'delete', vehicle })} size="small">Delete</Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

function ConfirmAuctionAction({ kind, vehicle, onCancel, onSave }: {
  kind: 'close' | 'delete';
  vehicle: Vehicle;
  onCancel: () => void;
  onSave: (message: string) => void;
}) {
  const [error, setError] = useState('');
  const [close, closing] = useCloseVehicleMutation();
  const [remove, removing] = useDeleteVehicleMutation();
  const busy = closing.isLoading || removing.isLoading;
  const closeAuction = kind === 'close';

  async function confirm() {
    setError('');
    try {
      if (closeAuction) {
        await close(vehicle.id).unwrap();
        onSave(`Closed the auction for ${vehicle.title}.`);
      } else {
        await remove(vehicle.id).unwrap();
        onSave(`Deleted ${vehicle.title}.`);
      }
    } catch (error) {
      setError(errorMessage(error, 'Could not finish this action. Try again.'));
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onCancel} maxWidth="xs" fullWidth aria-labelledby="admin-confirm-title">
      <DialogTitle id="admin-confirm-title">{closeAuction ? 'Close auction?' : 'Delete vehicle?'}</DialogTitle>
      <DialogContent className="form-stack">
        <p>{closeAuction ? `Bidding for ${vehicle.title} will end immediately.` : `${vehicle.title} will be removed from the catalog.`}</p>
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={onCancel} disabled={busy} color="secondary">Cancel</Button>
        <Button variant="contained" onClick={() => void confirm()} disabled={busy}>
          {closeAuction ? 'Close auction' : 'Delete vehicle'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Dashboard() {
  const { data, error, isLoading, fulfilledTimeStamp, refetch } = useCatalogQuery(undefined, liveQuery);
  const [action, setAction] = useState<Action>();
  const [notice, setNotice] = useState('');
  const dismiss = () => setAction(undefined);

  function done(message: string) {
    setNotice(message);
    dismiss();
  }

  return (
    <>
      <div className="page-heading admin-heading">
        <h1>Auction dashboard</h1>
        <Button variant="contained" onClick={() => setAction({ kind: 'add' })}>＋ Add vehicle</Button>
      </div>
      {notice && <Alert severity="success" className="admin-notice" onClose={() => setNotice('')}>{notice}</Alert>}
      {isLoading && <Loading label="Loading auction dashboard" />}
      {error && <FetchError message={errorMessage(error, 'Could not load the dashboard.')} retry={refetch} />}
      {data && <AuctionTable catalog={data} refreshedAt={fulfilledTimeStamp} onAction={setAction} />}
      {action?.kind === 'add' && <VehicleForm onCancel={dismiss} onSave={done} />}
      {action?.kind === 'edit' && <VehicleForm vehicle={action.vehicle} onCancel={dismiss} onSave={done} />}
      {(action?.kind === 'close' || action?.kind === 'delete') &&
        <ConfirmAuctionAction kind={action.kind} vehicle={action.vehicle} onCancel={dismiss} onSave={done} />}
    </>
  );
}

export default function AdminPage() {
  const { data, error, isLoading, refetch } = useSessionQuery();
  if (isLoading) return <Loading label="Checking administrator access" />;
  if (error) return <FetchError message="Could not check administrator access." retry={refetch} />;
  if (data?.user?.role === 'admin') return <Dashboard />;
  return (
    <>
      <h1>Auction dashboard</h1>
      <Alert severity="warning">Administrator access is required.</Alert>
      {!data?.user && <Button sx={{ mt: 2 }} component={Link} to="/login" state={{ returnTo: '/admin' }} variant="contained">Sign in</Button>}
    </>
  );
}
