import { loadRelayConfig } from './config.js';
import { createConsoleLogger } from './logger.js';
import { createRelayServer } from './server.js';

const main = async (): Promise<void> => {
  const logger = createConsoleLogger();
  const config = loadRelayConfig(process.env);
  config.logger = logger;

  const server = createRelayServer(config);
  await server.listen();

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('signal.received', { signal });
    server
      .close()
      .then(() => process.exit(0))
      .catch((error: unknown) => {
        logger.error('server.shutdown_error', {
          message: error instanceof Error ? error.message : String(error)
        });
        process.exit(1);
      });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

main().catch((error: unknown) => {
  const logger = createConsoleLogger();
  logger.error('server.fatal', {
    message: error instanceof Error ? error.message : String(error)
  });
  process.exit(1);
});
