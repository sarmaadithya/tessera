// The Windows installer made by electron-builder 25 crashed at the start on some computers (0xC0000005 in System.dll), on
// a first installation: it copied a fixed 16 KB from a much shorter text. This puts in the correction that later versions
// of electron-builder have (copy up to the end of the text). Run before building the installer; safe to run again.
const fs = require('fs'), path = require('path');
const file = path.join(path.dirname(require.resolve('app-builder-lib/package.json')), 'templates', 'nsis', 'multiUser.nsh');
let s = fs.readFileSync(file, 'utf8');
if (!s.includes('lstrcpynW')) {
  const a = s.indexOf('      System::Store S'), end = '      System::Store L', b = s.indexOf(end, a);
  if (a < 0 || b < 0 || !s.slice(a, b).includes('&w${NSIS_MAX_STRLEN}')) { console.error('fix-installer: electron-builder has changed; check multiUser.nsh by hand'); process.exit(1); }
  s = s.slice(0, a) + `      Push $1
      Push $2
      StrCpy $2 0
      # Win7 has a per-user programfiles known folder and this can be a non-default location
      System::Call 'SHELL32::SHGetKnownFolderPath(g "\${FOLDERID_UserProgramFiles}", i \${KF_FLAG_CREATE}, p 0, *p .r2)i.r1'
      \${If} $1 == 0
        System::Call 'KERNEL32::lstrcpynW(w .r0, p r2, i \${NSIS_MAX_STRLEN})p'
      \${endif}
      \${If} $2 != 0
        System::Call 'OLE32::CoTaskMemFree(p r2)'
      \${endif}
      Pop $2
      Pop $1` + s.slice(b + end.length);
  fs.writeFileSync(file, s);
  console.log('Installer start corrected');
}
