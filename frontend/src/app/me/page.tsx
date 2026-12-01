import type { Metadata } from "next";
import { ProfileView } from "@/components/profile/ProfileView";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.me);

export default function ProfilePage() {
  return <ProfileView />;
}
