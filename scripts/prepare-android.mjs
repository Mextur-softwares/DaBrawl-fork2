import { mkdir, copyFile, access } from 'node:fs/promises';

const files = ['index.html', 'manifest.json', 'icon.svg'];
const optionalFiles = ['firebase-applet-config.json'];
await mkdir('www', { recursive: true });
for (const file of files) {
  await access(file);
  await copyFile(file, `www/${file}`);
}
for (const file of optionalFiles) {
  try {
    await access(file);
    await copyFile(file, `www/${file}`);
    files.push(file);
  } catch (_) {}
}
console.log('Prepared bundled DaBrawl assets:', files.join(', '));
