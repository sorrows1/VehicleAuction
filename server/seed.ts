import { email, password } from './auth.ts';
import { AccountModel, BidModel, databaseTime, db, VehicleModel } from './db.ts';
import { hashPassword } from './passwords.ts';
import type { Role, VehicleInput } from '../shared/types.ts';

const demoVehicles: Array<Omit<VehicleInput, 'endsAt'> & { key: string; hours: number }> = [
  {
    key: 'civic',
    title: 'Honda Civic Type R 2.0 (M)',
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
  },
  {
    key: 'golf',
    title: 'Volkswagen Golf GTI 2.0 (A)',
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
  },
  {
    key: 'mini',
    title: 'MINI Cooper S 2.0 (A)',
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
  },
  {
    key: 'miata',
    title: 'Mazda MX-5 2.0 (M)',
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
  await db.sync();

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
