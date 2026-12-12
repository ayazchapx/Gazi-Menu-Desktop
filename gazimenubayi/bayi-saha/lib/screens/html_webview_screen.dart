import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

class HtmlWebViewScreen extends StatefulWidget {
  const HtmlWebViewScreen({super.key, required this.title, this.html, this.url, this.demoUyari = false});
  final String title;
  final String? html;
  final String? url;
  final bool demoUyari;

  @override
  State<HtmlWebViewScreen> createState() => _HtmlWebViewScreenState();
}

class _HtmlWebViewScreenState extends State<HtmlWebViewScreen> {
  late final WebViewController _c;

  @override
  void initState() {
    super.initState();
    _c = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageFinished: (url) {
            if (url.contains('odeme=ok') || url.contains('durum=hosgeldin')) {
              if (mounted) Navigator.of(context).pop(true);
            }
          },
        ),
      );
    if (widget.html != null && widget.html!.trim().isNotEmpty) {
      _c.loadHtmlString(widget.html!);
    } else if (widget.url != null && widget.url!.isNotEmpty) {
      _c.loadRequest(Uri.parse(widget.url!));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title),
        actions: [
          IconButton(onPressed: () => Navigator.pop(context, false), icon: const Icon(Icons.close)),
        ],
      ),
      body: Column(
        children: [
          if (widget.demoUyari)
            Material(
              color: const Color(0xFFFEF3C7),
              child: const Padding(
                padding: EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                child: Text(
                  'MÜŞTERİ DEĞİL — DEMO. Bu panel satış gösterimidir; işletme paneline girmeyin.',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                ),
              ),
            ),
          Expanded(child: WebViewWidget(controller: _c)),
        ],
      ),
    );
  }
}
