import nodemailer from 'nodemailer';

let transporter;

const getTransporter = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE } = process.env;
  const missingSettings = [
    ['SMTP_HOST', SMTP_HOST],
    ['SMTP_USER', SMTP_USER],
    ['SMTP_PASS', SMTP_PASS],
  ].filter(([, value]) => !value).map(([key]) => key);
  if (missingSettings.length) {
    console.warn(`[email] Offline notification skipped; configure ${missingSettings.join(', ')} in server/.env.`);
    return null;
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT || 465),
      secure: SMTP_SECURE === 'true',
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
  }
  return transporter;
};

export const sendOfflineMessageEmail = async ({ recipient, senderName, message }) => {
  if (!recipient?.email) {
    console.warn('[email] Recipient has no email address. Skipping email notification.');
    return false;
  }

  const mailTransporter = getTransporter();
  if (!mailTransporter) return false;

  try {
    await mailTransporter.sendMail({
      from: process.env.EMAIL_FROM || process.env.SMTP_USER,
      to: recipient.email,
      subject: `New Conversa message from ${senderName}`,
      text: `${senderName} sent you a message on Conversa:\n\n${message}\n\nSign in to Conversa to reply.`,
    });
    console.log(`[email] Offline message email successfully sent to ${recipient.email}`);
    return true;
  } catch (error) {
    console.error(`[email] Error sending offline message email to ${recipient.email}:`, error.message);
    throw error;
  }
};

export const sendPasswordResetOtpEmail = async ({ toEmail, otp, recipientName }) => {
  if (!toEmail) {
    console.warn('[email] Recipient has no email address. Skipping password reset OTP.');
    return false;
  }

  const mailTransporter = getTransporter();
  if (!mailTransporter) {
    console.error('[email] Transporter is not configured. Cannot send password reset OTP.');
    throw new Error('Email service is not configured on the server.');
  }

  const senderName = recipientName ? recipientName.trim() : 'there';
  const senderEmail = process.env.EMAIL_FROM || process.env.SMTP_USER;

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Conversa - Password Reset Verification Code</title>
      </head>
      <body style="margin: 0; padding: 24px; background-color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f8fafc;">
        <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 560px; background-color: #1e293b; border-radius: 16px; border: 1px solid #334155; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.4);">
          <tr>
            <td style="padding: 32px 32px 20px 32px; text-align: center; background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);">
              <h1 style="margin: 0; color: #ffffff; font-size: 26px; font-weight: 800; letter-spacing: -0.5px;">Conversa</h1>
              <p style="margin: 6px 0 0 0; color: #e0e7ff; font-size: 13px;">Password Reset Verification</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px;">
              <p style="margin: 0 0 16px 0; font-size: 16px; color: #cbd5e1; line-height: 1.5;">
                Hello <strong style="color: #f1f5f9;">${senderName}</strong>,
              </p>
              <p style="margin: 0 0 24px 0; font-size: 15px; color: #94a3b8; line-height: 1.6;">
                You requested a password reset for your Conversa account. Use the one-time verification code (OTP) below to reset your password:
              </p>

              <div style="background-color: #0f172a; border: 2px dashed #6366f1; border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0;">
                <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 2px; color: #818cf8; font-weight: 600; margin-bottom: 8px;">
                  Your Verification Code (OTP)
                </div>
                <div style="font-size: 38px; font-weight: 900; letter-spacing: 10px; color: #ffffff; font-family: 'Courier New', Courier, monospace; text-shadow: 0 2px 8px rgba(99, 102, 241, 0.4);">
                  ${otp}
                </div>
                <div style="font-size: 12px; color: #94a3b8; margin-top: 10px;">
                  This code expires in <strong>10 minutes</strong>
                </div>
              </div>

              <p style="margin: 24px 0 0 0; font-size: 13px; color: #94a3b8; line-height: 1.5;">
                Please return to the Conversa login panel and enter this 6-digit code to complete resetting your password.
              </p>

              <p style="margin: 16px 0 0 0; font-size: 12px; color: #64748b; line-height: 1.5;">
                ⚠️ <strong>Security Notice:</strong> If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged. Never share this OTP with anyone.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; background-color: #0f172a; border-top: 1px solid #334155; text-align: center;">
              <p style="margin: 0; font-size: 12px; color: #64748b;">
                &copy; ${new Date().getFullYear()} Conversa. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;

  try {
    const info = await mailTransporter.sendMail({
      from: `"Conversa Security" <${senderEmail}>`,
      to: toEmail,
      subject: `Conversa - Your Password Reset OTP is ${otp}`,
      text: `Hello ${senderName},\n\nYou requested to reset your password on Conversa.\n\nYour 6-digit OTP verification code is: ${otp}\n\nThis code will expire in 10 minutes.\nPlease enter this code on the Conversa reset password panel to complete your password change.\n\nIf you did not request this, please ignore this email.\n\nBest regards,\nConversa Security Team`,
      html: htmlContent,
    });
    console.log(`[email] Password reset OTP email successfully sent to ${toEmail}: ${info.messageId}`);
    return true;
  } catch (error) {
    console.error(`[email] Error sending password reset OTP to ${toEmail}:`, error.message);
    throw error;
  }
};
