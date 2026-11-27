import { email, password } from './auth.ts';
import { AccountModel, BidModel, databaseTime, db, setupDatabase, VehicleModel } from './db.ts';
import { hashPassword } from './passwords.ts';
import type { Role, VehicleInput } from '../shared/types.ts';

const demoVehicles: Array<Omit<VehicleInput, 'endsAt'> & { key: string; hours: number; imageUrl: string }> = [
  {
    key: 'civic',
    title: 'Honda Civic Type R 2.0 (M)',
    make: 'Honda',
    model: 'Civic',
    registrationYear: 2018,

    startingPrice: 120000,
    bidIncrement: 1000,
    depreciation: 23600,

    mileage: 68421,
    coeExpiry: '2028-08-16',
    hours: 28,

    imageUrl: '/vehicles/civic.jpg',
    transmission: 'Manual',
    description: 'FK8 Civic Type R in Rallye Red, with a six-speed manual and a turbocharged 2.0-litre engine.',
    specifications: {
      registrationDate: '2018-08-17',
      manufactureYear: 2018,
      bodyType: 'Hatchback',
      fuelType: 'Petrol',
      engineCapacity: 1996,
      powerKw: 228,
      owners: 2,

      coePaid: 34600,
      omv: 42000,
      arf: 50800,
      roadTax: 1208,

      features: 'Six-speed manual with rev matching, adaptive dampers and a limited-slip differential.',
      accessories: 'Factory rear wing, 20-inch alloy wheels and Type R sports seats.',
    },
  },
  {
    key: 'golf',
    title: 'Volkswagen Golf GTI 2.0 (A)',
    make: 'Volkswagen',
    model: 'Golf',
    registrationYear: 2019,

    startingPrice: 66800,
    bidIncrement: 500,
    depreciation: 16700,

    mileage: 91320,
    coeExpiry: '2029-05-14',
    hours: 48,

    imageUrl: '/vehicles/golf.jpg',
    transmission: 'Automatic',
    description: 'A five-door Golf GTI in Atlantic Blue with a DSG gearbox.',
    specifications: {
      registrationDate: '2019-05-15',
      manufactureYear: 2019,
      bodyType: 'Hatchback',
      fuelType: 'Petrol',
      engineCapacity: 1984,
      powerKw: 169,
      owners: 2,

      coePaid: 48100,
      omv: 31900,
      arf: 36660,
      roadTax: 1194,

      features: 'Dual-clutch gearbox, driving modes and a digital instrument cluster.',
      accessories: 'Factory alloy wheels and GTI plaid seats.',
    },
  },
  {
    key: 'mini',
    title: 'MINI Cooper S 2.0 (A)',
    make: 'MINI',
    model: 'Cooper',
    registrationYear: 2020,

    startingPrice: 58800,
    bidIncrement: 500,
    depreciation: 15200,

    mileage: 74588,
    coeExpiry: '2030-03-23',
    hours: 71,

    imageUrl: '/vehicles/mini.jpg',
    transmission: 'Automatic',
    description: 'A Pepper White Cooper S with a contrasting black roof and a turbocharged 2.0-litre engine.',
    specifications: {
      registrationDate: '2020-03-24',
      manufactureYear: 2020,
      bodyType: 'Hatchback',
      fuelType: 'Petrol',
      engineCapacity: 1998,
      powerKw: 141,
      owners: 1,

      coePaid: 32100,
      omv: 29000,
      arf: 32600,
      roadTax: 1210,

      features: 'Turbocharged engine, sport driving mode and LED headlights.',
    },
  },
  {
    key: 'miata',
    title: 'Mazda MX-5 2.0 (M)',
    make: 'Mazda',
    model: 'MX-5',
    registrationYear: 2021,

    startingPrice: 83800,
    bidIncrement: 500,
    depreciation: 17400,

    mileage: 43105,
    coeExpiry: '2031-01-28',
    hours: -24,

    imageUrl: '/vehicles/mx5.jpg',
    transmission: 'Manual',
    description: 'A Machine Grey two-seat roadster with a cloth soft top and six-speed manual.',
    specifications: {
      registrationDate: '2021-01-29',
      manufactureYear: 2020,
      bodyType: 'Convertible',
      fuelType: 'Petrol',
      engineCapacity: 1998,
      powerKw: 135,
      owners: 1,

      coePaid: 46900,
      omv: 33400,
      arf: 38760,
      roadTax: 1210,

      features: 'Six-speed manual, rear-wheel drive and a manually operated soft top.',
    },
  },
];

async function demoAccount(role: Role, name: string, address?: string, secret?: string) {
  if (!address && !secret) return null;

  const parsedEmail = email.parse(address);
  const parsedPassword = password.parse(secret);

  const [account] = await AccountModel.findOrCreate({
    where: { email: parsedEmail },
    defaults: { email: parsedEmail, name, role, passwordHash: await hashPassword(parsedPassword) },
  });

  if (account.role !== role || !account.passwordHash) {
    throw new Error(`The demo ${role} email is already used by a different account.`);
  }

  return account;
}

try {
  await setupDatabase();

  await demoAccount('admin', 'Demo Admin', process.env.DEMO_ADMIN_EMAIL, process.env.DEMO_ADMIN_PASSWORD);
  const bidder = await demoAccount(
    'bidder', 'Demo Bidder', process.env.DEMO_BIDDER_EMAIL, process.env.DEMO_BIDDER_PASSWORD,
  );

  const now = await databaseTime();

  for (const { key, hours, ...input } of demoVehicles) {
    await db.transaction(async (transaction) => {
      const endsAt = new Date(now.getTime() + hours * 3_600_000);
      const [vehicle, created] = await VehicleModel.findOrCreate({
        where: { seedKey: key },
        defaults: { ...input, endsAt, seedKey: key },
        transaction,
      });

      if (!created && (!vehicle.make || !vehicle.model || vehicle.specifications === null)) {
        await vehicle.reload({ transaction, lock: transaction.LOCK.UPDATE });

        const specifications = { ...input.specifications };
        if (vehicle.registrationYear !== input.registrationYear) delete specifications.registrationDate;

        await vehicle.update({
          make: vehicle.make ?? input.make,
          model: vehicle.model ?? input.model,
          specifications: vehicle.specifications ?? specifications,
        }, { transaction });
      }

      if (created && bidder && (key === 'civic' || key === 'miata')) {
        const amount = vehicle.startingPrice;
        const placedAt = new Date(Math.min(now.getTime(), endsAt.getTime() - 3_600_000));

        await BidModel.create({ vehicleId: vehicle.id, accountId: bidder.id, amount, placedAt }, { transaction });
        await vehicle.update({ currentBid: amount, bidCount: 1 }, { transaction });
      }
    });
  }

  console.log('MySQL schema and demo data are ready.');
} finally {
  await db.close();
}
