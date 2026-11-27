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

export interface VehicleSpecifications {
  registrationDate?: string;
  manufactureYear?: number;
  bodyType?: string;
  fuelType?: string;
  engineCapacity?: number;
  powerKw?: number;
  owners?: number;

  coePaid?: number;
  omv?: number;
  arf?: number;
  roadTax?: number;

  features?: string;
  accessories?: string;
}

export interface VehiclePhoto {
  id: number;
  url: string;
}

export interface VehicleInput {
  title: string;
  make: string;
  model: string;
  registrationYear: number;

  startingPrice: number;
  bidIncrement: number;

  mileage: number;
  depreciation: number;
  coeExpiry: string;

  endsAt: string;

  transmission: string | null;
  description: string | null;
  specifications?: VehicleSpecifications;
}

export interface Vehicle extends Omit<VehicleInput, 'make' | 'model' | 'specifications'> {
  id: number;
  make: string | null;
  model: string | null;
  imageUrl: string | null;
  photos: VehiclePhoto[];
  specifications: VehicleSpecifications;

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
