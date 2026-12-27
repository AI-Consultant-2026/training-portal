import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    // Balance in parts (2026-12-27): how many parts of the balance have been paid after the
    // deposit, on courses with a part plan (coursePricing.ts). payment_confirmed still means
    // "paid in full".
    await queryInterface.addColumn("enrollments", "instalment_parts_paid", {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("enrollments", "instalment_parts_paid");
  },
};
