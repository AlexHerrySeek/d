# The library keeps private keys inside the Android Keystore; R8 must not
# strip or rename the generated key alias contract.
-keep class com.keysystem.** { *; }
