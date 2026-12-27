import { DataTypes, Model, Optional, Sequelize } from "sequelize";

export type EnrollmentStatus = "active" | "completed" | "dropped" | "suspended";

export interface EnrollmentAttributes {
  /** Parts of the balance paid after the deposit (see PART_PLANS). */
  instalmentPartsPaid: number;
  id: string;
  courseId: string;
  studentId: string;
  enrolledDate: Date;
  status: EnrollmentStatus;
  completionDate: Date | null;
  progressPercent: number;
  grade: string | null;
  paymentConfirmed: boolean;
  paymentConfirmedAt: Date | null;
  depositPaidAt: Date | null;
  refundedAt: Date | null;
  refundNote: string | null;
  corporateClientId: string | null;
}

export type EnrollmentCreationAttributes = Optional<
  EnrollmentAttributes,
  | "id"
  | "enrolledDate"
  | "status"
  | "completionDate"
  | "progressPercent"
  | "grade"
  | "paymentConfirmed"
  | "paymentConfirmedAt"
  | "depositPaidAt"
  | "instalmentPartsPaid"
  | "refundedAt"
  | "refundNote"
  | "corporateClientId"
>;

export class Enrollment
  extends Model<EnrollmentAttributes, EnrollmentCreationAttributes>
  implements EnrollmentAttributes
{
  declare id: string;
  declare courseId: string;
  declare studentId: string;
  declare enrolledDate: Date;
  declare status: EnrollmentStatus;
  declare completionDate: Date | null;
  declare progressPercent: number;
  declare grade: string | null;
  declare paymentConfirmed: boolean;
  declare paymentConfirmedAt: Date | null;
  declare depositPaidAt: Date | null;
  declare instalmentPartsPaid: number;
  declare refundedAt: Date | null;
  declare refundNote: string | null;
  declare corporateClientId: string | null;
}

export function initEnrollmentModel(sequelize: Sequelize) {
  Enrollment.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      courseId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: "course_id",
        references: { model: "courses", key: "id" },
      },
      studentId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: "student_id",
        references: { model: "users", key: "id" },
      },
      enrolledDate: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: "enrolled_date",
      },
      status: {
        type: DataTypes.ENUM("active", "completed", "dropped", "suspended"),
        allowNull: false,
        defaultValue: "active",
      },
      completionDate: { type: DataTypes.DATE, allowNull: true, field: "completion_date" },
      progressPercent: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        field: "progress_percent",
      },
      grade: { type: DataTypes.STRING, allowNull: true },
      paymentConfirmed: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        field: "payment_confirmed",
      },
      paymentConfirmedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: "payment_confirmed_at",
      },
      // Instalment deposit paid: unlocks the first DEPOSIT_UNLOCKED_DAYS days only.
      depositPaidAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: "deposit_paid_at",
      },
      // Balance in parts: how many have been paid after the deposit.
      instalmentPartsPaid: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        field: "instalment_parts_paid",
      },
      // Cooling-off refund recorded by an admin (see refund.service.ts).
      refundedAt: { type: DataTypes.DATE, allowNull: true, field: "refunded_at" },
      refundNote: { type: DataTypes.TEXT, allowNull: true, field: "refund_note" },
      // Set when a company's seat paid for this enrollment (corporate staff portal).
      corporateClientId: { type: DataTypes.UUID, allowNull: true, field: "corporate_client_id" },
    },
    {
      sequelize,
      modelName: "Enrollment",
      tableName: "enrollments",
      underscored: true,
      timestamps: false,
    },
  );

  return Enrollment;
}
