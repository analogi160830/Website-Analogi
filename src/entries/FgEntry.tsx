// Portal Tim FG berdiri sendiri: tidak memuat kode & data dashboard admin.
import { FgFieldPortal } from '../components/schedule/FgFieldPortal';
import { goTo } from './routes';

export default function FgEntry() {
  return <FgFieldPortal onExitPortal={() => goTo('')} />;
}
