import { Tabs } from "expo-router";
import { View, StatusBar } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Banner } from "../src/ads";
import { Inventory, useInventory } from "../src/store";
export default function Layout() {
  const store = useInventory(),
    insets = useSafeAreaInsets();
  return (
    <Inventory.Provider value={store}>
      <StatusBar barStyle="dark-content" />
      <Tabs
        safeAreaInsets={{ bottom: 0 }}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: "#3182F6",
          tabBarInactiveTintColor: "#778599",
          tabBarStyle: { height: 60, paddingBottom: 6 },
        }}
      >
        {(["index", "register", "mine"] as const).map((name, i) => (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title: ["초대장 받기", "초대장 등록", "내 초대장"][i],
              tabBarIcon: ({ color }) => (
                <Ionicons
                  name={
                    (
                      [
                        "gift-outline",
                        "add-circle-outline",
                        "albums-outline",
                      ] as const
                    )[i]
                  }
                  size={23}
                  color={color}
                />
              ),
            }}
          />
        ))}
      </Tabs>
      <View
        style={{
          backgroundColor: "white",
          alignItems: "center",
          paddingBottom: insets.bottom,
        }}
      >
        <Banner />
      </View>
    </Inventory.Provider>
  );
}
