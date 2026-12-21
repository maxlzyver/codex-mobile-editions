import { execFileSync } from 'node:child_process';
import { copyFile, writeFile, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./', import.meta.url));
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '';
const sdkTools = process.env.CODEX_ANDROID_BUILD_TOOLS || path.join(sdk, 'build-tools', '36.0.0');
const android = process.env.CODEX_ANDROID_PLATFORM || path.join(sdk, 'platforms', 'android-36', 'android.jar');
const zxing = process.env.CODEX_ANDROID_ZXING_JAR;
const keystore = process.env.CODEX_ANDROID_KEYSTORE;
const alias = process.env.CODEX_ANDROID_KEY_ALIAS || 'codex-mobile';
const unsigned = process.argv.includes('--unsigned');
const preview = process.argv.includes('--preview');
const manifest = path.join(root, 'src', 'AndroidManifest.xml');
const version = /android:versionName="([^"]+)"/.exec(await readFile(manifest, 'utf8'))?.[1];
const output = path.resolve(process.argv.slice(2).find(arg => !arg.startsWith('--')) ||
    path.join(root, 'build', `codex-mobile-android-${version}${unsigned ? '-unsigned' : ''}.apk`));
if (!zxing) throw new Error('Set CODEX_ANDROID_ZXING_JAR to ZXing Core 3.5.3.');
if (!unsigned && (!keystore || !process.env.CODEX_ANDROID_STOREPASS)) {
  throw new Error('Set CODEX_ANDROID_KEYSTORE and CODEX_ANDROID_STOREPASS for an installable APK.');
}
const scratch = await mkdtemp(path.join(os.tmpdir(), 'codex-android-'));
const exe = name => process.platform === 'win32' ? name + '.exe' : name;
const tool = name => path.join(sdkTools, exe(name));
const java = name => process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', exe(name)) : name;
function run(command, args) {
  execFileSync(command, args, { cwd: scratch, stdio: 'inherit', windowsHide: true });
}

async function javaFiles(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const filename = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await javaFiles(filename));
    else if (entry.isFile() && entry.name.endsWith('.java')) files.push(filename);
  }
  return files;
}

try {
  const resources = path.join(scratch, 'resources.zip'), generated = path.join(scratch, 'generated');
  const classes = path.join(scratch, 'classes'), dex = path.join(scratch, 'dex');
  const rawApk = path.join(scratch, 'raw.apk'), alignedApk = path.join(scratch, 'aligned.apk');
  await Promise.all([generated, classes, dex, path.dirname(output)].map(dir => mkdir(dir, { recursive: true })));
  run(tool('aapt2'), ['compile', '--dir', path.join(root, 'src', 'res'), '-o', resources]);
  const assets = path.join(scratch, 'assets');
  await mkdir(assets);
  for (const name of await readdir(path.join(root, 'src/assets'))) {
    await copyFile(path.join(root, 'src/assets', name), path.join(assets, name));
  }
  const web = path.join(root, '../editions/windows11/public');
  for (const file of ['styles.css', 'rich-content.js', 'vendor/marked.js', 'vendor/katex.js',
      'vendor/marked-LICENSE.txt', 'vendor/katex-LICENSE.txt']) {
    await copyFile(path.join(web, file), path.join(assets, path.basename(file)));
  }
  // The Android 11 system WebView predates private methods in Marked.
  const { transform } = await import('../plugins/codex-mobile/node_modules/esbuild/lib/main.js');
  for (const name of ['marked.js', 'rich-content.js', 'katex.js', 'reader.js']) {
    const file = path.join(assets, name);
    const { code } = await transform(await readFile(file, 'utf8'), { target: 'chrome79', minify: true });
    await writeFile(file, code);
  }
  let appManifest = manifest;
  if (preview) {
    appManifest = path.join(scratch, 'AndroidManifest.xml');
    const xml = (await readFile(manifest, 'utf8')).replace('android:label="Codex 移动助手"', 'android:label="Codex 预览版"')
      .replace('android:versionName="' + version + '"', 'android:versionName="' + version + '-preview"')
      .replace('android:name=".MainActivity"', 'android:name="io.github.maxlzyver.codexmobile.MainActivity"');
    await writeFile(appManifest, xml);
  }
  run(tool('aapt2'), ['link', '-I', android, '--manifest', appManifest, '-A', assets, '--java', generated,
    ...(preview ? ['--rename-manifest-package', 'io.github.maxlzyver.codexmobile.preview'] : []), '-o', rawApk, resources]);
  run(java('javac'), ['-encoding', 'UTF-8', '--release', '8', '-classpath', [android, zxing].join(path.delimiter),
    '-d', classes, ...await javaFiles(path.join(root, 'src', 'main', 'java')), ...await javaFiles(generated)]);
  const program = path.join(scratch, 'program.jar');
  run(java('jar'), ['cf', program, '-C', classes, '.']);
  run(java('java'), ['-cp', path.join(sdkTools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release',
    '--min-api', '26', '--lib', android, '--output', dex, program, zxing]);
  run(java('jar'), ['uf', rawApk, '-C', dex, 'classes.dex']);
  run(tool('zipalign'), ['-p', '-f', '4', rawApk, alignedApk]);
  if (unsigned) await copyFile(alignedApk, output);
  else {
    const signer = path.join(sdkTools, 'lib', 'apksigner.jar');
    run(java('java'), ['-jar', signer, 'sign', '--ks', keystore, '--ks-key-alias', alias,
      '--ks-pass', 'env:CODEX_ANDROID_STOREPASS', '--out', output, alignedApk]);
    run(java('java'), ['-jar', signer, 'verify', '--verbose', output]);
  }
  console.log(output);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
