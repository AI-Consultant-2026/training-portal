import nodemailer, { Transporter } from "nodemailer";
import SMTPPool from "nodemailer/lib/smtp-pool";
import { config as appConfig } from "../../config";
import { EmailAdapter, EmailMessage } from "./EmailAdapter";

export interface SmtpEmailAdapterConfig {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  fromAddress: string;
}

export class SmtpEmailAdapter implements EmailAdapter {
  private readonly transporter: Transporter;
  private readonly fromAddress: string;

  constructor(config: SmtpEmailAdapterConfig) {
    this.fromAddress = config.fromAddress;
    const options: SMTPPool.Options & { maxRequeues: number } = {
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpSecure,
      auth: config.smtpUser ? { user: config.smtpUser, pass: config.smtpPass } : undefined,
      // Log in once and reuse that connection, rather than a new login for every email.
      // The second connection keeps account emails moving if a campaign email is stuck.
      pool: true,
      maxConnections: 2,
      maxMessages: 100,
      maxRequeues: 1,
      // Nodemailer has no timeout at all by default -- an unreachable host (e.g. no real
      // SMTP provider configured yet, only the "mailhog" dev default) hangs the socket
      // forever instead of erroring. Every caller of EmailAdapter.send() now also treats
      // email as best-effort rather than awaiting it on the response path, but this is
      // the fail-fast backstop in case something ever does await it directly.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      // Must be longer than the gap between campaign emails, or the connection closes in between.
      socketTimeout: appConfig.email.campaignIntervalMs + 30_000,
    };
    this.transporter = nodemailer.createTransport(options);
  }

  async send(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: message.from ?? this.fromAddress,
      to: message.to,
      cc: message.cc,
      subject: message.subject,
      text: message.text,
      html: message.html,
      replyTo: message.replyTo,
      attachments: message.attachments,
      headers: message.headers,
    });
  }
}
