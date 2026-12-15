module.exports = {
  name: "겜초대모아 - 게임 친구초대 코드",
  slug: "game-invite-app",
  platforms: ["android", "web"],
  scheme: "gameinvite",
  android: { package: "com.foreston.gameinvite" },
  plugins: [
    "expo-router",
    [
      "react-native-google-mobile-ads",
      {
        iosAppId: "ca-app-pub-3940256099942544~1458002511",
        androidAppId:
          process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID ||
          "ca-app-pub-3940256099942544~3347511713",
      },
    ],
  ],
};
