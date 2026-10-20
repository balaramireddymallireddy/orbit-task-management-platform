import 'dotenv/config';
import http from 'http';
import app from './app.js';
import { initSocket } from './lib/socket.js';

if (process.env.AUTH_BYPASS_EMAIL) {
  throw new Error(
    'AUTH_BYPASS_EMAIL is set but authentication bypass is no longer supported. Remove it from the environment.'
  );
}

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '127.0.0.1';
const server = http.createServer(app);
initSocket(server);

server.listen(PORT, HOST, () => {
  console.log(`Server running on port ${PORT}`);
});
