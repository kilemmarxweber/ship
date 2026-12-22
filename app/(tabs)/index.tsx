import { FeedScreen } from "@/components/feed/FeedScreen";
import { ProfileScreen } from "@/components/profile/ProfileScreen";
import { usePartnerAccount } from "@/src/work-account";

export default function HomeScreen() {
  // Partenaire de livraison : son accueil est l'espace de sa société.
  return usePartnerAccount() ? <ProfileScreen tab /> : <FeedScreen />;
}
