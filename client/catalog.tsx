import { useState } from 'react';
import { Link } from 'react-router-dom';
import TextField from '@mui/material/TextField';
import { errorMessage, liveQuery, useCatalogQuery } from './api.js';
import { FetchError, Loading, Status, VehicleImage } from './common.js';
import { countdown, date, isOpen, mileage, money, useAuctionClock } from './format.js';
import type { Catalog, Vehicle } from '../shared/types.js';

function VehicleCard({ vehicle, now }: { vehicle: Vehicle; now: number }) {
  const open = isOpen(vehicle, now);
  return (
    <article className="vehicle-card">
      <Link to={`/vehicles/${vehicle.id}`} className="card-link" aria-label={`View ${vehicle.title}`}>
        <VehicleImage url={vehicle.imageUrl ?? vehicle.photos?.[0]?.url ?? null} title={vehicle.title} lazy />
        <div className="card-body">
          <Status open={open} />
          <h2>{vehicle.title}</h2>

          <div className="card-price">
            <span className="muted">{vehicle.currentBid === null ? 'Starting price' : open ? 'Current bid' : 'Final bid'}</span>
            <strong>{money(vehicle.currentBid ?? vehicle.startingPrice)}</strong>
          </div>

          <dl className="card-facts">
            <div>
              <dt>Mileage</dt>
              <dd>{mileage(vehicle.mileage)}</dd>
            </div>
            <div>
              <dt>Depreciation</dt>
              <dd>{money(vehicle.depreciation)} / yr</dd>
            </div>
            <div>
              <dt>COE expiry</dt>
              <dd>{date(vehicle.coeExpiry)}</dd>
            </div>
          </dl>

          <div className="card-end">
            <div>
              <span className="muted">{open ? 'Closes in' : 'Closed on'}</span>
              <strong>{open ? countdown(vehicle.endsAt, now) : date(vehicle.endsAt)}</strong>
            </div>
            <span className="card-arrow" aria-hidden="true">↗</span>
          </div>
        </div>
      </Link>
    </article>
  );
}

function Listings({ data, refreshedAt }: { data: Catalog; refreshedAt?: number }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const now = useAuctionClock(data.serverTime, refreshedAt);
  const term = search.trim().toLowerCase();
  const results = data.vehicles.filter((vehicle) => {
    const open = isOpen(vehicle, now);
    return (status === 'all' || (status === 'open' ? open : !open))
      && [vehicle.title, vehicle.make, vehicle.model].filter(Boolean).join(' ').toLowerCase().includes(term);
  }).sort((left, right) => Number(isOpen(right, now)) - Number(isOpen(left, now)));

  return (
    <>
      <div className="filter-bar">
        <TextField id="vehicle-search" label="Search vehicles" placeholder="Make or model" type="search"
          size="small" fullWidth value={search} onChange={(event) => setSearch(event.target.value)} />
        <label className="status-filter">
          <span className="visually-hidden">Auction status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="open">Live auctions</option>
            <option value="closed">Closed auctions</option>
          </select>
        </label>
      </div>

      <p className="result-count" aria-live="polite">{results.length} {results.length === 1 ? 'vehicle' : 'vehicles'}</p>
      {results.length ? (
        <div className="vehicle-grid">
          {results.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} now={now} />)}
        </div>
      ) : <div className="empty-panel">No vehicles match these filters.</div>}
    </>
  );
}

export function CatalogPage() {
  const { data, error, isLoading, fulfilledTimeStamp, refetch } = useCatalogQuery(undefined, liveQuery);
  return (
    <>
      <div className="page-heading catalog-heading">
        <h1>Vehicle auctions</h1>
        <p>Browse Singapore cars and follow bids live.</p>
      </div>
      {isLoading && <Loading label="Loading auctions" />}
      {error && <FetchError message={errorMessage(error, 'Could not load auctions.')} retry={refetch} />}
      {data && <Listings data={data} refreshedAt={fulfilledTimeStamp} />}
    </>
  );
}
