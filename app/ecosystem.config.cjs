// PM2 ecosystem for desktop-hue (the logic plane: UI + API + animation engine).
//
// Why .cjs: the workspace package.json is ESM ("type" aside, the monorepo uses
// ESM), so a plain `.js` ecosystem file can be parsed as ESM and fail to load.
// `.cjs` forces CommonJS, which is what PM2 expects.
//
// One process: a single Bun server serves the built React UI from
// client/dist, exposes /api/*, and owns the only WebSocket to the ESP8266.
// `cwd` is load-bearing:
//   * the server resolves the SQLite file relative to its own module path, so
//     it always lands in <serverDir>/data/desktop-hue.db (survives restarts);
//   * static serving uses "../client/dist", relative to cwd;
//   * Bun auto-loads <serverDir>/.env from cwd (HUE_HOST / HUE_TOKEN / PORT).
//
//   pm2 start ecosystem.config.cjs     # start / update
//   pm2 logs desktop-hue               # tail logs
//   pm2 restart desktop-hue            # restart

const path = require("node:path");
const os = require("node:os");

// Bun isn't usually on PM2's minimal PATH; resolve an absolute interpreter.
const bun = process.env.BUN_PATH || path.join(os.homedir(), ".bun", "bin", "bun");
const serverDir = path.join(__dirname, "server");

module.exports = {
  apps: [
    {
      name: "desktop-hue",
      // Bun runs the TypeScript entry directly — no server build step needed.
      script: path.join(serverDir, "src", "index.ts"),
      interpreter: bun,
      cwd: serverDir,
      env: { NODE_ENV: "production" },
      autorestart: true,
      // Back off instead of hammering the ESP/socket when it's unreachable.
      exp_backoff_restart_delay: 1000,
      max_restarts: 10,
      // The engine clears timers / blacks out on shutdown; give it room.
      kill_timeout: 10000,
      time: true, // timestamp log lines
      merge_logs: true,
    },
  ],
};
