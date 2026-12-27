import 'package:flutter/material.dart';

// The app's two themes, here rather than in main.dart so a test can draw a
// screen in the colours people see.
//
// The values are the web app's (admin-web/tailwind.config.js): one steel grey,
// one cobalt blue and the yellow of 5S marking tape. Change them together.

/// The largest text the app follows the phone's setting to. The accessibility
/// tests draw every screen at this size.
const double maxTextScale = 2.0;

/// Drawn for Cyrillic first, with the Mongolian ө and ү. Bundled with the app
/// (assets/fonts): a phone that first opens without a network has it too.
const _font = 'Golos Text';

/// Floor-marking tape. For marks only (the brand), never text or a warning.
const tapeYellow = Color(0xFFF5B90A);

/// Corners: tighter the smaller the thing, as on the web.
const _control = BorderRadius.all(Radius.circular(8));
const _box = BorderRadius.all(Radius.circular(12));

ThemeData buildLightTheme() => _build(
      ColorScheme.fromSeed(seedColor: const Color(0xFF2450CC)).copyWith(
        primary: const Color(0xFF2450CC),
        onPrimary: Colors.white,
        primaryContainer: const Color(0xFFDCE6FD),
        onPrimaryContainer: const Color(0xFF1A3585),
        secondary: const Color(0xFF465266),
        onSecondary: Colors.white,
        secondaryContainer: const Color(0xFFDCE6FD),
        onSecondaryContainer: const Color(0xFF1A3585),
        tertiaryContainer: const Color(0xFFFEF3C7),
        onTertiaryContainer: const Color(0xFF78350F),
        error: const Color(0xFFB91C1C),
        onError: Colors.white,
        errorContainer: const Color(0xFFFEE2E2),
        onErrorContainer: const Color(0xFF991B1B),
        surface: const Color(0xFFF5F7FA),
        onSurface: const Color(0xFF111A2B),
        onSurfaceVariant: const Color(0xFF465266),
        surfaceContainerLowest: Colors.white,
        surfaceContainerLow: Colors.white,
        surfaceContainer: Colors.white,
        surfaceContainerHigh: Colors.white,
        surfaceContainerHighest: const Color(0xFFECEFF4),
        outline: const Color(0xFF7D8A9D),
        outlineVariant: const Color(0xFFDDE2EA),
        surfaceTint: Colors.transparent,
      ),
    );

ThemeData buildDarkTheme() => _build(
      ColorScheme.fromSeed(
              seedColor: const Color(0xFF2450CC), brightness: Brightness.dark)
          .copyWith(
        // The brand's blue is too deep to read on a dark ground: its light
        // step reads at better than 4.5:1 both ways.
        primary: const Color(0xFF90AEF7),
        onPrimary: const Color(0xFF111D42),
        primaryContainer: const Color(0xFF1A3585),
        onPrimaryContainer: const Color(0xFFDCE6FD),
        secondary: const Color(0xFFC3CBD7),
        onSecondary: const Color(0xFF111A2B),
        secondaryContainer: const Color(0xFF1A3585),
        onSecondaryContainer: const Color(0xFFDCE6FD),
        tertiaryContainer: const Color(0xFF78350F),
        onTertiaryContainer: const Color(0xFFFEF3C7),
        error: const Color(0xFFFCA5A5),
        onError: const Color(0xFF450A0A),
        errorContainer: const Color(0xFF7F1D1D),
        onErrorContainer: const Color(0xFFFEE2E2),
        surface: const Color(0xFF111A2B),
        onSurface: const Color(0xFFF5F7FA),
        onSurfaceVariant: const Color(0xFFC3CBD7),
        surfaceContainerLowest: const Color(0xFF0A101C),
        surfaceContainerLow: const Color(0xFF1C2637),
        surfaceContainer: const Color(0xFF1C2637),
        surfaceContainerHigh: const Color(0xFF1C2637),
        surfaceContainerHighest: const Color(0xFF344054),
        outline: const Color(0xFF7D8A9D),
        outlineVariant: const Color(0xFF344054),
        surfaceTint: Colors.transparent,
      ),
    );

/// What a state is written or marked in, readable on the page and on a card
/// in both themes (4.5:1): green, amber and red by one name on every screen.
extension StatusTones on ColorScheme {
  bool get _dark => brightness == Brightness.dark;

  /// Done, on track, in order.
  Color get good => _dark ? const Color(0xFF4ADE80) : const Color(0xFF15803D);

  /// Close to its limit, or sent back to be looked at again.
  Color get watch => _dark ? const Color(0xFFFBBF24) : const Color(0xFF92400E);

  /// Late, over, expired: the scheme's own error colour.
  Color get bad => error;

  /// Nothing to judge yet.
  Color get neutral => onSurfaceVariant;
}

ThemeData _build(ColorScheme scheme) {
  TextStyle type(double size, FontWeight weight, {Color? color, double? height}) =>
      TextStyle(
          fontFamily: _font,
          fontSize: size,
          fontWeight: weight,
          height: height,
          // Material's own steps space Cyrillic out too far for this typeface.
          letterSpacing: 0,
          color: color ?? scheme.onSurface);

  const strong = FontWeight.w600;
  const medium = FontWeight.w500;
  const plain = FontWeight.w400;
  final card = scheme.surfaceContainerLow;

  OutlineInputBorder field(Color color, [double width = 1]) =>
      OutlineInputBorder(
          borderRadius: _control,
          borderSide: BorderSide(color: color, width: width));

  const buttonShape = RoundedRectangleBorder(borderRadius: _control);
  // Every kind of button in one text size and height, so a filled one beside
  // an outlined one - "Send for review" next to "Take photo" - reads as a pair.
  const buttonPadding = EdgeInsets.symmetric(horizontal: 16, vertical: 12);
  const buttonSize = Size(64, 48);
  final buttonText = type(14, strong).copyWith(color: null);

  return ThemeData(
    colorScheme: scheme,
    useMaterial3: true,
    fontFamily: _font,
    scaffoldBackgroundColor: scheme.surface,
    appBarTheme: AppBarTheme(
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      backgroundColor: scheme.surface,
      foregroundColor: scheme.onSurface,
      titleTextStyle: type(21, strong),
    ),
    // Told apart from the page by a line, not a shadow, as on the web.
    cardTheme: CardThemeData(
      elevation: 0,
      // Edge to edge with the buttons and headings around it.
      margin: const EdgeInsets.symmetric(vertical: 4),
      shape: RoundedRectangleBorder(
          borderRadius: _box, side: BorderSide(color: scheme.outlineVariant)),
      color: card,
      surfaceTintColor: Colors.transparent,
      clipBehavior: Clip.antiAlias,
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: field(scheme.outline),
      enabledBorder: field(scheme.outline),
      focusedBorder: field(scheme.primary, 2),
      errorBorder: field(scheme.error),
      focusedErrorBorder: field(scheme.error, 2),
      filled: true,
      fillColor: card,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      labelStyle: type(14, plain, color: scheme.onSurfaceVariant),
      hintStyle: type(14, plain, color: scheme.onSurfaceVariant),
      errorStyle: type(12, plain, color: scheme.error),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
          minimumSize: buttonSize,
          padding: buttonPadding,
          shape: buttonShape,
          textStyle: buttonText),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
          backgroundColor: scheme.primary,
          foregroundColor: scheme.onPrimary,
          elevation: 0,
          minimumSize: buttonSize,
          padding: buttonPadding,
          shape: buttonShape,
          textStyle: buttonText),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
          foregroundColor: scheme.onSurface,
          backgroundColor: card,
          side: BorderSide(color: scheme.outline),
          minimumSize: buttonSize,
          padding: buttonPadding,
          shape: buttonShape,
          textStyle: buttonText),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          shape: buttonShape,
          textStyle: buttonText),
    ),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: scheme.primary,
      foregroundColor: scheme.onPrimary,
      elevation: 2,
      shape: const RoundedRectangleBorder(borderRadius: _box),
      extendedTextStyle: buttonText,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: card,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      indicatorColor: scheme.primaryContainer,
      indicatorShape: const RoundedRectangleBorder(borderRadius: _box),
      iconTheme: WidgetStateProperty.resolveWith((states) => IconThemeData(
          color: states.contains(WidgetState.selected)
              ? scheme.onPrimaryContainer
              : scheme.onSurfaceVariant)),
      labelTextStyle: WidgetStateProperty.resolveWith((states) =>
          states.contains(WidgetState.selected)
              ? type(12, strong)
              : type(12, medium, color: scheme.onSurfaceVariant)),
    ),
    listTileTheme: ListTileThemeData(iconColor: scheme.onSurfaceVariant),
    textTheme: TextTheme(
      displayLarge: type(32, FontWeight.w700),
      displayMedium: type(24, strong),
      displaySmall: type(20, strong),
      headlineMedium: type(20, strong),
      headlineSmall: type(17, strong),
      titleLarge: type(17, strong),
      titleMedium: type(16, medium),
      titleSmall: type(15, strong),
      bodyLarge: type(16, plain),
      bodyMedium: type(14, plain),
      bodySmall: type(12, plain, color: scheme.onSurfaceVariant),
      labelLarge: type(14, medium),
      labelMedium: type(12, medium, color: scheme.onSurfaceVariant),
      labelSmall: type(11, medium, color: scheme.onSurfaceVariant),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: scheme.surfaceContainerHighest,
      // A colour of its own: without one the label took the chip's
      // foreground and read white on the pale grey, like a disabled chip.
      labelStyle: type(12, medium),
      side: BorderSide.none,
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.all(Radius.circular(6))),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: card,
      shape: const RoundedRectangleBorder(borderRadius: _box),
      titleTextStyle: type(18, strong),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: card,
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(12))),
    ),
    dividerTheme:
        DividerThemeData(color: scheme.outlineVariant, thickness: 1, space: 0),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      shape: buttonShape,
      backgroundColor: const Color(0xFF1C2637),
      actionTextColor: const Color(0xFF90AEF7),
      contentTextStyle: type(14, plain, color: Colors.white),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: scheme.primary,
      linearTrackColor: scheme.surfaceContainerHighest,
    ),
  );
}
