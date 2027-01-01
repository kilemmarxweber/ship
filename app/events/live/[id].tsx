import { useLocalSearchParams } from "expo-router";

import { EventLiveScreen } from "@/components/events/EventLiveScreen";

export default function EventLiveRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EventLiveScreen eventId={Array.isArray(id) ? id[0] : id} />;
}
