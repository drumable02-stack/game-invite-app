import { Text, Platform } from "react-native";
import Constants from "expo-constants";
const ads: typeof import("react-native-google-mobile-ads") | null =
  Platform.OS === "android" && Constants.executionEnvironment !== "storeClient"
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo Go lacks the native ads module.
      require("react-native-google-mobile-ads")
    : null;
const ready = ads
  ?.default()
  .initialize()
  .then(
    () => true,
    () => false,
  );
export function Banner() {
  if (!ads)
    return (
      <Text style={{ color: "#65748a", padding: 14 }}>광고 · 테스트 배너</Text>
    );
  return (
    <ads.BannerAd
      unitId={process.env.EXPO_PUBLIC_ADMOB_BANNER_ID || ads.TestIds.BANNER}
      size={ads.BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
    />
  );
}
export async function watch() {
  if (!ads || !(await ready)) return null;
  const ad = ads.RewardedAd.createForAdRequest(
    process.env.EXPO_PUBLIC_ADMOB_REWARD_ID || ads.TestIds.REWARDED,
  );
  return new Promise<boolean | null>((resolve) => {
    let earned = false;
    function finish(result: boolean | null) {
      clearTimeout(timer);
      ad.removeAllListeners();
      resolve(result);
    }
    const timer = setTimeout(() => finish(null), 12000);
    ad.addAdEventListener(ads.RewardedAdEventType.LOADED, () => {
      clearTimeout(timer);
      ad.show().catch(() => finish(null));
    });
    ad.addAdEventListener(ads.RewardedAdEventType.EARNED_REWARD, () => {
      earned = true;
    });
    ad.addAdEventListener(ads.AdEventType.CLOSED, () => finish(earned));
    ad.addAdEventListener(ads.AdEventType.ERROR, () => finish(null));
    ad.load();
  });
}
