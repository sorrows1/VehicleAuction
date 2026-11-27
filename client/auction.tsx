import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import { errorMessage, liveQuery, useAuctionQuery, usePlaceBidMutation, useSessionQuery } from './api.js';
import { FetchError, Loading, Status } from './common.js';
import { countdown, date, dateTime, isOpen, mileage, money, useAuctionClock } from './format.js';
import type { Auction, Bid, Vehicle } from '../shared/types.js';
import { VehicleGallery } from './vehicle-gallery.js';
import { VehicleSpecificationsDetails } from './vehicle-specifications.js';

function BidForm({ vehicle, minimum }: { vehicle: Vehicle; minimum: number }) {
  const [entry, setEntry] = useState<string>();
  const [feedback, setFeedback] = useState<{ severity: 'success' | 'error'; text: string }>();
  const [placeBid, { isLoading }] = usePlaceBidMutation();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(undefined);
    const amount = Number(entry ?? minimum);
    try {
      await placeBid({ id: vehicle.id, amount }).unwrap();
      setEntry(undefined);
      setFeedback({ severity: 'success', text: `Bid placed for ${money(amount)}.` });
    } catch (error) {
      setFeedback({ severity: 'error', text: errorMessage(error, 'Could not place your bid. Try again.') });
    }
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <TextField id="bid-amount" label="Bid amount (S$)" type="number" size="small" required
        value={entry ?? String(minimum)} onChange={(event) => setEntry(event.target.value)}
        helperText={`Minimum ${money(minimum)}`}
        slotProps={{ htmlInput: { min: minimum, max: 1_000_000_000, step: 1 } }} />
      <Button variant="contained" type="submit" disabled={isLoading}>
        {isLoading ? 'Placing bid…' : 'Place bid'}
      </Button>
      {feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
    </form>
  );
}

function BidPanel({ vehicle, now }: { vehicle: Vehicle; now: number }) {
  const { data: session, isLoading, error, refetch } = useSessionQuery();
  const open = isOpen(vehicle, now);
  const priceLabel = vehicle.currentBid === null ? 'Starting price' : open ? 'Current bid' : 'Final bid';
  let bidding;
  if (!open) {
    bidding = <p className="muted closed-note">This auction has closed.</p>;
  } else if (vehicle.minimumBid === null) {
    bidding = <p className="muted closed-note">This auction has reached the bid limit.</p>;
  } else if (isLoading) {
    bidding = <Loading label="Checking sign-in" />;
  } else if (error) {
    bidding = <FetchError message="Could not check your session." retry={refetch} />;
  } else if (session?.user) {
    bidding = <BidForm vehicle={vehicle} minimum={vehicle.minimumBid} />;
  } else {
    bidding = (
      <Button component={Link} to="/login" state={{ returnTo: `/vehicles/${vehicle.id}` }} variant="contained" fullWidth>
        Sign in to bid
      </Button>
    );
  }

  return (
    <aside className="bid-panel" aria-label="Auction bidding">
      <div className="bid-price">
        <span className="muted">{priceLabel}</span>
        <strong>{money(vehicle.currentBid ?? vehicle.startingPrice)}</strong>
        <span className="muted">{vehicle.bidCount} {vehicle.bidCount === 1 ? 'bid' : 'bids'}</span>
      </div>
      <div className="bid-time">
        <span className="muted">{open ? 'Time remaining' : 'Closed at'}</span>
        <strong className={open ? 'time-live' : undefined}>{open ? countdown(vehicle.endsAt, now) : dateTime(vehicle.endsAt)}</strong>
        {open && <small className="muted">{dateTime(vehicle.endsAt)} SGT</small>}
      </div>
      {bidding}
    </aside>
  );
}

function BidHistory({ bids, total }: { bids: Bid[]; total: number }) {
  return (
    <section aria-labelledby="history-heading" className="detail-section">
      <h2 id="history-heading">Bid history</h2>
      {bids.length ? (
        <>
          {total > bids.length && <p className="muted">Showing the most recent {bids.length} bids.</p>}
          <div className="table-frame">
            <Table size="small" aria-label="Bid history">
              <TableHead>
                <TableRow>
                  <TableCell>Bidder</TableCell>
                  <TableCell>Amount</TableCell>
                  <TableCell>Time (SGT)</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {bids.map((bid) => (
                  <TableRow key={bid.id}>
                    <TableCell>{bid.bidder}</TableCell>
                    <TableCell><strong>{money(bid.amount)}</strong></TableCell>
                    <TableCell><time dateTime={bid.placedAt}>{dateTime(bid.placedAt)}</time></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : <div className="empty-panel">No bids have been placed.</div>}
    </section>
  );
}

function AuctionDetails({ data, refreshedAt }: { data: Auction; refreshedAt?: number }) {
  const { vehicle, bids, serverTime } = data;
  const now = useAuctionClock(serverTime, refreshedAt);

  return (
    <>
      <div className="page-heading detail-heading">
        <Status open={isOpen(vehicle, now)} />
        <h1>{vehicle.title}</h1>
      </div>

      <div className="detail-columns">
        <VehicleGallery vehicle={vehicle} />
        <BidPanel vehicle={vehicle} now={now} />
      </div>

      <section aria-labelledby="details-heading" className="detail-section">
        <h2 id="details-heading">Vehicle details</h2>
        <dl className="spec-grid">
          <div>
            <dt>Starting price</dt>
            <dd>{money(vehicle.startingPrice)}</dd>
          </div>
          <div>
            <dt>Depreciation</dt>
            <dd>{money(vehicle.depreciation)} / yr</dd>
          </div>
          <div>
            <dt>Mileage</dt>
            <dd>{mileage(vehicle.mileage)}</dd>
          </div>
          <div>
            <dt>COE expiry</dt>
            <dd>{date(vehicle.coeExpiry)}</dd>
          </div>
          <div>
            <dt>Registration year</dt>
            <dd>{vehicle.registrationYear}</dd>
          </div>
          {vehicle.make && (
            <div>
              <dt>Make</dt>
              <dd>{vehicle.make}</dd>
            </div>
          )}
          {vehicle.model && (
            <div>
              <dt>Model</dt>
              <dd>{vehicle.model}</dd>
            </div>
          )}
          {vehicle.transmission && (
            <div>
              <dt>Transmission</dt>
              <dd>{vehicle.transmission}</dd>
            </div>
          )}
        </dl>
        {vehicle.description && <p className="vehicle-description">{vehicle.description}</p>}
        <VehicleSpecificationsDetails values={vehicle.specifications ?? {}} />
      </section>

      <BidHistory bids={bids} total={vehicle.bidCount} />
    </>
  );
}

export default function AuctionPage() {
  const { id } = useParams();
  const numericId = Number(id);
  const invalid = !/^\d+$/.test(id ?? '') || numericId < 1 || numericId > 4_294_967_295;
  const { currentData, error, isFetching, fulfilledTimeStamp, refetch } = useAuctionQuery(numericId, {
    ...liveQuery, skip: invalid,
  });
  const missing = invalid || (error && 'status' in error && error.status === 404);
  return (
    <>
      <Link className="back-link" to="/">← Back to auctions</Link>
      {missing ? <h1>Vehicle not found</h1> : (
        <>
          {!currentData && isFetching && <Loading label="Loading auction" />}
          {error && <FetchError message={errorMessage(error, 'Could not load this auction.')} retry={refetch} />}
          {currentData && <AuctionDetails key={numericId} data={currentData} refreshedAt={fulfilledTimeStamp} />}
        </>
      )}
    </>
  );
}
