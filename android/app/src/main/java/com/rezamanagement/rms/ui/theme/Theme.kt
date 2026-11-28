package com.rezamanagement.rms.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val RmsEmerald = Color(0xFF0F5132)
val RmsEmeraldLight = Color(0xFF198754)
val RmsNavy = Color(0xFF0F2942)
val RmsGold = Color(0xFFB48A1E)
val RmsSurfaceLight = Color(0xFFF6F8F7)
val RmsSurfaceDark = Color(0xFF0B1117)
val RmsCardDark = Color(0xFF131C24)

private val LightColors = lightColorScheme(
    primary = RmsEmerald,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD1FAE5),
    onPrimaryContainer = RmsEmerald,
    secondary = RmsNavy,
    onSecondary = Color.White,
    tertiary = RmsGold,
    onTertiary = Color.White,
    background = RmsSurfaceLight,
    onBackground = Color(0xFF0F172A),
    surface = Color.White,
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFE9F0EC),
    onSurfaceVariant = Color(0xFF334155)
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF34D399),
    onPrimary = Color(0xFF052E16),
    primaryContainer = RmsEmerald,
    onPrimaryContainer = Color(0xFFD1FAE5),
    secondary = Color(0xFF60A5FA),
    onSecondary = RmsNavy,
    tertiary = Color(0xFFEAB308),
    onTertiary = Color(0xFF1E1B08),
    background = RmsSurfaceDark,
    onBackground = Color(0xFFF1F5F9),
    surface = RmsCardDark,
    onSurface = Color(0xFFF1F5F9),
    surfaceVariant = Color(0xFF1E293B),
    onSurfaceVariant = Color(0xFFCBD5E1)
)

@Composable
fun RmsTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        content = content
    )
}
