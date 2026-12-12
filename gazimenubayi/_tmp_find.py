import os, paramiko
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect("104.247.164.203", port=2232, username="gazimenussh", password=os.environ["SSH_PASS"], timeout=30, look_for_keys=False, allow_agent=False)
php = "/opt/plesk/php/8.3/bin/php"
script = r'''<?php
require_once "/var/www/vhosts/gazimenu.com.tr/httpdocs/inc/gm-pdo-factory.php";
$db = gm_pdo_get("main");
$cols=$db->query("SHOW COLUMNS FROM odemeler")->fetchAll(PDO::FETCH_COLUMN);
echo implode(",", $cols),"\n====PAY====\n";
$st=$db->query("SELECT id,isletme_id,tutar,bifatura_durum,paket_id,odeme_tarihi FROM odemeler WHERE paket_id>0 ORDER BY id DESC LIMIT 12");
foreach($st as $r){ echo json_encode($r, JSON_UNESCAPED_UNICODE),"\n"; }
echo "====LOG====\n";
$st=$db->query("SELECT id,endpoint,http_code,created_at FROM bifatura_webhook_log ORDER BY id DESC LIMIT 12");
foreach($st as $r){ echo json_encode($r, JSON_UNESCAPED_UNICODE),"\n"; }
'''
sftp = c.open_sftp()
with sftp.file("/tmp/gm_fat.php", "w") as f:
    f.write(script)
stdin, stdout, stderr = c.exec_command(php + " /tmp/gm_fat.php", timeout=30)
print(stdout.read().decode("utf-8", errors="replace")[:8000])
print("ERR", stderr.read().decode("utf-8", errors="replace")[:1500])
c.close()
