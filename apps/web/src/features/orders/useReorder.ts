import type { OrderDetailDto } from '@fena/contracts';
import { useNavigate } from 'react-router-dom';
import { useSession } from '../../api/session';
import { showToast } from '../../lib/toast';
import { writeBasket } from '../shop/basket-store';
import { actionToasts } from './action-toasts';

/** Replace the basket with the order's lines and continue to checkout. */
export function useReorder(order: OrderDetailDto): () => void {
  const { customer } = useSession();
  const navigate = useNavigate();
  return () => {
    if (!customer) return;
    writeBasket(customer.id, order.lines.map(({ productId, quantity }) => ({ productId, quantity })));
    showToast(actionToasts.reordered(order));
    navigate('/checkout');
  };
}
