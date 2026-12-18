// Workers own isolate lifecycle; Node process signal handlers and explicit
// process.exit() shutdowns are only registered in the long-running Render runtime.
if (process.env.CLOUDFLARE_WORKER !== "true") {
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

// Deployment trigger for the approved SME Data pricing-sync CSRF fix (PR #403).
