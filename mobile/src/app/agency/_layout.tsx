import { Redirect, Slot, usePathname } from 'expo-router';
import { useApp } from '../../providers/app-provider';

export default function AgencyLayout() {
  const { ready, user } = useApp();
  const path = usePathname();
  if (!ready) return null;
  if (!user || (!user.agencyAccess && user.role !== 'PLAYER') ||
      (path === '/agency/create' && user.agencyAccess !== 'LEGACY')) return <Redirect href="/me" />;
  return <Slot />;
}
