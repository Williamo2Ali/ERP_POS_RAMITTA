import { Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute } from './ProtectedRoute';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Login } from '@/pages/auth/Login';
import { AccountPage } from '@/pages/account/AccountPage';
import { Dashboard } from '@/pages/dashboard/Dashboard';
import { Products } from '@/pages/products/PageProducts';
import { PageCategories } from '@/pages/categories/PageCategories';
import { PageUnits } from '@/pages/units/PageUnits';
import { PageStock } from '@/pages/stock/PageStock';
import { Billing } from '@/pages/billing/Billing';
import { PosGate } from '@/pages/pos/PosGate';
import { Accounting } from '@/pages/accounting/Accounting';
import { PageAccounts } from '@/pages/accounts/PageAccounts';
import { PageJournal } from '@/pages/journal/PageJournal';
import { Ledger } from '@/pages/accounting/Ledger';
import PageVouchers from '@/pages/vouchers/PageVouchers';
import { Reports } from '@/pages/reports/Reports';
import { PageCustomers } from '@/pages/customers/PageCustomers';
import { PageSuppliers } from '@/pages/suppliers/PageSuppliers';
import { PageWarehouses } from '@/pages/warehouses/PageWarehouses';
import { PageTransfer } from '@/pages/transfer/PageTransfer';
import { PageStoreBranches } from '@/pages/store-branches/PageStoreBranches';
import { PageCurrencies } from '@/pages/currencies/PageCurrencies';
import { PageCostCenter } from '@/pages/costcenter/PageCostCenter';
import { PageBarcode } from '@/pages/barcodes/PageBarcode';
import { Sales } from '@/pages/sales/Sales';
import { Returns } from '@/pages/sales/Returns';
import { Settings } from '@/pages/settings/Settings';
import LandingPage from '@/pages/landing/LandingPage';
import CreateStore from '@/pages/store-creation/CreateStore';

export function AppRoutes() {
  return (
    <Routes>
      {/* مسار عام (خارج ProtectedRoute): صفحة الهبوط للزوار */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<Login />} />

      <Route element={<ProtectedRoute />}>
        {/* وضع الكاشير الكامل: خارج DashboardLayout ليخفي الشريط الجانبي والهيدر.
            بوابة تفرض التفعيل إن لم يكن الجهاز مربوطاً بنقطة بيع. */}
        <Route path="/pos" element={<PosGate />} />
        <Route path="/account" element={<AccountPage />} />

        {/* إنشاء المتجر — محمية لكن لا تحتاج business_id (الحماية من الداخل) */}
        <Route path="/create-store" element={<CreateStore />} />

        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/sales" element={<Sales />} />
          <Route path="/sales/returns" element={<Returns />} />
          <Route path="/products" element={<Products />} />
          <Route path="/categories" element={<PageCategories />} />
          <Route path="/units" element={<PageUnits />} />
          <Route path="/stock" element={<PageStock />} />
          <Route path="/customers" element={<PageCustomers />} />
          <Route path="/suppliers" element={<PageSuppliers />} />
          <Route path="/warehouses" element={<PageWarehouses />} />
          <Route path="/transfers" element={<PageTransfer />} />
          <Route path="/store-branches" element={<PageStoreBranches />} />
          <Route path="/barcodes" element={<PageBarcode />} />
          <Route path="/currencies" element={<PageCurrencies />} />
          <Route path="/cost-centers" element={<PageCostCenter />} />
          <Route path="/billing" element={<Billing />} />
          <Route path="/accounting" element={<Accounting />} />
          <Route path="/accounting/chart" element={<PageAccounts />} />
          <Route path="/accounting/journal" element={<PageJournal />} />
          <Route path="/accounting/ledger" element={<Ledger />} />
          <Route path="/accounting/vouchers" element={<PageVouchers />} />
          <Route path="/accounting/voucher" element={<Navigate to="/accounting/vouchers" replace />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<Settings />} />
          {/*
            المسارات القادمة حسب الخطة: /sales، /purchases،
            /accounting/*، /reports/*، /settings/*
          */}
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
