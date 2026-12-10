# 참쌤스쿨 수업서랍 (cswidget)

참쌤스쿨 블로그·공식 유튜브·수업 앱·차곡차곡 노래를 날짜와 학년에 맞춰 추천하는 교사용 Windows 데스크톱 도우미입니다.

## 내려받기
[최신 릴리스](https://github.com/bjh4042/cswidget/releases/latest)에서 `Chamssaem-Lesson-Kit-Setup-x.y.z-x64.exe`를 받아 설치하세요.
한 번 설치하면 새 버전은 자동으로 받아 적용됩니다.

## 새 버전 배포 (자동)
1. `package.json`의 `version`을 올려 main에 커밋·푸시합니다.
2. GitHub Actions(release)가 그 버전의 릴리스가 없으면 Windows에서 빌드해 `v버전` 릴리스에 설치 파일, `latest.yml`, `.blockmap`을 올립니다.
3. 설치된 앱은 이 릴리스를 보고 자동으로 업데이트합니다.

## 개발
- `npm ci` → `npm start` (실행), `npm test` (테스트)
- 자세한 구조와 개인정보 안내: `docs/개발-안내.md`, `docs/README.txt`
- 글꼴: Pretendard (SIL OFL 1.1, `web/fonts/OFL-NOTICE.txt`)
