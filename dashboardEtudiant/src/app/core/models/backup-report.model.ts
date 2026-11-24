export interface Backup {
  id: string;
  startedAt: string;
  completedAt?: string;
  type: 'automatic' | 'manual';
  sizeBytes?: number;
  durationSeconds?: number;
  status: 'success' | 'failed' | 'in_progress';
  destination: 'local' | 's3' | 'gcp';
}

export interface Report {
  id: string;
  type: 'progress' | 'sales' | 'users' | 'satisfaction';
  title: string;
  format: 'pdf' | 'csv' | 'both';
  scheduled: boolean;
  scheduleCron?: string;
  recipientIds: string[];
  createdAt: string;
}
