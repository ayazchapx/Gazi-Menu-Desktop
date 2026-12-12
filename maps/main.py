import tkinter as tk
from tkinter import ttk, messagebox, filedialog
import json
import threading
import time
import requests
import sqlite3
import pandas as pd
import os
import logging
from queue import Queue

# --- LOGGING SİSTEMİ ---
logging.basicConfig(
    filename="sniper_bot.log",
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s",
    encoding="utf-8"
)

CONFIG_FILE = "sniper_config.json"
DB_FILE = "sniper_database.db"

def config_yukle():
    if os.path.exists(CONFIG_FILE):
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"api_key": "", "pagespeed_key": "", "sehirler": [], "sektorler": [], "varyasyonlar": []}

def config_kaydet(data):
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=4)

def db_kur():
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS musteriler (
            id TEXT PRIMARY KEY,
            isim TEXT,
            telefon TEXT,
            web_sitesi TEXT,
            durum TEXT,
            hiz_skoru TEXT,
            alta_yapi TEXT,
            instagram TEXT,
            eposta TEXT,
            adres TEXT,
            kayit_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()

class SniperApp(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("🎯 Sniper Lead Bot - Endüstriyel Sürüm v1.8")
        self.geometry("1150x700")
        
        db_kur()
        self.config_data = config_yukle()
        self.tarama_calisiyor = False
        self.pagespeed_kuyrugu = Queue()

        self.arayuz_kur()
        self.verileri_formlara_bas()
        self.sag_tik_menusu_kur()
        self.veritabanindan_tabloyu_doldur()

        # Global Klavye Kısayolu (Ctrl + C)
        self.bind_all("<Control-c>", lambda e: self.kopyala_secili_satirlar())
        self.bind_all("<Control-C>", lambda e: self.kopyala_secili_satirlar())

    def arayuz_kur(self):
        self.notebook = ttk.Notebook(self)
        self.notebook.pack(fill="both", expand=True, padx=10, pady=10)

        self.tab_tarama = ttk.Frame(self.notebook)
        self.tab_ayarlar = ttk.Frame(self.notebook)

        self.notebook.add(self.tab_tarama, text="🚀 Gelişmiş Tarama Paneli")
        self.notebook.add(self.tab_ayarlar, text="⚙️ Sistem Ayarları")

        self.ayarlar_tabini_tasarla()
        self.tarama_tabini_tasarla()

    def ayarlar_tabini_tasarla(self):
        lbl_api_frame = ttk.LabelFrame(self.tab_ayarlar, text=" API Anahtarları ")
        lbl_api_frame.pack(fill="x", padx=10, pady=5)

        ttk.Label(lbl_api_frame, text="Serper.dev API Key:").grid(row=0, column=0, padx=5, pady=5, sticky="w")
        self.ent_serper = ttk.Entry(lbl_api_frame, width=50)
        self.ent_serper.grid(row=0, column=1, padx=5, pady=5)

        ttk.Label(lbl_api_frame, text="PageSpeed API Key:").grid(row=1, column=0, padx=5, pady=5, sticky="w")
        self.ent_pagespeed = ttk.Entry(lbl_api_frame, width=50)
        self.ent_pagespeed.grid(row=1, column=1, padx=5, pady=5)

        lbl_data_frame = ttk.Frame(self.tab_ayarlar)
        lbl_data_frame.pack(fill="both", expand=True, padx=10, pady=5)

        f_sehir = ttk.LabelFrame(lbl_data_frame, text=" Şehirler ")
        f_sehir.pack(side="left", fill="both", expand=True, padx=5, pady=5)
        self.txt_sehirler = tk.Text(f_sehir, width=20, height=10)
        self.txt_sehirler.pack(fill="both", expand=True, padx=5, pady=5)

        f_sektor = ttk.LabelFrame(lbl_data_frame, text=" Sektörler ")
        f_sektor.pack(side="left", fill="both", expand=True, padx=5, pady=5)
        self.txt_sektorler = tk.Text(f_sektor, width=20, height=10)
        self.txt_sektorler.pack(fill="both", expand=True, padx=5, pady=5)

        f_varyasyon = ttk.LabelFrame(lbl_data_frame, text=" Varyasyonlar ")
        f_varyasyon.pack(side="left", fill="both", expand=True, padx=5, pady=5)
        self.txt_varyasyonlar = tk.Text(f_varyasyon, width=25, height=10)
        self.txt_varyasyonlar.pack(fill="both", expand=True, padx=5, pady=5)

        btn_kaydet = ttk.Button(self.tab_ayarlar, text="💾 Tüm Ayarları Yapılandır ve Kaydet", command=self.ayarlari_kaydet)
        btn_kaydet.pack(fill="x", padx=10, pady=10)

    def tarama_tabini_tasarla(self):
        f_kontrol = ttk.Frame(self.tab_tarama)
        f_kontrol.pack(fill="x", padx=10, pady=10)

        self.btn_start = ttk.Button(f_kontrol, text="▶️ Taramayı Başlat", command=self.tarama_tetikle)
        self.btn_start.pack(side="left", padx=5)

        self.btn_stop = ttk.Button(f_kontrol, text="🛑 Durdur", state="disabled", command=self.tarama_durdur)
        self.btn_stop.pack(side="left", padx=5)

        self.btn_export = ttk.Button(f_kontrol, text="📂 Tüm Verileri Excel'e Aktar", command=self.excel_aktar)
        self.btn_export.pack(side="left", padx=5)

        self.lbl_durum = ttk.Label(f_kontrol, text="Durum: Hazır", font=("Helvetica", 10, "bold"))
        self.lbl_durum.pack(side="right", padx=10)

        f_tablo = ttk.Frame(self.tab_tarama)
        f_tablo.pack(fill="both", expand=True, padx=10, pady=5)

        s_x = ttk.Scrollbar(f_tablo, orient="horizontal")
        s_y = ttk.Scrollbar(f_tablo, orient="vertical")

        # 🚨 selectmode="extended" İLE TOPLU SEÇİM AKTİF EDİLDİ
        self.tree = ttk.Treeview(f_tablo, columns=("isim", "tel", "site", "durum", "skor", "altyapi", "insta", "email", "adres"), 
                                 show="headings", selectmode="extended", xscrollcommand=s_x.set, yscrollcommand=s_y.set)
        
        s_x.config(command=self.tree.xview)
        s_y.config(command=self.tree.yview)
        s_x.pack(side="bottom", fill="x")
        s_y.pack(side="right", fill="y")
        self.tree.pack(fill="both", expand=True)

        self.tree.heading("isim", text="İşletme Adı")
        self.tree.heading("tel", text="Telefon")
        self.tree.heading("site", text="Web Sitesi")
        self.tree.heading("durum", text="Teşhis / Durum")
        self.tree.heading("skor", text="Hız Skoru")
        self.tree.heading("altyapi", text="Altyapı")
        self.tree.heading("insta", text="Instagram")
        self.tree.heading("email", text="E-posta")
        self.tree.heading("adres", text="Adres")

        self.tree.column("isim", width=150)
        self.tree.column("tel", width=100)
        self.tree.column("site", width=140)
        self.tree.column("durum", width=150)
        self.tree.column("skor", width=70)
        self.tree.column("altyapi", width=80)
        self.tree.column("insta", width=120)
        self.tree.column("email", width=120)
        self.tree.column("adres", width=180)

    # --- 📋 KOPYALAMA VE SAĞ TIK MOTORU ---
    def sag_tik_menusu_kur(self):
        self.context_menu = tk.Menu(self, tearoff=0)
        self.context_menu.add_command(label="📋 Seçili Satırları Kopyala (Ctrl+C)", command=self.kopyala_secili_satirlar)
        self.context_menu.add_command(label="📊 Tüm Tabloyu Kopyala", command=self.kopyala_tum_tablo)
        self.context_menu.add_separator()
        self.context_menu.add_command(label="🌐 Seçili Web Sitelerini Kopyala", command=lambda: self.kopyala_spesifik_sutun(2))
        self.context_menu.add_command(label="📞 Seçili Telefonları Kopyala", command=lambda: self.kopyala_spesifik_sutun(1))
        self.context_menu.add_command(label="📸 Seçili Instagram Linklerini Kopyala", command=lambda: self.kopyala_spesifik_sutun(6))
        self.context_menu.add_command(label="🏢 Seçili İşletme Adlarını Kopyala", command=lambda: self.kopyala_spesifik_sutun(0))
        self.tree.bind("<Button-3>", self.sag_tik_tetikle)

    def sag_tik_tetikle(self, event):
        item = self.tree.identify_row(event.y)
        if item:
            # Eğer sağ tıklanan yer zaten seçili grubun içindeyse seçimi bozma, değilse sadece orayı seç
            if item not in self.tree.selection():
                self.tree.selection_set(item)
            self.context_menu.post(event.x_root, event.y_root)

    def kopyala_secili_satirlar(self):
        """Seçilen tüm satırları alt alta düzgünce kopyalar"""
        secili_itemlar = self.tree.selection()
        if not secili_itemlar: return
        
        kopyalanacak_blok = []
        for item in secili_itemlar:
            degerler = [str(x) for x in self.tree.item(item, "values")]
            kopyalanacak_blok.append("\t".join(degerler))
            
        self.clipboard_clear()
        self.clipboard_append("\n".join(kopyalanacak_blok))

    def kopyala_tum_tablo(self):
        """Ekrandaki tüm satırları tek seferde kopyalar"""
        tum_itemlar = self.tree.get_children()
        if not tum_itemlar: return
        
        kopyalanacak_blok = []
        for item in tum_itemlar:
            degerler = [str(x) for x in self.tree.item(item, "values")]
            kopyalanacak_blok.append("\t".join(degerler))
            
        self.clipboard_clear()
        self.clipboard_append("\n".join(kopyalanacak_blok))

    def kopyala_spesifik_sutun(self, sutun_index):
        """Seçili satırların sadece istenen sütununu (Örn: Web Sitesi) kopyalar"""
        secili_itemlar = self.tree.selection()
        if not secili_itemlar: return
        
        kopyalanacak_blok = []
        for item in secili_itemlar:
            degerler = self.tree.item(item, "values")
            if len(degerler) > sutun_index:
                kopyalanacak_blok.append(str(degerler[sutun_index]))
                
        self.clipboard_clear()
        self.clipboard_append("\n".join(kopyalanacak_blok))

    # --- SİSTEM ALTYAPI METODLARI ---
    def verileri_formlara_bas(self):
        self.ent_serper.insert(0, self.config_data.get("api_key", ""))
        self.ent_pagespeed.insert(0, self.config_data.get("pagespeed_key", ""))
        self.txt_sehirler.insert("1.0", "\n".join(self.config_data.get("sehirler", [])))
        self.txt_sektorler.insert("1.0", "\n".join(self.config_data.get("sektorler", [])))
        self.txt_varyasyonlar.insert("1.0", "\n".join(self.config_data.get("varyasyonlar", [])))

    def ayarlari_kaydet(self):
        sehirler = [s.strip() for s in self.txt_sehirler.get("1.0", "end").split("\n") if s.strip()]
        sektorler = [s.strip() for s in self.txt_sektorler.get("1.0", "end").split("\n") if s.strip()]
        varyasyonlar = [v.strip() for v in self.txt_varyasyonlar.get("1.0", "end").split("\n")]
        if not varyasyonlar: varyasyonlar = [""]

        self.config_data = {
            "api_key": self.ent_serper.get().strip(),
            "pagespeed_key": self.ent_pagespeed.get().strip(),
            "sehirler": sehirler,
            "sektorler": sektorler,
            "varyasyonlar": varyasyonlar
        }
        config_kaydet(self.config_data)
        messagebox.showinfo("Başarılı", "Sistem konfigürasyonları kaydedildi!")

    def veritabanindan_tabloyu_doldur(self):
        for item in self.tree.get_children():
            self.tree.delete(item)
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        cursor.execute("SELECT isim, telefon, web_sitesi, durum, hiz_skoru, alta_yapi, instagram, eposta, adres FROM musteriler ORDER BY durum LIKE '%HEDEF%' DESC, durum LIKE '%YOK%' DESC")
        rows = cursor.fetchall()
        for row in rows:
            self.tree.insert("", "end", values=row)
        conn.close()

    def veritabanina_anlik_yaz_veya_guncelle(self, uid, isim, tel, site, durum, skor, altyapi, insta, email, adres):
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        try:
            cursor.execute("""
                INSERT OR REPLACE INTO musteriler (id, isim, telefon, web_sitesi, durum, hiz_skoru, alta_yapi, instagram, eposta, adres)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (uid, isim, tel, site if site else "YOK", durum, str(skor), altyapi, insta, email, adres))
            conn.commit()
        except Exception as e:
            logging.error(f"SQLite Güncelleme Hatası: {e}")
        finally:
            conn.close()

    def veritabaninda_var_mi(self, uid):
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        cursor.execute("SELECT 1 FROM musteriler WHERE id = ?", (uid,))
        exists = cursor.fetchone() is not None
        conn.close()
        return exists

    def tarama_tetikle(self):
        if not self.config_data["api_key"]:
            messagebox.showwarning("Hata", "Lütfen önce Serper.dev API anahtarınızı girin.")
            return
        self.tarama_calisiyor = True
        self.btn_start.config(state="disabled")
        self.btn_stop.config(state="normal")
        
        threading.Thread(target=self.bot_harita_motoru, daemon=True).start()
        threading.Thread(target=self.bot_pagespeed_motoru, daemon=True).start()

    def tarama_durdur(self):
        self.tarama_calisiyor = False
        self.lbl_durum.config(text="Durum: Durduruluyor...")
        with self.pagespeed_kuyrugu.mutex:
            self.pagespeed_kuyrugu.queue.clear()

    # --- 1. MOTOR: ADALETLİ HARİTA MOTORU (ARTIK SİTELERİ ÖLÜ İLAN ETMİYOR) ---
    def bot_harita_motoru(self):
        sehirler = self.config_data["sehirler"]
        sektorler = self.config_data["sektorler"]
        varyasyonlar = self.config_data["varyasyonlar"]

        aranacak_kelimeler = []
        for sehir in sehirler:
            for sektor in sektorler:
                for varyasyon in varyasyonlar:
                    aranacak_kelimeler.append(f"{sehir} {sektor} {varyasyon}".strip())

        for k_index, kelime in enumerate(aranacak_kelimeler):
            if not self.tarama_calisiyor: break
            self.lbl_durum.config(text=f"Harita Avı: {k_index+1}/{len(aranacak_kelimeler)} ({kelime})")
            
            url = "https://google.serper.dev/places"
            headers_serper = {'X-API-KEY': self.config_data["api_key"], 'Content-Type': 'application/json'}
            try:
                response = requests.post(url, headers=headers_serper, json={"q": kelime, "gl": "tr", "hl": "tr"})
                isletmeler = response.json().get('places', [])
            except Exception as e:
                logging.error(f"Serper Hatası: {e}")
                continue

            for isletme in isletmeler:
                if not self.tarama_calisiyor: break
                isletme_id = isletme.get('cid') or f"{isletme.get('title')}_{isletme.get('address', '')}"

                # Eğer daha önce başarıyla tarandıysa (Hız skoru alınmış veya sitesi yoksa) pas geç
                if self.veritabaninda_var_mi(isletme_id):
                    continue

                isim = isletme.get('title')
                telefon = isletme.get('phoneNumber', 'Telefon Yok')
                web_sitesi = isletme.get('website', None)
                adres = isletme.get('address', 'Adres Yok')

                durum = "Analiz Sırasında...⏳"
                hiz_skoru = "Bekliyor"
                altyapi = "Analiz Ediliyor"
                insta = "N/A"
                email = "N/A"

                if not web_sitesi:
                    durum = "🚨 WEB SİTESİ YOK"
                    hiz_skoru = "YOK"
                    altyapi = "N/A"
                    self.veritabanina_anlik_yaz_veya_guncelle(isletme_id, isim, telefon, web_sitesi, durum, hiz_skoru, altyapi, insta, email, adres)
                    self.tree.insert("", "end", values=(isim, telefon, "YOK", durum, hiz_skoru, altyapi, insta, email, adres))
                else:
                    # İlk başta ham veriyi ekrana basıp doğrudan PageSpeed kuyruğuna atıyoruz
                    self.veritabanina_anlik_yaz_veya_guncelle(isletme_id, isim, telefon, web_sitesi, durum, hiz_skoru, altyapi, insta, email, adres)
                    row_id = self.tree.insert("", "end", values=(isim, telefon, web_sitesi, durum, hiz_skoru, altyapi, insta, email, adres))
                    
                    # 🚀 SİTEYİ AYIRIMSIZ DOĞRUDAN KUYRUĞA ATIYORUZ (ÖLÜ ETİKETİ KALKTI)
                    self.pagespeed_kuyrugu.put((isletme_id, row_id, web_sitesi, isim, telefon, adres))
                
                time.sleep(0.1)

        self.lbl_durum.config(text="Durum: Harita araması bitti. Hız testleri arka planda akıyor... ⚡")

    # --- 2. MOTOR: GÜVENİLİR PAGESPEED MOTORU (KARARI SADECE GOOGLE VERİR) ---
    def bot_pagespeed_motoru(self):
        ps_key = self.config_data["pagespeed_key"]
        
        while self.tarama_calisiyor or not self.pagespeed_kuyrugu.empty():
            if self.pagespeed_kuyrugu.empty():
                time.sleep(1)
                continue
            
            isletme_id, row_id, web_sitesi, isim, telephone, adres = self.pagespeed_kuyrugu.get()
            
            ps_url = f"https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url={web_sitesi}&strategy=mobile"
            if ps_key and ps_key != "": ps_url += f"&key={ps_key}"
            
            hiz_skoru = "N/A"
            durum = "⚠️ Hız Ölçülemedi"
            altyapi = "Bilinmiyor"
            insta = "Bulunamadı"
            email = "Bulunamadı"
            
            try:
                # Google PageSpeed API'sine istek atıyoruz (Maksimum 90 sn sabır)
                ps_res = requests.get(ps_url, timeout=90)
                if ps_res.status_code == 200:
                    ps_json = ps_res.json()
                    
                    # Hız Skorunu Al
                    score_raw = ps_json['lighthouseResult']['categories']['performance']['score']
                    hiz_skoru = int(score_raw * 100)
                    
                    if hiz_skoru < 70:
                        durum = f"🎯 HEDEF! Yavaş ({hiz_skoru}/100)"
                    else:
                        durum = "Hız İyi"
                        
                    # Altyapı Tespiti (Google'ın çektiği sayfa kaynak kodlarından süzme)
                    try:
                        # Sayfa içi script ve linkleri tarayarak Wix/WP anlamaya çalışalım
                        # Eğer çok detaylı gelmezse burası güvenli hata yönetimiyle korunur
                        detected_text = str(ps_json).lower()
                        if "wix.com" in detected_text or "wixsite" in detected_text: altyapi = "Wix"
                        elif "wp-content" in detected_text or "wordpress" in detected_text: altyapi = "WordPress"
                        else: altyapi = "Özel/Diğer"
                    except:
                        altyapi = "Özel/Diğer"
                else:
                    # Google siteye gerçekten erişemediyse buraya düşer
                    hiz_skoru = "Erişilemedi"
                    durum = "🚨 ERİŞİLEMEYEN / ÖLÜ SİTE"
                    altyapi = "Kapalı"
                    logging.error(f"PageSpeed Hatası: {web_sitesi} - Kod: {ps_res.status_code}")
            except Exception as e:
                hiz_skoru = "Timeout"
                durum = "⚠️ Hız Ölçülemedi"
                logging.error(f"PageSpeed Asenkron Patlama ({web_sitesi}): {e}")

            # DB Güncelle
            self.veritabanina_anlik_yaz_veya_guncelle(isletme_id, isim, telephone, web_sitesi, durum, hiz_skoru, altyapi, insta, email, adres)

            # Ekranda Canlı Güncelle
            try:
                self.tree.item(row_id, values=(isim, telephone, web_sitesi, durum, hiz_skoru, altyapi, insta, email, adres))
            except:
                pass

            self.pagespeed_kuyrugu.task_done()
            time.sleep(0.5)

        self.tarama_calisiyor = False
        self.btn_start.config(state="normal")
        self.btn_stop.config(state="disabled")
        self.lbl_durum.config(text="Durum: TÜM ASENKRON SÜREÇLER TAMAMLANDI! ✅")

    def excel_aktar(self):
        path = filedialog.asksaveasfilename(defaultextension=".xlsx", filetypes=[("Excel Files", "*.xlsx")])
        if path:
            conn = sqlite3.connect(DB_FILE)
            df = pd.read_sql_query("""
                SELECT isim AS 'İşletme Adı', telefon AS 'Telefon', web_sitesi AS 'Web Sitesi', 
                       durum AS 'Durum', hiz_skoru AS 'Hız Skoru', alta_yapi AS 'Altyapı',
                       instagram AS 'Instagram Linki', eposta AS 'E-posta', adres AS 'Adres' 
                FROM musteriler
            """, conn)
            conn.close()
            df.to_excel(path, index=False)
            messagebox.showinfo("Başarılı", "Veriler Excel'e aktarıldı!")

if __name__ == "__main__":
    app = SniperApp()
    app.mainloop()