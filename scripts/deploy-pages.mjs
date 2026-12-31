#!/usr/bin/env node
/**
 * Atomic GitHub Pages deployer for Bramblewick using pure Git plumbing (no extra worktrees,
 * no working-tree mutation, no force pushes).
 *
 * Layout on `gh-pages` branch:
 *   .nojekyll
 *   preview/...     <- Updated on every green merge to main (`--channel preview`)
 *   <root release>  <- Live release at /bramblewick/ (`--channel release`)
 *   rollback/...    <- Snapshot of previous live release for instant `--rollback`
 *
 * Usage:
 *   node scripts/deploy-pages.mjs --channel preview [--dist dist] [--dry-run]
 *   node scripts/deploy-pages.mjs --channel release [--dist dist] [--dry-run]
 *   node scripts/deploy-pages.mjs --rollback [--dry-run]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const AUTHOR_NAME = '0x4D44';
const AUTHOR_EMAIL = 'martingdavidson@gmail.com';
const BRANCH = 'gh-pages';

function parseArgs(argv) {
  const opts = { channel: null, rollback: false, dist: 'dist', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--channel') {
      opts.channel = argv[++i];
    } else if (arg === '--dist') {
      opts.dist = argv[++i];
    } else if (arg === '--rollback') {
      opts.rollback = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (opts.rollback && opts.channel) {
    throw new Error('Cannot combine --rollback with --channel');
  }
  if (!opts.rollback && opts.channel !== 'preview' && opts.channel !== 'release') {
    throw new Error('Specify --channel preview, --channel release, or --rollback');
  }
  return opts;
}

function git(args, options = {}) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    ...options,
  }).trim();
}

function gitTry(args, options = {}) {
  try {
    return git(args, options);
  } catch {
    return null;
  }
}

function walkFiles(dir, baseDir = dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, baseDir, acc);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      acc.push({ full, rel });
    }
  }
  return acc;
}

function hashBlobFromBuffer(buf) {
  return execFileSync('git', ['hash-object', '-w', '--stdin'], {
    input: buf,
    encoding: 'utf8',
  }).trim();
}

function hashBlobFromFile(filePath) {
  return git(['hash-object', '-w', filePath]);
}

function isRootReleasePath(p) {
  return p !== '.nojekyll' && !p.startsWith('preview/') && !p.startsWith('rollback/');
}

function readTreeMap(ref) {
  const map = new Map();
  if (!ref) return map;
  const out = execFileSync('git', ['ls-tree', '-r', '-z', ref], { encoding: 'utf8' });
  for (const record of out.split('\0')) {
    if (!record) continue;
    const tabIdx = record.indexOf('\t');
    const meta = record.slice(0, tabIdx).split(' ');
    const filePath = record.slice(tabIdx + 1);
    const mode = meta[0];
    const oid = meta[2];
    map.set(filePath, { mode, oid });
  }
  return map;
}

function assertDistChannelMatches(distDir, expectedChannel) {
  const indexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    throw new Error(`Missing ${indexPath}. Build the ${expectedChannel} bundle first.`);
  }
  const html = fs.readFileSync(indexPath, 'utf8');
  const match = html.match(/<meta\s+name="bramblewick-channel"\s+content="(preview|release)"/i);
  if (!match) {
    throw new Error(`Cannot determine build channel from ${indexPath}`);
  }
  if (match[1] !== expectedChannel) {
    throw new Error(
      `Channel mismatch: dist/ was built for "${match[1]}", refusing to deploy to "${expectedChannel}".`,
    );
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const distDir = path.resolve(process.cwd(), opts.dist);

  if (!opts.rollback) {
    assertDistChannelMatches(distDir, opts.channel);
  }

  // Fetch latest remote gh-pages if it exists
  gitTry(['fetch', 'origin', `${BRANCH}:refs/remotes/origin/${BRANCH}`]);

  const remoteRef = gitTry(['rev-parse', '--verify', `refs/remotes/origin/${BRANCH}`]);
  const localRef = gitTry(['rev-parse', '--verify', `refs/heads/${BRANCH}`]);
  const parentSha = remoteRef ?? localRef ?? null;

  const entries = readTreeMap(parentSha);

  // Always preserve .nojekyll at gh-pages root
  const emptyBlob = hashBlobFromBuffer(Buffer.alloc(0));
  entries.set('.nojekyll', { mode: '100644', oid: emptyBlob });

  const sourceSha = gitTry(['rev-parse', '--short', 'HEAD']) ?? 'local';
  let commitMessage = '';

  if (opts.rollback) {
    if (!entries.has('rollback/index.html')) {
      throw new Error('No rollback snapshot found under rollback/index.html on gh-pages.');
    }
    for (const p of [...entries.keys()]) {
      if (isRootReleasePath(p)) {
        entries.delete(p);
      }
    }
    let restored = 0;
    for (const [p, val] of [...entries.entries()]) {
      if (p.startsWith('rollback/') && p !== 'rollback/rollback-meta.json') {
        const target = p.slice('rollback/'.length);
        entries.set(target, { ...val });
        restored += 1;
      }
    }
    commitMessage = `Rollback live release from rollback snapshot (${restored} files)`;
  } else if (opts.channel === 'preview') {
    for (const p of [...entries.keys()]) {
      if (p.startsWith('preview/')) {
        entries.delete(p);
      }
    }
    const files = walkFiles(distDir);
    for (const { full, rel } of files) {
      const oid = hashBlobFromFile(full);
      entries.set(`preview/${rel}`, { mode: '100644', oid });
    }
    commitMessage = `Deploy preview build from ${sourceSha} (${files.length} files)`;
  } else if (opts.channel === 'release') {
    // Snapshot existing live release at root into rollback/ before replacing root
    const existingRoot = [...entries.entries()].filter(([p]) => isRootReleasePath(p));
    if (existingRoot.length > 0) {
      for (const p of [...entries.keys()]) {
        if (p.startsWith('rollback/')) {
          entries.delete(p);
        }
      }
      for (const [p, val] of existingRoot) {
        entries.set(`rollback/${p}`, { ...val });
      }
      const meta = JSON.stringify(
        {
          archivedAt: new Date().toISOString(),
          previousGhPagesCommit: parentSha,
          fileCount: existingRoot.length,
        },
        null,
        2,
      ) + '\n';
      entries.set('rollback/rollback-meta.json', {
        mode: '100644',
        oid: hashBlobFromBuffer(Buffer.from(meta, 'utf8')),
      });
    }

    for (const p of [...entries.keys()]) {
      if (isRootReleasePath(p)) {
        entries.delete(p);
      }
    }

    const files = walkFiles(distDir);
    for (const { full, rel } of files) {
      const oid = hashBlobFromFile(full);
      entries.set(rel, { mode: '100644', oid });
    }
    commitMessage = `Deploy live release from ${sourceSha} (${files.length} files)`;
  }

  // Write clean temporary Git index and build tree
  const tmpIndex = path.join(os.tmpdir(), `bramblewick-ghpages-${process.pid}-${Date.now()}.idx`);
  try {
    const env = {
      ...process.env,
      GIT_INDEX_FILE: tmpIndex,
      GIT_AUTHOR_NAME: AUTHOR_NAME,
      GIT_AUTHOR_EMAIL: AUTHOR_EMAIL,
      GIT_COMMITTER_NAME: AUTHOR_NAME,
      GIT_COMMITTER_EMAIL: AUTHOR_EMAIL,
    };

    const sortedPaths = [...entries.keys()].sort();
    const indexLines = sortedPaths
      .map((p) => {
        const { mode, oid } = entries.get(p);
        return `${mode} ${oid}\t${p}`;
      })
      .join('\n') + '\n';

    execFileSync('git', ['update-index', '--index-info'], {
      env,
      input: indexLines,
      encoding: 'utf8',
    });

    const newTreeSha = git(['write-tree'], { env });

    if (parentSha) {
      const parentTreeSha = git(['rev-parse', `${parentSha}^{tree}`]);
      if (parentTreeSha === newTreeSha) {
        console.log(`gh-pages already up to date (${parentSha.slice(0, 7)}); nothing to push.`);
        return;
      }
    }

    if (opts.dryRun) {
      console.log(`[dry-run] Would commit tree ${newTreeSha} to ${BRANCH}: ${commitMessage}`);
      return;
    }

    const commitArgs = ['commit-tree', newTreeSha, '-m', commitMessage];
    if (parentSha) {
      commitArgs.push('-p', parentSha);
    }
    const newCommitSha = git(commitArgs, { env });
    git(['update-ref', `refs/heads/${BRANCH}`, newCommitSha]);
    git(['push', 'origin', `refs/heads/${BRANCH}:refs/heads/${BRANCH}`]);

    const targetLabel = opts.rollback
      ? 'https://0x4d44.github.io/bramblewick/ (rolled back)'
      : opts.channel === 'preview'
        ? 'https://0x4d44.github.io/bramblewick/preview/'
        : 'https://0x4d44.github.io/bramblewick/';

    console.log(`Deployed ${newCommitSha.slice(0, 7)} to origin/${BRANCH} -> ${targetLabel}`);
  } finally {
    if (fs.existsSync(tmpIndex)) {
      fs.unlinkSync(tmpIndex);
    }
  }
}

main();
