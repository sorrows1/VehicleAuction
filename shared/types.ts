export type Role = 'bidder' | 'admin';

export interface Account {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface Session {
  user: Account | null;
  googleEnabled: boolean;
}

export interface VehicleInput {
  title: string;
  registrationYear: number;

  startingPrice: number;
  bidIncrement: number;

  mileage: number;
  depreciation: number;
  coeExpiry: string;

  endsAt: string;

  imageUrl: string | null;
  transmission: string | null;
  description: string | null;
}

export interface Vehicle extends VehicleInput {
  id: number;
  currentBid: number | null;
  bidCount: number;
  minimumBid: number | null;
  status: 'open' | 'closed';
}

export interface Bid {
  id: number;
  amount: number;
  bidder: string;
  placedAt: string;
}

export interface Catalog {
  vehicles: Vehicle[];
  serverTime: string;
}

export interface Auction {
  vehicle: Vehicle;
  bids: Bid[];
  serverTime: string;
}
