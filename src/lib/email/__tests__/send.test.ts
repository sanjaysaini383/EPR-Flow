import { describe, expect, it } from "vitest";
import { smtpSettings } from "@/lib/email/send";

describe("SMTP settings", () => {
  it("are off when SMTP_HOST is unset or blank", () => {
    expect(smtpSettings({})).toBeNull();
    expect(smtpSettings({ SMTP_HOST: "" })).toBeNull();
    expect(smtpSettings({ SMTP_HOST: "   " })).toBeNull();
  });

  it("ignore stray whitespace around pasted values but keep the password as given", () => {
    expect(
      smtpSettings({
        SMTP_HOST: "sandbox.smtp.mailtrap.io     ",
        SMTP_PORT: " 2525 ",
        SMTP_USER: " c31c0000 ",
        SMTP_PASSWORD: " secret ",
        EMAIL_FROM: " EPRFlow <hello@example.in> ",
      }),
    ).toEqual({
      transport: { host: "sandbox.smtp.mailtrap.io", port: 2525, secure: false, auth: { user: "c31c0000", pass: " secret " } },
      from: "EPRFlow <hello@example.in>",
    });
  });

  it("default to port 587 with STARTTLS, use TLS on 465, and skip auth without a user", () => {
    expect(smtpSettings({ SMTP_HOST: "smtp.example.in" })).toEqual({
      transport: { host: "smtp.example.in", port: 587, secure: false, auth: undefined },
      from: "EPRFlow <no-reply@eprflow.local>",
    });
    expect(smtpSettings({ SMTP_HOST: "smtp.example.in", SMTP_PORT: "465", SMTP_USER: "api", SMTP_PASSWORD: "t" })?.transport).toMatchObject({
      port: 465,
      secure: true,
      auth: { user: "api", pass: "t" },
    });
  });
});
