// 패키징 직후 Electron 보안 스위치(fuses)를 잠급니다. (개선 5번)
// - RunAsNode / NODE_OPTIONS / --inspect: 이 exe를 다른 프로그램이 Node 실행기로 악용하지 못하게 끕니다.
// - OnlyLoadFromAsar: app.asar 밖의 코드로 바꿔치기해 실행하지 못하게 합니다.
// - EnableEmbeddedAsarIntegrityValidation: app.asar가 바뀌면 실행을 거부합니다.
//   (electron-builder가 exe 리소스에 asar 해시를 넣어 줄 때만 안전합니다. Windows에서 rcedit가 동작해야 합니다.)
const path = require('node:path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

// 경량화: WebGPU(브라우저 3D 계산)에서만 쓰는 dxcompiler.dll(약 26MB)은 수업서랍이 쓰지 않아 뺍니다.
// 화면 그리기에 필요한 d3dcompiler_47.dll·ffmpeg.dll·소프트웨어 렌더러(vk_swiftshader)는 그대로 둡니다.
const unusedFiles = ['dxcompiler.dll', 'dxil.dll'];

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  for (const name of unusedFiles) {
    const file = path.join(context.appOutDir, name);
    if (require('node:fs').existsSync(file)) {
      const size = require('node:fs').statSync(file).size;
      require('node:fs').rmSync(file);
      console.log(`  • removed unused ${name}  (${Math.round(size / 1048576)}MB)`);
    }
  }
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
