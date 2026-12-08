set -ex
cd "$(dirname "$0")"
BT=$ANDROID_HOME/build-tools/$(ls $ANDROID_HOME/build-tools | sort -V | tail -1)
JAR=$ANDROID_HOME/platforms/$(ls $ANDROID_HOME/platforms | grep -E '^android-[0-9]+$' | sort -V | tail -1)/android.jar
mkdir -p cls
javac -source 8 -target 8 -classpath $JAR -d cls src/t/media/Main.java
$BT/d8 --lib $JAR --output . $(find cls -name '*.class')
$BT/aapt2 link -o u.apk -I $JAR --manifest AndroidManifest.xml --min-sdk-version 24 --target-sdk-version 34
zip -q u.apk classes.dex
$BT/zipalign -f 4 u.apk mt.apk
keytool -genkeypair -keystore k.jks -storepass android -keypass android -alias a -dname CN=a -keyalg RSA -validity 30
$BT/apksigner sign --ks k.jks --ks-pass pass:android mt.apk
