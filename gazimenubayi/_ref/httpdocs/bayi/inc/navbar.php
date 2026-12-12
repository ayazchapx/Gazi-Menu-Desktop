<div class="lg:hidden fixed bottom-6 right-6 z-50">
    <button onclick="toggleSidebar()" class="bg-indigo-600 text-white p-4 rounded-full shadow-2xl active:scale-95 transition-transform">
        <i data-lucide="menu"></i>
    </button>
</div>

<div class="flex min-h-screen">
    <aside id="sidebar" class="fixed lg:static inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 transition-transform duration-300 sidebar-hidden lg:translate-x-0 overflow-y-auto">
        <div class="p-8">
            <h1 class="text-2xl font-[900] text-slate-900 italic tracking-tighter uppercase">
                GAZİ<span class="text-indigo-600">MENU</span>
            </h1>
            <p class="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] mt-1">Bayi Network</p>
        </div>

        <nav class="px-4 space-y-2">
            <?php 
                $aktif_sayfa = basename($_SERVER['PHP_SELF']); 
                function menu_sinif($sayfa, $mevcut) {
                    return $sayfa == $mevcut 
                        ? 'bg-indigo-50 text-indigo-600' 
                        : 'text-slate-500 hover:bg-slate-50 hover:text-indigo-600';
                }
            ?>
            <a href="index" class="flex items-center gap-3 px-4 py-3 rounded-2xl font-bold text-sm transition-all <?= menu_sinif('index.php', $aktif_sayfa) ?>">
                <i data-lucide="layout-dashboard" class="w-5 h-5"></i> Dashboard
            </a>
            <a href="isletmeler" class="flex items-center gap-3 px-4 py-3 rounded-2xl font-bold text-sm transition-all <?= menu_sinif('isletmeler.php', $aktif_sayfa) ?>">
                <i data-lucide="store" class="w-5 h-5"></i> İşletmelerim
            </a>
            <a href="kazanclar" class="flex items-center gap-3 px-4 py-3 rounded-2xl font-bold text-sm transition-all <?= menu_sinif('kazanclar.php', $aktif_sayfa) ?>">
                <i data-lucide="banknote" class="w-5 h-5"></i> Kazançlar
            </a>
            <a href="odeme-talebi" class="flex items-center gap-3 px-4 py-3 rounded-2xl font-bold text-sm transition-all <?= menu_sinif('odeme-talebi.php', $aktif_sayfa) ?>">
                <i data-lucide="wallet" class="w-5 h-5"></i> Para Çekme
            </a>

            <div class="pt-10 px-4">
                <p class="text-[10px] font-black text-slate-300 uppercase tracking-widest mb-4">Hesap</p>
                <a href="profil" class="flex items-center gap-3 py-2 text-slate-500 font-bold text-sm hover:text-indigo-600 transition-colors">
                    <i data-lucide="user-cog" class="w-4 h-4"></i> Ayarlar
                </a>
                <a href="logout" class="flex items-center gap-3 py-2 text-red-400 font-bold text-sm hover:text-red-600 transition-colors">
                    <i data-lucide="log-out" class="w-4 h-4"></i> Çıkış Yap
                </a>
            </div>
        </nav>
    </aside>

    <main class="flex-1 overflow-x-hidden">
        <header class="h-20 bg-white/80 backdrop-blur-md border-b border-slate-200 flex items-center justify-between px-8 sticky top-0 z-30">
            <h2 class="font-bold text-slate-800 hidden md:block uppercase text-xs tracking-tighter italic">Sistem Yönetimi</h2>
            <div class="flex items-center gap-6">
                <div class="text-right hidden sm:block">
                    <p class="text-xs font-black text-slate-900 italic uppercase"><?= $bayi['ad_soyad'] ?></p>
                    <p class="text-[9px] font-bold text-emerald-500 uppercase tracking-tighter italic">Aktif İş Ortağı</p>
                </div>
                <div class="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center text-indigo-600 font-bold shadow-sm">
                    <?= substr($bayi['ad_soyad'], 0, 1) ?>
                </div>
            </div>
        </header>

        <div class="p-8">
            ```

---

### 2. Dosya: `index.php` (Güncel ve Temiz)
Artık `index.php` dosyan çok daha okunaklı:

```php
<?php
ob_start();
session_start();
include './baglan.php';

if (!isset($_SESSION['bayi_id'])) {
    header("Location: login");
    exit;
}

$bayi_id = $_SESSION['bayi_id'];

// Verileri Çek
$bayi = $bayidb->prepare("SELECT * FROM bayiler WHERE id = ?");
$bayi->execute([$bayi_id]);
$bayi = $bayi->fetch(PDO::FETCH_ASSOC);

$isletme_sor = $db->prepare("SELECT * FROM isletmeler WHERE referans_bayi_id = ? ORDER BY id DESC");
$isletme_sor->execute([$bayi_id]);
$isletmeler = $isletme_sor->fetchAll(PDO::FETCH_ASSOC);

$hareketler = $bayidb->prepare("SELECT * FROM bayi_hareketleri WHERE bayi_id = ? ORDER BY tarih DESC LIMIT 10");
$hareketler->execute([$bayi_id]);
$hareketler = $hareketler->fetchAll(PDO::FETCH_ASSOC);
?>

<!DOCTYPE html>
<html lang="tr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>GaziMenu Bayi | Dashboard</title>
    <script src="/assets/vendor/tailwind/tailwindcss.min.js"></script>
    <script src="/assets/vendor/lucide/lucide.min.js"></script>
    <link href="/assets/vendor/fonts/plus-jakarta-sans.css" rel="stylesheet">
    <style>
        body { font-family: 'Plus Jakarta Sans', sans-serif; }
        @media (max-width: 768px) {
            .sidebar-hidden { transform: translateX(-100%); }
            .sidebar-visible { transform: translateX(0); }
        }
    </style>
</head>
<body class="bg-slate-50 text-slate-900">

    <?php include './inc/navbar.php'; ?>

    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <div class="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm">
            <div class="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mb-4">
                <i data-lucide="wallet"></i>
            </div>
            <p class="text-slate-400 text-[10px] font-black uppercase tracking-widest">Bakiye</p>
            <h4 class="text-2xl font-black text-slate-900"><?= number_format($bayi['bakiye'], 2) ?> ₺</h4>
        </div>
        </div>

    <div class="grid grid-cols-1 xl:grid-cols-3 gap-8">
        </div>

    </div> </main>
</div> <script>
    lucide.createIcons();
    function toggleSidebar() {
        const sidebar = document.getElementById('sidebar');
        sidebar.classList.toggle('sidebar-hidden');
        sidebar.classList.toggle('sidebar-visible');
    }
</script>
</body>
</html>