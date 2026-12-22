import { AccountSkeleton } from "@/components/identity/AccountSkeleton";

export default function ProfileLoading() {
  return <AccountSkeleton title="Profile" rows={[0, 3, 1]} />;
}
