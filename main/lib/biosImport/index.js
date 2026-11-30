'use strict';

/*
 * biosImport - Zaman Games
 *
 * بيطابق ملفات البايوس/الفيرموير اللي المستخدم سحبها من الجهاز بتاعه
 * مع ريجستري متبنية من التوثيق الرسمي بس، وينسخ الملفات السليمة
 * في المكان الصح لكل محاكي، ويرجع حالة كل ملف بالعربي.
 *
 * Hard rules honoured here:
 *  - الموديول مبينزّلش ولا بيستضيف أي ملف BIOS/firmware/keys/ROMs.
 *  - الهاشات في الريجستري بتتسجل بس لو منشورة في صفحة رسمية، غير كده null.
 *  - أي حاجة مش متأكدة من صفحة رسمية بتتعلم verified: false.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_REGISTRY_PATH = path.join(__dirname, 'registry.json');
const HASH_ALGOS = ['md5', 'sha1', 'sha256'];

const STATUS = Object.freeze({ OK: 'ok', MISSING: 'missing', WRONG: 'wrong' });

const STATUS_AR = Object.freeze({
  ok: 'موجود',
  missing: 'ناقص',
  corrupt: 'تالف',
  unmatched: 'غير مطابق',
});

// ---------------------------------------------------------------------------
// Registry loading and validation
// ---------------------------------------------------------------------------

const HEX_RE = { md5: /^[0-9a-f]{32}$/i, sha1: /^[0-9a-f]{40}$/i, sha256: /^[0-9a-f]{64}$/i };

function validateRegistry(registry) {
  if (!registry || typeof registry !== 'object') throw new Error('registry: not an object');
  if (registry.schemaVersion !== 1) throw new Error('registry: unsupported schemaVersion');
  if (!Array.isArray(registry.systems)) throw new Error('registry: systems must be an array');
  if (!Array.isArray(registry.entries)) throw new Error('registry: entries must be an array');

  const systemIds = new Set(registry.systems.map((s) => s.id));
  const entryIds = new Set();

  for (const s of registry.systems) {
    if (!s.id || typeof s.id !== 'string') throw new Error('registry: system without id');
  }

  for (const e of registry.entries) {
    if (!e.id || typeof e.id !== 'string') throw new Error('registry: entry without id');
    if (entryIds.has(e.id)) throw new Error(`registry: duplicate entry id ${e.id}`);
    entryIds.add(e.id);
    if (!systemIds.has(e.system)) throw new Error(`registry: entry ${e.id} has unknown system ${e.system}`);
    if (typeof e.emulator !== 'string' || !e.emulator) throw new Error(`registry: entry ${e.id} missing emulator`);
    if (e.fileName == null && e.namePattern == null) {
      throw new Error(`registry: entry ${e.id} needs fileName or namePattern`);
    }
    if (typeof e.required !== 'boolean') throw new Error(`registry: entry ${e.id} missing required flag`);
    if (e.sizeBytes != null && (!Number.isInteger(e.sizeBytes) || e.sizeBytes <= 0)) {
      throw new Error(`registry: entry ${e.id} bad sizeBytes`);
    }
    for (const algo of HASH_ALGOS) {
      if (e[algo] != null && !HEX_RE[algo].test(String(e[algo]))) {
        throw new Error(`registry: entry ${e.id} bad ${algo} value`);
      }
    }
    if (e.namePattern != null) {
      try {
        new RegExp(e.namePattern, 'i'); // eslint-disable-line no-new
      } catch (err) {
        throw new Error(`registry: entry ${e.id} bad namePattern: ${err.message}`);
      }
    }
    if (e.verified !== true && e.verified !== false) {
      throw new Error(`registry: entry ${e.id} missing verified flag`);
    }
    if (typeof e.lastReviewed !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.lastReviewed)) {
      throw new Error(`registry: entry ${e.id} bad lastReviewed date`);
    }
  }
  return registry;
}

function loadRegistry(registryPath = DEFAULT_REGISTRY_PATH) {
  const raw = fs.readFileSync(registryPath, 'utf8');
  return validateRegistry(JSON.parse(raw));
}

function listSystems(options = {}) {
  const registry = loadRegistry(options.registryPath);
  return registry.systems.map((s) => ({
    id: s.id,
    displayNameAr: s.displayNameAr || s.id,
    emulator: s.emulator || null,
    notes: s.notes || null,
    officialDocUrl: s.officialDocUrl || null,
    fileCount: registry.entries.filter((e) => e.system === s.id).length,
  }));
}

// ---------------------------------------------------------------------------
// Matching helpers
// ---------------------------------------------------------------------------

function matchByName(fileName, entry) {
  const lower = fileName.toLowerCase();
  if (entry.fileName && lower === entry.fileName.toLowerCase()) return true;
  if (Array.isArray(entry.aliases) && entry.aliases.some((a) => lower === String(a).toLowerCase())) return true;
  if (entry.namePattern) {
    try {
      if (new RegExp(entry.namePattern, 'i').test(fileName)) return true;
    } catch (_) {
      /* bad patterns are rejected at load time */
    }
  }
  return false;
}

function entryExpectedHashes(entry) {
  return HASH_ALGOS.filter((a) => entry[a] != null);
}

function hashFileSync(filePath, algos) {
  const buffer = fs.readFileSync(filePath);
  const out = {};
  for (const algo of algos) {
    out[algo] = crypto.createHash(algo).update(buffer).digest('hex');
  }
  return out;
}

// Known-hash table (names and MD5 from MIT metadata, see third-party/retrobios).
let knownCache = null;
function loadKnown() {
  if (!knownCache) {
    try {
      knownCache = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'data', 'bios-known.json'), 'utf8')).entries || {};
    } catch (_) {
      knownCache = {};
    }
  }
  return knownCache;
}
function lookupKnown(systemId, filePath) {
  if (systemId !== 'ps1' && systemId !== 'ps2') return null;
  try {
    const md5 = hashFileSync(filePath, ['md5']).md5.toLowerCase();
    const k = loadKnown()[md5];
    return k && k.system === systemId ? { md5, desc: k.desc } : null;
  } catch (_) {
    return null;
  }
}

function collectInputFiles(paths) {
  if (!Array.isArray(paths) || paths.length === 0) {
    throw new Error('paths: expected a non-empty array of files and/or folders');
  }
  const seen = new Set();
  const files = [];
  for (const p of paths) {
    if (typeof p !== 'string' || !p) throw new Error('paths: every item must be a path string');
    const abs = path.resolve(p);
    const stat = fs.statSync(abs); // throws a clear ENOENT for bad paths
    if (stat.isDirectory()) {
      for (const child of fs.readdirSync(abs)) {
        const full = path.join(abs, child);
        try {
          if (fs.statSync(full).isFile() && !seen.has(full)) {
            seen.add(full);
            files.push(full);
          }
        } catch (_) {
          /* unreadable entry, skip */
        }
      }
    } else if (stat.isFile() && !seen.has(abs)) {
      seen.add(abs);
      files.push(abs);
    }
  }
  files.sort();
  return files;
}

// ---------------------------------------------------------------------------
// Arabic reason builders (Egyptian, plain)
// ---------------------------------------------------------------------------

function reasonOk(entry) {
  const hashes = entryExpectedHashes(entry);
  if (hashes.length > 0) return 'الملف سليم ومطابق للهاش المنشور في التوثيق الرسمي.';
  if (entry.verified) return 'الملف مطابق بالاسم حسب التوثيق الرسمي، ومفيش هاش رسمي منشور نتأكد بيه أكتر من كده.';
  return 'الملف اتطابق بالاسم بس، والمعلومة دي غير متأكدة من مصدر رسمي (unverified).';
}

function reasonRenamedOk(entry) {
  const expected = entry.fileName || entry.namePattern;
  return `اسم الملف مختلف عن المتوقع (${expected}) بس المحتوى نفسه مطابق للهاش الرسمي، يعني الملف سليم.`;
}

function reasonCorrupt(problems) {
  return `لقينا ملف بنفس الاسم بس فيه اختلاف: ${problems.join('، ')}. غالبا النسخة تالفة أو من إصدار مختلف، الأفضل يسحبها تاني من جهازه.`;
}

function reasonUnmatched() {
  return 'الملف ده مش من الملفات المعروفة للنظام ده في التوثيق الرسمي، فمش هينتقل لمكان.';
}

function reasonMissing(entry) {
  const name = entry.fileName || entry.namePattern;
  return `الملف "${name}" ناقص ومطلوب للمحاكي ده. المستخدم لازم يسحبه من الجهاز بتاعه هو، إحنا منقدرش نوفره.`;
}

function reasonMissingGroup(groupEntries) {
  const names = groupEntries.map((e) => e.fileName || e.namePattern).join(' أو ');
  return `لازم واحد على الأقل من الملفات دي يكون موجود: ${names}. المستخدم يسحبها من الجهاز بتاعه.`;
}

// ---------------------------------------------------------------------------
// Core: check()
// ---------------------------------------------------------------------------

function slimEntry(entry) {
  return {
    id: entry.id,
    emulator: entry.emulator,
    system: entry.system,
    fileName: entry.fileName || null,
    required: entry.required,
    requiredGroup: entry.requiredGroup || null,
    verified: entry.verified,
    officialDocUrl: entry.officialDocUrl || null,
  };
}

function entriesForSystem(registry, systemId, emulatorFilter) {
  return registry.entries.filter(
    (e) => e.system === systemId && (!emulatorFilter || e.emulator === emulatorFilter)
  );
}

/**
 * check(systemId, paths, options?)
 * paths: array of files and/or folders the user picked (folders are read non-recursively).
 * options: { registryPath, emulator }
 * Returns { system, files: [{name, path, status, statusAr, reason, entry}], summary }.
 * status is 'ok' | 'missing' | 'wrong'; statusAr distinguishes تالف vs غير مطابق.
 */
function check(systemId, paths, options = {}) {
  const registry = loadRegistry(options.registryPath);
  const system = registry.systems.find((s) => s.id === systemId);
  if (!system) {
    const known = registry.systems.map((s) => s.id).join(', ');
    throw new Error(`نظام غير معروف: "${systemId}". الأنظمة الموجودة: ${known}`);
  }

  const entries = entriesForSystem(registry, systemId, options.emulator);
  const files = collectInputFiles(paths);

  const results = [];
  const satisfiedEntries = new Set();
  const attemptedEntries = new Set();

  for (const filePath of files) {
    const name = path.basename(filePath);
    const entry = entries.find((e) => matchByName(name, e));

    if (entry) {
      attemptedEntries.add(entry.id);
      const problems = [];
      const size = fs.statSync(filePath).size;
      if (entry.sizeBytes != null && size !== entry.sizeBytes) {
        problems.push(`الحجم ${size} بايت والمفروض ${entry.sizeBytes} بايت`);
      }
      const algos = entryExpectedHashes(entry);
      if (algos.length > 0) {
        const digests = hashFileSync(filePath, algos);
        for (const algo of algos) {
          if (digests[algo].toLowerCase() !== String(entry[algo]).toLowerCase()) {
            problems.push(`الهاش ${algo} مختلف عن المنشور رسميا`);
          }
        }
      }
      if (problems.length === 0) {
        satisfiedEntries.add(entry.id);
        const known = algos.length === 0 ? lookupKnown(systemId, filePath) : null;
        results.push({
          name, path: filePath, status: STATUS.OK, statusAr: STATUS_AR.ok,
          reason: known ? `${reasonOk(entry)} وبصمته مطابقة لنسخة معروفة: ${known.desc}` : reasonOk(entry),
          entry: slimEntry(entry), known: known || null,
        });
      } else {
        results.push({
          name, path: filePath, status: STATUS.WRONG, statusAr: STATUS_AR.corrupt,
          reason: reasonCorrupt(problems), entry: slimEntry(entry),
        });
      }
      continue;
    }

    // No name match: try matching by content against entries that publish hashes.
    const hashed = entries.filter((e) => entryExpectedHashes(e).length > 0);
    let contentMatch = null;
    if (hashed.length > 0) {
      const algos = [...new Set(hashed.flatMap(entryExpectedHashes))];
      const digests = hashFileSync(filePath, algos);
      contentMatch = hashed.find((e) =>
        entryExpectedHashes(e).every((a) => digests[a].toLowerCase() === String(e[a]).toLowerCase())
      );
    }

    const knownHit = !contentMatch ? lookupKnown(systemId, filePath) : null;
    const knownEntry = knownHit ? entries.find((e) => e.required && !e.requiredGroup) || entries[0] : null;
    if (knownHit && knownEntry) {
      attemptedEntries.add(knownEntry.id);
      satisfiedEntries.add(knownEntry.id);
      results.push({
        name, path: filePath, status: STATUS.OK, statusAr: STATUS_AR.ok,
        reason: `الملف اسمه مختلف بس بصمته مطابقة لنسخة معروفة: ${knownHit.desc}`,
        entry: slimEntry(knownEntry), renamed: true, known: knownHit,
      });
    } else if (contentMatch) {
      attemptedEntries.add(contentMatch.id);
      satisfiedEntries.add(contentMatch.id);
      results.push({
        name, path: filePath, status: STATUS.OK, statusAr: STATUS_AR.ok,
        reason: reasonRenamedOk(contentMatch), entry: slimEntry(contentMatch),
        renamed: true,
      });
    } else {
      results.push({
        name, path: filePath, status: STATUS.WRONG, statusAr: STATUS_AR.unmatched,
        reason: reasonUnmatched(), entry: null,
      });
    }
  }

  // Missing: required entries never satisfied and never even attempted by name.
  for (const e of entries) {
    if (!e.required || e.requiredGroup) continue;
    if (satisfiedEntries.has(e.id) || attemptedEntries.has(e.id)) continue;
    results.push({
      name: e.fileName || e.namePattern, path: null, status: STATUS.MISSING,
      statusAr: STATUS_AR.missing, reason: reasonMissing(e), entry: slimEntry(e),
    });
  }

  // Missing: required groups with no satisfied member.
  const groups = new Map();
  for (const e of entries) {
    if (!e.requiredGroup) continue;
    if (!groups.has(e.requiredGroup)) groups.set(e.requiredGroup, []);
    groups.get(e.requiredGroup).push(e);
  }
  for (const [, members] of groups) {
    if (members.some((e) => satisfiedEntries.has(e.id))) continue;
    if (members.some((e) => attemptedEntries.has(e.id))) continue; // a corrupt attempt already reported
    results.push({
      name: members.map((e) => e.fileName || e.namePattern).join(' | '), path: null,
      status: STATUS.MISSING, statusAr: STATUS_AR.missing,
      reason: reasonMissingGroup(members), entry: null,
    });
  }

  const summary = { ok: 0, missing: 0, wrong: 0 };
  for (const r of results) summary[r.status] += 1;

  return { system: systemId, emulator: options.emulator || null, files: results, summary };
}

// ---------------------------------------------------------------------------
// Core: import()
// ---------------------------------------------------------------------------

function resolveTargetRelPath(entry, actualName) {
  if (!entry.targetPath) return null;
  return entry.targetPath.replace(/\{fileName\}/g, actualName);
}

/**
 * import(systemId, paths, targetDir, options?)
 * targetDir: the emulator root folder chosen by the launcher (per emulator/OS).
 * options: { registryPath, emulator, dryRun, overwrite }
 * Only files with status 'ok' and a verified targetPath are copied.
 */
function importFiles(systemId, paths, targetDir, options = {}) {
  if (typeof targetDir !== 'string' || !targetDir) {
    throw new Error('import: targetDir مطلوب (فولدر جذر المحاكي)');
  }
  const report = check(systemId, paths, options);
  const registry = loadRegistry(options.registryPath);
  const fullEntries = new Map(registry.entries.map((e) => [e.id, e]));

  for (const r of report.files) {
    r.copied = false;
    r.copiedTo = null;
    if (r.status !== STATUS.OK || !r.entry) continue;

    const entry = fullEntries.get(r.entry.id);
    const rel = resolveTargetRelPath(entry, r.name);

    if (!rel) {
      r.note = 'الملف ده مش بينسخ يدوي، بيتثبت من جوا المحاكي نفسه (شوف التوثيق الرسمي).';
      continue;
    }
    if (!entry.verified) {
      r.note = 'المسار الرسمي للملف ده مش متأكد منه (unverified)، فسيبناه من غير نسخ.';
      continue;
    }

    const dest = path.join(path.resolve(targetDir), options.flat ? path.basename(rel) : rel);
    if (options.dryRun) {
      r.wouldCopyTo = dest;
      r.note = 'معاينة بس (dryRun)، مفيش نسخ حصل.';
      continue;
    }
    if (fs.existsSync(dest) && !options.overwrite) {
      r.note = 'الملف موجود بالفعل في مكانه الصح، منسخناش تاني.';
      r.copiedTo = dest;
      continue;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(r.path, dest);
    r.copied = true;
    r.copiedTo = dest;
    r.note = `اتنسخ بنجاح في: ${dest}`;
  }

  return report;
}

module.exports = {
  check,
  import: importFiles,
  listSystems,
  loadRegistry,
  matchByName,
  hashFileSync,
  lookupKnown,
  STATUS,
  STATUS_AR,
  DEFAULT_REGISTRY_PATH,
};
