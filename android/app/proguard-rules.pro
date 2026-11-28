# REZA MANAGEMENT SYSTEM (RMS) — ProGuard / R8 Rules
-keepattributes Signature, InnerClasses, EnclosingMethod
-keepattributes RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations

# Preserve Gson DTO models
-keep class com.rezamanagement.rms.data.model.** { *; }

# Retrofit & OkHttp
-dontwarn retrofit2.**
-keep class retrofit2.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
