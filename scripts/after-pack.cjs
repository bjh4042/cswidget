// 패키징 직후 Electron 보안 스위치(fuses)를 잠급니다. (개선 5번)
// - RunAsNode / NODE_OPTIONS / --inspect: 이 exe를 다른 프로그램이 Node 실행기로 악용하지 못하게 끕니다.
// - OnlyLoadFromAsar: app.asar 밖의 코드로 바꿔치기해 실행하지 못하게 합니다.
// - EnableEmbeddedAsarIntegrityValidation: app.asar가 바뀌면 실행을 거부합니다.
//   (electron-builder가 exe 리소스에 asar 해시를 넣어 줄 때만 안전합니다. Windows에서 rcedit가 동작해야 합니다.)
const path = require('node:path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exe = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const named = path.join(context.appOutDir, `${context.packager.platformSpecificBuildOptions.executableName ?? context.packager.appInfo.productFilename}.exe`);
  const target = require('node:fs').existsSync(named) ? named : exe;
  await flipFuses(target, {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: false,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: process.env.ASAR_INTEGRITY !== '0'
  });
  console.log(`  • fuses locked  file=${path.basename(target)}`);
};
