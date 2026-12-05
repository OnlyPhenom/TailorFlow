// Every address in the app and the page it shows. All pages sit inside
// the Layout, so the menu and the connection banner are always there.

import { Route, Routes } from 'react-router';

import { Layout } from './components/Layout.jsx';
import { CustomerProfilePage, CustomersPage, RegisterCustomerPage } from './pages/customers.jsx';
import {
  GarmentTypesPage,
  HomePage,
  NotFoundPage,
  OrdersPage,
  WorkersPage,
} from './pages/pages.jsx';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="customers/new" element={<RegisterCustomerPage />} />
        <Route path="customers/:id" element={<CustomerProfilePage />} />
        <Route path="workers" element={<WorkersPage />} />
        <Route path="garment-types" element={<GarmentTypesPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
