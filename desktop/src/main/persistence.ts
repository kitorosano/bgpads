import { migrateLegacyConfigSchema } from '@bgpads/shared';
import { app, ipcMain } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { CONFIG_FILE_NAME, LEGACY_CONFIG_FILE_NAME } from '../constants';
import type { WindowState } from '../types';

const CONFIG_BACKUP_FILE_NAME = 'bgpads-config.v1-backup.json';

export interface PersistedConfig extends Record<string, unknown> {
  windowState?: Partial<WindowState>;
}

export function stripRelayConfig<T>(config: T): T {
  if (!isPlainObject(config) || !('relayConfig' in config)) {
    return config;
  }

  const sanitized: PersistedConfig = { ...config };
  delete sanitized.relayConfig;
  return sanitized as T;
}

function getConfigPath(): string {
  return path.join(app.getPath('userData'), CONFIG_FILE_NAME);
}

function getLegacyConfigPath(): string {
  return path.join(app.getPath('userData'), LEGACY_CONFIG_FILE_NAME);
}

function isPlainObject(value: unknown): value is PersistedConfig {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function createConfigBackup(configPath: string): string | null {
  const dir = path.dirname(configPath);
  const candidates = [
    path.join(dir, CONFIG_BACKUP_FILE_NAME),
    path.join(dir, `bgpads-config.v1-backup-${Date.now()}.json`)
  ];

  for (const candidate of candidates) {
    try {
      fs.copyFileSync(configPath, candidate, fs.constants.COPYFILE_EXCL);
      return candidate;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'EEXIST') {
        continue;
      }
      console.error('Failed to create config backup:', error);
      return null;
    }
  }

  const timestamp = Date.now();
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const fallbackPath = path.join(dir, `bgpads-config.v1-backup-${timestamp}-${attempt}.json`);
    try {
      fs.copyFileSync(configPath, fallbackPath, fs.constants.COPYFILE_EXCL);
      return fallbackPath;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'EEXIST') {
        continue;
      }
      console.error('Failed to create config backup:', error);
      return null;
    }
  }

  console.error('Failed to create config backup: exhausted unique backup filenames');
  return null;
}

export function migrateLegacyConfig(): boolean {
  try {
    const configPath = getConfigPath();
    if (fs.existsSync(configPath)) {
      return false;
    }

    const legacyConfigPath = getLegacyConfigPath();
    if (!fs.existsSync(legacyConfigPath)) {
      return false;
    }

    const rawLegacyData = fs.readFileSync(legacyConfigPath, 'utf-8');
    const parsed: unknown = JSON.parse(rawLegacyData);
    if (!isPlainObject(parsed)) {
      console.warn('Skipping legacy config migration: legacy config is not a valid JSON object');
      return false;
    }

    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(parsed, null, 2), {
      encoding: 'utf-8',
      flag: 'wx'
    });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'EEXIST') {
      return false;
    }
    console.error('Failed to migrate legacy config:', error);
    return false;
  }
}

export function readConfig(): PersistedConfig | null {
  try {
    const configPath = getConfigPath();
    if (!fs.existsSync(configPath)) {
      migrateLegacyConfig();
    }

    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, 'utf-8');
      const parsed: unknown = JSON.parse(data);
      if (!isPlainObject(parsed)) {
        return null;
      }

      const { config: migratedConfig, migrated } = migrateLegacyConfigSchema(parsed);
      if (migrated) {
        const backupPath = createConfigBackup(configPath);
        if (backupPath !== null) {
          writeConfig(migratedConfig);
        } else {
          console.error(
            'Skipping persisted config migration write because backup creation failed'
          );
        }
        return migratedConfig as PersistedConfig;
      }

      return parsed;
    }
    return null;
  } catch (error) {
    console.error('Failed to load config:', error);
    return null;
  }
}

export function writeConfig(config: unknown): boolean {
  let tmpPath: string | null = null;
  try {
    const configPath = getConfigPath();
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    tmpPath = `${configPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2), 'utf-8');
    fs.renameSync(tmpPath, configPath);
    return true;
  } catch (error) {
    if (tmpPath) {
      try {
        if (fs.existsSync(tmpPath)) {
          fs.unlinkSync(tmpPath);
        }
      } catch (cleanupError) {
        console.error('Failed to clean up temporary config file:', cleanupError);
      }
    }
    console.error('Failed to save config:', error);
    return false;
  }
}

export function setupPersistence(): void {
  migrateLegacyConfig();

  ipcMain.handle('load-config', async () => {
    return stripRelayConfig(readConfig());
  });

  ipcMain.handle('save-config', async (_, config: unknown) => {
    if (isPlainObject(config)) {
      const existing = readConfig();
      const nextConfig: PersistedConfig = { ...config };
      delete nextConfig.relayConfig;
      if (existing && 'relayConfig' in existing) {
        nextConfig.relayConfig = existing.relayConfig;
      }
      return writeConfig(nextConfig);
    }

    return writeConfig(config);
  });

  ipcMain.handle('read-buffer', async (_, filePath: string) => {
    try {
      const buffer = await fs.promises.readFile(filePath);
      return buffer;
    } catch (error) {
      console.error('Failed to read file:', error);
      throw error;
    }
  });
}
