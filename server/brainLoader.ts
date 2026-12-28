import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  CONSTITUTION_PATH,
  DETERMINISTIC_CHECK_REGISTRY,
  getAllRoleDefinitions,
  LEGACY_ROLE_ALIASES,
  PROTOCOL_PATHS,
  resolveRoleDefinition,
  type ActivationTier,
  type BrainCategory,
  type BrainRoleId,
  type LegacyBrainRoleKey,
  type ProtocolId,
  type RoleLookupKey,
} from './registry.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_BRAIN_ROOT = path.resolve(__dirname, '..', 'brain');

interface CachedFile {
  mtimeMs: number;
  content: string;
}

export interface BrainValidationReport {
  valid: boolean;
  checkedAt: string;
  brainRoot: string;
  totalRoles: number;
  missingFiles: string[];
  emptyFiles: string[];
  invalidRoles: Array<{ roleId: BrainRoleId; reasons: string[] }>;
  invalidChecks: string[];
  legacyAliasErrors: string[];
}

export interface BrainFileStatus {
  role: string;
  id: BrainRoleId;
  category: BrainCategory;
  tier: ActivationTier;
  file: string;
  loaded: boolean;
  protocols: ProtocolId[];
  deterministicChecks: string[];
}

const fileCache = new Map<string, CachedFile>();
let lastValidation: BrainValidationReport | null = null;

function readBrainFile(relativePath: string, brainRoot = DEFAULT_BRAIN_ROOT): string {
  const fullPath = path.join(brainRoot, relativePath);
  const stat = fs.statSync(fullPath);
  const cached = fileCache.get(fullPath);
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return cached.content;
  }
  const content = fs.readFileSync(fullPath, 'utf-8').trim();
  fileCache.set(fullPath, { mtimeMs: stat.mtimeMs, content });
  return content;
}

function checkFileNonEmpty(relativePath: string, brainRoot: string): 'ok' | 'missing' | 'empty' {
  const fullPath = path.join(brainRoot, relativePath);
  if (!fs.existsSync(fullPath)) return 'missing';
  try {
    const content = fs.readFileSync(fullPath, 'utf-8').trim();
    return content.length > 0 ? 'ok' : 'empty';
  } catch {
    return 'missing';
  }
}

/**
 * Validates constitution, all protocol files, all 16 role prompt files,
 * legacy aliases, and declared deterministic check IDs.
 */
export function validateBrainRegistry(brainRoot = DEFAULT_BRAIN_ROOT): BrainValidationReport {
  const missingFiles = new Set<string>();
  const emptyFiles = new Set<string>();
  const invalidRoles: Array<{ roleId: BrainRoleId; reasons: string[] }> = [];
  const invalidChecks = new Set<string>();
  const legacyAliasErrors: string[] = [];

  const constitutionStatus = checkFileNonEmpty(CONSTITUTION_PATH, brainRoot);
  if (constitutionStatus === 'missing') missingFiles.add(`brain/${CONSTITUTION_PATH}`);
  if (constitutionStatus === 'empty') emptyFiles.add(`brain/${CONSTITUTION_PATH}`);

  for (const [, relPath] of Object.entries(PROTOCOL_PATHS)) {
    const st = checkFileNonEmpty(relPath, brainRoot);
    if (st === 'missing') missingFiles.add(`brain/${relPath}`);
    if (st === 'empty') emptyFiles.add(`brain/${relPath}`);
  }

  const allRoles = getAllRoleDefinitions();
  for (const role of allRoles) {
    const reasons: string[] = [];
    if (constitutionStatus !== 'ok') {
      reasons.push(`Constitution brain/${CONSTITUTION_PATH} is ${constitutionStatus}.`);
    }
    const roleStatus = checkFileNonEmpty(role.promptPath, brainRoot);
    if (roleStatus === 'missing') {
      missingFiles.add(`brain/${role.promptPath}`);
      reasons.push(`Missing role prompt: brain/${role.promptPath}`);
    } else if (roleStatus === 'empty') {
      emptyFiles.add(`brain/${role.promptPath}`);
      reasons.push(`Empty role prompt: brain/${role.promptPath}`);
    }

    for (const proto of role.protocols) {
      const protoPath = PROTOCOL_PATHS[proto];
      if (!protoPath) {
        reasons.push(`Unknown protocol "${proto}".`);
        continue;
      }
      const pStatus = checkFileNonEmpty(protoPath, brainRoot);
      if (pStatus !== 'ok') {
        reasons.push(`Protocol brain/${protoPath} is ${pStatus}.`);
      }
    }

    for (const checkId of role.deterministicChecks) {
      if (!Object.prototype.hasOwnProperty.call(DETERMINISTIC_CHECK_REGISTRY, checkId)) {
        invalidChecks.add(checkId);
        reasons.push(`Unregistered deterministic check: ${checkId}`);
      }
    }

    if (reasons.length > 0) {
      invalidRoles.push({ roleId: role.id, reasons });
    }
  }

  for (const [alias, target] of Object.entries(LEGACY_ROLE_ALIASES)) {
    try {
      const resolved = resolveRoleDefinition(alias as LegacyBrainRoleKey);
      if (resolved.id !== target) {
        legacyAliasErrors.push(`Alias "${alias}" resolved to "${resolved.id}" instead of "${target}".`);
      }
    } catch (err) {
      legacyAliasErrors.push(err instanceof Error ? err.message : `Invalid alias "${alias}".`);
    }
  }

  const report: BrainValidationReport = {
    valid:
      missingFiles.size === 0 &&
      emptyFiles.size === 0 &&
      invalidRoles.length === 0 &&
      invalidChecks.size === 0 &&
      legacyAliasErrors.length === 0,
    checkedAt: new Date().toISOString(),
    brainRoot,
    totalRoles: allRoles.length,
    missingFiles: Array.from(missingFiles).sort(),
    emptyFiles: Array.from(emptyFiles).sort(),
    invalidRoles,
    invalidChecks: Array.from(invalidChecks).sort(),
    legacyAliasErrors,
  };

  if (brainRoot === DEFAULT_BRAIN_ROOT) {
    lastValidation = report;
  }
  return report;
}

export function getBrainValidationStatus(): BrainValidationReport {
  return lastValidation ?? validateBrainRegistry();
}

export function assertRolesReadyForRequest(keys: RoleLookupKey[]): {
  ok: true;
} | {
  ok: false;
  error: string;
  missingFiles: string[];
  invalidRoles: Array<{ roleId: BrainRoleId; reasons: string[] }>;
} {
  const report = getBrainValidationStatus();
  if (report.valid) return { ok: true };

  const requestedIds = new Set(keys.map((k) => resolveRoleDefinition(k).id));
  const affected = report.invalidRoles.filter((r) => requestedIds.has(r.roleId));
  if (affected.length === 0 && report.missingFiles.length === 0 && report.emptyFiles.length === 0) {
    return { ok: true };
  }

  const summary =
    affected.length > 0
      ? affected.map((r) => `${r.roleId}: ${r.reasons.join('; ')}`).join(' | ')
      : `Missing/empty prompt files: ${[...report.missingFiles, ...report.emptyFiles].join(', ')}`;

  return {
    ok: false,
    error: `AI operation blocked: brain registry validation failed (${summary}). Non-AI tools remain available.`,
    missingFiles: report.missingFiles,
    invalidRoles: affected.length > 0 ? affected : report.invalidRoles,
  };
}

/**
 * Composes strictly:
 *   1. brain/constitution.md (global non-negotiable rules)
 *   2. ONLY the protocols declared for this role in server/registry.ts
 *   3. The role's own prompt file
 * Prevents Lead schema leakage into non-Lead roles.
 */
export function loadRoleInstruction(
  roleKey: RoleLookupKey,
  brainRoot = DEFAULT_BRAIN_ROOT
): string {
  const role = resolveRoleDefinition(roleKey);
  const parts: string[] = [readBrainFile(CONSTITUTION_PATH, brainRoot)];

  for (const proto of role.protocols) {
    parts.push(readBrainFile(PROTOCOL_PATHS[proto], brainRoot));
  }

  parts.push(readBrainFile(role.promptPath, brainRoot));
  return parts.join('\n\n---\n\n');
}

export function listBrainFiles(brainRoot = DEFAULT_BRAIN_ROOT): BrainFileStatus[] {
  return getAllRoleDefinitions().map((role) => {
    const filePath = path.join(brainRoot, role.promptPath);
    const loaded = fs.existsSync(filePath);
    return {
      role: role.legacyAliases?.[0] ?? role.id,
      id: role.id,
      category: role.category,
      tier: role.tier,
      file: `brain/${role.promptPath}`,
      loaded,
      protocols: [...role.protocols],
      deterministicChecks: [...role.deterministicChecks],
    };
  });
}

export function clearBrainFileCache(): void {
  fileCache.clear();
  lastValidation = null;
}

export type { BrainRoleId, LegacyBrainRoleKey, RoleLookupKey };
