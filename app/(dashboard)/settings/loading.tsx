import { AccountSkeleton } from "@/components/identity/AccountSkeleton";

export default function SettingsLoading() {
  return <AccountSkeleton title="Settings" rows={[3, 3, 1]} />;
}
