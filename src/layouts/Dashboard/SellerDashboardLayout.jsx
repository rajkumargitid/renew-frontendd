import {
  BadgeCheck,
  BarChart3,
  Bell,
  Boxes,
  FileMinus2,
  FileSpreadsheet,
  FolderCheck,
  IndianRupee,
  LayoutDashboard,
  Package,
  ReceiptText,
  Shield,
  ShoppingBag,
  Star,
  Store,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext.jsx'
import { DashboardShell } from './DashboardShell.jsx'

const SELLER_NAV_GROUPS = [
  {
    id: 'overview',
    label: null,
    items: [{ to: '/seller/dashboard', label: 'Overview', icon: LayoutDashboard, end: true }],
  },
  {
    id: 'store',
    label: 'Store & KYC',
    items: [
      { to: '/seller/profile', label: 'Business profile', icon: Store },
      { to: '/seller/verification', label: 'Verification', icon: BadgeCheck },
      { to: '/seller/categories', label: 'Categories', icon: FolderCheck },
    ],
  },
  {
    id: 'catalog',
    label: 'Catalog & Orders',
    items: [
      { to: '/seller/products', label: 'Products', icon: Package },
      { to: '/seller/inventory', label: 'Inventory', icon: Boxes },
      { to: '/seller/orders', label: 'Orders', icon: ShoppingBag },
      { to: '/seller/reviews', label: 'Reviews', icon: Star },
    ],
  },
  {
    id: 'account',
    label: 'Finance & Account',
    items: [
      { to: '/seller/earnings', label: 'Earnings', icon: IndianRupee },
      { to: '/seller/gst-settings', label: 'GST & Invoice Settings', icon: FileSpreadsheet },
      { to: '/seller/invoices', label: 'My Invoices', icon: ReceiptText },
      { to: '/seller/credit-notes', label: 'Credit Notes', icon: FileMinus2 },
      { to: '/seller/gst-reports', label: 'GST Reports', icon: BarChart3 },
      { to: '/seller/notifications', label: 'Notifications', icon: Bell },
      { to: '/seller/security', label: 'Security', icon: Shield },
    ],
  },
]

export function SellerDashboardLayout({ breadcrumbs, children }) {
  const { sellerProfile } = useAuth()
  const storeLabel = sellerProfile?.storeName || 'Seller'
  const kycStatus = sellerProfile?.kycStatus || 'draft'

  return (
    <DashboardShell
      portalLabel={`Seller · ${kycStatus}`}
      navGroups={SELLER_NAV_GROUPS}
      breadcrumbs={[{ label: storeLabel, to: '/seller/dashboard' }, ...breadcrumbs]}
    >
      {children}
    </DashboardShell>
  )
}
