import { QueryInterface, DataTypes } from "sequelize";

// Paleon Corporate Training Referral Programme (2026-12-06).
// Referral partners introduce companies; Paleon closes the sale; partners earn 10% of the
// eligible net training revenue Paleon actually receives. See services/corporateReferral.service.ts.
//
// Tables:
//   corporate_referral_partners      one per partner (a portal user), with their referral code
//   corporate_referrals              one per company introduction (form, link or admin)
//   corporate_referral_payments      customer payments received for a referred company
//   corporate_referral_commissions   commission lines (pending -> approved -> paid, or void)
//   corporate_referral_events        audit log of every change
// Settings live in app_settings under the key "corporateReferral".

const money = { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 };
const ts = {
  created_at: { type: DataTypes.DATE, allowNull: false },
  updated_at: { type: DataTypes.DATE, allowNull: false },
};

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("corporate_referral_partners", {
      id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
      user_id: {
        type: DataTypes.UUID,
        allowNull: false,
        unique: true,
        references: { model: "users", key: "id" },
        onDelete: "CASCADE",
      },
      code: { type: DataTypes.STRING(20), allowNull: false, unique: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "pending" },
      phone: { type: DataTypes.STRING(40), allowNull: false },
      country: { type: DataTypes.STRING(80), allowNull: false },
      city: { type: DataTypes.STRING(120), allowNull: false },
      background: { type: DataTypes.STRING(120), allowNull: false },
      organisation: { type: DataTypes.STRING(200), allowNull: true },
      intro_method: { type: DataTypes.TEXT, allowNull: false },
      payout_currency: { type: DataTypes.STRING(3), allowNull: true },
      payout_details: { type: DataTypes.JSONB, allowNull: true },
      terms_version: { type: DataTypes.STRING(20), allowNull: false },
      terms_accepted_at: { type: DataTypes.DATE, allowNull: false },
      approved_at: { type: DataTypes.DATE, allowNull: true },
      approved_by: { type: DataTypes.UUID, allowNull: true },
      status_note: { type: DataTypes.TEXT, allowNull: true },
      ...ts,
    });

    await queryInterface.createTable("corporate_referrals", {
      id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
      partner_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: "corporate_referral_partners", key: "id" },
        onDelete: "CASCADE",
      },
      company_name: { type: DataTypes.STRING(200), allowNull: false },
      company_key: { type: DataTypes.STRING(200), allowNull: false },
      company_domain: { type: DataTypes.STRING(200), allowNull: true },
      website: { type: DataTypes.STRING(300), allowNull: true },
      country: { type: DataTypes.STRING(80), allowNull: true },
      industry: { type: DataTypes.STRING(120), allowNull: true },
      contact_name: { type: DataTypes.STRING(150), allowNull: true },
      contact_title: { type: DataTypes.STRING(150), allowNull: true },
      contact_email: { type: DataTypes.STRING(200), allowNull: true },
      contact_phone: { type: DataTypes.STRING(40), allowNull: true },
      estimated_employees: { type: DataTypes.INTEGER, allowNull: true },
      training_interests: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      notes: { type: DataTypes.TEXT, allowNull: true },
      contact_consent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      source: { type: DataTypes.STRING(20), allowNull: false },
      status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "new" },
      flag: { type: DataTypes.STRING(30), allowNull: true },
      duplicate_of_id: { type: DataTypes.UUID, allowNull: true },
      assigned_to: { type: DataTypes.STRING(150), allowNull: true },
      lead_id: { type: DataTypes.UUID, allowNull: true },
      quote_currency: { type: DataTypes.STRING(3), allowNull: true },
      quote_seats: { type: DataTypes.INTEGER, allowNull: true },
      quote_gross: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
      quote_discount: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
      quote_reference: { type: DataTypes.STRING(80), allowNull: true },
      attribution_expires_at: { type: DataTypes.DATE, allowNull: false },
      first_paid_at: { type: DataTypes.DATE, allowNull: true },
      commission_window_ends_at: { type: DataTypes.DATE, allowNull: true },
      dispute_note: { type: DataTypes.TEXT, allowNull: true },
      admin_note: { type: DataTypes.TEXT, allowNull: true },
      status_changed_at: { type: DataTypes.DATE, allowNull: false },
      ...ts,
    });
    await queryInterface.addIndex("corporate_referrals", ["partner_id"]);
    await queryInterface.addIndex("corporate_referrals", ["company_key"]);
    await queryInterface.addIndex("corporate_referrals", ["company_domain"]);

    await queryInterface.createTable("corporate_referral_payments", {
      id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
      referral_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: "corporate_referrals", key: "id" },
        onDelete: "CASCADE",
      },
      // An online order is credited once only.
      corporate_order_id: { type: DataTypes.UUID, allowNull: true, unique: true },
      invoice_ref: { type: DataTypes.STRING(80), allowNull: true },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      gross_amount: money,
      discount_amount: money,
      net_amount: money,
      refunded_amount: money,
      received_at: { type: DataTypes.DATE, allowNull: false },
      source: { type: DataTypes.STRING(20), allowNull: false },
      notes: { type: DataTypes.TEXT, allowNull: true },
      recorded_by: { type: DataTypes.UUID, allowNull: true },
      ...ts,
    });

    await queryInterface.createTable("corporate_referral_commissions", {
      id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
      referral_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: "corporate_referrals", key: "id" },
        onDelete: "CASCADE",
      },
      partner_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: "corporate_referral_partners", key: "id" },
        onDelete: "CASCADE",
      },
      payment_id: { type: DataTypes.UUID, allowNull: true },
      kind: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "commission" },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      eligible_amount: money,
      rate: { type: DataTypes.DECIMAL(5, 4), allowNull: false },
      amount: money,
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "pending" },
      clears_at: { type: DataTypes.DATE, allowNull: true },
      approved_at: { type: DataTypes.DATE, allowNull: true },
      approved_by: { type: DataTypes.UUID, allowNull: true },
      paid_at: { type: DataTypes.DATE, allowNull: true },
      payout_reference: { type: DataTypes.STRING(120), allowNull: true },
      notes: { type: DataTypes.TEXT, allowNull: true },
      ...ts,
    });
    await queryInterface.addIndex("corporate_referral_commissions", ["partner_id", "status"]);

    await queryInterface.createTable("corporate_referral_events", {
      id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
      referral_id: { type: DataTypes.UUID, allowNull: true },
      partner_id: { type: DataTypes.UUID, allowNull: true },
      actor_user_id: { type: DataTypes.UUID, allowNull: true },
      action: { type: DataTypes.STRING(60), allowNull: false },
      details: { type: DataTypes.JSONB, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
    });
    await queryInterface.addIndex("corporate_referral_events", ["referral_id"]);
    await queryInterface.addIndex("corporate_referral_events", ["partner_id"]);

    // Which introduction an online order belongs to, and the code it arrived with.
    await queryInterface.addColumn("corporate_orders", "referral_id", { type: DataTypes.UUID, allowNull: true });
    await queryInterface.addColumn("corporate_orders", "referral_code", { type: DataTypes.STRING(20), allowNull: true });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("corporate_orders", "referral_code");
    await queryInterface.removeColumn("corporate_orders", "referral_id");
    await queryInterface.dropTable("corporate_referral_events");
    await queryInterface.dropTable("corporate_referral_commissions");
    await queryInterface.dropTable("corporate_referral_payments");
    await queryInterface.dropTable("corporate_referrals");
    await queryInterface.dropTable("corporate_referral_partners");
    await queryInterface.bulkDelete("app_settings", { key: "corporateReferral" });
  },
};
