import {
  CreationOptional,
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
  Sequelize,
} from "sequelize";

// Paleon Corporate Training Referral Programme (2026-12-06).
// See migration 20261206010000-corporate-referral-programme and services/corporateReferral.service.ts.

export type PartnerStatus = "pending" | "active" | "suspended" | "deactivated";

export class CorporateReferralPartner extends Model<
  InferAttributes<CorporateReferralPartner>,
  InferCreationAttributes<CorporateReferralPartner>
> {
  declare id: CreationOptional<string>;
  declare userId: string;
  declare code: string;
  declare status: CreationOptional<PartnerStatus>;
  declare phone: string;
  declare country: string;
  declare city: string;
  declare background: string;
  declare organisation: string | null;
  declare introMethod: string;
  declare payoutCurrency: string | null;
  declare payoutDetails: Record<string, string> | null;
  declare termsVersion: string;
  declare termsAcceptedAt: Date;
  declare approvedAt: CreationOptional<Date | null>;
  declare approvedBy: CreationOptional<string | null>;
  declare statusNote: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

/** Pipeline stages. Commission stages are shown from the commission lines, not stored here. */
export type ReferralStatus =
  | "new"
  | "under_review"
  | "contacted"
  | "needs_assessment"
  | "quotation_sent"
  | "negotiation"
  | "won"
  | "lost"
  | "rejected";
export type ReferralSource = "introduction" | "link" | "admin";
/** Why an introduction needs a second look or earns nothing. */
export type ReferralFlag = "duplicate" | "existing_customer" | "existing_prospect" | "self_referral" | "disputed";

export class CorporateReferral extends Model<InferAttributes<CorporateReferral>, InferCreationAttributes<CorporateReferral>> {
  declare id: CreationOptional<string>;
  declare partnerId: string;
  declare companyName: string;
  declare companyKey: string;
  declare companyDomain: string | null;
  declare website: string | null;
  declare country: string | null;
  declare industry: string | null;
  declare contactName: string | null;
  declare contactTitle: string | null;
  declare contactEmail: string | null;
  declare contactPhone: string | null;
  declare estimatedEmployees: number | null;
  declare trainingInterests: CreationOptional<string[]>;
  declare notes: string | null;
  declare contactConsent: CreationOptional<boolean>;
  declare source: ReferralSource;
  declare status: CreationOptional<ReferralStatus>;
  declare flag: CreationOptional<ReferralFlag | null>;
  declare duplicateOfId: CreationOptional<string | null>;
  declare assignedTo: CreationOptional<string | null>;
  declare leadId: CreationOptional<string | null>;
  declare quoteCurrency: CreationOptional<string | null>;
  declare quoteSeats: CreationOptional<number | null>;
  declare quoteGross: CreationOptional<string | null>;
  declare quoteDiscount: CreationOptional<string | null>;
  declare quoteReference: CreationOptional<string | null>;
  declare attributionExpiresAt: Date;
  declare firstPaidAt: CreationOptional<Date | null>;
  declare commissionWindowEndsAt: CreationOptional<Date | null>;
  declare disputeNote: CreationOptional<string | null>;
  declare adminNote: CreationOptional<string | null>;
  declare statusChangedAt: Date;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

export class CorporateReferralPayment extends Model<
  InferAttributes<CorporateReferralPayment>,
  InferCreationAttributes<CorporateReferralPayment>
> {
  declare id: CreationOptional<string>;
  declare referralId: string;
  declare corporateOrderId: string | null;
  declare invoiceRef: string | null;
  declare currency: string;
  declare grossAmount: string | number;
  declare discountAmount: string | number;
  declare netAmount: string | number;
  declare refundedAmount: CreationOptional<string | number>;
  declare receivedAt: Date;
  declare source: "online" | "manual";
  declare notes: string | null;
  declare recordedBy: string | null;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

export type CommissionStatus = "pending" | "approved" | "paid" | "void";

export class CorporateReferralCommission extends Model<
  InferAttributes<CorporateReferralCommission>,
  InferCreationAttributes<CorporateReferralCommission>
> {
  declare id: CreationOptional<string>;
  declare referralId: string;
  declare partnerId: string;
  declare paymentId: string | null;
  declare kind: CreationOptional<"commission" | "refund_adjustment">;
  declare currency: string;
  declare eligibleAmount: string | number;
  declare rate: string | number;
  declare amount: string | number;
  declare status: CreationOptional<CommissionStatus>;
  declare clearsAt: Date | null;
  declare approvedAt: CreationOptional<Date | null>;
  declare approvedBy: CreationOptional<string | null>;
  declare paidAt: CreationOptional<Date | null>;
  declare payoutReference: CreationOptional<string | null>;
  declare notes: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

export class CorporateReferralEvent extends Model<
  InferAttributes<CorporateReferralEvent>,
  InferCreationAttributes<CorporateReferralEvent>
> {
  declare id: CreationOptional<string>;
  declare referralId: string | null;
  declare partnerId: string | null;
  declare actorUserId: string | null;
  declare action: string;
  declare details: Record<string, unknown> | null;
  declare createdAt: CreationOptional<Date>;
}

// Factories, not shared objects: Sequelize writes into each attribute definition.
const uuidPk = () => ({ type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true });
const money = () => ({ type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 });
const timestamps = () => ({ createdAt: DataTypes.DATE, updatedAt: DataTypes.DATE });

export function initCorporateReferralModels(sequelize: Sequelize) {
  CorporateReferralPartner.init(
    {
      id: uuidPk(),
      userId: { type: DataTypes.UUID, allowNull: false, unique: true },
      code: { type: DataTypes.STRING(20), allowNull: false, unique: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "pending" },
      phone: { type: DataTypes.STRING(40), allowNull: false },
      country: { type: DataTypes.STRING(80), allowNull: false },
      city: { type: DataTypes.STRING(120), allowNull: false },
      background: { type: DataTypes.STRING(120), allowNull: false },
      organisation: { type: DataTypes.STRING(200), allowNull: true },
      introMethod: { type: DataTypes.TEXT, allowNull: false },
      payoutCurrency: { type: DataTypes.STRING(3), allowNull: true },
      payoutDetails: { type: DataTypes.JSONB, allowNull: true },
      termsVersion: { type: DataTypes.STRING(20), allowNull: false },
      termsAcceptedAt: { type: DataTypes.DATE, allowNull: false },
      approvedAt: { type: DataTypes.DATE, allowNull: true },
      approvedBy: { type: DataTypes.UUID, allowNull: true },
      statusNote: { type: DataTypes.TEXT, allowNull: true },
      ...timestamps(),
    },
    { sequelize, modelName: "CorporateReferralPartner", tableName: "corporate_referral_partners", underscored: true },
  );

  CorporateReferral.init(
    {
      id: uuidPk(),
      partnerId: { type: DataTypes.UUID, allowNull: false },
      companyName: { type: DataTypes.STRING(200), allowNull: false },
      companyKey: { type: DataTypes.STRING(200), allowNull: false },
      companyDomain: { type: DataTypes.STRING(200), allowNull: true },
      website: { type: DataTypes.STRING(300), allowNull: true },
      country: { type: DataTypes.STRING(80), allowNull: true },
      industry: { type: DataTypes.STRING(120), allowNull: true },
      contactName: { type: DataTypes.STRING(150), allowNull: true },
      contactTitle: { type: DataTypes.STRING(150), allowNull: true },
      contactEmail: { type: DataTypes.STRING(200), allowNull: true },
      contactPhone: { type: DataTypes.STRING(40), allowNull: true },
      estimatedEmployees: { type: DataTypes.INTEGER, allowNull: true },
      trainingInterests: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      notes: { type: DataTypes.TEXT, allowNull: true },
      contactConsent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      source: { type: DataTypes.STRING(20), allowNull: false },
      status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "new" },
      flag: { type: DataTypes.STRING(30), allowNull: true },
      duplicateOfId: { type: DataTypes.UUID, allowNull: true },
      assignedTo: { type: DataTypes.STRING(150), allowNull: true },
      leadId: { type: DataTypes.UUID, allowNull: true },
      quoteCurrency: { type: DataTypes.STRING(3), allowNull: true },
      quoteSeats: { type: DataTypes.INTEGER, allowNull: true },
      quoteGross: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
      quoteDiscount: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
      quoteReference: { type: DataTypes.STRING(80), allowNull: true },
      attributionExpiresAt: { type: DataTypes.DATE, allowNull: false },
      firstPaidAt: { type: DataTypes.DATE, allowNull: true },
      commissionWindowEndsAt: { type: DataTypes.DATE, allowNull: true },
      disputeNote: { type: DataTypes.TEXT, allowNull: true },
      adminNote: { type: DataTypes.TEXT, allowNull: true },
      statusChangedAt: { type: DataTypes.DATE, allowNull: false },
      ...timestamps(),
    },
    { sequelize, modelName: "CorporateReferral", tableName: "corporate_referrals", underscored: true },
  );

  CorporateReferralPayment.init(
    {
      id: uuidPk(),
      referralId: { type: DataTypes.UUID, allowNull: false },
      corporateOrderId: { type: DataTypes.UUID, allowNull: true, unique: true },
      invoiceRef: { type: DataTypes.STRING(80), allowNull: true },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      grossAmount: money(),
      discountAmount: money(),
      netAmount: money(),
      refundedAmount: money(),
      receivedAt: { type: DataTypes.DATE, allowNull: false },
      source: { type: DataTypes.STRING(20), allowNull: false },
      notes: { type: DataTypes.TEXT, allowNull: true },
      recordedBy: { type: DataTypes.UUID, allowNull: true },
      ...timestamps(),
    },
    { sequelize, modelName: "CorporateReferralPayment", tableName: "corporate_referral_payments", underscored: true },
  );

  CorporateReferralCommission.init(
    {
      id: uuidPk(),
      referralId: { type: DataTypes.UUID, allowNull: false },
      partnerId: { type: DataTypes.UUID, allowNull: false },
      paymentId: { type: DataTypes.UUID, allowNull: true },
      kind: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "commission" },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      eligibleAmount: money(),
      rate: { type: DataTypes.DECIMAL(5, 4), allowNull: false },
      amount: money(),
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "pending" },
      clearsAt: { type: DataTypes.DATE, allowNull: true },
      approvedAt: { type: DataTypes.DATE, allowNull: true },
      approvedBy: { type: DataTypes.UUID, allowNull: true },
      paidAt: { type: DataTypes.DATE, allowNull: true },
      payoutReference: { type: DataTypes.STRING(120), allowNull: true },
      notes: { type: DataTypes.TEXT, allowNull: true },
      ...timestamps(),
    },
    { sequelize, modelName: "CorporateReferralCommission", tableName: "corporate_referral_commissions", underscored: true },
  );

  CorporateReferralEvent.init(
    {
      id: uuidPk(),
      referralId: { type: DataTypes.UUID, allowNull: true },
      partnerId: { type: DataTypes.UUID, allowNull: true },
      actorUserId: { type: DataTypes.UUID, allowNull: true },
      action: { type: DataTypes.STRING(60), allowNull: false },
      details: { type: DataTypes.JSONB, allowNull: true },
      createdAt: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: "CorporateReferralEvent",
      tableName: "corporate_referral_events",
      underscored: true,
      updatedAt: false,
    },
  );
}
