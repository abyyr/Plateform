export interface UserPreferences {
  userId: string;
  emailNotifications: boolean;
  courseReminders: boolean;
  forumNotifications: boolean;
  theme: 'light' | 'dark' | 'system';
  accentColor: string;
  language: string;
}

export interface PlatformSettings {
  platformName: string;
  platformUrl: string;
  adminEmail: string;
  timezone: string;
  defaultLanguage: string;
  currency: string;
  smtpHost: string;
  smtpPort: number;
  smtpPassword?: string;
  senderEmail: string;
  senderName: string;
  twoFactorRequired: boolean;
  jwtLifetimeMinutes: number;
  retentionDays: number;
  backupDestination: 'local' | 's3' | 'gcp';
}
