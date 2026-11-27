import { DatabaseError, DataTypes, Model, QueryTypes, Sequelize } from 'sequelize';
import type {
  CreationOptional, InferAttributes, InferCreationAttributes, Transaction,
} from 'sequelize';
import type { PhotoType } from '../shared/photos.ts';
import type { Role, VehicleSpecifications } from '../shared/types.ts';
import { config } from './config.ts';

export const db = new Sequelize(config.DB_NAME, config.DB_USER, config.DB_PASSWORD, {
  dialect: 'mysql',
  host: config.DB_HOST,
  port: config.DB_PORT,

  timezone: '+00:00',
  logging: false,
  define: { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_0900_ai_ci' },
});

export class AccountModel extends Model<InferAttributes<AccountModel>, InferCreationAttributes<AccountModel>> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare email: string;
  declare role: CreationOptional<Role>;

  declare passwordHash: CreationOptional<string | null>;
  declare googleSub: CreationOptional<string | null>;
}

AccountModel.init({
  id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
  name: { type: DataTypes.STRING(80), allowNull: false },
  email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
  role: { type: DataTypes.ENUM('bidder', 'admin'), allowNull: false, defaultValue: 'bidder' },

  passwordHash: DataTypes.STRING(255),
  googleSub: { type: DataTypes.STRING(255), unique: true },
}, { sequelize: db, tableName: 'accounts', timestamps: false });

export class VehicleModel extends Model<InferAttributes<VehicleModel>, InferCreationAttributes<VehicleModel>> {
  declare id: CreationOptional<number>;
  declare seedKey: CreationOptional<string | null>;
  declare title: string;
  declare make: CreationOptional<string | null>;
  declare model: CreationOptional<string | null>;
  declare registrationYear: number;

  declare startingPrice: number;
  declare bidIncrement: number;

  declare mileage: number;
  declare depreciation: number;
  declare coeExpiry: string;

  declare endsAt: Date;

  declare imageUrl: string | null;
  declare transmission: string | null;
  declare description: string | null;
  declare specifications: CreationOptional<VehicleSpecifications | null>;

  declare currentBid: CreationOptional<number | null>;
  declare bidCount: CreationOptional<number>;
}

VehicleModel.init({
  id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
  seedKey: { type: DataTypes.STRING(50), unique: true },
  title: { type: DataTypes.STRING(120), allowNull: false },
  make: DataTypes.STRING(60),
  model: DataTypes.STRING(80),
  registrationYear: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },

  startingPrice: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  bidIncrement: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },

  mileage: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  depreciation: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  coeExpiry: { type: DataTypes.DATEONLY, allowNull: false },

  endsAt: { type: DataTypes.DATE(3), allowNull: false },

  imageUrl: DataTypes.STRING(500),
  transmission: DataTypes.STRING(40),
  description: DataTypes.TEXT,
  specifications: DataTypes.JSON,

  currentBid: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: null },
  bidCount: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
}, { sequelize: db, tableName: 'vehicles', timestamps: false });

export class VehiclePhotoModel extends Model<InferAttributes<VehiclePhotoModel>, InferCreationAttributes<VehiclePhotoModel>> {
  declare id: CreationOptional<number>;
  declare vehicleId: number;
  declare contentType: PhotoType;
  declare data: Buffer;
}

VehiclePhotoModel.init({
  id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
  vehicleId: {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: false,
    onDelete: 'CASCADE',
    references: { model: VehicleModel, key: 'id' },
  },
  contentType: { type: DataTypes.ENUM('image/jpeg', 'image/png', 'image/webp'), allowNull: false },
  data: { type: DataTypes.BLOB('medium'), allowNull: false },
}, {
  sequelize: db,
  tableName: 'vehicle_photos',
  timestamps: false,
  indexes: [{ fields: ['vehicleId', 'id'] }],
});

export class BidModel extends Model<InferAttributes<BidModel>, InferCreationAttributes<BidModel>> {
  declare id: CreationOptional<number>;
  declare vehicleId: number;
  declare accountId: number;
  declare amount: number;
  declare placedAt: Date;
}

BidModel.init({
  id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },

  vehicleId: {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: false,
    onDelete: 'RESTRICT',
    references: { model: VehicleModel, key: 'id' },
  },
  accountId: {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: false,
    onDelete: 'RESTRICT',
    references: { model: AccountModel, key: 'id' },
  },

  amount: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  placedAt: { type: DataTypes.DATE(3), allowNull: false },
}, {
  sequelize: db,
  tableName: 'bids',
  timestamps: false,
  indexes: [{ fields: ['vehicleId', 'id'] }],
});

export async function databaseTime(transaction?: Transaction) {
  const [row] = await db.query<{ now: Date }>('SELECT UTC_TIMESTAMP(3) AS now', {
    type: QueryTypes.SELECT,
    transaction,
  });

  return row.now;
}

export async function setupDatabase() {
  await db.sync();

  const schema = db.getQueryInterface();
  const current = await schema.describeTable(VehicleModel.tableName);
  const columns = {
    make: DataTypes.STRING(60),
    model: DataTypes.STRING(80),
    specifications: DataTypes.JSON,
  };

  for (const [name, type] of Object.entries(columns)) {
    if (name in current) continue;

    try {
      await schema.addColumn(VehicleModel.tableName, name, { type, allowNull: true });
    } catch (error) {
      if (!(error instanceof DatabaseError) || !('code' in error.parent) || error.parent.code !== 'ER_DUP_FIELDNAME') {
        throw error;
      }
    }
  }
}
