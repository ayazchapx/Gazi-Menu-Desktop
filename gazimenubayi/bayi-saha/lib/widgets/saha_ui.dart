import 'package:flutter/material.dart';

import '../config/app_theme.dart';

class SahaKpi extends StatelessWidget {
  const SahaKpi(this.k, this.v, {super.key, this.icon, this.tint});
  final String k;
  final String v;
  final IconData? icon;
  final Color? tint;

  @override
  Widget build(BuildContext context) {
    final c = tint ?? AppTheme.indigo;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppTheme.line),
        boxShadow: const [
          BoxShadow(color: Color(0x0A0F172A), blurRadius: 16, offset: Offset(0, 6)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (icon != null)
            Container(
              padding: const EdgeInsets.all(7),
              decoration: BoxDecoration(color: c.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(10)),
              child: Icon(icon, size: 16, color: c),
            ),
          if (icon != null) const SizedBox(height: 10),
          Text(v, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, letterSpacing: -0.4, height: 1.1)),
          const SizedBox(height: 4),
          Text(k, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppTheme.muted)),
        ],
      ),
    );
  }
}

class SahaCard extends StatelessWidget {
  const SahaCard({super.key, required this.child, this.onTap, this.padding, this.color});
  final Widget child;
  final VoidCallback? onTap;
  final EdgeInsets? padding;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final inner = Container(
      padding: padding ?? const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: color ?? Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTheme.line),
        boxShadow: const [
          BoxShadow(color: Color(0x0A0F172A), blurRadius: 18, offset: Offset(0, 8)),
        ],
      ),
      child: child,
    );
    if (onTap == null) return inner;
    return Material(
      color: Colors.transparent,
      child: InkWell(onTap: onTap, borderRadius: BorderRadius.circular(20), child: inner),
    );
  }
}

class SahaSection extends StatelessWidget {
  const SahaSection(this.title, {super.key, this.action});
  final String title;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 8, 2, 10),
      child: Row(
        children: [
          Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, letterSpacing: -0.2)),
          const Spacer(),
          if (action != null) action!,
        ],
      ),
    );
  }
}

String sahaTl(dynamic n) {
  final v = (n is num) ? n.toDouble() : double.tryParse('$n') ?? 0;
  return '${v.toStringAsFixed(v.truncateToDouble() == v ? 0 : 2)} ₺';
}

void sahaSnack(BuildContext context, String msg) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
}

String sahaGunBaslik([DateTime? d]) {
  final t = d ?? DateTime.now();
  const aylar = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const gunler = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
  return '${t.day} ${aylar[t.month - 1]} ${gunler[t.weekday - 1]}';
}

String sahaSaat(String raw) {
  final d = DateTime.tryParse(raw.replaceFirst(' ', 'T'));
  if (d == null) return raw.trim();
  final h = d.hour.toString().padLeft(2, '0');
  final m = d.minute.toString().padLeft(2, '0');
  return '$h:$m';
}

String sahaSelam() {
  final h = DateTime.now().hour;
  if (h < 12) return 'Günaydın';
  if (h < 18) return 'İyi günler';
  return 'İyi akşamlar';
}
