// Membuat hash bcrypt untuk env ADMIN_PASSWORD_HASH.
// Pemakaian: npm run hash-password
// Password diketik tanpa tampil di layar dan tidak masuk riwayat shell.
import bcrypt from 'bcryptjs';
import { stdin, stdout } from 'node:process';

const MIN_LENGTH = 8;
const COST = 12;

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    stdout.write(prompt);
    let value = '';
    const cleanup = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          cleanup();
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          cleanup();
          stdout.write('\n');
          reject(new Error('Dibatalkan'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1);
        } else if (ch >= ' ') {
          value += ch;
        }
      }
    };
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function readPiped(): Promise<string> {
  let data = '';
  stdin.setEncoding('utf8');
  for await (const chunk of stdin) data += chunk;
  return data.split(/\r?\n/)[0] ?? '';
}

async function main(): Promise<void> {
  let password: string;
  if (stdin.isTTY) {
    password = await readHidden('Password baru: ');
    const again = await readHidden('Ulangi password: ');
    if (password !== again) throw new Error('Password tidak sama.');
  } else {
    password = await readPiped();
  }
  if (password.length < MIN_LENGTH) throw new Error(`Password minimal ${MIN_LENGTH} karakter.`);

  const hash = await bcrypt.hash(password, COST);
  console.log('\nADMIN_PASSWORD_HASH:');
  console.log(hash);
  console.log('\nDi dashboard Vercel: tempel nilai di atas apa adanya.');
  console.log(`Di .env.local: ADMIN_PASSWORD_HASH='${hash}'  (dengan tanda kutip tunggal)`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
