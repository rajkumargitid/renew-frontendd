import {
  CreditCard,
  BarChart3,
  FileCheck2,
  FileMinus2,
  FileText,
  Flag,
  FolderCheck,
  FolderTree,
  Globe,
  History,
  Image,
  Landmark,
  LayoutDashboard,
  MessageSquareWarning,
  Package,
  Percent,
  ReceiptText,
  RotateCcw,
  Settings,
  Shield,
  ShoppingBag,
  Star,
  Store,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react'
import { DashboardShell } from './DashboardShell.jsx'

const ADMIN_NAV_GROUPS = [
  {
    id: 'overview',
    label: null,
    items: [{ to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard, end: true }],
  },
  {
    id: 'marketplace',
    label: 'Marketplace',
    items: [
      { to: '/admin/users', label: 'Users', icon: Users },
      { to: '/admin/sellers', label: 'Sellers', icon: Store },
      { to: '/admin/category-requests', label: 'Category requests', icon: FolderCheck },
      { to: '/admin/products', label: 'Products', icon: Package },
      { to: '/admin/image-history', label: 'Image verification history', icon: History },
      { to: '/admin/categories', label: 'Categories & brands', icon: FolderTree },
      { to: '/admin/banners', label: 'Banner Management', icon: Image },
    ],
  },
  {
    id: 'operations',
    label: 'Commerce & Ops',
    items: [
      { to: '/admin/orders', label: 'Orders', icon: ShoppingBag },
      { to: '/admin/reviews', label: 'Reviews', icon: Star },
      { to: '/admin/seller-reviews', label: 'Seller Reviews', icon: MessageSquareWarning },
      { to: '/admin/seller-review-reports', label: 'Reported Reviews', icon: Flag },
      { to: '/admin/subsidies', label: 'Subsidies', icon: Landmark },
      { to: '/admin/payments', label: 'Payments', icon: CreditCard },
      { to: '/admin/refunds', label: 'Refunds', icon: RotateCcw },
    ],
  },
  {
    id: 'gst',
    label: 'GST & Invoices',
    items: [
      { to: '/admin/gst/tax-profiles', label: 'Tax Configuration', icon: Percent },
      { to: '/admin/gst/sellers', label: 'Seller GST Verification', icon: FileCheck2 },
      { to: '/admin/gst/invoices', label: 'Invoice Management', icon: ReceiptText },
      { to: '/admin/gst/credit-notes', label: 'Credit Notes', icon: FileMinus2 },
      { to: '/admin/gst/reports', label: 'GST Reports', icon: BarChart3 },
      { to: '/admin/gst/eway-bills', label: 'E-Way Bill Configuration', icon: Truck },
    ],
  },
  {
    id: 'editorial',
    label: 'Blog & News',
    items: [
      { to: '/admin/blog/posts', label: 'Articles & Oversight', icon: FileText },
      { to: '/admin/blog/landing-news', label: 'Landing News', icon: Globe },
      { to: '/admin/blog/activity', label: 'Editorial Activity', icon: History },
    ],
  },
  {
    id: 'system',
    label: 'Governance',
    items: [
      { to: '/admin/staff', label: 'Staff management', icon: UserCheck },
      { to: '/admin/audit', label: 'Audit logs', icon: FileText },
      { to: '/admin/settings', label: 'Settings', icon: Settings },
      { to: '/admin/security', label: 'Security', icon: Shield },
    ],
  },
]

export function AdminDashboardLayout({ breadcrumbs, children }) {
  return (
    <DashboardShell
      portalLabel="Super Admin"
      navGroups={ADMIN_NAV_GROUPS}
      breadcrumbs={[{ label: 'Admin', to: '/admin/dashboard' }, ...breadcrumbs]}
    >
      {children}
    </DashboardShell>
  )
}
