import bcrypt from "bcryptjs";
import { EmailCampaign, EmailCampaignRecipient, sequelize, User } from "../../src/models";
import { processCampaignSend, resumeInterruptedCampaigns } from "../../src/services/emailCampaign.service";
import { emailAdapter, MemoryEmailAdapter } from "../../src/utils/email";

const memAdapter = emailAdapter as MemoryEmailAdapter;
const noWait = async () => undefined;

async function sendingCampaign(count: number): Promise<string> {
  const user = await User.create({
    email: `jest-slow-${Date.now()}-${Math.random()}@example.com`,
    passwordHash: await bcrypt.hash("Password123!", 4),
    firstName: "Jest",
    lastName: "Admin",
    role: "admin",
  });
  const campaign = await EmailCampaign.create({
    createdBy: user.id,
    fromEmail: "hello@paleontraining.com",
    bodyTemplate: "Dear {{Contact Name}}, hello.",
    status: "sending",
    originalFilename: "slow.xlsx",
    totalRecipients: count,
    validRecipients: count,
    invalidRecipients: 0,
    duplicateRecipients: 0,
  } as never);
  await EmailCampaignRecipient.bulkCreate(
    Array.from({ length: count }, (_, i) => ({
      campaignId: campaign.id,
      rowNumber: i + 2,
      company: "Acme",
      email: `person${i}@example.com`,
      contactName: `Person ${i}`,
      subject: "Hello",
      status: "queued" as const,
      isSelected: true,
    })) as never,
  );
  return campaign.id;
}

async function waitForCompleted(id: string) {
  for (let i = 0; i < 100; i++) {
    const c = await EmailCampaign.findByPk(id);
    if (c?.status === "completed") return c;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("campaign never completed");
}

describe("Email client slow sending", () => {
  beforeEach(() => memAdapter.clear());

  it("waits for a turn before every email, one at a time", async () => {
    const id = await sendingCampaign(3);
    const sentAtTurn: number[] = [];
    await processCampaignSend(id, async () => {
      sentAtTurn.push(memAdapter.sentMessages.length);
    });
    expect(sentAtTurn).toEqual([0, 1, 2]);
    expect((await EmailCampaign.findByPk(id))?.sentCount).toBe(3);
  });

  it("does not send twice when the same campaign is picked up again", async () => {
    const id = await sendingCampaign(5);
    await Promise.all([processCampaignSend(id, noWait), resumeInterruptedCampaigns(), processCampaignSend(id, noWait)]);
    await waitForCompleted(id);
    expect(new Set(memAdapter.sentMessages.map((m) => m.to)).size).toBe(5);
    expect(memAdapter.sentMessages).toHaveLength(5);
  });

  it("leaves an email another process has just claimed, then recovers it once abandoned", async () => {
    const id = await sendingCampaign(2);
    const row = await EmailCampaignRecipient.findOne({ where: { campaignId: id, rowNumber: 2 } });
    await row!.update({ status: "sending" });

    await processCampaignSend(id, noWait);
    expect(memAdapter.sentMessages).toHaveLength(1);
    expect((await EmailCampaign.findByPk(id))?.status).toBe("sending");

    await sequelize.query("UPDATE email_campaign_recipients SET updated_at = NOW() - INTERVAL '10 minutes' WHERE id = :id", {
      replacements: { id: row!.id },
    });
    await resumeInterruptedCampaigns();
    await waitForCompleted(id);
    expect(memAdapter.sentMessages).toHaveLength(2);
  });
});
