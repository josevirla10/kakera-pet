import * as fs from 'fs';
import * as path from 'path';
import { CharacterManifest } from './types';

export interface LoadedCharacter {
  manifest: CharacterManifest;
  directory: string;
}

export function loadCharacterManifest(extensionPath: string, characterId: string): LoadedCharacter {
  const safeId = characterId.replace(/[^a-zA-Z0-9_-]/g, '') || 'kakera';
  const candidates = [safeId, 'kakera'];

  for (const id of candidates) {
    const dir = path.join(extensionPath, 'media', 'characters', id);
    const manifestPath = path.join(dir, 'manifest.json');
    if (fs.existsSync(manifestPath)) {
      const raw = fs.readFileSync(manifestPath, 'utf8');
      const manifest = JSON.parse(raw) as CharacterManifest;
      return { manifest, directory: dir };
    }
  }

  throw new Error(`No se encontró manifest.json para el personaje "${characterId}" ni para "kakera".`);
}

export function poseFilesExist(loaded: LoadedCharacter): boolean {
  if (loaded.manifest.renderMode !== 'sprites') {
    return false;
  }
  const poses = Object.values(loaded.manifest.poses);
  if (poses.length === 0) {
    return false;
  }
  return poses.every((pose) => fs.existsSync(path.join(loaded.directory, pose.image)));
}

export function listAvailableCharacters(extensionPath: string): CharacterManifest[] {
  const baseDir = path.join(extensionPath, 'media', 'characters');
  if (!fs.existsSync(baseDir)) {
    return [];
  }
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  const result: CharacterManifest[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const manifestPath = path.join(baseDir, entry.name, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      continue;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as CharacterManifest;
      result.push(parsed);
    } catch {
      // ignorar manifiestos inválidos
    }
  }
  return result.sort((a, b) => a.id.localeCompare(b.id));
}
