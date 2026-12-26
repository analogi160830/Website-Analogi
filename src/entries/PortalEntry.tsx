// Portal Klien berdiri sendiri: tidak memuat kode & data dashboard admin.
import { ClientPortal } from '../components/client-portal/ClientPortal';
import { goTo } from './routes';

const noop = () => {};

export default function PortalEntry() {
  const initialQuery = (() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('client_id') || params.get('order_id') || '').trim();
    } catch {
      return '';
    }
  })();

  return (
    <ClientPortal
      clients={[]}
      initialClientIdQuery={initialQuery}
      onExitPortal={() => goTo('')}
      onStartPhotoSelection={noop}
      onSubmitPhotoSelection={noop}
      onCompleteFinalAccess={noop}
      onSubmitFeedback={noop}
      onSkipFeedback={noop}
    />
  );
}
