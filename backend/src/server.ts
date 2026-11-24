import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';

const app = createApp();
const server = http.createServer(app);

server.listen(env.PORT, () => {
  console.log(`API DesignLMS démarrée sur http://localhost:${env.PORT.toString()}`);
});
