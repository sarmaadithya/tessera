// Linux: the program starts through a small script (see linux-start.sh).
// macOS without an Apple Developer ID: sign the whole app ad hoc after packing, so its signature is complete and valid.
// (Otherwise Electron's own partial signature remains, and other Macs report the app as "damaged".)
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

exports.default = async function afterPack(ctx) {
  if (ctx.electronPlatformName === 'linux') {
    const exe = path.join(ctx.appOutDir, ctx.packager.executableName);
    fs.renameSync(exe, `${exe}-bin`);
    fs.copyFileSync(path.join(__dirname, 'linux-start.sh'), exe);
    fs.chmodSync(exe, 0o755);
    return;
  }
  if (ctx.electronPlatformName !== 'darwin') return;
  if (process.env.CSC_LINK || process.env.CSC_NAME) return; // a real certificate: electron-builder signs
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  const ent = path.join(__dirname, '..', 'build', 'entitlements.mac.plist');
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', '--entitlements', ent, app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
  console.log('  • signed ad hoc  ' + app);
};
