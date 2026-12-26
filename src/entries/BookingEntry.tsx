// Form Reservasi berdiri sendiri: tidak memuat kode & data dashboard admin.
import { PublicBookingForm } from '../components/booking-requests/PublicBookingForm';
import { goTo } from './routes';

export default function BookingEntry() {
  return <PublicBookingForm onExitBooking={() => goTo('')} onOpenClientPortal={() => goTo('?portal=1')} />;
}
