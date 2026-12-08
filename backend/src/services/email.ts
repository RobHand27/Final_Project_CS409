import nodemailer, { type Transporter } from 'nodemailer';
import { CODE_TTL_MS } from '../utils/verificationCode.ts';

let transporter: Transporter | undefined;

function getTransporter(): Transporter | undefined {
    const host = process.env.SMTP_HOST;
    if (!host) return undefined;
    transporter ??= nodemailer.createTransport({
        host,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: process.env.SMTP_USER
            ? {
                  user: process.env.SMTP_USER,
                  // Google displays app passwords in groups of four ("abcd efgh ..."); spaces aren't part of it
                  pass: process.env.SMTP_PASS?.replace(/\s+/g, ''),
              }
            : undefined,
    });
    return transporter;
}

/** Checks the SMTP connection/credentials at startup and logs the result. Never throws. */
export async function verifyEmailTransport(): Promise<boolean> {
    const transport = getTransporter();
    if (transport === undefined) {
        console.log('[email disabled] SMTP_HOST not set; verification codes will be printed to the console');
        return false;
    }
    try {
        await transport.verify();
        console.log(`SMTP ready (${process.env.SMTP_HOST} as ${process.env.SMTP_USER})`);
        return true;
    } catch (err) {
        console.error(`SMTP check failed for ${process.env.SMTP_HOST}; verification emails will not send:`, (err as Error).message);
        return false;
    }
}

export async function sendVerificationEmail(to: string, code: string): Promise<void> {
    const transport = getTransporter();
    if (transport === undefined) {
        // Local dev fallback: no SMTP configured, so print the code instead.
        console.log(`[email disabled] Verification code for ${to}: ${code}`);
        return;
    }

    const minutes = CODE_TTL_MS / 60_000;
    await transport.sendMail({
        from: process.env.SMTP_FROM ?? process.env.SMTP_USER,
        to,
        subject: 'Your Duely verification code',
        text: `Your Duely verification code is ${code}. It expires in ${minutes} minutes.`,
        html: `<p>Your Duely verification code is:</p><h2 style="letter-spacing:4px">${code}</h2><p>It expires in ${minutes} minutes.</p>`,
    });
}

async function sendPasswordEmail(to: string, subject: string, text: string, html?: string): Promise<void> {
    const transport = getTransporter();
    if (transport === undefined) throw new Error('SMTP is required for password recovery');
    await transport.sendMail({ from: process.env.SMTP_FROM ?? process.env.SMTP_USER, to, subject, text, html });
}

export function sendPasswordResetEmail(to: string, code: string): Promise<void> {
    const minutes = CODE_TTL_MS / 60_000;
    return sendPasswordEmail(to, 'Your Duely password reset code',
        `Your Duely password reset code is ${code}. It expires in ${minutes} minutes. If you did not request a password reset, you can ignore this email.`,
        `<p>Your Duely password reset code is:</p><h2 style="letter-spacing:4px">${code}</h2><p>It expires in ${minutes} minutes.</p><p>If you did not request a password reset, you can ignore this email.</p>`);
}

export function sendPasswordChangedEmail(to: string): Promise<void> {
    return sendPasswordEmail(to, 'Your Duely password was changed',
        'Your Duely password was changed. If you did not make this change, request a password reset to recover your account.');
}
