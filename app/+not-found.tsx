import { Stack, useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { errorScreenText, errorText } from "@/src/errors";
import { useColors } from "@/src/use-colors";

/** Lien vers un écran qui n'existe pas : message dans la langue de l'app. */
export default function NotFoundScreen() {
  const c = useColors();
  const router = useRouter();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View
        style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 24, backgroundColor: c.background }}
      >
        <Text style={{ color: c.textMuted, fontSize: 36, fontWeight: "900" }}>404</Text>
        <Text style={{ color: c.text, textAlign: "center", fontSize: 15 }}>{errorText("notFound")}</Text>
        <Pressable
          onPress={() => router.replace("/")}
          style={{ backgroundColor: c.primary, borderRadius: 14, paddingHorizontal: 28, paddingVertical: 13 }}
        >
          <Text style={{ color: "#fff", fontWeight: "800" }}>{errorScreenText().home}</Text>
        </Pressable>
      </View>
    </>
  );
}
