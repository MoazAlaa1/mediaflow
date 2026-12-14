import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mediaflow/pages/about_page.dart';

void main() {
  testWidgets('AboutPage shows app name and version', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: AboutPage())));

    expect(find.text('MediaFlow'), findsOneWidget);
    expect(find.textContaining(appVersion), findsOneWidget);
    expect(find.text('Licenses'), findsOneWidget);
  });
}
