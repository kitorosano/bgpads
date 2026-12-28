import { app, ipcMain } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { CONFIG_FILE_NAME, LEGACY_CONFIG_FILE_NAME } from '../constants';
import type { WindowState } from '../types';

export interface PersistedConfig extends Record<string, unknown> {
  windowState?: Partial<WindowState>;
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
      return isPlainObject(parsed) ? parsed : null;
    }
    return null;
  } catch (error) {
    console.error('Failed to load config:', error);
    return null;
  }
}

export function writeConfig(config: unknown): boolean {
  try {
    const configPath = getConfigPath();
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
    return true;
  } catch (error) {
    console.error('Failed to save config:', error);
    return false;
  }
}

export function setupPersistence(): void {
  migrateLegacyConfig();

  ipcMain.handle('load-config', async () => {
    return readConfig();
  });

  ipcMain.handle('save-config', async (_, config: unknown) => {
    return writeConfig(config);
  });

  ipcMain.handle('read-buffer', async (_, filePath: string) => {
    try {
      const buffer = fs.readFileSync(filePath);
      return buffer;
    } catch (error) {
      console.error('Failed to read file:', error);
      throw error;
    }
  });
}
