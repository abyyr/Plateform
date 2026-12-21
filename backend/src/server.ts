import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { attachRealtime } from './common/realtime.js';
import { startLiveSessionReminders } from './modules/live-sessions/reminders.js';
import { startEmotionReportPurge } from './modules/emotion-analysis/emotion-analysis.service.js';

const app = createApp();
const server = http.createServer(app);
attachRealtime(server);

server.listen(env.PORT, () => {
  startLiveSessionReminders();
  startEmotionReportPurge();
  console.log(`API DesignLMS démarrée sur http://localhost:${env.PORT.toString()}`);
});
