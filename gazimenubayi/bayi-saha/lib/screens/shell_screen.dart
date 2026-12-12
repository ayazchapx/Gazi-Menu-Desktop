import 'package:flutter/material.dart';

import 'adaylar_screen.dart';
import 'kayit_screen.dart';
import 'more_screen.dart';
import 'ozet_screen.dart';
import 'saha_gunu_screen.dart';

class ShellScreen extends StatefulWidget {
  const ShellScreen({super.key});

  @override
  State<ShellScreen> createState() => _ShellScreenState();
}

class _ShellScreenState extends State<ShellScreen> {
  int _i = 0;

  @override
  Widget build(BuildContext context) {
    const pages = [
      OzetScreen(),
      AdaylarScreen(),
      SahaGunuScreen(),
      KayitScreen(),
      MoreScreen(),
    ];
    return Scaffold(
      body: IndexedStack(index: _i, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _i,
        onDestinationSelected: (v) => setState(() => _i = v),
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.today_outlined), selectedIcon: Icon(Icons.today), label: 'Özet'),
          NavigationDestination(icon: Icon(Icons.people_outline), selectedIcon: Icon(Icons.people), label: 'Adaylar'),
          NavigationDestination(icon: Icon(Icons.route_outlined), selectedIcon: Icon(Icons.route), label: 'Rota'),
          NavigationDestination(icon: Icon(Icons.person_add_alt), selectedIcon: Icon(Icons.person_add_alt_1), label: 'Kayıt'),
          NavigationDestination(icon: Icon(Icons.more_horiz), selectedIcon: Icon(Icons.more_horiz), label: 'Daha'),
        ],
      ),
    );
  }
}
