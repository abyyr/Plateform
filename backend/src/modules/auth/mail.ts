export interface MailService {
  sendPasswordReset(email: string, token: string): Promise<void>;
  sendWelcome(email: string, temporaryPassword?: string): Promise<void>;
  sendReminder(email: string): Promise<void>;
  sendCertificate(email: string, certificateId: string): Promise<void>;
}

export class ConsoleMailService implements MailService {
  async sendPasswordReset(email: string, token: string): Promise<void> {
    console.log(`[MAIL] Reinitialisation pour ${email}: ${token}`);
  }

  async sendWelcome(email: string, temporaryPassword?: string): Promise<void> {
    console.log(`[MAIL] Bienvenue ${email}${temporaryPassword ? ` — mot de passe temporaire: ${temporaryPassword}` : ''}`);
  }

  async sendReminder(email: string): Promise<void> {
    console.log(`[MAIL] Relance pour ${email}`);
  }

  async sendCertificate(email: string, certificateId: string): Promise<void> {
    console.log(`[MAIL] Certificat ${certificateId} envoye a ${email}`);
  }
}
