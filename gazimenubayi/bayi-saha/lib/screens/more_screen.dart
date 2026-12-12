import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/app_state.dart';
import 'belgeler_screen.dart';
import 'bildirimler_screen.dart';
import 'gelecek_screen.dart';
import 'guvenlik_screen.dart';
import 'isletmeler_screen.dart';
import 'kayit_screen.dart';
import 'kazanclar_screen.dart';
import 'kurulum_screen.dart';
import 'market_screen.dart';
import 'para_cek_screen.dart';
import 'profil_screen.dart';
import 'saha_gunu_screen.dart';
import 'saha_kiti_screen.dart';
import 'teklif_screen.dart';

class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    Widget tile(IconData icon, String title, Widget page) {
      return ListTile(
        leading: Icon(icon),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
        trailing: const Icon(Icons.chevron_right),
        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => page)),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Daha fazla'),
        actions: [
          IconButton(
            tooltip: 'Çıkış',
            onPressed: () => context.read<AppState>().logout(),
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: ListView(
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 16, 16, 8),
            child: Text('SAHA', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 1.4, color: Color(0xFF64748B))),
          ),
          tile(Icons.today_outlined, 'Saha günü', const SahaGunuScreen()),
          tile(Icons.notifications_outlined, 'Bildirimler', const BildirimlerScreen()),
          tile(Icons.store_outlined, 'İşletmeler', const IsletmelerScreen()),
          tile(Icons.calculate_outlined, 'Teklif', const TeklifScreen()),
          tile(Icons.work_outline, 'Saha kiti', const SahaKitiScreen()),
          tile(Icons.checklist, 'Kurulum takibi', const KurulumScreen()),
          tile(Icons.person_add_alt, 'İşletme kaydı', const KayitScreen()),
          const Divider(),
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: Text('SATIŞ', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 1.4, color: Color(0xFF64748B))),
          ),
          tile(Icons.storefront_outlined, 'Market', const MarketScreen()),
          const Divider(),
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: Text('HAKEDİŞ', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 1.4, color: Color(0xFF64748B))),
          ),
          tile(Icons.payments_outlined, 'Kazançlar', const KazanclarScreen()),
          tile(Icons.calendar_month_outlined, 'Gelecek taksit', const GelecekScreen()),
          tile(Icons.account_balance_wallet_outlined, 'Para çekme', const ParaCekScreen()),
          const Divider(),
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: Text('HESAP', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 1.4, color: Color(0xFF64748B))),
          ),
          tile(Icons.person_outline, 'Profil', const ProfilScreen()),
          tile(Icons.lock_outline, 'Güvenlik', const GuvenlikScreen()),
          tile(Icons.folder_outlined, 'Belgeler', const BelgelerScreen()),
        ],
      ),
    );
  }
}
