// Load .env before any other module reads process.env. ES module imports are evaluated before the
// importing module's body runs, so server.js must import this file FIRST — otherwise modules that read
// process.env at import time (JWT secret, keys) would miss values that only exist in .env.
import dotenv from 'dotenv';

dotenv.config();
