// Sends one test verification email using the SMTP settings in backend/.env (no database needed).
// Usage: npm run email:test -- you@example.com
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
import { sendVerificationEmail, verifyEmailTransport } from '../src/services/email.ts';
import { generateCode } from '../src/utils/verificationCode.ts';

async function main(): Promise<void> {
    const to = process.argv[2];
    if (!to) {
        console.error('Usage: npm run email:test -- you@example.com');
        process.exit(1);
    }
    if (!(await verifyEmailTransport())) {
        process.exit(1);
    }
    const code = generateCode();
    await sendVerificationEmail(to, code);
    console.log(`Sent test code ${code} to ${to} (check spam/junk if it doesn't show up).`);
}

main().catch((err) => {
    console.error('Send failed:', err);
    process.exit(1);
});
