import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

const live = '_tmp_g1_live';
const repo = '_ssh_edit';
const checks = [
  ['mobil_garson.php', 'gmPersonelOturumKimliginiDbdenYukle'],
  ['AuthService.php', "gmGirisFormHatirlaKaydet(self::FORM_REMEMBER_COOKIE, $username, '', self::REMEMBER_TTL)"],
  ['desktop_kurulum.php', 'gmDesktopKurulumStaffCacheYetkili'],
  ['islem-guard.php', "'action' => 'ayar.manage'"],
];

for (const [file, mark] of checks) {
  const lp = join(live, file);
  const rp = join(repo, file);
  const L = existsSync(lp) ? readFileSync(lp, 'utf8') : '';
  const R = existsSync(rp) ? readFileSync(rp, 'utf8') : '';
  console.log(
    JSON.stringify({
      file,
      live_exists: existsSync(lp),
      repo_exists: existsSync(rp),
      live_has_fix: L.includes(mark),
      repo_has_fix: R.includes(mark),
    })
  );
}
