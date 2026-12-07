// Every address in the app and the page it shows. All pages sit inside
// the Layout, so the menu and the connection banner are always there.

import { Route, Routes } from 'react-router';

import { Layout } from './components/Layout.jsx';
import {
  CustomerProfilePage,
  CustomersPage,
  EditCustomerPage,
  RegisterCustomerPage,
} from './pages/customers.jsx';
import { AddGarmentTypePage, EditGarmentTypePage, GarmentTypePage, GarmentTypesPage } from './pages/garment-types.jsx';
import { MeasurementHistoryPage, RecordMeasurementsPage } from './pages/measurements.jsx';
import { NewOrderPage, OrderPage, OrdersPage, UpcomingPage } from './pages/orders.jsx';
import { HomePage } from './pages/home.jsx';
import { NotFoundPage } from './pages/pages.jsx';
import { AddWorkerPage, EditWorkerPage, WorkerPage, WorkersPage } from './pages/workers.jsx';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/new" element={<NewOrderPage />} />
        <Route path="orders/upcoming" element={<UpcomingPage />} />
        <Route path="orders/:id" element={<OrderPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="customers/new" element={<RegisterCustomerPage />} />
        <Route path="customers/:id" element={<CustomerProfilePage />} />
        <Route path="customers/:id/edit" element={<EditCustomerPage />} />
        <Route path="customers/:id/measurements/new" element={<RecordMeasurementsPage />} />
        <Route path="customers/:id/measurements/:measurementId" element={<MeasurementHistoryPage />} />
        <Route path="workers" element={<WorkersPage />} />
        <Route path="workers/new" element={<AddWorkerPage />} />
        <Route path="workers/:id" element={<WorkerPage />} />
        <Route path="workers/:id/edit" element={<EditWorkerPage />} />
        <Route path="garment-types" element={<GarmentTypesPage />} />
        <Route path="garment-types/new" element={<AddGarmentTypePage />} />
        <Route path="garment-types/:id" element={<GarmentTypePage />} />
        <Route path="garment-types/:id/edit" element={<EditGarmentTypePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
