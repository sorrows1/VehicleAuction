import { useEffect, useState } from 'react';
import type { Vehicle } from '../shared/types.js';

const dollars = new Intl.NumberFormat('en-SG');
const dates = new Intl.DateTimeFormat('en-SG', {
  timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric',
});
const dateTimes = new Intl.DateTimeFormat('en-SG', {
  timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
});

export const money = (value: number) => `S$${dollars.format(value)}`;
export const mileage = (value: number) => `${dollars.format(value)} km`;
export const date = (value: string) => dates.format(new Date(value));
export const dateTime = (value: string) => dateTimes.format(new Date(value));

export function useAuctionClock(serverTime: string, fulfilledAt?: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  return Date.parse(serverTime) + Math.max(0, now - (fulfilledAt ?? now));
}

export function isOpen(vehicle: Vehicle, now: number) {
  return vehicle.status === 'open' && Date.parse(vehicle.endsAt) > now;
}

export function countdown(endsAt: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`;
}
