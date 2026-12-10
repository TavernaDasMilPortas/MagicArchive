import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));

export function verifyWindowsPe64(exePath) {
  const buf = readFileSync(exePath);
  if (buf.length < 1024) throw new Error('Installer PE too small: ' + buf.length);
  if (buf[0] !== 0x4d || buf[1] !== 0x5a) throw new Error('Missing DOS MZ signature');
  const peOffset = buf.readUInt32LE(0x3c);
  if (peOffset + 6 >= buf.length) throw new Error('Invalid PE offset');
  if (buf.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0') throw new Error('Missing PE\\0\\0 signature');
  const machine = buf.readUInt16LE(peOffset + 4);
  if (machine !== 0x8664) throw new Error(`Expected x64 machine (0x8664), got 0x${machine.toString(16)}`);
  const optOffset = peOffset + 24;
  const subsystem = buf.readUInt16LE(optOffset + 68);
  return { valid: true, arch: 'x64', subsystem, bytes: buf.length };
}

export function buildWindowsInstaller({
  sourceCs = join(repoRoot, 'installer/windows/MagicArchiveSetup.cs'),
  outExe = join(repoRoot, 'dist-release/MagicArchive-Setup.exe'),
  payloadZip = null,
  runHeadlessSmoke = true
} = {}) {
  if (process.platform !== 'win32') {
    return { skipped: true, reason: 'Windows PE compiler requires win32 runner' };
  }
  const csc64 = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
  if (!existsSync(csc64)) {
    throw new Error('Windows x64 .NET Framework csc.exe not found at ' + csc64);
  }
  mkdirSync(dirname(outExe), { recursive: true });
  const args = [
    '/nologo',
    '/optimize+',
    '/platform:x64',
    '/target:winexe',
    '/reference:System.dll',
    '/reference:System.Core.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.IO.Compression.dll',
    '/reference:System.IO.Compression.FileSystem.dll',
    '/reference:System.Windows.Forms.dll',
    '/reference:System.Web.Extensions.dll',
    `/out:${outExe}`
  ];

  let tempShaFile = null;
  let embeddedPayloadSha256 = null;
  try {
    if (payloadZip) {
      const zipFull = resolve(payloadZip);
      if (!existsSync(zipFull)) throw new Error('Missing payloadZip for self-contained installer: ' + zipFull);
      embeddedPayloadSha256 = createHash('sha256').update(readFileSync(zipFull)).digest('hex');
      tempShaFile = `${outExe}.payload.sha256`;
      writeFileSync(tempShaFile, `${embeddedPayloadSha256}\n`, 'utf8');
      args.push(`/resource:${zipFull},MagicArchive.Payload.zip`);
      args.push(`/resource:${tempShaFile},MagicArchive.Payload.sha256`);
    }
    args.push(sourceCs);

    const comp = spawnSync(csc64, args, { encoding: 'utf8', windowsHide: true });
    if (comp.status !== 0) {
      throw new Error(`csc.exe compilation failed (${comp.status}): ${comp.stderr || comp.stdout}`);
    }
  } finally {
    if (tempShaFile && existsSync(tempShaFile)) rmSync(tempShaFile, { force: true });
  }

  const pe = verifyWindowsPe64(outExe);
  let headless = null;
  let embedded = null;
  if (runHeadlessSmoke) {
    const run = spawnSync(outExe, ['--headless-test'], { encoding: 'utf8', windowsHide: true });
    if (run.status !== 0) {
      throw new Error(`Installer --headless-test failed (${run.status}): ${run.stderr || run.stdout}`);
    }
    headless = JSON.parse(run.stdout.trim());
    if (payloadZip) {
      const embRun = spawnSync(outExe, ['--verify-embedded'], { encoding: 'utf8', windowsHide: true });
      if (embRun.status !== 0) {
        throw new Error(`Installer --verify-embedded failed (${embRun.status}): ${embRun.stderr || embRun.stdout}`);
      }
      embedded = JSON.parse(embRun.stdout.trim());
    }
  }
  return { ok: true, outExe, pe, headless, embedded, embeddedPayloadSha256 };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const flag = name => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const outExe = flag('--out') ? resolve(flag('--out')) : undefined;
  const payloadZip = flag('--payload') ? resolve(flag('--payload')) : null;
  console.log(JSON.stringify(buildWindowsInstaller({ outExe, payloadZip }), null, 2));
}
