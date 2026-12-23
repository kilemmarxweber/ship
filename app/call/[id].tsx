import { useLocalSearchParams } from "expo-router";

import { CallScreen } from "@/components/calls/CallScreen";

export default function CallRoute() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  return <CallScreen id={id} />;
}
