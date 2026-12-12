"""Upload odeme RBAC + dup-log PHP. Password: env GM_SSH_PASS."""
import os
import posixpath
import sys
from datetime import datetime, timezone

import paramiko

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PASS = os.environ.get('GM_SSH_PASS') or ''
if not PASS:
    sys.exit('GM_SSH_PASS yok')

REMOTE_ROOT = '/var/www/vhosts/gazimenu.com.tr/httpdocs/panel'
STAMP = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')

uploads = [
    (os.path.join(ROOT, '_ssh_edit', 'permission-config.php'), f'{REMOTE_ROOT}/app/includes/permission-config.php'),
    (os.path.join(ROOT, '_ssh_edit', 'permission-config.php'), f'{REMOTE_ROOT}/app/pages/includes/permission-config.php'),
    (os.path.join(ROOT, '_ssh_edit', 'permission-config.php'), f'{REMOTE_ROOT}/app/pages/pos/includes/permission-config.php'),
    (os.path.join(ROOT, '_ssh_edit', 'permission-guard.php'), f'{REMOTE_ROOT}/app/pages/includes/permission-guard.php'),
    (os.path.join(ROOT, '_ssh_edit', 'siparis-islem.php'), f'{REMOTE_ROOT}/app/pages/islem/siparis-islem.php'),
    (os.path.join(ROOT, '_ssh_edit', 'siparis-command-handlers.php'), f'{REMOTE_ROOT}/app/pages/islem/handlers/siparis-command-handlers.php'),
    (os.path.join(ROOT, '_ssh_edit', 'gm-siparis-dup-log.php'), f'{REMOTE_ROOT}/app/includes/gm-siparis-dup-log.php'),
    (os.path.join(ROOT, '_ssh_edit', 'gm-migrate-odeme-action.php'), f'{REMOTE_ROOT}/app/includes/gm-migrate-odeme-action.php'),
]


def main():
    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect('104.247.164.203', port=2232, username='gazimenussh', password=PASS, timeout=25)
    sftp = c.open_sftp()
    for local, remote in uploads:
        if not os.path.isfile(local):
            raise SystemExit(f'local yok: {local}')
        try:
            sftp.stat(remote)
            bak = remote + f'.bak-{STAMP}'
            sftp.rename(remote, bak)
            print('backup', bak)
        except FileNotFoundError:
            print('yeni', remote)
        sftp.put(local, remote)
        print('put', remote)
    sftp.close()
    migrate = f'{REMOTE_ROOT}/app/includes/gm-migrate-odeme-action.php'
    stdin, stdout, stderr = c.exec_command(f'php {migrate}')
    print(stdout.read().decode('utf-8', 'replace'))
    err = stderr.read().decode('utf-8', 'replace')
    if err.strip():
        print('STDERR', err[:4000])
    c.close()


if __name__ == '__main__':
    main()
