import { Routes, Route, Navigate, Link } from "react-router-dom";

import Login from "@/pages/login";
import ForgotPassword from "@/pages/forgot-password";
import ResetPassword from "@/pages/reset-password";
import PublicInvoice from "@/pages/invoice-public";
import Dashboard from "@/pages/dashboard";
import Sales from "@/pages/sales";
import Products from "@/pages/products";
import Shops from "@/pages/shops";
import ProductSalesReport from "@/pages/product-sales-report";
import Offers from "@/pages/offers";
import Targets from "@/pages/targets";
import Team from "@/pages/team";
import CashbackLedger from "@/pages/cashback-ledger";
import Attendance from "@/pages/attendance";
import Accounting from "@/pages/accounting";
import Reports from "@/pages/reports";
import Settings from "@/pages/settings";
import HR from "@/pages/hr";
import Warehouse from "@/pages/warehouse";

function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      {/* Public, token-gated invoice — the target of the QR printed on every
          invoice. Must stay outside the authenticated area: the shop owner
          scanning it has no account. */}
      <Route path="/invoice/:id" element={<PublicInvoice />} />
      <Route path="/" element={<Dashboard />} />
      <Route path="/sales" element={<Sales />} />
      <Route path="/warehouse" element={<Warehouse />} />
      <Route path="/products" element={<Products />} />
      <Route path="/shops" element={<Shops />} />
      {/* Dealers is now the same CRUD as Outlets (src/pages/shops.tsx) — a
          Outlet was merged into Dealer — so old links
          redirect there instead of 404ing. */}
      <Route path="/dealers" element={<Navigate to="/shops" replace />} />
      <Route path="/reports/product-sales" element={<ProductSalesReport />} />
      <Route path="/offers" element={<Offers />} />
      <Route path="/targets" element={<Targets />} />
      <Route path="/team" element={<Team />} />
      <Route path="/cashback-ledger" element={<CashbackLedger />} />
      <Route path="/attendance" element={<Attendance />} />
      <Route path="/accounting" element={<Accounting />} />
      <Route path="/reports" element={<Reports />} />
      {/* Users & Roles was merged into HR — an Employee record IS the login
          account (see hr.tsx). Old links redirect there instead of 404ing. */}
      <Route path="/users" element={<Navigate to="/hr" replace />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/hr" element={<HR />} />
      {/* Inventory was merged into Products & Stock — keep old links working. */}
      <Route path="/inventory" element={<Navigate to="/products" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
