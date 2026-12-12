const { Client } = require('ssh2');
const path = require('path');
const pass = process.env.GM_SSH_PASS;
const c = new Client();
c.on('ready', () => {
  c.sftp((e, s) => {
    s.fastGet(
      '/var/www/vhosts/gazimenu.com.tr/httpdocs/panel/app/includes/urun-varyasyon.php',
      path.join('_ssh_edit', 'urun-varyasyon.php'),
      (err) => {
        console.log(err ? err.message : 'got urun-varyasyon.php');
        c.exec(
          "grep -n 'function urunVaryasyon\\|olcum\\|gram\\|porsiyon\\|Fiyat' /var/www/vhosts/gazimenu.com.tr/httpdocs/panel/app/includes/urun-varyasyon.php | head -80",
          (e2, st) => {
            let o = '';
            st.on('data', (d) => (o += d));
            st.on('close', () => {
              console.log(o);
              c.end();
            });
          }
        );
      }
    );
  });
});
c.connect({ host: '104.247.164.203', port: 2232, username: 'gazimenussh', password: pass });
